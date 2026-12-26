<?php
declare(strict_types=1);
require_once __DIR__ . '/../relay-validation.php';

function check(bool $ok, string $label): void {
    if (!$ok) { fwrite(STDERR, "FAIL: {$label}\n"); exit(1); }
    echo "PASS: {$label}\n";
}

check(qtValidStooqParams(['s'=>'eunl.de','i'=>'d']), 'Stooq full-history request remains allowed');
check(qtValidStooqParams(['s'=>'eunl.de','i'=>'d','d1'=>'20261203','d2'=>'20261217']), 'Stooq incremental date range is allowed');
check(!qtValidStooqParams(['s'=>'eunl.de','i'=>'d','d1'=>'20261203']), 'Stooq rejects incomplete date pairs');
check(!qtValidStooqParams(['s'=>'eunl.de','i'=>'d','d1'=>'20260230','d2'=>'20260301']), 'Stooq rejects impossible calendar dates');
check(!qtValidStooqParams(['s'=>'eunl.de','i'=>'d','d1'=>'20261218','d2'=>'20261217']), 'Stooq rejects reversed date ranges');
check(!qtValidStooqParams(['s'=>'eunl.de','i'=>'d','d1'=>'20261203','d2'=>'20261217','token'=>'x']), 'Stooq rejects unapproved parameters');

check(qtValidYahooParams(['range'=>'5y','interval'=>'1d']), 'Yahoo range request remains allowed');
check(qtValidYahooParams(['period1'=>'1796256000','period2'=>'1797552000']), 'Yahoo incremental request remains allowed');
check(!qtValidYahooParams(['period1'=>'1796256000']), 'Yahoo rejects incomplete period pairs');
check(!qtValidYahooParams(['period1'=>'1797552000','period2'=>'1796256000']), 'Yahoo rejects reversed period ranges');
check(!qtValidYahooParams(['range'=>'5y','period1'=>'1796256000','period2'=>'1797552000']), 'Yahoo rejects mixed range and period modes');

check(qtValidBinanceParams(['symbol'=>'BTCUSDT','interval'=>'1d','limit'=>'1000']), 'Binance base kline request remains allowed');
check(qtValidBinanceParams(['symbol'=>'BTCUSDT','interval'=>'1d','startTime'=>'1796256000000','endTime'=>'1797552000000']), 'Binance bounded kline request is allowed');
check(!qtValidBinanceParams(['symbol'=>'BTCUSDT','interval'=>'1d','startTime'=>'1796256000000']), 'Binance rejects incomplete time bounds');
check(!qtValidBinanceParams(['symbol'=>'BTCUSDT','interval'=>'1d','startTime'=>'x','endTime'=>'1797552000000']), 'Binance rejects malformed timestamps');
check(!qtValidBinanceParams(['symbol'=>'BTCUSDT','interval'=>'1d','startTime'=>'1797552000000','endTime'=>'1796256000000']), 'Binance rejects reversed timestamps');
check(!qtValidBinanceParams(['symbol'=>'BTCUSDT','interval'=>'1d','limit'=>'1001']), 'Binance rejects excessive kline limits');

$gdelt = ['query'=>'(Ukraine OR NATO) conflict','mode'=>'artlist','format'=>'json','maxrecords'=>'20','timespan'=>'7d','sort'=>'datedesc'];
check(qtValidGdeltParams($gdelt), 'Configured GDELT article-list request remains allowed');
check(!qtValidGdeltParams(array_merge($gdelt, ['maxrecords'=>'21'])), 'GDELT rejects more than 20 records');
check(!qtValidGdeltParams(array_merge($gdelt, ['query'=>''])), 'GDELT rejects empty queries');
check(!qtValidGdeltParams(array_merge($gdelt, ['callback'=>'alert(1)'])), 'GDELT rejects unapproved parameters');
