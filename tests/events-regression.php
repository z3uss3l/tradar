<?php
declare(strict_types=1);

define('QT_EVENTS_LIBRARY_ONLY', true);
require_once __DIR__ . '/../events.php';

function qtAssert(bool $condition, string $message): void {
    if (!$condition) {
        fwrite(STDERR, "FAIL: {$message}\n");
        exit(1);
    }
    echo "PASS: {$message}\n";
}

function qtExpectException(callable $fn, string $message): void {
    try {
        $fn();
    } catch (QTEventError) {
        echo "PASS: {$message}\n";
        return;
    }
    fwrite(STDERR, "FAIL: {$message} (no QTEventError)\n");
    exit(1);
}

$catalog = new QTEventCatalog(__DIR__ . '/../event_catalog.json');
$engine = new QTEventEngine($catalog);
$now = gmdate('c');

$negated = $engine->analyze([
    'asset' => 'TSLA',
    'items' => [[
        'title' => 'Tesla CEO resigns not',
        'date' => $now,
        'url' => 'https://www.sec.gov/example'
    ]]
]);
$departure = array_values(array_filter(
    $negated['analyses'][0]['evidence'],
    static fn(array $e): bool => ($e['id'] ?? '') === 'ceo_departure'
));
qtAssert(count($departure) === 1 && $departure[0]['negated'] === true && $departure[0]['score'] === 0.0,
    'Regex-derived CEO departure evidence respects nearby negation');

$valid = $engine->analyze([
    'asset' => 'TSLA',
    'items' => [[
        'title' => 'Tesla CEO resigns',
        'date' => $now,
        'url' => 'https://www.sec.gov/example'
    ]]
]);
qtAssert(($valid['ok'] ?? false) === true && count($valid['analyses']) === 1,
    'Valid event headline remains classifiable');

$tooLong = str_repeat('A', 601);
qtExpectException(static function () use ($engine, $now, $tooLong): void {
    $engine->analyze([
        'asset' => 'TSLA',
        'items' => [['title' => $tooLong, 'date' => $now]]
    ]);
}, 'Analyze rejects headlines above 600 Unicode characters without truncation');

$unicode = str_repeat('Ä', 601);
qtExpectException(static function () use ($engine, $now, $unicode): void {
    $engine->analyze([
        'asset' => 'TSLA',
        'items' => [['title' => $unicode, 'date' => $now]]
    ]);
}, 'Headline limit counts Unicode characters rather than UTF-8 bytes');


$published = '2025-01-01T10:00:00Z';
$firstSeen = '2025-01-01T10:05:00Z';
$entryAt = '2025-01-02T23:59:59Z';
$exitAt = '2025-01-03T23:59:59Z';
$eventCase = [
    'title'=>'Tesla CEO resigns','asset'=>'TSLA','url'=>'https://www.sec.gov/example',
    'published_at'=>$published,'first_seen_at'=>$firstSeen,
    'execution_model'=>'first_eligible_next_session_open',
    'entry_at'=>$entryAt,'exit_at'=>$exitAt,'entry_open'=>100.0,'exit_close'=>110.0,
    'horizon_bars'=>1
];
$study = $engine->study(['cases'=>[$eventCase],'cost_bps'=>5,'basis_verified'=>true]);
qtAssert(($study['cases_used']??0)===1 && ($study['rejected']['invalid']??-1)===0,
    'Event study accepts an explicitly named next-session open and closing exit price');
$studyKey = array_key_first($study['results']);
qtAssert(($study['results'][$studyKey]['untouched_test']['holm_p_block_reference']??null)===1.0 &&
    ($study['results'][$studyKey]['retrospective_block_pass']??true)===false,
    'Event-study Holm correction retains insufficient combinations with conservative p=1');

