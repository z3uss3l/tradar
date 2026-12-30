<?php
declare(strict_types=1);

$root = dirname(__DIR__);
$private = sys_get_temp_dir().'/qt-sync-test-'.bin2hex(random_bytes(6));
mkdir($private,0700,true);
$token = str_repeat('T',48);
$otherToken = str_repeat('U',48);
putenv('QUANTTREND_SYNC_USERS='.json_encode(['default'=>hash('sha256',$token),'other'=>hash('sha256',$otherToken)]));
putenv('QUANTTREND_SYNC_DIR='.$private.'/private');
$log = $private.'/server.log';
function start_test_server(string $root,string $log,bool $useRenderExternalUrl=false): array {
    $socket = stream_socket_server('tcp://127.0.0.1:0',$errno,$errstr);
    if (!$socket) throw new RuntimeException('Cannot allocate test port: '.$errstr);
    $address = stream_socket_get_name($socket,false);
    $port = (int)substr(strrchr($address,':'),1);
    fclose($socket);
    $command = escapeshellarg(PHP_BINARY).' -S 127.0.0.1:'.$port.' -t '.escapeshellarg($root);
    $descriptors = [0=>['pipe','r'],1=>['file',$log,'a'],2=>['file',$log,'a']];
    $previousRenderUrl = getenv('RENDER_EXTERNAL_URL');
    if ($useRenderExternalUrl) putenv('RENDER_EXTERNAL_URL=https://127.0.0.1:'.$port);
    $process = proc_open($command,$descriptors,$pipes,$root);
    if ($useRenderExternalUrl) {
        if ($previousRenderUrl === false) putenv('RENDER_EXTERNAL_URL');
        else putenv('RENDER_EXTERNAL_URL='.$previousRenderUrl);
    }
    if (!is_resource($process)) throw new RuntimeException('Could not start PHP test server.');
    $url = 'http://127.0.0.1:'.$port.'/state-sync.php';
    $ready=false;
    for($i=0;$i<80;$i++){ $h=@file_get_contents($url,false,stream_context_create(['http'=>['timeout'=>0.2,'ignore_errors'=>true]])); if($h!==false){$ready=true;break;} usleep(100000); }
    if (!$ready) { proc_terminate($process); proc_close($process); throw new RuntimeException('PHP test server did not become ready.'); }
    return [$process,$url];
}
function stop_test_server(&$process): void {
    if (is_resource($process)) { proc_terminate($process); proc_close($process); }
    $process = null;
}
$previousPublicOrigins=getenv('QT_PUBLIC_ORIGINS');
$previousRenderExternalUrl=getenv('RENDER_EXTERNAL_URL');
putenv('QT_TRUSTED_PROXY_CIDRS');putenv('QT_PUBLIC_ORIGINS');putenv('RENDER_EXTERNAL_URL');
[$process,$url] = start_test_server($root,$log);
function request_api(string $url,string $method,string $user,string $token,?array $body=null,?string $origin=null,?string $forwardedProto=null,?string $forwardedPort=null,?string $hostOverride=null): array {
    $headers = ['Authorization: Bearer '.$token,'X-QuantTrend-User: '.$user,'Accept: application/json','Content-Type: application/json'];
    if ($origin !== null) $headers[]='Origin: '.$origin;
    if ($forwardedProto !== null) $headers[]='X-Forwarded-Proto: '.$forwardedProto;
    if ($forwardedPort !== null) $headers[]='X-Forwarded-Port: '.$forwardedPort;
    if ($hostOverride !== null) $headers[]='Host: '.$hostOverride;
    $context = stream_context_create(['http'=>['method'=>$method,'header'=>implode("\r\n",$headers),'content'=>$body===null?'':json_encode($body,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES),'ignore_errors'=>true,'timeout'=>5]]);
    $response = file_get_contents($url,false,$context);
    $status = 0;
    foreach ($http_response_header ?? [] as $header) if (preg_match('~^HTTP/\S+\s+(\d{3})~',$header,$m)) {$status=(int)$m[1];break;}
    return [$status,is_string($response)?json_decode($response,true):null];
}
function check(bool $ok,string $message): void {if(!$ok)throw new RuntimeException('FAIL: '.$message);echo "PASS: ".$message."\n";}
try {
    check(is_resource($process),'PHP endpoint starts');
    [$status,$empty]=request_api($url,'GET','default',$token);
    check($status===200 && ($empty['exists']??null)===false && ($empty['revision']??null)===0,'new user has an empty isolated JSON state');
    $payload=json_encode(['version'=>9,'asset'=>'SPY','sets'=>new stdClass(),'results'=>new stdClass(),'journal'=>[],'factors'=>[],'events'=>new stdClass(),'sources'=>new stdClass(),'log'=>[],'settings'=>new stdClass(),'parents'=>new stdClass()],JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES);
    $digest=hash('sha256',$payload);
    [$status,$saved]=request_api($url,'PUT','default',$token,['schema'=>9,'expectedRevision'=>0,'payload'=>$payload,'digest'=>$digest]);
    check($status===200 && ($saved['revision']??0)===1 && ($saved['storage']??'')==='verified-json-file','versioned JSON object is atomically saved and verified; HTTP '.$status.' body='.json_encode($saved));
    [$status,$loaded]=request_api($url,'GET','default',$token);
    check($status===200 && ($loaded['revision']??0)===1 && ($loaded['payload']??'')===$payload && hash_equals($digest,(string)($loaded['digest']??'')),'server deserializes and returns exact object payload with verified digest');
    [$status,$conflict]=request_api($url,'PUT','default',$token,['schema'=>9,'expectedRevision'=>0,'payload'=>$payload,'digest'=>$digest]);
    check($status===409 && ($conflict['revision']??0)===1,'compare-and-swap rejects stale revision');
    [$status,$other]=request_api($url,'GET','other',$otherToken);
    check($status===200 && ($other['exists']??null)===false,'separate user identity cannot read another user state');
    [$status]=request_api($url,'GET','default',str_repeat('X',48));
    check($status===401,'invalid bearer token is rejected');
    [$status]=request_api($url,'GET','default',$token,null,'https://attacker.example');
    check($status===403,'cross-origin request is rejected');
    [$status]=request_api($url,'GET','default',$token,null,'https://127.0.0.1:'.parse_url($url,PHP_URL_PORT),'https',(string)parse_url($url,PHP_URL_PORT));
    check($status===403,'untrusted direct clients cannot spoof X-Forwarded-Proto to bypass the same-origin scheme check');
    stop_test_server($process);
    putenv('QT_TRUSTED_PROXY_CIDRS=127.0.0.1/32,invalid-cidr');
    [$process,$url]=start_test_server($root,$log);
    $port=(string)parse_url($url,PHP_URL_PORT);
    [$status]=request_api($url,'GET','default',$token,null,null,'https',$port);
    check($status===503,'the complete trusted proxy CIDR list is validated even after an earlier CIDR matches');
    stop_test_server($process);
    putenv('QT_TRUSTED_PROXY_CIDRS=127.0.0.1/32');
    [$process,$url]=start_test_server($root,$log);
    $port=(string)parse_url($url,PHP_URL_PORT);
    [$status,$proxied]=request_api($url,'GET','default',$token,null,'https://127.0.0.1:'.$port,'https',$port);
    check($status===200 && ($proxied['exists']??null)===true,'explicitly trusted reverse-proxy HTTPS scheme and external port are honored for same-origin sync');
    [$status,$multiHop]=request_api($url,'GET','default',$token,null,'https://127.0.0.1:443','http,https','8080,443');
    check($status===200 && ($multiHop['exists']??null)===true,
        'trusted proxy chains use the rightmost appended scheme and matching rightmost external port');
    [$status]=request_api($url,'GET','default',$token,null,'https://127.0.0.1','https','443','127.0.0.1:8443');
    check($status===403,'trusted proxy path rejects a Host authority port that differs from browser Origin even when forwarded port matches');
    stop_test_server($process);
    putenv('QT_TRUSTED_PROXY_CIDRS');
    putenv('QT_PUBLIC_ORIGINS');
    [$process,$url]=start_test_server($root,$log,true);
    $publicPort=(string)parse_url($url,PHP_URL_PORT);
    [$status,$renderAllowed]=request_api($url,'GET','default',$token,null,'https://127.0.0.1:'.$publicPort,'http','80');
    check($status===200 && ($renderAllowed['exists']??null)===true,
        'Render external URL allowlist validates the public HTTPS origin without trusting unverified proxy IPs');
    [$status]=request_api($url,'GET','default',$token,null,'https://attacker.example');
    check($status===403,'Render public-origin allowlist rejects unrelated browser origins');


    [$status]=request_api($url,'PUT','default',$token,['schema'=>9,'expectedRevision'=>1,'payload'=>$payload,'digest'=>str_repeat('0',64)]);
    check($status===400,'tampered payload digest is rejected');
    $statePath=$private.'/private/state-'.hash('sha256','default').'.json';
    $record=json_decode((string)file_get_contents($statePath),true);
    check(is_array($record) && ($record['format']??'')==='quanttrend-state' && hash_equals($digest,hash('sha256',$record['payload'])) && (fileperms($statePath)&0777)===0600,'canonical JSON envelope is readable, hash-valid and mode 0600');
    file_put_contents($statePath,'{"corrupt":true}');
    [$status,$corrupt]=request_api($url,'GET','default',$token);
    check($status===500 && ($corrupt['ok']??true)===false,'corrupt canonical JSON is rejected rather than silently replaced');

    $oversized=fopen($statePath,'wb');
    check($oversized!==false,'test opens state file for sparse oversized-record fixture');
    check(ftruncate($oversized,32*1024*1024+65537),'test creates sparse oversized state record');
    fclose($oversized);
    [$status,$tooLarge]=request_api($url,'GET','default',$token);
    check($status===500 && ($tooLarge['ok']??true)===false,'oversized persisted JSON is rejected before reading its contents');

    $lockPath=$private.'/private/state-'.hash('sha256','default').'.lock';
    $lockTarget=$private.'/outside-lock-target';
    file_put_contents($lockTarget,'must not be followed');
    unlink($lockPath);
    check(symlink($lockTarget,$lockPath),'test creates a hostile state-sync lock symlink');
    [$status,$locked]=request_api($url,'PUT','default',$token,['schema'=>9,'expectedRevision'=>1,'payload'=>$payload,'digest'=>$digest]);
    check($status===503 && ($locked['ok']??true)===false,'state-sync refuses a symlinked lock file');

    echo "PASS: JSON server sync integration suite complete\n";
} finally {
    stop_test_server($process);
    $iterator=new RecursiveIteratorIterator(new RecursiveDirectoryIterator($private,FilesystemIterator::SKIP_DOTS),RecursiveIteratorIterator::CHILD_FIRST);
    foreach($iterator as $item){$item->isDir()?rmdir($item->getPathname()):unlink($item->getPathname());}
    rmdir($private);
    putenv('QUANTTREND_SYNC_USERS');putenv('QUANTTREND_SYNC_DIR');
    if($previousPublicOrigins===false)putenv('QT_PUBLIC_ORIGINS');else putenv('QT_PUBLIC_ORIGINS='.$previousPublicOrigins);
    if($previousRenderExternalUrl===false)putenv('RENDER_EXTERNAL_URL');else putenv('RENDER_EXTERNAL_URL='.$previousRenderExternalUrl);
    putenv('QT_TRUSTED_PROXY_CIDRS');
}
