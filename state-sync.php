<?php
declare(strict_types=1);

/**
 * QuantTrend private JSON state synchronization API.
 *
 * Required server environment:
 *   QUANTTREND_SYNC_USERS='{"default":"<sha256-of-a-32+-byte-user-token>"}'
 *   QUANTTREND_SYNC_DIR='/absolute/private/path/outside/document-root'
 *
 * Each user has one canonical, versioned JSON envelope. Writes use an exclusive
 * per-user lock, compare-and-swap revision checks and atomic same-directory rename.
 */
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, private, max-age=0');
header('Pragma: no-cache');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: no-referrer');
header('Vary: Authorization, X-QuantTrend-User');

const QT_SYNC_MAX_BYTES = 32 * 1024 * 1024;

function qt_reply(int $status, array $body): never {
    http_response_code($status);
    echo json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}
function qt_storage_dir_is_unsafe(string $path, string $docRoot): bool {
    $temporaryRoots = array_filter([
        '/tmp', '/var/tmp', realpath(sys_get_temp_dir()) ?: sys_get_temp_dir()
    ]);
    foreach ($temporaryRoots as $root) {
        $root = rtrim($root, DIRECTORY_SEPARATOR);
        if ($path === $root) return true;
    }
    if ($path === DIRECTORY_SEPARATOR || in_array($path, ['/var','/home','/root'], true)) return true;
    if ($docRoot !== '') {
        $root = rtrim($docRoot, DIRECTORY_SEPARATOR);
        if ($path === $root || str_starts_with($path, $root.DIRECTORY_SEPARATOR)
            || str_starts_with($root, rtrim($path, DIRECTORY_SEPARATOR).DIRECTORY_SEPARATOR)) return true;
    }
    return false;
}
function qt_config(): array {
    $usersRaw = getenv('QUANTTREND_SYNC_USERS') ?: '';
    $dir = getenv('QUANTTREND_SYNC_DIR') ?: '';
    $users = json_decode($usersRaw, true);
    if (!is_array($users) || !$users || !is_string($dir) || $dir === '' || $dir[0] !== DIRECTORY_SEPARATOR) {
        qt_reply(503, ['ok'=>false,'error'=>'JSON-Server-Sync ist nicht konfiguriert. Benutzer-Token und privates Speicherverzeichnis fehlen.']);
    }
    foreach ($users as $name=>$hash) {
        if (!is_string($name) || !preg_match('/^[a-zA-Z0-9._-]{1,64}$/D', $name)
            || !is_string($hash) || !preg_match('/^[a-f0-9]{64}$/D', $hash)) {
            qt_reply(503, ['ok'=>false,'error'=>'Ungültige JSON-Server-Sync-Benutzerkonfiguration.']);
        }
    }
    $docRoot = realpath($_SERVER['DOCUMENT_ROOT'] ?? '') ?: '';
    if (is_link($dir)) qt_reply(503, ['ok'=>false,'error'=>'JSON-Speicherverzeichnis darf kein symbolischer Link sein.']);
    $resolved = realpath($dir);
    if ($resolved !== false && qt_storage_dir_is_unsafe($resolved, $docRoot)) {
        qt_reply(503, ['ok'=>false,'error'=>'JSON-Speicherverzeichnis liegt innerhalb des öffentlich erreichbaren DocumentRoot.']);
    }
    if (!is_dir($dir) && !@mkdir($dir, 0700, true) && !is_dir($dir)) qt_reply(503, ['ok'=>false,'error'=>'Privates JSON-Speicherverzeichnis kann nicht angelegt werden.']);
    if (!@chmod($dir, 0700)) qt_reply(503, ['ok'=>false,'error'=>'Private Berechtigungen für das JSON-Speicherverzeichnis können nicht gesetzt werden.']);
    $resolved = realpath($dir);
    $permissions = $resolved !== false ? @fileperms($resolved) : false;
    if ($resolved === false || qt_storage_dir_is_unsafe($resolved, $docRoot)
        || $permissions === false || ($permissions & 0777) !== 0700) {
        qt_reply(503, ['ok'=>false,'error'=>'JSON-Speicherverzeichnis ist nicht sicher außerhalb des DocumentRoot.']);
    }
    return [$users, $resolved];
}
function qt_user(array $users): string {
    $name = $_SERVER['HTTP_X_QUANTTREND_USER'] ?? '';
    $header = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
    if (!preg_match('/^Bearer ([A-Za-z0-9._~+\/-]{32,512})$/D', $header, $m)
        || !isset($users[$name]) || !hash_equals($users[$name], hash('sha256', $m[1]))) {
        qt_reply(401, ['ok'=>false,'error'=>'Nicht authentifiziert. Benutzername oder Sync-Token ungültig.']);
    }
    return $name;
}
function qt_sync_is_loopback_ip(string $ip): bool {
    $packed = @inet_pton($ip);
    if ($packed === false) return false;
    if (strlen($packed) === 4) return ord($packed[0]) === 127;
    return hash_equals(inet_pton('::1'), $packed);
}
function qt_sync_ip_in_cidr(string $ip, string $cidr): bool {
    $parts = explode('/', trim($cidr), 2);
    $address = @inet_pton($ip);
    $network = @inet_pton($parts[0] ?? '');
    if ($address === false || $network === false || strlen($address) !== strlen($network)
        || !isset($parts[1]) || !ctype_digit($parts[1])) return false;
    $bits = strlen($address) * 8;
    $prefix = (int)$parts[1];
    if ($prefix < 0 || $prefix > $bits) return false;
    $wholeBytes = intdiv($prefix, 8);
    $remainingBits = $prefix % 8;
    if (substr($address, 0, $wholeBytes) !== substr($network, 0, $wholeBytes)) return false;
    if ($remainingBits === 0) return true;
    $mask = (0xff << (8 - $remainingBits)) & 0xff;
    return (ord($address[$wholeBytes]) & $mask) === (ord($network[$wholeBytes]) & $mask);
}
function qt_sync_trusts_forwarded_headers(): bool {
    $forwarded = isset($_SERVER['HTTP_X_FORWARDED_PROTO']) || isset($_SERVER['HTTP_X_FORWARDED_PORT']);
    if (!$forwarded) return false;
    $remote = $_SERVER['REMOTE_ADDR'] ?? '';
    if (!is_string($remote) || filter_var($remote, FILTER_VALIDATE_IP) === false) return false;
    $configured = getenv('QT_TRUSTED_PROXY_CIDRS');
    if ($configured === false || trim($configured) === '') return false;
    $cidrs = preg_split('/[,;\\s]+/', trim($configured), -1, PREG_SPLIT_NO_EMPTY);
    if (!is_array($cidrs) || !$cidrs) {
        qt_reply(503, ['ok'=>false,'error'=>'Trusted-Proxy-Konfiguration ungültig.']);
    }
    $trusted = false;
    foreach ($cidrs as $cidr) {
        if (!is_string($cidr) || !str_contains($cidr, '/')) {
            qt_reply(503, ['ok'=>false,'error'=>'Trusted-Proxy-CIDR ungültig.']);
        }
        [$network, $prefix] = explode('/', $cidr, 2);
        $packed = @inet_pton($network);
        if ($packed === false || !ctype_digit($prefix) || (int)$prefix < 1 || (int)$prefix > strlen($packed) * 8) {
            qt_reply(503, ['ok'=>false,'error'=>'Trusted-Proxy-CIDR ungültig.']);
        }
        if (qt_sync_ip_in_cidr($remote, $cidr)) $trusted = true;
    }
    return $trusted;
}
function qt_request_scheme(): string {
    if (qt_sync_trusts_forwarded_headers()) {
        $values = explode(',', (string)($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? ''));
        $forwarded = trim((string)end($values));
        if (in_array(strtolower($forwarded), ['http','https'], true)) return strtolower($forwarded);
    }
    return (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http';
}
function qt_request_port(string $scheme): int {
    if (qt_sync_trusts_forwarded_headers()) {
        $protoValues = explode(',', (string)($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? ''));
        $forwarded = trim((string)end($protoValues));
        if (in_array(strtolower($forwarded), ['http','https'], true)) {
            $ports = explode(',', (string)($_SERVER['HTTP_X_FORWARDED_PORT'] ?? ''));
            $external = trim((string)end($ports));
            if (ctype_digit($external) && (int)$external >= 1 && (int)$external <= 65535) return (int)$external;
            return $scheme === 'https' ? 443 : 80;
        }
    }
    $host = parse_url('http://'.(string)($_SERVER['HTTP_HOST'] ?? ''), PHP_URL_PORT);
    return is_int($host) ? $host : (int)($_SERVER['SERVER_PORT'] ?? ($scheme === 'https' ? 443 : 80));
}
/**
 * Explicit public origins avoid trusting proxy headers when TLS terminates
 * before the PHP container. Render's documented external URL is auto-allowed.
 */
function qt_public_origins(): array {
    $values = [];
    $configured = getenv('QT_PUBLIC_ORIGINS');
    if ($configured !== false && trim($configured) !== '') {
        $parts = preg_split('/[,;\\s]+/', trim($configured), -1, PREG_SPLIT_NO_EMPTY);
        if (!is_array($parts) || !$parts) qt_reply(503, ['ok'=>false,'error'=>'Öffentliche Origin-Allowlist ungültig.']);
        $values = array_merge($values, $parts);
    }
    $renderUrl = getenv('RENDER_EXTERNAL_URL');
    if ($renderUrl !== false && trim($renderUrl) !== '') $values[] = trim($renderUrl);
    $origins = [];
    foreach ($values as $value) {
        $parts = parse_url(trim((string)$value));
        $scheme = strtolower((string)($parts['scheme'] ?? ''));
        $host = strtolower((string)($parts['host'] ?? ''));
        $port = isset($parts['port']) ? (int)$parts['port'] : ($scheme === 'https' ? 443 : 80);
        if (!is_array($parts) || !in_array($scheme, ['http','https'], true) || $host === ''
            || $port < 1 || $port > 65535
            || isset($parts['user']) || isset($parts['pass'])
            || isset($parts['path']) || isset($parts['query']) || isset($parts['fragment'])) {
            qt_reply(503, ['ok'=>false,'error'=>'Öffentliche Origin-Allowlist enthält einen ungültigen Origin.']);
        }
        $origins[] = ['scheme'=>$scheme,'host'=>$host,'port'=>$port];
    }
    return $origins;
}
function qt_origin_guard(): void {
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    if ($origin === '') return;
    $parts = parse_url($origin);
    $originScheme = strtolower((string)($parts['scheme'] ?? ''));
    $originHost = strtolower((string)($parts['host'] ?? ''));
    $originPort = is_array($parts) ? (int)($parts['port'] ?? ($originScheme === 'https' ? 443 : 80)) : 0;
    $hostHeader = (string)($_SERVER['HTTP_HOST'] ?? '');
    $hostParts = parse_url('https://'.$hostHeader);
    $requestHost = strtolower((string)($hostParts['host'] ?? ''));
    $hostPort = is_array($hostParts) ? (int)($hostParts['port'] ?? ($originScheme === 'https' ? 443 : 80)) : 0;
    $publicOrigins = qt_public_origins();
    if ($publicOrigins) {
        $allowed = false;
        foreach ($publicOrigins as $expected) {
            if ($expected['scheme'] === $originScheme && $expected['host'] === $originHost && $expected['port'] === $originPort) {
                $allowed = true;
                break;
            }
        }
        if (!$allowed || $requestHost !== $originHost || $hostPort !== $originPort
            || isset($parts['user']) || isset($parts['pass'])
            || isset($parts['path']) || isset($parts['query']) || isset($parts['fragment'])
            || !is_array($hostParts) || isset($hostParts['user']) || isset($hostParts['pass'])
            || isset($hostParts['path']) || isset($hostParts['query']) || isset($hostParts['fragment'])) {
            qt_reply(403, ['ok'=>false,'error'=>'Origin ist nicht in der expliziten öffentlichen Allowlist enthalten.']);
        }
        return;
    }
    $scheme = qt_request_scheme();
    if (!is_array($parts) || !in_array($originScheme, ['http','https'], true)
        || $originScheme !== $scheme || $originHost === '' || $originHost !== $requestHost
        || $originPort !== qt_request_port($scheme) || $hostPort !== $originPort
        || !is_array($hostParts) || isset($hostParts['user']) || isset($hostParts['pass'])
        || isset($hostParts['path']) || isset($hostParts['query']) || isset($hostParts['fragment'])
        || isset($parts['user']) || isset($parts['pass'])
        || isset($parts['path']) || isset($parts['query']) || isset($parts['fragment'])) {
        qt_reply(403, ['ok'=>false,'error'=>'Cross-Origin-Sync ist nicht erlaubt.']);
    }
}
function qt_valid_state_payload(string $payload): bool {
    $state = json_decode($payload, true);
    return is_array($state)
        && ($state['version'] ?? null) === 9
        && isset($state['asset'],$state['sets'],$state['results'],$state['journal'],$state['factors'],$state['events'])
        && is_array($state['sets']) && is_array($state['results'])
        && is_array($state['journal']) && is_array($state['factors'])
        && is_array($state['events']);
}
function qt_read_record(string $path): ?array {
    if (!is_file($path) || is_link($path)) return null;
    $size = @filesize($path);
    if ($size === false || $size > QT_SYNC_MAX_BYTES + 65536) {
        throw new RuntimeException('JSON-State überschreitet die zulässige Speichergröße.');
    }
    $raw = @file_get_contents($path, false, null, 0, QT_SYNC_MAX_BYTES + 65537);
    if (!is_string($raw) || strlen($raw) > QT_SYNC_MAX_BYTES + 65536) {
        throw new RuntimeException('JSON-State kann nicht sicher begrenzt gelesen werden.');
    }
    $record = json_decode($raw, true);
    if (!is_array($record)
        || ($record['format'] ?? null) !== 'quanttrend-state'
        || ($record['schema'] ?? null) !== 9
        || !is_int($record['revision'] ?? null) || $record['revision'] < 1
        || !is_string($record['payload'] ?? null)
        || !is_string($record['digest'] ?? null)
        || !preg_match('/^[a-f0-9]{64}$/D', $record['digest'])
        || !hash_equals($record['digest'], hash('sha256', $record['payload']))
        || !qt_valid_state_payload($record['payload'])) {
        throw new RuntimeException('JSON-State ist beschädigt oder entspricht nicht dem QuantTrend-Schema 9.');
    }
    return $record;
}
function qt_atomic_json(string $path, array $record): bool {
    try { $json = json_encode($record, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR); }
    catch (Throwable $e) { return false; }
    $tmp = $path.'.tmp.'.bin2hex(random_bytes(8));
    $handle = @fopen($tmp, 'xb');
    if ($handle === false) return false;
    @chmod($tmp, 0600);
    $offset = 0; $length = strlen($json); $ok = true;
    while ($offset < $length) {
        $written = fwrite($handle, substr($json, $offset));
        if ($written === false || $written === 0) { $ok = false; break; }
        $offset += $written;
    }
    if (!fflush($handle)) $ok = false;
    if (function_exists('fsync') && !@fsync($handle)) $ok = false;
    fclose($handle);
    if (!$ok || !@rename($tmp, $path)) { @unlink($tmp); return false; }
    @chmod($path, 0600);
    try {
        $verified = qt_read_record($path);
        return is_array($verified)
            && $verified['revision'] === $record['revision']
            && hash_equals($record['digest'], $verified['digest']);
    } catch (Throwable $e) { return false; }
}

[$users, $dir] = qt_config();
qt_origin_guard();
$user = qt_user($users);
$isLocal = qt_sync_is_loopback_ip((string)($_SERVER['REMOTE_ADDR'] ?? ''));
if (qt_request_scheme() !== 'https' && !$isLocal) {
    qt_reply(400, ['ok'=>false,'error'=>'JSON-Server-Sync erfordert HTTPS.']);
}
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
if (!in_array($method, ['GET','PUT'], true)) {
    header('Allow: GET, PUT');
    qt_reply(405, ['ok'=>false,'error'=>'Nur GET und PUT sind erlaubt.']);
}
$maxBytes = QT_SYNC_MAX_BYTES;
$userKey = hash('sha256', $user);
$jsonPath = $dir.'/state-'.$userKey.'.json';
$lockPath = $dir.'/state-'.$userKey.'.lock';

if ($method === 'GET') {
    try {
        $record = qt_read_record($jsonPath);
        if (!$record) qt_reply(200, ['ok'=>true,'exists'=>false,'revision'=>0,'schema'=>null,'payload'=>null,'digest'=>null]);
        qt_reply(200, ['ok'=>true,'exists'=>true,'revision'=>$record['revision'],'schema'=>$record['schema'],'payload'=>$record['payload'],'digest'=>$record['digest'],'updatedAt'=>$record['updatedAt']]);
    } catch (Throwable $e) {
        qt_reply(500, ['ok'=>false,'error'=>'JSON-State ist ungültig oder konnte nicht gelesen werden.']);
    }
}

$input = fopen('php://input', 'rb');
if ($input === false) qt_reply(400, ['ok'=>false,'error'=>'Sync-Anfrage kann nicht gelesen werden.']);
$raw = stream_get_contents($input, $maxBytes + 65537);
fclose($input);
if (!is_string($raw) || strlen($raw) > $maxBytes + 65536) qt_reply(413, ['ok'=>false,'error'=>'Sync-Anfrage überschreitet 32 MiB.']);
$request = json_decode($raw, true);
if (!is_array($request) || !isset($request['schema'],$request['expectedRevision'],$request['payload'],$request['digest'])
    || !is_int($request['schema']) || $request['schema'] !== 9
    || !is_int($request['expectedRevision']) || $request['expectedRevision'] < 0
    || !is_string($request['payload']) || strlen($request['payload']) > $maxBytes
    || !is_string($request['digest']) || !preg_match('/^[a-f0-9]{64}$/D',$request['digest'])
    || !hash_equals($request['digest'], hash('sha256',$request['payload']))
    || !qt_valid_state_payload($request['payload'])) {
    qt_reply(400, ['ok'=>false,'error'=>'Ungültiges Sync-Payload, Schema oder SHA-256-Fingerabdruck.']);
}

if (is_link($lockPath)) qt_reply(503, ['ok'=>false,'error'=>'JSON-State-Sperrdatei darf kein symbolischer Link sein.']);
$lock = @fopen($lockPath, 'c');
if ($lock === false) qt_reply(503, ['ok'=>false,'error'=>'JSON-State-Sperrdatei kann nicht geöffnet werden.']);
if (is_link($lockPath)) { fclose($lock); qt_reply(503, ['ok'=>false,'error'=>'JSON-State-Sperrdatei ist ungültig.']); }
@chmod($lockPath, 0600);
clearstatcache(true, $lockPath);
$lockPermissions = @fileperms($lockPath);
if ($lockPermissions === false || ($lockPermissions & 0777) !== 0600) {
    fclose($lock);
    qt_reply(503, ['ok'=>false,'error'=>'JSON-State-Sperrdatei hat keine privaten Dateirechte.']);
}
if (!flock($lock, LOCK_EX)) { fclose($lock); qt_reply(503, ['ok'=>false,'error'=>'JSON-State konnte nicht exklusiv gesperrt werden.']); }
try {
    $current = qt_read_record($jsonPath);
    $currentRevision = $current['revision'] ?? 0;
    if ($currentRevision !== $request['expectedRevision']) {
        flock($lock, LOCK_UN); fclose($lock);
        qt_reply(409, ['ok'=>false,'error'=>'Serverrevision hat sich geändert. Erst Serverstand laden und Konflikt prüfen.','revision'=>$currentRevision]);
    }
    $now = gmdate('c');
    $nextRevision = $currentRevision + 1;
    $record = [
        'format'=>'quanttrend-state',
        'schema'=>9,
        'revision'=>$nextRevision,
        'updatedAt'=>$now,
        'digest'=>$request['digest'],
        'payload'=>$request['payload']
    ];
    if (!qt_atomic_json($jsonPath, $record)) throw new RuntimeException('JSON-State konnte nicht atomar geschrieben und verifiziert werden.');
    flock($lock, LOCK_UN); fclose($lock);
    qt_reply(200, ['ok'=>true,'revision'=>$nextRevision,'digest'=>$request['digest'],'updatedAt'=>$now,'storage'=>'verified-json-file']);
} catch (Throwable $e) {
    flock($lock, LOCK_UN); fclose($lock);
    qt_reply(503, ['ok'=>false,'error'=>'JSON-State konnte nicht sicher gespeichert werden.']);
}