$bootstrapCases = [];
$baseTimestamp = strtotime('2025-01-01T10:00:00Z');
for ($i=0; $i<80; $i++) {
    $publishedAt = gmdate('c', $baseTimestamp + $i*86400);
    $bootstrapCases[] = array_merge($eventCase, [
        'published_at'=>$publishedAt,
        'first_seen_at'=>gmdate('c', $baseTimestamp + $i*86400 + 300),
        'entry_at'=>gmdate('c', $baseTimestamp + ($i+1)*86400),
        'exit_at'=>gmdate('c', $baseTimestamp + ($i+2)*86400),
        'exit_close'=>($i%2===0)?101.0:99.0
    ]);
}
$bootstrapStudy = $engine->study(['cases'=>$bootstrapCases,'cost_bps'=>5,'basis_verified'=>true]);
$bootstrapKey = array_key_first($bootstrapStudy['results']);
$bootstrap = $bootstrapStudy['results'][$bootstrapKey]['untouched_test']['block_bootstrap'] ?? [];
$expectedP = min(1.0, (($bootstrap['null_exceedances']??0)+1)/(($bootstrap['draws']??0)+1));
qtAssert(($bootstrap['n']??0)>=20 && ($bootstrap['draws']??0)===500 &&
    ($bootstrap['p_two_sided_method']??'')==='centered-two-sided-add-one' &&
    abs(($bootstrap['p_two_sided']??-1)-$expectedP)<1e-12,
    'Event moving-block bootstrap counts both tails around the centered null exactly once with add-one correction');

$neutralHeadline = 'Fed raises rates and Fed cuts rates';
$neutralClassification = $engine->classify([
    'title'=>$neutralHeadline,'date'=>$published,'first_seen_at'=>$firstSeen,'url'=>'https://www.federalreserve.gov/example'
], 'SPY', strtotime($firstSeen));
qtAssert(($neutralClassification['decision']??'')==='relevant' && ($neutralClassification['score']??null)===0.0,
    'Opposing macro evidence is retained as direction-neutral text classification');
$neutralStudy = $engine->study([
    'cases'=>[array_merge($eventCase,['title'=>$neutralHeadline,'asset'=>'SPY'])],
    'cost_bps'=>5,'basis_verified'=>true
]);
qtAssert(($neutralStudy['cases_used']??-1)===0 && ($neutralStudy['rejected']['no_event']??0)===1,
    'Event study rejects direction-neutral evidence instead of assuming a bullish sign');

$benchmarkCases = [];
foreach ([['2025-01-01','2025-01-02','2025-01-03'],['2025-01-10','2025-01-13','2025-01-14']] as [$published,$entry,$exit]) {
    $benchmarkCases[] = array_merge($eventCase, [
        'published_at'=>$published.'T10:00:00Z',
        'first_seen_at'=>$published.'T10:05:00Z',
        'entry_at'=>$entry.'T23:59:59Z',
        'exit_at'=>$exit.'T23:59:59Z',
        'benchmark_return'=>0.02
    ]);
}
$unverifiedBenchmark = $engine->study([
    'cases'=>$benchmarkCases,'cost_bps'=>5,'basis_verified'=>true,'benchmark_basis_verified'=>false
]);
$verifiedBenchmark = $engine->study([
    'cases'=>$benchmarkCases,'cost_bps'=>5,'basis_verified'=>true,'benchmark_basis_verified'=>true
]);
$benchmarkKey = array_key_first($unverifiedBenchmark['results']);
$unverifiedBenchmarkCases = ($unverifiedBenchmark['results'][$benchmarkKey]['training']['benchmark_cases']??0)+
    ($unverifiedBenchmark['results'][$benchmarkKey]['untouched_test']['benchmark_cases']??0);
$verifiedBenchmarkCases = ($verifiedBenchmark['results'][$benchmarkKey]['training']['benchmark_cases']??0)+
    ($verifiedBenchmark['results'][$benchmarkKey]['untouched_test']['benchmark_cases']??0);
qtAssert($unverifiedBenchmarkCases===0 && $verifiedBenchmarkCases===2 &&
    ($unverifiedBenchmark['benchmark_basis_verified']??true)===false,
    'Unverified benchmark adjustment basis suppresses all benchmark excess measurements');

$legacyCase = $eventCase;
unset($legacyCase['entry_open'],$legacyCase['execution_model']);
$legacyCase['entry_close']=100.0;
$legacyStudy = $engine->study(['cases'=>[$legacyCase],'cost_bps'=>5,'basis_verified'=>true]);
qtAssert(($legacyStudy['cases_used']??-1)===0 && ($legacyStudy['rejected']['invalid']??0)===1,
    'Event study rejects ambiguous legacy entry_close fields and missing execution model');
