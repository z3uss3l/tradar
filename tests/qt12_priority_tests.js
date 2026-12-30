'use strict';
const fs = require('node:fs');
const assert = require('node:assert/strict');
const html = fs.readFileSync(new URL('../index.html', `file://${__filename}`), 'utf8');
const bridge = fs.readFileSync(new URL('../quanttrend_bridge.py', `file://${__filename}`), 'utf8');
const appVersion=html.match(/const APP_VERSION = '([0-9.]+)';/)?.[1];
assert.ok(appVersion,'application version follows semantic versioning');
assert.equal(html.match(/const QT12=.{1}version:'([^']+)'/)?.[1],appVersion,'portfolio module version matches application version');
assert.ok(html.includes('QUANTTREND '+appVersion+' · PRIORISIERTE ETF-ENTSCHEIDUNG'),'visible version label matches application version');
const expected = ['EUNL.DE', 'XMAW.DE', 'IQQE.DE'];
const priority = html.match(/const ETF_PRIORITY=\[(.*?)\];/s)?.[1];
assert.ok(priority, 'ETF_PRIORITY registry exists');
assert.deepEqual([...priority.matchAll(/'([^']+)'/g)].map(x => x[1]), expected, 'priority order is stable');
for (const [asset, isin, wkn, symbol] of [
  ['EUNL.DE', 'IE00B4L5Y983', 'A0RPWH', 'EUNL.DE'],
  ['XMAW.DE', 'IE00BGHQ0G80', 'A1W8SB', 'XMAW.DE'],
  ['IQQE.DE', 'IE00B0M63177', 'A0HGWC', 'IQQE.DE'],
]) {
  assert.match(html, new RegExp(`['"]${asset}['"]:\\['[^']+','etf','EUR'\\]`), `${asset} is a selectable ETF`);
  assert.ok(html.includes(`isin:'${isin}'`) && html.includes(`wkn:'${wkn}'`), `${asset} issuer identifiers exist`);
  assert.ok(bridge.includes(`"${asset}": {"yahoo": "${symbol}"`), `${asset} exists in local bridge`);
}
assert.match(html, /etfs:\[\.\.\.ETF_PRIORITY,\.\.\.Object\.entries\(ASSETS\)/, 'all other ETFs remain after priority group');
const assetRegistry = html.match(/ASSETS=\{([\s\S]*?)\};/)?.[1] || '';
const etfCount = [...assetRegistry.matchAll(/(?:'([^']+)'|([A-Z][A-Z0-9.]*)):\[[^\]]*?'etf'/g)].length;
assert.equal(etfCount, 16, 'the complete ETF universe contains exactly 16 ETFs');
const registryOrder = [...assetRegistry.matchAll(/(?:'([^']+)'|([A-Z][A-Z0-9.]*)):\[[^\]]*?'etf'/g)].map(x => x[1] || x[2]);
assert.equal(new Set(registryOrder).size, 16, 'ETF registry contains no duplicate symbols');
assert.deepEqual(
  [...expected, ...registryOrder.filter(asset => !expected.includes(asset))],
  ['EUNL.DE', 'XMAW.DE', 'IQQE.DE', 'SPY', 'QQQ', 'IWM', 'DIA', 'VTI', 'VOO', 'ARKK', 'XLF', 'XLK', 'XLE', 'GLD', 'TLT', 'VWCE.DE'],
  'the exact 16-ETF processing order is deterministic'
);
const runner = html.slice(html.indexOf('async run(){if(this.running||trainingStarting'), html.indexOf("$('qt12RefreshData').addEventListener"));
assert.match(runner, /for\(const asset of this\.etfs\)/, 'portfolio iterates every ETF in the registry');
assert.match(runner, /await loadMarket\(\{portfolioRun:true\}\)/, 'each ETF refreshes its own market data');
assert.match(html, /await loadMarket\(\{force:true\}\);const currentSet=state\.sets\?\.\[asset\]/, 'priority refresh counts only the validated current market result');
assert.match(html, /currentSet\?\.bars\?\.length>=500&&sessionMarketFetches\.get\(asset\)===currentSet\.fingerprint/, 'priority refresh success requires at least 500 current live bars');
assert.match(runner, /await this\.waitForPrerequisites\(asset\)/, 'each ETF waits for its own prerequisites');
assert.match(runner, /startTrain\(\{portfolioRun:true\}\)/, 'each ETF starts a fresh model training run');
assert.match(runner, /trainingStart\.asset!==asset/, 'training acknowledgement must match the ETF currently processed');
assert.match(runner, /await this\.waitForTraining\(asset,before\)/, 'each ETF waits for its own training result');
assert.match(runner, /const recommendation=this\.assess\(asset\)/, 'each completed ETF is assessed individually');
assert.match(runner, /rows:this\.etfs\.map\(a=>/, 'final monitor contains a row for every ETF, including failures');
assert.match(html, /regularRows=rows\.filter\(x=>!ETF_PRIORITY\.includes\(x\.asset\)\)/, 'regular ETF table remains');
assert.match(html, /QT12\.etfs\.map\(a=>/, 'CSV export consumes full ordered ETF universe');
assert.match(html, /async function loadSources\(retryOnly=false,options=\{\}\)/, 'source loader accepts portfolio-scoped options');
assert.match(html, /if\(!options\.assetOnly\)await fetchQualityFeeds\(asset,epoch\)/, 'global quality feeds are fetched only in the first portfolio pass');
assert.match(html, /!options\.assetOnly\|\|assetKeys\.includes\(k\)/, 'subsequent ETF passes still fetch asset-specific news categories');
assert.match(html, /assetOnly:globalSourcesLoaded/, 'portfolio runner switches to asset-only source refresh after the first ETF');
assert.match(html, /onProgress:progress=>/, 'portfolio runner exposes granular source progress');
assert.match(html, /const rejectStart=reason=>\{if\(portfolioRun\)throw Error\(reason\)/, 'portfolio training start failures are propagated');
assert.match(html, /return \{started:true,asset,fingerprint,bars:trainingSnapshot\.bars\.length,runId:recoveryRunId\}/, 'training worker startup returns an explicit acknowledgement');
assert.match(html, /if\(!trainingStart\?\.started\|\|!busy\)/, 'portfolio runner never mistakes a rejected start for a completed assessment');
assert.match(html, /async waitForPrerequisites\(asset\)/, 'portfolio waits for overlapping source and persistence operations');
assert.match(html, /await this\.waitForPrerequisites\(asset\)/, 'each ETF waits for prerequisites before training');
assert.match(html, /diagnostic:'NO_PRICE_DATA'/, 'portfolio preserves an explicit no-price diagnostic');
assert.match(html, /marketAttempts:attempts/, 'portfolio preserves all attempted market providers');
assert.match(html, /marketError:health\.error\|\|marketRefreshError\|\|null/, 'portfolio preserves the provider-level failure');
assert.match(html, /qt12-inline-diagnostic/, 'priority ETF cards render missing-data diagnostics inline');
assert.match(html, /x\.reason\|\|/, 'inline diagnostics display the actual failure reason');
assert.match(html, /keine Kursreihe verfügbar\. '\+failure/, 'portfolio logs provider failures when no validated bars exist');

for (const [asset, isin] of [
  ['EUNL.DE', 'IE00B4L5Y983'],
  ['XMAW.DE', 'IE00BGHQ0G80'],
  ['IQQE.DE', 'IE00B0M63177'],
]) {
  assert.ok(html.includes(`isin:'${isin}'`), `${asset} has an ISIN for provider resolution`);
}
assert.ok(html.includes("url:base+'&symbol='+enc"), 'Twelve Data keeps normal ticker lookup for non-priority assets');
assert.ok(html.includes("url:base+'&symbol='+encodeURIComponent(meta.exchangeSymbol)+'&mic_code='+encodeURIComponent(mic)"), 'German priority ETFs use the Twelve Data Basic exchange-symbol route with XETRA MIC');
assert.ok(!html.includes("url:base+'&symbol='+encodeURIComponent(meta.isin)"), 'paid ISIN/add-on fallback is not attempted on the Basic plan');
assert.ok(html.includes("outputsize=5000"), 'Twelve Data requests up to 5000 daily bars for priority ETF history');
assert.match(html, /if\(ETF_PRIORITY\.includes\(asset\)&&mergedCount<500\)/, 'all priority ETF refresh modes reject histories shorter than the training minimum before installation');
assert.doesNotMatch(html, /(?:[?&])function=TIME_SERIES_DAILY_ADJUSTED|(?:[?&])outputsize=full|alphaPremium|alphaTier/, 'no paid Alpha Vantage endpoint or premium-tier configuration is present');
assert.match(html, /return \[\{p,sym,source:'Alpha Vantage Daily '[\s\S]*?TIME_SERIES_DAILY&symbol=[\s\S]*?outputsize=compact/, 'Alpha Vantage Free route remains limited to compact raw history');
assert.match(html, /Prioritäts-ETF benötigt mindestens 500 abgeschlossene Bars; nach Zusammenführung wären es nur/, 'short Alpha Vantage history is rejected before installation and the next provider is tried');
assert.match(html, /await loadMarket\(\{force:true\}\);const currentSet=state\.sets\?\.\[asset\]/, 'manual priority refresh evaluates the returned data after the shared validation gate');
assert.match(html, /currentSet\?\.bars\?\.length>=500&&sessionMarketFetches\.get\(asset\)===currentSet\.fingerprint/, 'priority refresh success requires at least 500 current live bars');
assert.match(html, /Live aktualisiert · trainingsfähig/, 'priority status distinguishes model-eligible live data from short cached history');

assert.match(html, /selected==='auto'&&ETF_PRIORITY\.includes\(asset\)\)\s*\{\s*list=\[\.\.\.\(keyFor\('twelve'\)\?\['twelve'\]:\[\]\),'yahoo','stooq'\]/, 'automatic priority ETF refresh tries Twelve Data before rate-limited Yahoo and Stooq without paid providers');
assert.ok(html.includes("url:base+'&symbol='+encodeURIComponent(meta.exchangeSymbol)+'&mic_code='+encodeURIComponent(mic)"), 'Basic-plan exchange-symbol route is constrained to its XETRA MIC');
assert.match(html, /diagnostic:'INSUFFICIENT_HISTORY'/, 'portfolio run explicitly marks retained short histories as insufficient');
assert.match(html, /if\(set\.bars\.length<minimumBars\)[\s\S]*?continue;/, 'portfolio run skips training when retained history is below the exact training requirement');
assert.ok(html.includes('Unzureichende Historie: '), 'short-history diagnostic reports the actual bar count and required minimum');

console.log('PASS: all 16 ETFs, deterministic priority order, per-ETF refresh/training/assessment, diagnostics and CSV ordering');
