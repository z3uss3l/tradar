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

echo "Event Intelligence regression suite passed.\n";