$analogCase = $eventCase + ['catalog_sha256'=>$catalog->sha256];
$analogs = $engine->analogs([
    'asset'=>'TSLA','horizon_bars'=>1,'k'=>12,'cost_bps'=>5,'basis_verified'=>true,
    'query'=>['title'=>'Tesla CEO resigns','date'=>'2025-01-10T12:00:00Z','url'=>'https://www.sec.gov/example'],
    'cases'=>[$analogCase]
]);
qtAssert(($analogs['eligible']??0)===1 && ($analogs['rejected']['invalid']??-1)===0,
    'Event analogs accept the same explicit next-session-open price contract');
$legacyAnalog = $analogCase;
unset($legacyAnalog['entry_open'],$legacyAnalog['execution_model']);
$legacyAnalog['entry_close']=100.0;
$legacyAnalogs = $engine->analogs([
    'asset'=>'TSLA','horizon_bars'=>1,'k'=>12,'cost_bps'=>5,'basis_verified'=>true,
    'query'=>['title'=>'Tesla CEO resigns','date'=>'2025-01-10T12:00:00Z','url'=>'https://www.sec.gov/example'],
    'cases'=>[$legacyAnalog]
]);
qtAssert(($legacyAnalogs['eligible']??-1)===0 && ($legacyAnalogs['rejected']['invalid']??0)===1,
    'Event analogs reject ambiguous legacy entry_close fields and missing execution model');

$invalidCalendarDate = $engine->analyze([
    'asset' => 'SPY',
    'items' => [[
        'title' => 'Federal Reserve raises interest rates',
        'date' => '2026-02-31T12:00:00Z'
    ]]
]);
qtAssert(($invalidCalendarDate['analyses'][0]['decision'] ?? '') === 'abstain'
    && str_contains((string)($invalidCalendarDate['analyses'][0]['reason'] ?? ''), 'Kein verifizierbares Veröffentlichungsdatum'),
    'Invalid calendar dates are rejected rather than normalized into another day');

$invalidRfcDate = $engine->analyze([
    'asset' => 'SPY',
    'items' => [[
        'title' => 'Federal Reserve raises interest rates',
        'date' => 'Tue, 31 Feb 2026 12:00:00 GMT'
    ]]
]);
qtAssert(($invalidRfcDate['analyses'][0]['decision'] ?? '') === 'abstain'
    && str_contains((string)($invalidRfcDate['analyses'][0]['reason'] ?? ''), 'Kein verifizierbares Veröffentlichungsdatum'),
    'Invalid RFC calendar dates are rejected');


$rateBase = realpath(sys_get_temp_dir());
qtAssert($rateBase !== false, 'Temporary directory is available for Event API rate-limit tests');
$rateIp = '192.0.2.10';
$rateNow = 2000000000;
$rateDir = $rateBase . '/qt-events-rate-test-' . bin2hex(random_bytes(8));
$admitted = true;
for ($i = 0; $i < 30; $i++) {
    if (qtEventsConsumeRateLimit($rateIp, 30, $rateDir, $rateNow) !== 0) $admitted = false;
}
qtAssert($admitted, 'Event API admits requests below the per-IP minute limit');
$retryAfter = qtEventsConsumeRateLimit($rateIp, 30, $rateDir, $rateNow);
qtAssert($retryAfter === 60, 'Event API rejects the first request above the per-IP minute limit with a 60-second retry');
$rateError = new QTEventError('rate limited', 429, $retryAfter);
qtAssert($rateError->status === 429 && $rateError->retryAfter === 60,
    'Rate-limit exception carries HTTP 429 and Retry-After metadata');
qtAssert(qtEventsConsumeRateLimit($rateIp, 30, $rateDir, $rateNow + 60) === 0,
    'Event API resets the fixed window after 60 seconds');
$ratePath = $rateDir . '/requests.json';
$rateState = json_decode((string)file_get_contents($ratePath), true);
qtAssert(($rateState[hash('sha256', $rateIp)]['count'] ?? null) === 1,
    'Event API persists the reset-window request count');

$badRateDir = $rateBase . '/qt-events-rate-corrupt-' . bin2hex(random_bytes(8));
mkdir($badRateDir, 0700);
$badRatePath = $badRateDir . '/requests.json';
file_put_contents($badRatePath, json_encode([hash('sha256', $rateIp) => ['window' => 'invalid', 'count' => 1]], JSON_THROW_ON_ERROR));
chmod($badRatePath, 0600);
$corruptRejected = false;
try {
    qtEventsConsumeRateLimit($rateIp, 30, $badRateDir, $rateNow);
} catch (QTEventError $e) {
    $corruptRejected = $e->status === 503;
}
qtAssert($corruptRejected, 'Corrupt Event API rate-limit state fails closed with HTTP 503');

