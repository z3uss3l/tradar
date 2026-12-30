'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const relay=fs.readFileSync('relay.php','utf8');
const sync=fs.readFileSync('state-sync.php','utf8');
const events=fs.readFileSync('events.php','utf8');
const bridge=fs.readFileSync('quanttrend_bridge.py','utf8');
const html=fs.readFileSync('index.html','utf8');
const docker=fs.readFileSync('Dockerfile','utf8');
const readme=fs.readFileSync('README.md','utf8');

test('Relay diagnostics are disabled without a server-side high-entropy token',()=>{
 assert.match(relay,/getenv\('QT_DIAGNOSTICS_TOKEN'\)/);
 assert.match(relay,/strlen\(\$diagnosticsToken\)<32/);
 assert.match(relay,/hash_equals\(\$diagnosticsToken,\$providedToken\)/);
 assert.match(relay,/\$rate\['count'\]>=6/);
});

test('Relay decodes and validates Yahoo symbols before allowing the request',()=>{
 assert.match(relay,/\$symbol=rawurldecode\(\$encodedSymbol\)/);
 assert.match(relay,/str_contains\(\$symbol,'\.\.'/);
 assert.match(relay,/Yahoo-Abfrageparameter sind nicht freigegeben/);
 assert.match(relay,/Stooq-Abfrageparameter sind nicht freigegeben/);
 assert.match(relay,/require_once __DIR__.'\/relay-validation.php'/);
 assert.match(relay,/Binance-Abfrageparameter sind nicht freigegeben/);
});

test('Relay request locks do not serialize unrelated Yahoo symbols',()=>{
 assert.match(relay,/\$group=\$host==='api\.gdeltproject\.org'\?'gdelt':\$key/);
 assert.doesNotMatch(relay,/finance\.yahoo\.com'\?'yahoo'/);
});

test('Local bridge rejects opaque origins and validates Host on both request methods',()=>{
 assert.match(bridge,/def allowed_origin\(origin: str\) -> bool/);
 assert.match(bridge,/if origin and not allowed_origin\(origin\):/)
 assert.doesNotMatch(bridge,/origin in \("null"/);
 assert.match(bridge,/def allowed_host\(host: str, port: int\) -> bool/);
 assert.match(bridge,/if not allowed_host\(self\.headers\.get\("Host", ""\), self\.server\.server_port\):/);
 assert.equal((bridge.match(/if not allowed_host\(/g)||[]).length,2);
});

test('Research reports ambiguous-label coverage and suppresses an unsupported DSR',()=>{
 assert.match(html,/labelAudit=\{eligible:eligible\.length,ambiguous,unlabelled:rows\.length-labelled,labelled,coverage:/);
 assert.match(html,/d\.result\.labelAudit\.ambiguousRate/);
 assert.match(html,/function dsr\(\)\{\/\* Fail closed:/);
 assert.match(html,/x-quanttrend-cache/);
 assert.match(html,/payload\.cache\?\.status==='stale'/)
 assert.match(html,/metricCard\('DSR','nicht belastbar'/);
});

test('Backtest preserves per-model comparisons and removes the unsupported DSR',()=>{
 assert.match(html,/let others=r\.oos\.map\(p=>\{try\{return E\.backtest/);
 assert.match(html,/renderDesk\(r,s,cfg,bt,others\)/);
 assert.doesNotMatch(html,/dsr=E\.dsr\(bt,others\)/);
 assert.match(html,/DSR wird nicht ausgewiesen: Die vollständigen OOS-Renditereihen aller getesteten Kandidaten/);
 assert.doesNotMatch(html,/DSR ist eine Näherung aus fünf OOS-Modell-Sharpes/);
});

test('Research Lab exposes paired holdout coverage in the results table',()=>{
 assert.match(html,/<th>Paarabdeckung<\/th>/);
 assert.match(html,/colspan="12">Noch keine Ergebnisse/);
 assert.match(fs.readFileSync('research-lab.js','utf8'),/pct\(r\?\.pairedCoverage\)/);
});

test('Dataset rolling 252-bar window does not copy every historical prefix',()=>{
 assert.match(html,/w252=b\.slice\(Math\.max\(0,i-251\),i\+1\)/);
 assert.doesNotMatch(html,/hist=b\.slice\(0,i\+1\),w252=hist\.slice\(-252\)/);
});

test('IndexedDB reinitialization clears stale in-memory market fingerprints',()=>{
 assert.match(html,/async function storageInit\(\)\{\s*for\(const asset of Object\.keys\(marketDataFingerprints\)\)delete marketDataFingerprints\[asset\]/);
});

test('IndexedDB refuses market-data records with invalid structure or fingerprint',()=>{
 assert.match(html,/await verifyMarketDataFingerprint\(record\.bars,record\.fingerprint\)/);
 assert.match(html,/record\.schema===1/);
 assert.match(html,/QT_MARKET_DATA_INTEGRITY/);
 assert.match(html,/keine Kursreihe geladen/);
});

test('Event API same-origin guard honors the public port only for a trusted reverse proxy',()=>{
 assert.ok(events.includes('function qtEventsAssertSameOrigin(array $server): void'));
 assert.ok(events.includes('qtEventsTrustsForwardedHeaders($server)'));
 assert.ok(events.includes('HTTP_X_FORWARDED_PORT'));
 assert.ok(events.includes("$targetPort = $trustedProxy && $forwardedProto !== ''"));
});

test('Event-study API receives benchmark-basis verification independently',()=>{
 assert.match(html,/benchmark_basis_verified:benchmarkBasisVerified/);
 assert.match(events,/\$benchmark = \$benchmarkBasisVerified\?\(\$case\['benchmark_return'\]\?\?null\):null/);
 assert.match(events,/benchmark_basis_verified/);
});
test('Audit worker Blob URL is revoked only after load or termination',()=>{
 assert.match(html,/let auditWorker=null,auditWorkerUrl=null,auditTrial=null/);
 assert.match(html,/auditWorker=new Worker\(auditWorkerUrl\)/);
 assert.match(html,/function releaseAuditWorkerUrl\(\)/);
 assert.doesNotMatch(html,/try\{auditWorker=new Worker\(url\);\}finally\{URL\.revokeObjectURL\(url\);\}/);
});

test('Imported training recovery cannot execute a modified engine source',()=>{
 assert.match(html,/engineSource:validateTrainingEngineSource\(resumeSnapshot\.engineSource\)/);
 assert.match(html,/function validateTrainingEngineSource\(source\)/);
 assert.doesNotMatch(html,/engineSource:String\(resumeSnapshot\.engineSource/);
});

test('Apache production image emits baseline security headers and hides server details',()=>{
 assert.match(docker,/ServerTokens Prod/);
 assert.match(docker,/ServerSignature Off/);
 assert.match(docker,/TraceEnable Off/);
 assert.match(docker,/Header always set X-Content-Type-Options/);
 assert.match(docker,/Header always set X-Frame-Options/);
 assert.match(docker,/Header always set Referrer-Policy/);
 assert.match(docker,/Header always set Permissions-Policy/);
});


test('Relay teilt Yahoo-429-Backoff host- und symbolübergreifend und schützt den Cache',()=>{
 assert.match(relay,/function yahooProviderQuota\(string \$dir, \?float \$retryAfter=null, bool \$reset=false, \?float \$expectedLastLimited=null\): array/);
 assert.match(relay,/Yahoo-Providerlimit aktiv/);
 assert.match(relay,/\(float\)\(\$state\['last_limited'\]\?\?0\)===\$expectedLastLimited/);
 assert.doesNotMatch(relay,/\(int\)\(\$state\['last_limited'\]\?\?0\)==\$expectedLastLimited/);
 assert.match(relay,/is_link\(\$dir\)/);
 assert.match(relay,/\(\$cachePermissions&0777\)!==0700/);
});
test('State sync begrenzt Request-Reads, isoliert privaten Speicher und vertraut Forwarded-Headern nur expliziten Proxies',()=>{
 assert.match(sync,/stream_get_contents\(\$input, \$maxBytes \+ 65537\)/);
 assert.match(sync,/function qt_storage_dir_is_unsafe\(string \$path, string \$docRoot\): bool/);
 assert.match(sync,/is_link\(\$dir\)/);
 assert.match(sync,/\(\$permissions & 0777\) !== 0700/);
 assert.match(sync,/function qt_sync_trusts_forwarded_headers\(\): bool/);
 assert.match(sync,/qt_sync_ip_in_cidr\(\$remote, \$cidr\)/);
 assert.match(sync,/getenv\('QT_TRUSTED_PROXY_CIDRS'\)/);
 assert.match(sync,/function qt_sync_is_loopback_ip\(string \$ip\): bool/);
 assert.match(sync,/qt_sync_is_loopback_ip\(\(string\)\(\$_SERVER\['REMOTE_ADDR'\]/);
 assert.doesNotMatch(sync,/in_array\(parse_url\('http:'\.\$host/);
});
test('Dashboard, relay, bridge and documentation use the same release version',()=>{
 const version=fs.readFileSync('VERSION','utf8').trim();
 assert.ok(html.includes(version));
 assert.ok(relay.includes('QuantTrend/'+version));
 assert.match(bridge,/QuantTrendBridge\/\{VERSION\}/);
 assert.ok(readme.includes('Aktueller Main-Stand:** '+version));
});

test('Relay cache reads reject symlinks, oversized files and unapproved content types',()=>{
 assert.match(relay,/if\(is_link\(\$file\)\|\|!is_file\(\$file\)\)return null/);
 assert.match(relay,/\$size>20\*1024\*1024\+65536/);
 assert.match(relay,/\$modified>\$now\+60/);
 assert.match(relay,/application\/json; charset=utf-8/);
 assert.match(relay,/function writeLockedJson/);
 assert.match(relay,/Yahoo-Quota-Sperre enthält ungültige Werte; Fail-Closed/);
 assert.match(relay,/if\(is_link\(\$lockPath\)\)/);
});
test('State sync bounds stored-record reads and rejects symlinked lock files',()=>{
 assert.match(sync,/QT_SYNC_MAX_BYTES = 32 \* 1024 \* 1024/);
 assert.match(sync,/filesize\(\$path\)/);
 assert.match(sync,/is_link\(\$lockPath\)/);
 assert.match(sync,/\$lockPermissions\s*===\s*false/);
});

test('Relay diagnostics rate-limit state is private, bounded and fail-closed',()=>{
 assert.match(relay,/\$rateDir=sys_get_temp_dir\(\)\.\'\/qt-diagnostics-/);
 assert.match(relay,/if\(!is_string\(\$requested\)\)/);
 assert.match(relay,/is_link\(\$ratePath\)/);
 assert.match(relay,/\$ratePermissions===false/);
 assert.match(relay,/stream_get_contents\(\$rateHandle,65537\)/);
 assert.match(relay,/Diagnoserate-Zustand ist beschädigt; Fail-Closed/);
 assert.match(relay,/writeLockedJson\(\$rateHandle/);
});

const workflow=fs.readFileSync('.github/workflows/quanttrend-tests.yml','utf8');
test('all checkout actions are pinned to the verified immutable v7 commit',()=>{
 const refs=workflow.split('\n').filter(line=>line.includes('uses: actions/checkout@'))
   .map(line=>line.slice(line.indexOf('actions/checkout@')+'actions/checkout@'.length).trim());
 assert.ok(refs.length>=2,'checkout action is used in each relevant job');
 assert.ok(refs.every(ref=>ref==='3d3c42e5aac5ba805825da76410c181273ba90b1'),
   'every checkout action resolves to the same immutable commit verified for upstream v7');
});

test('Event API trusts forwarded scheme and port only from explicitly configured proxy CIDRs',()=>{
 assert.ok(events.includes('function qtEventsTrustsForwardedHeaders(array $server): bool'));
 assert.ok(events.includes('qtEventsTrustsForwardedHeaders($server)'));
 assert.ok(events.includes('qtEventsAssertSameOrigin($_SERVER)'));
 assert.ok(!events.includes("$forwardedProto=trim(explode(',',(string)($_SERVER['HTTP_X_FORWARDED_PROTO']"));
});

test('Operational sync, event, relay and local-bridge requests share the abort registry',()=>{
 assert.ok(html.includes('function trackNetworkController(timeoutMs=30000)'));
 assert.ok(html.includes('networkControllers.add(controller)'));
 assert.ok(html.includes('networkControllers.delete(controller)'));
 for(const [name,next] of [
  ['async function syncServerRequest(','async function syncFromServer('],
  ['async function syncEventsServer(','function captureNews('],
  ['async function eventApi(','async function eventCatalogProbe('],
  ['async function diagnoseEventRelay(','async function sourceFetch(']
 ]){
  const start=html.indexOf(name),end=html.indexOf(next,start);
  assert.ok(start>=0&&end>start,name+' boundaries exist');
  const body=html.slice(start,end);
  assert.ok(body.includes('trackNetworkController('),name+' registers its AbortController');
  assert.ok(body.includes('tracked.release()'),name+' releases its controller');
 }
 const bridgeStart=html.indexOf("$('bridgeFetch').addEventListener('click'");
 const bridgeEnd=html.indexOf(" $('portfolioRefresh')",bridgeStart);
 assert.ok(bridgeStart>=0&&bridgeEnd>bridgeStart,'local bridge handler boundaries exist');
 const bridge=html.slice(bridgeStart,bridgeEnd);
 assert.ok(bridge.includes('trackNetworkController('));
 assert.ok(bridge.includes('tracked?.release()'));
});

test('Event API and State Sync support explicit public origins for TLS-terminating hosts',()=>{
 assert.ok(events.includes('function qtEventsConfiguredPublicOrigins()'));
 assert.ok(events.includes("getenv('RENDER_EXTERNAL_URL')"));
 assert.ok(sync.includes('function qt_public_origins()'));
 assert.ok(sync.includes("getenv('RENDER_EXTERNAL_URL')"));
 assert.ok(events.includes('$publicOrigins = qtEventsConfiguredPublicOrigins()'));
 assert.ok(sync.includes('$publicOrigins = qt_public_origins()'));
});

test('Event API and State Sync reject malformed Host authority components',()=>{
 assert.match(events,/!is_array\(\$hostParts\) \|\| isset\(\$hostParts\['user'\]\)/);
 assert.match(sync,/!is_array\(\$hostParts\) \|\| isset\(\$hostParts\['user'\]\)/);
});

test('Event API and State Sync select the rightmost trusted proxy scheme and port and reject trust-all CIDRs',()=>{
 assert.match(events,/end\(\$protoValues\)/);
 assert.match(events,/end\(\$portValues\)/);
 assert.match(sync,/end\(\$values\)/);
 assert.match(sync,/end\(\$ports\)/);
 assert.match(events,/\(int\)\$prefix < 1/);
 assert.match(sync,/\(int\)\$prefix < 1/);
});
