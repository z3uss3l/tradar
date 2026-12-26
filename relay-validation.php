<?php
declare(strict_types=1);

/** Strict query validation shared by the read-only market-data relay. */
function qtValidDateYYYYMMDD(mixed $value): bool {
    if (!is_string($value) || !preg_match('/^\d{8}$/D', $value)) return false;
    $year = (int)substr($value, 0, 4);
    $month = (int)substr($value, 4, 2);
    $day = (int)substr($value, 6, 2);
    return $year >= 1900 && $year <= 2100 && checkdate($month, $day, $year);
}

function qtValidStooqParams(array $params): bool {
    if (array_diff(array_keys($params), ['s', 'i', 'd1', 'd2'])
        || !is_string($params['s'] ?? null)
        || !preg_match('/^[A-Za-z0-9.^=_-]{1,32}$/D', $params['s'])
        || ($params['i'] ?? null) !== 'd') return false;
    $hasStart = array_key_exists('d1', $params);
    $hasEnd = array_key_exists('d2', $params);
    if ($hasStart !== $hasEnd) return false;
    if (!$hasStart) return true;
    return qtValidDateYYYYMMDD($params['d1'])
        && qtValidDateYYYYMMDD($params['d2'])
        && $params['d1'] <= $params['d2'];
}

function qtValidYahooParams(array $params): bool {
    if (array_diff(array_keys($params), ['range', 'interval', 'events', 'period1', 'period2'])) return false;
    if (isset($params['range']) && !in_array($params['range'], ['1d','5d','1mo','3mo','6mo','1y','2y','5y','max'], true)) return false;
    if (isset($params['interval']) && !in_array($params['interval'], ['1d','1wk','1mo'], true)) return false;
    if (isset($params['events']) && !in_array($params['events'], ['div','splits','capitalGains','div,splits'], true)) return false;
    $hasStart = array_key_exists('period1', $params);
    $hasEnd = array_key_exists('period2', $params);
    if ($hasStart !== $hasEnd || ($hasStart && array_key_exists('range', $params))) return false;
    if (!$hasStart) return true;
    foreach (['period1', 'period2'] as $key) {
        if (!is_string($params[$key]) || !ctype_digit($params[$key]) || strlen($params[$key]) > 12) return false;
    }
    return (float)$params['period1'] < (float)$params['period2'];
}

function qtValidBinanceParams(array $params): bool {
    if (array_diff(array_keys($params), ['symbol','interval','limit','startTime','endTime'])
        || !is_string($params['symbol'] ?? null)
        || !preg_match('/^[A-Z0-9]{2,20}$/D', $params['symbol'])
        || ($params['interval'] ?? null) !== '1d') return false;
    if (array_key_exists('limit', $params)
        && (!is_string($params['limit']) || !ctype_digit($params['limit'])
            || (int)$params['limit'] < 1 || (int)$params['limit'] > 1000)) return false;
    $hasStart = array_key_exists('startTime', $params);
    $hasEnd = array_key_exists('endTime', $params);
    if ($hasStart !== $hasEnd) return false;
    if (!$hasStart) return true;
    foreach (['startTime', 'endTime'] as $key) {
        if (!is_string($params[$key]) || !ctype_digit($params[$key]) || strlen($params[$key]) > 13) return false;
    }
    $start = (int)$params['startTime'];
    $end = (int)$params['endTime'];
    return $start <= $end && ($end - $start) <= 5 * 366 * 86400000;
}

function qtValidGdeltParams(array $params): bool {
    return !array_diff(array_keys($params), ['query','mode','format','maxrecords','timespan','sort'])
        && is_string($params['query'] ?? null)
        && trim($params['query']) !== '' && strlen($params['query']) <= 500
        && ($params['mode'] ?? null) === 'artlist'
        && ($params['format'] ?? null) === 'json'
        && is_string($params['maxrecords'] ?? null)
        && preg_match('/^(?:[1-9]|1[0-9]|20)$/D', $params['maxrecords'])
        && is_string($params['timespan'] ?? null)
        && preg_match('/^(?:[1-9]|[12][0-9]|30)d$/D', $params['timespan'])
        && is_string($params['sort'] ?? null)
        && in_array($params['sort'], ['datedesc','hybridrel','hybridlex','toneasc','tonedesc','socialscore'], true);
}