$invalidIpRejected = false;
try {
    qtEventsConsumeRateLimit('untrusted-forwarded-for', 30, $rateDir, $rateNow);
} catch (QTEventError $e) {
    $invalidIpRejected = $e->status === 503;
}
qtAssert($invalidIpRejected, 'Event API rate limiter rejects invalid client address data');

$previousProxyConfig = getenv('QT_TRUSTED_PROXY_CIDRS');
$previousPublicOrigins = getenv('QT_PUBLIC_ORIGINS');
$previousRenderExternalUrl = getenv('RENDER_EXTERNAL_URL');
putenv('QT_TRUSTED_PROXY_CIDRS');
putenv('QT_PUBLIC_ORIGINS');
putenv('RENDER_EXTERNAL_URL');
qtAssert(qtEventsClientIp([
    'REMOTE_ADDR' => '192.168.1.25'
]) === '192.168.1.25',
    'Event API preserves direct private-network clients when no proxy chain is supplied');
qtAssert(qtEventsClientIp([
    'REMOTE_ADDR' => '192.168.1.25',
    'HTTP_X_FORWARDED_FOR' => '198.51.100.77'
]) === '192.168.1.25',
    'Event API ignores spoofable forwarded headers from private direct peers when proxy trust is not configured');
qtAssert(qtEventsClientIp([
    'REMOTE_ADDR' => '203.0.113.9',
    'HTTP_X_FORWARDED_FOR' => '198.51.100.77'
]) === '203.0.113.9',
    'Event API ignores spoofable forwarded headers from untrusted public peers');
putenv('QT_TRUSTED_PROXY_CIDRS=10.0.0.0/8,fc00::/7');
qtAssert(qtEventsClientIp([
    'REMOTE_ADDR' => '10.0.0.5',
    'HTTP_X_FORWARDED_FOR' => '198.51.100.77, 10.0.0.4'
]) === '198.51.100.77',
    'Event API resolves the client address only through explicitly configured trusted proxy CIDRs');
$invalidForwardedRejected = false;
try {
    qtEventsClientIp([
        'REMOTE_ADDR' => '10.0.0.5',
        'HTTP_X_FORWARDED_FOR' => 'not-an-ip'
    ]);
} catch (QTEventError $e) {
    $invalidForwardedRejected = $e->status === 503;
}
qtAssert($invalidForwardedRejected, 'Event API fails closed on malformed forwarded client address data');
if ($previousProxyConfig === false) putenv('QT_TRUSTED_PROXY_CIDRS');
else putenv('QT_TRUSTED_PROXY_CIDRS='.$previousProxyConfig);
if ($previousPublicOrigins === false) putenv('QT_PUBLIC_ORIGINS');
else putenv('QT_PUBLIC_ORIGINS='.$previousPublicOrigins);
if ($previousRenderExternalUrl === false) putenv('RENDER_EXTERNAL_URL');
else putenv('RENDER_EXTERNAL_URL='.$previousRenderExternalUrl);
qtAssert(qtEventsIpInCidr('2001:db8::1', '2001:db8::/32')
    && !qtEventsIpInCidr('2001:db9::1', '2001:db8::/32'),
    'Event API trusted-proxy CIDR matching supports IPv6 prefixes');

putenv('QT_TRUSTED_PROXY_CIDRS'); // isolate trust-boundary tests from host environment
$spoofedOriginRejected = false;
try {
    qtEventsAssertSameOrigin([
        'REMOTE_ADDR' => '192.168.1.25',
        'HTTP_ORIGIN' => 'https://trade.example',
        'HTTP_HOST' => 'trade.example',
        'HTTP_X_FORWARDED_PROTO' => 'https',
        'HTTP_X_FORWARDED_PORT' => '443',
        'SERVER_PORT' => '10000'
    ]);
} catch (QTEventError $e) {
    $spoofedOriginRejected = $e->status === 403;
}
qtAssert($spoofedOriginRejected, 'Event API ignores spoofed forwarded scheme/port from an untrusted socket peer');

$malformedHostRejected = false;
try {
    qtEventsAssertSameOrigin([
        'REMOTE_ADDR' => '192.168.1.25',
        'HTTP_ORIGIN' => 'https://trade.example',
        'HTTP_HOST' => 'attacker@trade.example',
        'HTTPS' => 'on',
        'SERVER_PORT' => '443'
    ]);
} catch (QTEventError $e) {
    $malformedHostRejected = $e->status === 403;
}
qtAssert($malformedHostRejected, 'Event API rejects Host headers containing user-info even when parsed hostname matches the Origin');


