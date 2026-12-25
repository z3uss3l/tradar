'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const relay=fs.readFileSync('relay.php','utf8');
const bridge=fs.readFileSync('quanttrend_bridge.py','utf8');
const sync=fs.readFileSync('state-sync.php','utf8');
const html=fs.readFileSync('index.html','utf8');

test('Relay diagnostics are disabled without a server-side high-entropy token',()=>{
 assert.match(relay,/getenv\('QT_DIAGNOSTICS_TOKEN'\)/);
 assert.match(relay,/strlen\(\$diagnosticsToken\)<32/);
 assert.match(relay,/hash_equals\(\$diagnosticsToken,\$providedToken\)/);
 assert.match(relay,/\(int\)\$rate\['count'\]>=6/);
});

test('Relay preserves per-URL concurrency but shares Yahoo rate-limit backoff across symbols',()=>{
 assert.match(relay,/\$group=\$host==='api\.gdeltproject\.org'\?'gdelt':\$key/);
 assert.doesNotMatch(relay,/finance\.yahoo\.com'\?'yahoo'/);
 assert.match(relay,/function yahooProviderQuota\(string \$dir, \?array \$update=null\): array/);
 assert.match(relay,/if\(is_link\(\$dir\)\)reply\(503/);
 assert.match(relay,/\$resolvedCacheDir=realpath\(\$dir\)/);
 assert.match(relay,/\$isYahoo=in_array\(\$host,\['query1\.finance\.yahoo\.com','query2\.finance\.yahoo\.com'\],true\)/);
 assert.match(relay,/Yahoo-Providerlimit aktiv/);
 assert.match(relay,/yahooProviderQuota\(\$dir,\['until'=>\$providerUntil,'strikes'=>\$providerStrikes,'last_limited'=>time\(\)\]\)/);
});

test('Local bridge rejects opaque origins and validates Host on both request methods',()=>{
 assert.match(bridge,/def allowed_origin\(origin: str\) -> bool/);
 assert.doesNotMatch(bridge,/origin in \("null"/);
 assert.match(bridge,/def allowed_host\(host: str, port: int\) -> bool/);
 assert.match(bridge,/if not allowed_host\(self\.headers\.get\("Host", ""\), self\.server\.server_port\):/);
 assert.equal((bridge.match(/if not allowed_host\(/g)||[]).length,2);
});

test('Research reports ambiguous-label coverage and suppresses an unsupported DSR',()=>{
 assert.match(html,/labelAudit=\{eligible:eligible\.length,ambiguous,unlabelled:rows\.length-labelled,labelled,coverage:/);
 assert.match(html,/d\.result\.labelAudit\.ambiguousRate/);
 assert.match(html,/function dsr\(\)\{\/\* Fail closed:/);
 assert.match(html,/metricCard\('DSR','nicht belastbar'/);
});

test('Backtest preserves per-model comparisons and removes the unsupported DSR',()=>{
 assert.match(html,/let others=r\.oos\.map\(p=>\{try\{return E\.backtest/);
 assert.match(html,/renderDesk\(r,s,cfg,bt,others\)/);
 assert.doesNotMatch(html,/dsr=E\.dsr\(bt,others\)/);
 assert.match(html,/DSR wird derzeit nicht numerisch ausgewiesen: Es fehlen vollständige, gemeinsame OOS-Renditereihen aller tatsächlich getesteten Kandidaten/);
 assert.doesNotMatch(html,/DSR ist eine Näherung aus fünf OOS-Modell-Sharpes/);
});

test('Dashboard, relay and bridge use the same release candidate version',()=>{
 assert.match(html,/12\.5\.26/);
 assert.match(relay,/QuantTrend\/12\.5\.26/);
 assert.match(bridge,/12\.5\.26/);
});

test('State sync trusts the configured edge scheme, bounds request reads and rejects shared storage roots',()=>{
 assert.match(sync,/function qt_request_scheme\(\): string/);
 assert.match(sync,/\$forwarded = strtolower\(trim\(explode\(',', \(string\)\(\$_SERVER\['HTTP_X_FORWARDED_PROTO'\]/);
 assert.match(sync,/stream_get_contents\(\$input, \$maxBytes \+ 65537\)/);
 assert.match(sync,/function qt_storage_dir_is_unsafe\(string \$path, string \$docRoot\): bool/);
 assert.match(sync,/realpath\(sys_get_temp_dir\(\)\)/);
 assert.match(sync,/\(fileperms\(\$dir\) & 0777\) !== 0700/);
 assert.match(relay,/\(fileperms\(\$resolvedCacheDir\)&0777\)!==0700/);
});
