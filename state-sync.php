<?php
declare(strict_types=1);

/**
 * QuantTrend private state synchronization API.
 *
 * Required server environment:
 *   QUANTTREND_SYNC_USERS='{"default":"<sha256-of-a-32+-byte-user-token>"}'
 *   QUANTTREND_SYNC_DIR='/absolute/private/path/outside/document-root'
 *
 * The SQLite database is canonical. A verified, atomically replaced JSON recovery
 * copy is written after each successful database commit.
 */
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, private, max-age=0');
header('Pragma: no-cache');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: no-referrer');
header('Vary: Authorization, X-QuantTrend-User');

function qt_reply(int $status, array $body): never {
    http_response_code($status);
    echo json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}
function qt_config(): array {
    $usersRaw = getenv('QUANTTREND_SYNC_USERS') ?: '';
    $dir = getenv('QUANTTREND_SYNC_DIR') ?: '';
    $users = json_decode($usersRaw, true);
    if (!is_array($users) || !$users || !is_string($dir) || $dir === '' || $dir[0] !== DIRECTORY_SEPARATOR) {
        qt_reply(503, ['ok'=>false,'error'=>'Server-Sync ist nicht konfiguriert. Benutzer-Token und privates Speicherverzeichnis fehlen.']);
    }
    foreach ($users as $name=>$hash) {
        if (!is_string($name) || !preg_match('/^[a-zA-Z0-9._-]{1,64}$/D', $name)
            || !is_string($hash) || !preg_match('/^[a-f0-9]{64}$/D', $hash)) {
            qt_reply(503, ['ok'=>false,'error'=>'Ungültige Server-Sync-Benutzerkonfiguration.']);
        }
    }
    if (!extension_loaded('pdo_sqlite')) qt_reply(503, ['ok'=>false,'error'=>'PHP-Erweiterung pdo_sqlite fehlt.']);
    $docRoot = realpath($_SERVER['DOCUMENT_ROOT'] ?? '') ?: '';
    $resolved = realpath($dir);
    if ($resolved !== false && $docRoot !== '' && ($resolved === $docRoot || str_starts_with($resolved, rtrim($docRoot, DIRECTORY_SEPARATOR).DIRECTORY_SEPARATOR))) {
        qt_reply(503, ['ok'=>false,'error'=>'Sync-Speicherverzeichnis liegt innerhalb des öffentlich erreichbaren DocumentRoot.']);
    }
    if (!is_dir($dir) && !@mkdir($dir, 0700, true) && !is_dir($dir)) qt_reply(503, ['ok'=>false,'error'=>'Privates Sync-Speicherverzeichnis kann nicht angelegt werden.']);
    @chmod($dir, 0700);
    $resolved = realpath($dir);
    if ($resolved === false || ($docRoot !== '' && ($resolved === $docRoot || str_starts_with($resolved, rtrim($docRoot, DIRECTORY_SEPARATOR).DIRECTORY_SEPARATOR)))) {
        qt_reply(503, ['ok'=>false,'error'=>'Sync-Speicherverzeichnis ist nicht sicher außerhalb des DocumentRoot.']);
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
function qt_origin_guard(): void {
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    if ($origin === '') return;
    $scheme = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http';
    $host = strtolower($_SERVER['HTTP_HOST'] ?? '');
    $parts = parse_url($origin);
    if (!$parts || strtolower(($parts['scheme'] ?? '').'://'.($parts['host'] ?? '').(isset($parts['port'])?':'.$parts['port']:'')) !== strtolower($scheme.'://'.$host)) {
        qt_reply(403, ['ok'=>false,'error'=>'Cross-Origin-Sync ist nicht erlaubt.']);
    }
}
function qt_atomic_json(string $path, array $record): bool {
    $json = json_encode($record, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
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
    $readback = @file_get_contents($path);
    $decoded = is_string($readback) ? json_decode($readback, true) : null;
    return is_array($decoded) && isset($decoded['payload'],$decoded['digest'])
        && hash_equals($record['digest'], hash('sha256', (string)$decoded['payload']));
}

[$users, $dir] = qt_config();
qt_origin_guard();
$user = qt_user($users);
$host = strtolower($_SERVER['HTTP_HOST'] ?? '');
$isLocal = in_array(parse_url('http://'.$host, PHP_URL_HOST), ['localhost','127.0.0.1','::1'], true);
if (empty($_SERVER['HTTPS']) || $_SERVER['HTTPS'] === 'off') {
    if (!$isLocal) qt_reply(400, ['ok'=>false,'error'=>'Server-Sync erfordert HTTPS.']);
}
$token = $_SERVER['HTTP_AUTHORIZATION'];
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
if (!in_array($method, ['GET','PUT'], true)) {
    header('Allow: GET, PUT');
    qt_reply(405, ['ok'=>false,'error'=>'Nur GET und PUT sind erlaubt.']);
}
$maxBytes = 32 * 1024 * 1024;
$dbPath = $dir.'/quanttrend.sqlite';
try {
    $pdo = new PDO('sqlite:'.$dbPath, null, null, [PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
    @chmod($dbPath, 0600);
    $pdo->exec('PRAGMA journal_mode=WAL');
    $pdo->exec('PRAGMA synchronous=FULL');
    $pdo->exec('PRAGMA busy_timeout=5000');
    $pdo->exec('CREATE TABLE IF NOT EXISTS quanttrend_state (user_id TEXT PRIMARY KEY, schema_version INTEGER NOT NULL, revision INTEGER NOT NULL, payload TEXT NOT NULL, digest TEXT NOT NULL, updated_at TEXT NOT NULL)');
} catch (Throwable $e) {
    qt_reply(503, ['ok'=>false,'error'=>'SQLite-Speicher ist nicht verfügbar.']);
}
$userKey = hash('sha256', $user);
$jsonPath = $dir.'/state-'.$userKey.'.json';
if ($method === 'GET') {
    try {
        $stmt = $pdo->prepare('SELECT schema_version,revision,payload,digest,updated_at FROM quanttrend_state WHERE user_id=?');
        $stmt->execute([$user]); $row = $stmt->fetch();
        if (!$row && is_file($jsonPath)) {
            $backup = json_decode((string)file_get_contents($jsonPath), true);
            if (is_array($backup) && isset($backup['schema'],$backup['revision'],$backup['payload'],$backup['digest'])
                && is_string($backup['payload']) && hash_equals((string)$backup['digest'], hash('sha256',$backup['payload']))
                && is_array(json_decode($backup['payload'], true))) {
                $pdo->beginTransaction();
                $insert = $pdo->prepare('INSERT OR IGNORE INTO quanttrend_state(user_id,schema_version,revision,payload,digest,updated_at) VALUES(?,?,?,?,?,?)');
                $insert->execute([$user,(int)$backup['schema'],(int)$backup['revision'],$backup['payload'],$backup['digest'],(string)($backup['updatedAt']??gmdate('c'))]);
                $pdo->commit();
                $stmt->execute([$user]); $row = $stmt->fetch();
            }
        }
        if (!$row) qt_reply(200, ['ok'=>true,'exists'=>false,'revision'=>0,'schema'=>null,'payload'=>null,'digest'=>null]);
        if (!hash_equals((string)$row['digest'], hash('sha256',(string)$row['payload']))) qt_reply(500, ['ok'=>false,'error'=>'Server-State-Prüfsumme ungültig; Daten werden nicht ausgeliefert.']);
        qt_reply(200, ['ok'=>true,'exists'=>true,'revision'=>(int)$row['revision'],'schema'=>(int)$row['schema_version'],'payload'=>$row['payload'],'digest'=>$row['digest'],'updatedAt'=>$row['updated_at']]);
    } catch (Throwable $e) {
        qt_reply(503, ['ok'=>false,'error'=>'Server-State konnte nicht gelesen werden.']);
    }
}
$raw = file_get_contents('php://input');
if (!is_string($raw) || strlen($raw) > $maxBytes + 65536) qt_reply(413, ['ok'=>false,'error'=>'Sync-Anfrage überschreitet 32 MiB.']);
$request = json_decode($raw, true);
if (!is_array($request) || !isset($request['schema'],$request['expectedRevision'],$request['payload'],$request['digest'])
    || !is_int($request['schema']) || $request['schema'] !== 9
    || !is_int($request['expectedRevision']) || $request['expectedRevision'] < 0
    || !is_string($request['payload']) || strlen($request['payload']) > $maxBytes
    || !is_string($request['digest']) || !preg_match('/^[a-f0-9]{64}$/D',$request['digest'])
    || !hash_equals($request['digest'], hash('sha256',$request['payload']))) {
    qt_reply(400, ['ok'=>false,'error'=>'Ungültiges Sync-Payload, Schema oder SHA-256-Fingerabdruck.']);
}
$state = json_decode($request['payload'], true);
if (!is_array($state) || ($state['version'] ?? null) !== 9 || !isset($state['asset'],$state['sets'],$state['results'],$state['journal'],$state['factors'],$state['events'])
    || !is_array($state['sets']) || !is_array($state['results']) || !is_array($state['journal']) || !is_array($state['factors']) || !is_array($state['events'])) {
    qt_reply(400, ['ok'=>false,'error'=>'State-Payload entspricht nicht dem QuantTrend-Schema 9.']);
}
$now = gmdate('c');
try {
    $pdo->exec('BEGIN IMMEDIATE');
    $stmt = $pdo->prepare('SELECT revision FROM quanttrend_state WHERE user_id=?');
    $stmt->execute([$user]); $current = $stmt->fetchColumn();
    $currentRevision = $current === false ? 0 : (int)$current;
    if ($currentRevision !== $request['expectedRevision']) {
        $pdo->exec('ROLLBACK');
        qt_reply(409, ['ok'=>false,'error'=>'Serverrevision hat sich geändert. Erst Serverstand laden und Konflikt prüfen.','revision'=>$currentRevision]);
    }
    $nextRevision = $currentRevision + 1;
    $upsert = $pdo->prepare('INSERT INTO quanttrend_state(user_id,schema_version,revision,payload,digest,updated_at) VALUES(?,?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET schema_version=excluded.schema_version,revision=excluded.revision,payload=excluded.payload,digest=excluded.digest,updated_at=excluded.updated_at');
    $upsert->execute([$user,9,$nextRevision,$request['payload'],$request['digest'],$now]);
    $pdo->exec('COMMIT');
} catch (Throwable $e) {
    try { $pdo->exec('ROLLBACK'); } catch (Throwable $ignored) {}
    qt_reply(503, ['ok'=>false,'error'=>'Server-State konnte nicht transaktional gespeichert werden.']);
}
$backup = ['schema'=>9,'revision'=>$nextRevision,'payload'=>$request['payload'],'digest'=>$request['digest'],'updatedAt'=>$now];
$backupOk = qt_atomic_json($jsonPath, $backup);
qt_reply(200, ['ok'=>true,'revision'=>$nextRevision,'digest'=>$request['digest'],'updatedAt'=>$now,'database'=>'committed','jsonBackup'=>$backupOk?'verified':'degraded']);