qtEventsAssertSameOrigin([
    'REMOTE_ADDR' => '192.168.1.25',
    'HTTP_ORIGIN' => 'https://trade.example',
    'HTTP_HOST' => 'trade.example',
    'HTTP_X_FORWARDED_PROTO' => 'http',
    'HTTP_X_FORWARDED_PORT' => '80',
    'HTTPS' => 'on',
    'SERVER_PORT' => '443'
]);
qtAssert(true, 'Native HTTPS origin is validated from server transport metadata, not spoofed forwarded headers');

$hostPortMismatchRejected = false;
try {
    qtEventsAssertSameOrigin([
        'REMOTE_ADDR' => '192.168.1.25',
        'HTTP_ORIGIN' => 'https://trade.example',
        'HTTP_HOST' => 'trade.example:8443',
        'HTTPS' => 'on',
        'SERVER_PORT' => '443'
    ]);
} catch (QTEventError $e) {
    $hostPortMismatchRejected = $e->status === 403;
}
qtAssert($hostPortMismatchRejected, 'Event API rejects a Host authority port that differs from the browser Origin even when SERVER_PORT matches');


putenv('QT_TRUSTED_PROXY_CIDRS=10.0.0.0/8');
qtEventsAssertSameOrigin([
    'REMOTE_ADDR' => '10.0.0.5',
    'HTTP_ORIGIN' => 'https://trade.example',
    'HTTP_HOST' => 'trade.example',
    'HTTP_X_FORWARDED_PROTO' => 'https',
    'HTTP_X_FORWARDED_PORT' => '443',
    'SERVER_PORT' => '10000'
]);
qtAssert(true, 'Explicitly trusted reverse proxy may supply the public HTTPS scheme and port');

qtEventsAssertSameOrigin([
    'REMOTE_ADDR' => '10.0.0.1',
    'HTTP_ORIGIN' => 'https://trade.example',
    'HTTP_HOST' => 'trade.example',
    'HTTP_X_FORWARDED_PROTO' => 'http, https',
    'HTTP_X_FORWARDED_PORT' => '80, 443',
    'SERVER_PORT' => '80'
]);
qtAssert(true, 'Event API trusts the rightmost proxy-appended scheme and port, not attacker-supplied leftmost values');

putenv('QT_TRUSTED_PROXY_CIDRS=0.0.0.0/0');
$wideProxyRejected = false;
try {
    qtEventsAssertSameOrigin([
        'REMOTE_ADDR' => '10.0.0.1',
        'HTTP_ORIGIN' => 'https://trade.example',
        'HTTP_HOST' => 'trade.example',
        'HTTP_X_FORWARDED_PROTO' => 'https',
        'HTTP_X_FORWARDED_PORT' => '443',
        'SERVER_PORT' => '80'
    ]);
} catch (QTEventError $e) {
    $wideProxyRejected = $e->status === 503;
}
qtAssert($wideProxyRejected, 'A trust-all /0 proxy CIDR is rejected as unsafe configuration');


putenv('QT_TRUSTED_PROXY_CIDRS=invalid-cidr');
$invalidProxyOriginRejected = false;
try {
    qtEventsAssertSameOrigin([
        'REMOTE_ADDR' => '10.0.0.5',
        'HTTP_ORIGIN' => 'https://trade.example',
        'HTTP_HOST' => 'trade.example',
        'HTTP_X_FORWARDED_PROTO' => 'https',
        'HTTP_X_FORWARDED_PORT' => '443',
        'SERVER_PORT' => '10000'
    ]);
} catch (QTEventError $e) {
    $invalidProxyOriginRejected = $e->status === 503;
}
qtAssert($invalidProxyOriginRejected, 'Invalid trusted-proxy configuration fails closed during Event API origin validation');

putenv('QT_PUBLIC_ORIGINS=https://trade.example');
$explicitPublicOriginAllowed = false;
try {
    qtEventsAssertSameOrigin([
        'REMOTE_ADDR' => '192.168.1.25',
        'HTTP_ORIGIN' => 'https://trade.example',
        'HTTP_HOST' => 'trade.example',
        'HTTP_X_FORWARDED_PROTO' => 'http',
        'HTTP_X_FORWARDED_PORT' => '80',
        'SERVER_PORT' => '10000'
    ]);
    $explicitPublicOriginAllowed = true;
} catch (QTEventError) {}
qtAssert($explicitPublicOriginAllowed, 'Explicit public-origin allowlist supports TLS-terminating proxies without trusting guessed proxy CIDRs');

$wrongPublicOriginRejected = false;
try {
    qtEventsAssertSameOrigin([
        'REMOTE_ADDR' => '192.168.1.25',
        'HTTP_ORIGIN' => 'https://attacker.example',
        'HTTP_HOST' => 'trade.example',
        'SERVER_PORT' => '10000'
    ]);
} catch (QTEventError $e) {
    $wrongPublicOriginRejected = $e->status === 403;
}
qtAssert($wrongPublicOriginRejected, 'Explicit public-origin allowlist rejects unrelated origins');

putenv('QT_PUBLIC_ORIGINS=https://trade.example/path');
$invalidPublicOriginRejected = false;
try {
    qtEventsAssertSameOrigin([
        'REMOTE_ADDR' => '192.168.1.25',
        'HTTP_ORIGIN' => 'https://trade.example',
        'HTTP_HOST' => 'trade.example',
        'SERVER_PORT' => '10000'
    ]);
} catch (QTEventError $e) {
    $invalidPublicOriginRejected = $e->status === 503;
}
qtAssert($invalidPublicOriginRejected, 'Malformed public-origin allowlist fails closed');

putenv('QT_PUBLIC_ORIGINS');
putenv('RENDER_EXTERNAL_URL=https://trade.example');
qtEventsAssertSameOrigin([
    'REMOTE_ADDR' => '192.168.1.25',
    'HTTP_ORIGIN' => 'https://trade.example',
    'HTTP_HOST' => 'trade.example',
    'HTTP_X_FORWARDED_PROTO' => 'http',
    'HTTP_X_FORWARDED_PORT' => '80',
    'SERVER_PORT' => '10000'
]);
qtAssert(true, 'Render RENDER_EXTERNAL_URL is automatically honored as the public HTTPS origin');

if ($previousProxyConfig === false) putenv('QT_TRUSTED_PROXY_CIDRS');
else putenv('QT_TRUSTED_PROXY_CIDRS='.$previousProxyConfig);


if (function_exists('proc_open')) {
    $parallelDir = $rateBase . '/qt-events-rate-parallel-' . bin2hex(random_bytes(8));
    $parallelIp = '198.51.100.22';
    $parallelScript = 'define("QT_EVENTS_LIBRARY_ONLY", true); require '
        . var_export(__DIR__ . '/../events.php', true)
        . '; $retry = qtEventsConsumeRateLimit(' . var_export($parallelIp, true)
        . ', 30, ' . var_export($parallelDir, true)
        . ', 2000000000); if ($retry !== 0) { exit(2); }';
    $processes = [];
    for ($i = 0; $i < 8; $i++) {
        $pipes = [];
        $process = proc_open([PHP_BINARY, '-r', $parallelScript], [
            0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w']
        ], $pipes);
        if (!is_resource($process)) {
            fwrite(STDERR, "FAIL: Could not start parallel Event API limiter process\n");
            exit(1);
        }
        fclose($pipes[0]);
        $processes[] = [$process, $pipes];
    }
    $parallelOk = true;
    foreach ($processes as [$process, $pipes]) {
        $stdout = stream_get_contents($pipes[1]);
        $stderr = stream_get_contents($pipes[2]);
        fclose($pipes[1]);
        fclose($pipes[2]);
        if (proc_close($process) !== 0) $parallelOk = false;
        if ($stderr !== '') fwrite(STDERR, $stderr);
    }
    qtAssert($parallelOk, 'Concurrent Event API requests complete without losing limiter state');
    $parallelPath = $parallelDir . '/requests.json';
    $parallelState = json_decode((string)file_get_contents($parallelPath), true);
    qtAssert(($parallelState[hash('sha256', $parallelIp)]['count'] ?? null) === 8,
        'flock serializes concurrent Event API requests without lost increments');
    @unlink($parallelPath);
    @rmdir($parallelDir);
}

@unlink($ratePath);
@rmdir($rateDir);
@unlink($badRatePath);
@rmdir($badRateDir);

echo "Event Intelligence regression suite passed.\n";
