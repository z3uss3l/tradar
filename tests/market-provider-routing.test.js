'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const start=html.indexOf('function marketRoutes(asset){');
assert.notEqual(start,-1,'marketRoutes exists');
const end=html.indexOf('\nfunction marketLinks',start);
assert.ok(end>start,'marketRoutes boundary exists');
const routeSource=html.slice(start,end);
const elements={
  provider:{value:'auto'},
  symbol:{value:''},
  fallbacks:{checked:true},
  twelveKey:{value:'test-twelve-key'},
  alphaKey:{value:'test-alpha-key'}
};
const context={
  ASSETS:{'EUNL.DE':['iShares Core MSCI World UCITS','etf','EUR'],'XMAW.DE':['Xtrackers MSCI AC World Screened','etf','EUR'],'IQQE.DE':['iShares MSCI EM UCITS','etf','EUR'],SPY:['SPDR S&P 500','etf','USD'],GOLD:['Gold Futures','future','USD']},
  ETF_PRIORITY:['EUNL.DE','XMAW.DE','IQQE.DE'],
  ETF_META:{'EUNL.DE':{isin:'IE00B4L5Y983',exchangeSymbol:'EUNL',yahoo:'EUNL.DE'},'XMAW.DE':{isin:'IE00BGHQ0G80',exchangeSymbol:'XMAW',twelveMic:'XETR',yahoo:'XMAW.DE'},'IQQE.DE':{isin:'IE00B0M63177',exchangeSymbol:'IQQE',twelveMic:'XETR',yahoo:'IQQE.DE'}},
  $:id=>elements[id],
  keyFor:p=>elements[p==='alpha'?'alphaKey':'twelveKey'].value,
  marketSymbol:(asset,p,override='')=>override||asset,
  yahooBars:()=>[],
  csv:()=>[],
  alphaBars:()=>[],
  logs:[],
  log:(level,message)=>context.logs.push(message),
  encodeURIComponent,
  URL
};
vm.runInNewContext(routeSource+'\nthis.__routes=marketRoutes("EUNL.DE");',context);
const routes=context.__routes;
const alpha=routes.filter(r=>r.p==='alpha');
const twelve=routes.filter(r=>r.p==='twelve');
assert.equal(alpha.length,0,'Alpha Vantage Free compact is not routed for priority ETFs because every training run requires at least 500 bars');
assert.equal(twelve.length,0,'Twelve Data Basic must not route visible market series because this deployment has no verified commercial display authorization');
assert.ok(routes.some(r=>r.p==='yahoo')&&routes.some(r=>r.p==='stooq'),'German priority ETFs retain free Yahoo and Stooq routes');
elements.provider.value='alpha';
vm.runInNewContext(routeSource+'\nthis.__routes=marketRoutes("EUNL.DE");',context);
assert.equal(context.__routes.filter(r=>r.p==='alpha').length,0,'Priority ETFs do not use Alpha compact history even when selected explicitly');
elements.provider.value='twelve';elements.fallbacks.checked=false;
vm.runInNewContext(routeSource+'\nthis.__routes=marketRoutes("EUNL.DE");',context);
assert.equal(context.__routes.filter(r=>r.p==='twelve').length,0,'Explicit Twelve Data selection cannot route Basic data into the app without verified external-display authorization');
assert.equal(context.__routes.length,0,'With fallback disabled, unsupported German Twelve Data selection fails closed');
elements.provider.value='auto';elements.fallbacks.checked=true;
vm.runInNewContext(routeSource+'\nthis.__routes=marketRoutes("SPY");',context);
const explicitAlpha=context.__routes.filter(r=>r.p==='alpha');
assert.equal(explicitAlpha.length,0,'Alpha Vantage Free compact is disabled for every asset because its 100 bars cannot satisfy the 500-bar training minimum');
elements.provider.value='alpha';
vm.runInNewContext(routeSource+'\nthis.__routes=marketRoutes("SPY");',context);
assert.equal(context.__routes.filter(r=>r.p==='alpha').length,0,'Explicit Alpha Vantage selection also fails closed under the Free-only policy');
assert.ok(context.logs.some(m=>m.includes('höchstens 100 Tagesbars')&&m.includes('mindestens 500')),'Alpha Vantage route suppression explains the actual free-tier history limit');
assert.ok(context.__routes.some(r=>r.p==='yahoo')&&context.__routes.some(r=>r.p==='stooq'),'Unsupported Alpha selection can still use the keyless public fallbacks when enabled');
assert.doesNotMatch(html,/id=["']alphaTier["']|name=["']alphaTier["']|value=["']premium["']|function=TIME_SERIES_DAILY_ADJUSTED|outputsize=full|adjust=all/i,'No paid-tier selector or premium endpoint is present');
elements.provider.value='auto';
vm.runInNewContext(routeSource+'\nthis.__routes=marketRoutes("SPY");',context);
assert.equal(context.__routes.some(r=>r.p==='twelve'),false,'Twelve Data Basic remains disabled for US ETFs because external-display authorization is not verified');
vm.runInNewContext(routeSource+'\nthis.__routes=marketRoutes("GOLD");',context);
assert.equal(context.__routes.some(r=>r.p==='twelve'||r.p==='alpha'),false,'Free equity APIs are not called for futures');
assert.ok(routes.some(r=>r.p==='stooq'),'Stooq remains an independent fallback');
// No API keys: the two keyless public providers must remain routable.
for(const id of ['twelveKey','alphaKey'])elements[id].value='';
vm.runInNewContext(routeSource+'\nthis.__routes=marketRoutes("EUNL.DE");',context);
assert.deepEqual(Array.from(new Set(context.__routes.map(r=>r.p))),['yahoo','yahoo','stooq'].filter((p,i,a)=>a.indexOf(p)===i),
  'Without API keys, Yahoo Finance and Stooq remain the automatic ETF routes');
// Incremental refreshes request only the last seven days plus an overlap, not the full five-year history.
{
 const source=html.slice(html.indexOf('function marketDataFresh('),html.indexOf('\nasync function loadMarket',html.indexOf('function marketDataFresh(')));
 const context={dateNow:()=> '2026-12-17',URL,Date,isDisallowedLegacyProviderSource:set=>!!(set&&/twelve data/i.test(String(set.source||'')))};
 vm.runInNewContext(html.slice(html.indexOf('function fullMarketBackfillRoute('),html.indexOf('function incrementalMarketRoute('))+'\nthis.__full=fullMarketBackfillRoute;',context);
 vm.runInNewContext(source+'\nthis.__incremental=incrementalMarketRoute;',context);
 const last='2026-12-10';
 const yahoo=context.__incremental({p:'yahoo',url:'https://query1.finance.yahoo.com/v8/finance/chart/EUNL.DE?range=5y&interval=1d'},last);
 const adjustedYahoo=context.__incremental({p:'yahoo',url:'https://query1.finance.yahoo.com/v8/finance/chart/EUNL.DE?range=5y&interval=1d'},last,'adjusted');
 assert.equal(adjustedYahoo.incremental,false,'adjusted Yahoo history must be fully backfilled because corporate actions revise older bars');
 const adjustedBackfill=context.__full(adjustedYahoo,[{date:last}],45,Date.parse('2026-12-17T00:00:00Z'));
 assert.equal(new URL(adjustedBackfill.url).searchParams.has('range'),false);
 assert.equal(Number(new URL(adjustedBackfill.url).searchParams.get('period1')),Math.floor(Date.parse('2026-10-26T00:00:00Z')/1000));
 assert.equal(adjustedBackfill.incremental,false);
 const full=context.__full({p:'yahoo',url:'https://query1.finance.yahoo.com/v8/finance/chart/EUNL.DE?range=5y&interval=1d'},[{date:'2021-12-01'}],45,Date.parse('2026-12-17T00:00:00Z'));
 assert.equal(new URL(full.url).searchParams.has('range'),false);
 assert.equal(Number(new URL(full.url).searchParams.get('period1')),Math.floor(Date.parse('2021-10-17T00:00:00Z')/1000));
 assert.equal(full.backfillFrom,'2021-10-17');

 assert.equal(yahoo.incremental,true);
 assert.equal(new URL(yahoo.url).searchParams.has('range'),false);
 assert.equal(Number(new URL(yahoo.url).searchParams.get('period1')),Math.floor(Date.parse('2026-12-03T00:00:00Z')/1000));
 const stooq=context.__incremental({p:'stooq',url:'https://stooq.com/q/d/l/?s=eunl.de&i=d'},last);
 assert.equal(new URL(stooq.url).searchParams.get('d1'),'20261203');
 assert.equal(new URL(stooq.url).searchParams.get('d2'),'20261217');
 const twelve=context.__incremental({p:'twelve',url:'https://api.twelvedata.com/time_series?interval=1day&outputsize=5000&adjust=splits&symbol=EUNL'},last);
 assert.equal(new URL(twelve.url).searchParams.get('start_date'),'2026-12-03');
 assert.equal(new URL(twelve.url).searchParams.get('end_date'),'2026-12-17');
 assert.equal(new URL(twelve.url).searchParams.get('adjust'),'splits');
 assert.equal(new URL(twelve.url).searchParams.has('outputsize'),false,'Twelve Data incremental date-bounded requests omit outputsize so it cannot truncate the requested interval');
  const alpha=context.__incremental({p:'alpha',url:'https://www.alphavantage.co/query?function=TIME_SERIES_DAILY&symbol=EUNL.DEX&outputsize=compact&apikey=test'},last);
  assert.equal(alpha.incremental,true);
  assert.equal(new URL(alpha.url).searchParams.get('function'),'TIME_SERIES_DAILY','Alpha Vantage incremental refresh must retain the free daily endpoint');
  assert.equal(new URL(alpha.url).searchParams.get('outputsize'),'compact','Alpha Vantage incremental refresh uses the latest free compact window and merges it with the stored history');
}
// The provider timezone used for pre-install validation must also reach install().
{
 const start=html.indexOf('async function loadMarket(');
 const end=html.indexOf('\nfunction ',start);
 assert.ok(start>=0&&end>start,'loadMarket function boundary exists');
 const loader=html.slice(start,end);
 assert.match(loader,/timezone=raw\.__quanttrendTimezone\|\|marketTimezoneForAsset\(asset\)/,
   'loadMarket resolves the timezone from provider metadata or the asset exchange');
 assert.match(loader,/install\(raw,route\.source,basis,!forceReplace,asset,timezone\)/,
   'the exact validated provider timezone is passed into install rather than reusing a stale stored timezone');
}


{
 const start=html.indexOf('function hasUnverifiedAdjustedYahooVolume(');
 const end=html.indexOf('function validateFullBackfillCoverage(',start);
 assert.ok(start>=0&&end>start,'adjusted Yahoo volume integrity gate exists');
 const context={Date,isDisallowedLegacyProviderSource:set=>!!(set&&/twelve data/i.test(String(set.source||'')))};
 vm.runInNewContext(html.slice(start,end)+'\nthis.fresh=marketDataFresh;this.bad=hasUnverifiedAdjustedYahooVolume;',context);
 const recent=new Date(Date.now()-86400000).toISOString().slice(0,10);
 const legacy={source:'Yahoo Finance',basis:'adjusted',bars:[{date:recent,volume:1000}]};
 assert.equal(context.bad(legacy),true);
 assert.equal(context.fresh(legacy),false,'legacy adjusted series with raw volume must force a refresh');
 const corrected={source:'Yahoo Finance',basis:'adjusted',bars:[{date:recent,volume:null}]};
 assert.equal(context.bad(corrected),false);
 assert.equal(context.fresh(corrected),true,'adjusted series with unknown volume basis can be considered fresh');
}
assert.ok(html.includes('Training gesperrt: gespeicherte adjustierte Yahoo-/Alpha-/Twelve-Data-Kurse'),'manual training rejects legacy mixed-basis adjusted data');
assert.match(html,/UNVERIFIED_ADJUSTED_VOLUME/,'portfolio recommendations fail closed on legacy adjusted series with raw volume');
assert.match(html,/result=\(\)=>\{const set=state\.sets\[state\.asset\];return isDisallowedLegacyProviderSource\(set\)\|\|hasUnverifiedAdjustedYahooVolume\(set\)\?null:state\.results\[state\.asset\]\}/,'stale model results are hidden for disallowed Twelve Data or mixed-basis adjusted data');
assert.match(html,/!isDisallowedLegacyProviderSource\(set\)&&!hasUnverifiedAdjustedYahooVolume\(set\)&&res\.fingerprint/,'portfolio backtests exclude disallowed Twelve Data and mixed-basis adjusted data');
assert.ok(html.includes("p.volumeBasis!==undefined||!(p.basis==='adjusted'&&/(?:yahoo|alpha|twelve)/i.test(String(p.source||'')))"));
assert.ok(html.includes("!isDisallowedLegacyProviderSource(state.sets?.[asset])&&!isDisallowedLegacyProviderSource({source:p.source})&&p.volumeBasis!=='unverified'"),
 'prospective champion metrics exclude disallowed current and historical Twelve Data records plus mixed-basis adjusted data');

assert.match(html,/const coverage=validateFullBackfillCoverage\(old\.bars,checked\.bars\)/,'adjusted Yahoo refresh verifies full historical coverage before replacement');
{
 const start=html.indexOf('async function loadMarket(');
 const end=html.indexOf('function sourceSlot(',start);
 const load=html.slice(start,end);
 const basisGate=load.indexOf('if(!marketBasisCompatible(state.sets[asset],basis))');
 const coverageGate=load.indexOf('validateFullBackfillCoverage(old.bars,checked.bars)');
 const fallbackBasisGate=load.indexOf('if(!marketBasisCompatible(state.sets[asset],basis))',basisGate+1);
 const fallbackCoverageGate=load.indexOf('validateFullBackfillCoverage(current?.bars,checked.bars)');
 assert.ok(start>=0&&end>start,'market loader source is available');
 assert.ok(basisGate>=0&&coverageGate>basisGate,'incoming basis is validated before primary full-backfill coverage');
 assert.ok(fallbackBasisGate>basisGate&&fallbackCoverageGate>fallbackBasisGate,'fallback basis is validated before fallback full-backfill coverage');
}

console.log('Market provider routing: Alpha/Twelve API-key routes disabled by free-tier history/licensing limits; Yahoo/Stooq and Binance fallbacks preserved');

// Yahoo daily timestamps identify exchange-local midnight; converting them as UTC dates shifts XETRA bars.
{
 const start=html.indexOf('function dateInTimezone(');
 const helperEnd=html.indexOf('function marketTimezoneForAsset(',start);
 const yahooStart=html.indexOf('function yahooBars(');
 const end=html.indexOf('function alphaBars(',yahooStart);
 assert.ok(start>=0&&helperEnd>start&&yahooStart>0&&end>yahooStart,'exchange timezone and Yahoo parser helpers exist');
 const source=html.slice(start,helperEnd)+html.slice(yahooStart,end)+'\nthis.__yahooBars=yahooBars;';
 const context={log:()=>{},Intl,Date,Number,Array,Error,Object};
 vm.runInNewContext(source,context);
 const payload={chart:{result:[{meta:{exchangeTimezoneName:'Europe/Berlin'},timestamp:[Date.parse('2026-01-05T23:00:00Z')/1000,Date.parse('2026-01-06T23:00:00Z')/1000],indicators:{quote:[{open:[100,101],high:[102,103],low:[99,100],close:[101,102],volume:[1000,1100]}]}}]}};
 const parsed=context.__yahooBars(payload);
 assert.deepEqual(Array.from(parsed,row=>row.date),['2026-01-06','2026-01-07']);
 assert.equal(parsed.__quanttrendTimezone,'Europe/Berlin');
 const adjustedPayload={chart:{result:[{meta:{exchangeTimezoneName:'Europe/Berlin'},timestamp:[Date.parse('2026-01-05T23:00:00Z')/1000],indicators:{quote:[{open:[100],high:[102],low:[99],close:[101],volume:[1000]}],adjclose:[{adjclose:[95]}]}}]}};
 const adjusted=context.__yahooBars(adjustedPayload);
 assert.equal(adjusted.__quanttrendBasis,'adjusted');
 assert.equal(adjusted[0].volume,null,'adjusted Yahoo OHLC must not expose unadjusted share volume');
 assert.equal(adjusted[0].rawVolume,1000,'as-traded volume remains available for lossless archival');
 // Yahoo may omit Adj-Close on today's still-forming bar. Completed adjusted history remains valid.
 const now=Date.now(),berlinToday=context.__yahooBars({chart:{result:[{meta:{exchangeTimezoneName:'Europe/Berlin'},timestamp:[Math.floor((now-86400000)/1000),Math.floor(now/1000)],indicators:{quote:[{open:[100,101],high:[102,103],low:[99,100],close:[101,102],volume:[1000,1100]}],adjclose:[{adjclose:[95]}]}}]}});
 assert.equal(berlinToday.__quanttrendBasis,'adjusted','missing Adj-Close on the current session does not invalidate completed adjusted bars');
 assert.equal(berlinToday[0].close,95,'completed historical OHLC uses the actual adjusted close factor');
 assert.equal(berlinToday[0].volume,null,'adjusted historical volume remains explicitly unknown');

}

// Failed adjusted Yahoo backfills are persisted with bounded exponential cooldowns per asset/provider.
{
 const start=html.indexOf("const MARKET_BACKFILL_RETRY_STORAGE=");
 const end=html.indexOf("function marketDataFresh(",start);
 assert.ok(start>=0&&end>start,'persistent Yahoo backfill retry helpers exist');
 const values=new Map();
 const localStorage={getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,value)};
 const context={localStorage,Map,Date,JSON,Math,Number,String};
 vm.runInNewContext(html.slice(start,end)+'\\nthis.remaining=marketBackfillRetryRemaining;this.defer=deferMarketBackfill;this.clear=clearMarketBackfillRetry;',context);
 const now=Date.parse('2026-12-30T20:00:00Z');
 const first=context.defer('XMAW.DE','yahoo','Adj-Close fehlt',now);
 assert.equal(first.retryAfter-now,15*60*1000,'first failed full backfill receives a 15-minute cooldown');
 assert.equal(context.remaining('XMAW.DE','yahoo',now+60*1000),14*60*1000,'cooldown persists in localStorage');
 assert.equal(context.remaining('EUNL.DE','yahoo',now+60*1000),0,'cooldown is isolated per asset');
 const second=context.defer('XMAW.DE','yahoo','Backfill coverage mismatch',now+16*60*1000);
 assert.equal(second.retryAfter-(now+16*60*1000),30*60*1000,'repeated failures use bounded exponential backoff');
 context.clear('XMAW.DE','yahoo');
 assert.equal(context.remaining('XMAW.DE','yahoo',now+17*60*1000),0,'successful full backfill clears its retry cooldown');
}
// Incremental OHLC updates must have at least two matching bars and stay within the 0.5% revision tolerance.
{
 const start=html.indexOf('function validateIncrementalOverlap(');
 const end=html.indexOf('function incrementalMarketRoute(',start);
 assert.ok(start>=0&&end>start,'incremental overlap validator exists');
 const context={Map,Number,Math};
 vm.runInNewContext(html.slice(start,end)+'\nthis.check=validateIncrementalOverlap;',context);
 const oldBars=Array.from({length:5},(_,i)=>({date:'2026-01-0'+(i+1),open:100+i,high:102+i,low:99+i,close:101+i}));
 const matching=oldBars.slice(3).map((bar,i)=>({...bar,close:bar.close+(i===0?.1:0)}));
 assert.equal(context.check(oldBars,matching).ok,true,'consistent overlapping OHLC values are accepted');
 assert.equal(context.check(oldBars,matching.slice(0,1)).ok,false,'one overlapping bar is insufficient');
 const revised=oldBars.slice(3).map(bar=>({...bar,close:bar.close*1.01}));
 const mismatch=context.check(oldBars,revised);
 assert.equal(mismatch.ok,false,'historical OHLC revisions above 0.5% are rejected');
 assert.match(mismatch.reason,/CLOSE/);
}

{
 const start=html.indexOf('function marketSymbol(');
 const end=html.indexOf('function keyFor(',start);
 assert.ok(start>=0&&end>start,'market symbol mapper exists');
 const context={};
 vm.runInNewContext(html.slice(start,end)+'\nthis.map=marketSymbol;',context);
 assert.equal(context.map('OIL','yahoo'),'BZ=F');
 assert.equal(context.map('OIL','stooq'),'bz.f');
 assert.match(html,/if\(asset==='GOLD'\|\|asset==='OIL'\)return 'America\/Chicago'/);
 console.log('Brent provider symbol and timezone mapping: consistent with CME BZ futures');
}

{
 const start=html.indexOf('function validateFullBackfillCoverage(');
 const end=html.indexOf('function validateIncrementalOverlap(',start);
 assert.ok(start>=0&&end>start,'full-backfill coverage validator exists');
 const context={Set,Array};
 vm.runInNewContext(html.slice(start,end)+'\nthis.check=validateFullBackfillCoverage;',context);
 const oldBars=Array.from({length:5},(_,i)=>({date:'2026-01-0'+(i+1)}));
 const complete=oldBars.concat([{date:'2026-01-06'}]);
 assert.equal(context.check(oldBars,complete).ok,true,'complete full-history coverage is accepted');
 const missing=[oldBars[0],oldBars[1],oldBars[3],oldBars[4],{date:'2026-01-06'}];
 const rejected=context.check(oldBars,missing);
 assert.equal(rejected.ok,false,'same-size backfill with a missing interior trading date is rejected');
 assert.equal(rejected.missing,1);
}


// Imported Alpha Vantage responses may contain adjusted OHLC; this parser compatibility does not enable a paid provider route.

{
 const start=html.indexOf('function alphaBars(');
 const end=html.indexOf('function binanceBars(',start);
 assert.ok(start>=0&&end>start,'Alpha Vantage parser exists');
 const context={Object,Number,Error};
 vm.runInNewContext(html.slice(start,end)+'\nthis.parse=alphaBars;',context);
 const adjusted=context.parse({'Time Series (Daily)':{'2026-01-02':{'1. open':'100','2. high':'110','3. low':'90','4. close':'100','5. adjusted close':'95','6. volume':'1000','7. dividend amount':'0.5','8. split coefficient':'1.0'}}},true);
 assert.equal(adjusted.__quanttrendBasis,'adjusted');
 assert.equal(adjusted[0].open,95);
 assert.equal(adjusted[0].high,104.5);
 assert.equal(adjusted[0].low,85.5);
 assert.equal(adjusted[0].close,95);
 assert.equal(adjusted[0].volume,null,'adjusted OHLC must not retain raw-share volume in a different price basis');
 assert.equal(adjusted[0].rawVolume,1000,'as-traded Alpha volume remains available for archival');
 const raw=context.parse({'Time Series (Daily)':{'2026-01-02':{'1. open':'100','2. high':'110','3. low':'90','4. close':'100','5. volume':'1000'}}},false);
 assert.equal(raw.__quanttrendBasis,'raw');
 assert.equal(raw[0].close,100);
 const missingVolume=context.parse({'Time Series (Daily)':{'2026-01-02':{'1. open':'100','2. high':'110','3. low':'90','4. close':'100','5. adjusted close':'95','6. volume':undefined}}},true);
 assert.equal(missingVolume[0].volume,null,'missing provider volume remains unknown instead of becoming NaN');
 assert.throws(()=>context.parse({'Time Series (Daily)':{'2026-01-02':{'1. open':'100','2. high':'110','3. low':'90','4. close':'100','5. volume':'1000'}}},true),/keine vollständigen Adjusted-Close-Werte/);
}


// Yahoo query1/query2 are one provider quota; a 429 on either host blocks both.
{
 const start=html.indexOf('function providerCircuitKey(');
 const end=html.indexOf('\nasync function fetchGdelt',start);
 assert.ok(start>=0&&end>start,'Yahoo circuit-key boundary exists');
 const context={circuit:new Map(),gdeltStore:()=>{},fault:(code,message)=>Object.assign(new Error(message),{code})};
 vm.runInNewContext(html.slice(start,end)+'\nthis.__key=providerCircuitKey;this.__limit=rateLimit;',context);
 assert.equal(context.__key('query1.finance.yahoo.com'),'yahoo-finance');
 assert.equal(context.__key('query2.finance.yahoo.com'),'yahoo-finance');
 assert.equal(context.__key('stooq.com'),'stooq.com');
 context.__limit('query1.finance.yahoo.com',Date.now()+60000);
 assert.ok(context.circuit.has('yahoo-finance'));
 assert.equal(context.circuit.has('query1.finance.yahoo.com'),false);
 assert.match(html,/circuit\.get\(providerCircuitKey\(u\.host\)\)\|\|circuit\.get\(u\.host\)/);
}

// Yahoo's adapter resolves the real basis after parsing; an adjusted stored series remains incrementally compatible.
{
 const start=html.indexOf('function sameMarketSeries(');
 const end=html.indexOf('\nfunction marketDataFresh',start);
 assert.ok(start>=0&&end>start,'market series compatibility helper exists');
 const context={};
 vm.runInNewContext(html.slice(start,end)+'\nthis.__same=sameMarketSeries;',context);
 const route={p:'yahoo',source:'Yahoo Finance EUNL.DE',basis:'unknown'};
 assert.equal(context.__same({source:route.source,basis:'adjusted'},route),true);
 assert.equal(context.__same({source:route.source,basis:'unknown'},route),true);
 assert.equal(context.__same({source:route.source,basis:'raw'},route),false);
 assert.equal(context.__same({source:'Stooq EUNL.DE',basis:'unknown'},route),false);
 assert.equal(context.__same({source:'Twelve Data EUNL',basis:'adjusted'},{p:'twelve',source:'Twelve Data EUNL',basis:'unknown'}),false);
}


// A provider fallback may not replace an adjusted stored series with raw or unknown OHLC.
{
 const start=html.indexOf('function marketBasisCompatible(');
 const end=html.indexOf('\nfunction marketDataFresh',start);
 assert.ok(start>=0&&end>start,'market basis compatibility helper exists');
 const context={};
 vm.runInNewContext(html.slice(start,end)+'\nthis.__canReplace=marketBasisCompatible;',context);
 assert.equal(context.__canReplace({basis:'adjusted'},'adjusted'),true);
 assert.equal(context.__canReplace({basis:'adjusted'},'raw'),false);
 assert.equal(context.__canReplace({basis:'adjusted'},'unknown'),false);
 assert.equal(context.__canReplace({basis:'raw'},'unknown'),true);
}


// German-listed ETFs must explain why the Twelve Data Basic free tier is ineligible.
{
 const start=html.indexOf('function marketAccessHints()');
 const end=html.indexOf('\nfunction renderDataPreflight',start);
 assert.ok(start>=0&&end>start,'market access hint function boundary exists');
 const elements={provider:{value:'auto'},symbol:{value:''},fallbacks:{checked:true}};
 const context={state:{asset:'EUNL.DE'},ASSETS:{'EUNL.DE':['iShares Core MSCI World UCITS','etf','EUR'],GOLD:['Gold','future','USD']},ETF_META:{'EUNL.DE':{}},ETF_PRIORITY:['EUNL.DE'],$:id=>elements[id],keyFor:()=>''};
 vm.runInNewContext(html.slice(start,end)+'\nthis.hints=marketAccessHints;',context);
 elements.provider.value='twelve';
 const hints=context.hints().join(' ');
 assert.match(hints,/Twelve Data Basic/,'German ETF explains that the Basic plan is not licensed for display');
 assert.match(hints,/persönliche\/interne Nutzung/,'German ETF explains the Basic license restriction');
 assert.match(hints,/externe Anzeige/,'German ETF explains that external app display requires separate commercial authorization');
 assert.doesNotMatch(hints,/API-Key fehlt/,'A missing-key warning must not suggest that adding a Basic key enables XETRA');
 elements.fallbacks.checked=false;
 assert.match(context.hints().join(' '),/Aktivieren Sie Alternativen/,'Explicit Alpha/Twelve selection explains that keyless fallbacks require the alternatives toggle');
 elements.fallbacks.checked=true;
 elements.provider.value='alpha';
 assert.match(context.hints().join(' '),/100 Tagesbars/,'Alpha Vantage selection explains why Free compact history is insufficient for training');
 elements.provider.value='auto';
 context.state.asset='GOLD';
 context.ETF_META={};
 assert.deepEqual(Array.from(context.hints()),[],'unsupported futures do not show irrelevant API-key guidance');
}

// All chunks of one Event API batch must share one catalog and guard identity.
{
 const start=html.indexOf('function eventBatchIdentity(');
 const end=html.indexOf('\nasync function syncEventsServer',start);
 assert.ok(start>=0&&end>start,'event batch identity helper boundaries exist');
 const context={Array,Set,String,Error,RegExp};
 vm.runInNewContext(html.slice(start,end)+'\nthis.identity=eventBatchIdentity;',context);
 const sha='a'.repeat(64);
 const valid=context.identity([
  {catalog_version:'11.3.0',catalog_sha256:sha,event_guard:{mode:'paper'}},
  {catalog_version:'11.3.0',catalog_sha256:sha,event_guard:{mode:'paper'}}
 ]);
 assert.equal(valid.catalog_version,'11.3.0');
 assert.equal(valid.catalog_sha256,sha);
 assert.equal(valid.mode,'paper');
 assert.throws(()=>context.identity([
  {catalog_version:'11.3.0',catalog_sha256:sha,event_guard:{mode:'paper'}},
  {catalog_version:'11.3.1',catalog_sha256:'b'.repeat(64),event_guard:{mode:'paper'}}
 ]),/wechselte/,'catalog replacement during chunk processing must reject the entire batch');
 assert.throws(()=>context.identity([
  {catalog_version:'11.3.0',catalog_sha256:sha,event_guard:{mode:'paper'}},
  {catalog_version:'11.3.0',catalog_sha256:sha,event_guard:{mode:'live'}}
 ]),/wechselte/,'mixed guard modes must reject the entire batch');
 assert.throws(()=>context.identity([
  {catalog_version:'11.3.0',catalog_sha256:sha,event_guard:{mode:'paper'}},
  {catalog_version:'11.3.0',catalog_sha256:sha}
 ]),/wechselte|vollständige Katalog/,'a chunk without a guard identity must fail closed');
}

// Free API quota reservations are persistent, per-key, conservative, and fail closed.
{
 const start=html.indexOf('const FREE_PROVIDER_QUOTAS=');
 const end=html.indexOf('async function reserveProviderRequest(',start);
 assert.ok(start>=0&&end>start,'free-provider quota helper boundaries exist');
 const store=new Map();
 const localStorage={getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v)};
 const context={localStorage,Date,JSON,Object,Array,Number,Math,String,fault:(code,message)=>Object.assign(new Error(message),{code})};
 vm.runInNewContext(html.slice(start,end)+'\nthis.reserve=reserveFreeProviderRequest;',context);
 const now=Date.parse('2026-12-28T00:00:00Z');
 const alphaNow=Date.parse('2026-12-28T23:57:00Z');
 for(let i=0;i<20;i++)context.reserve('alpha','alpha-key',alphaNow+i*15000);
 assert.throws(()=>context.reserve('alpha','alpha-key',alphaNow+5*60000),/Tagesbudget/,'Alpha Vantage rolling 24-hour budget remains enforced across UTC midnight');
 assert.throws(()=>context.reserve('alpha','alpha-key',alphaNow+86400000-1),/Tagesbudget/,'Alpha Vantage uses a rolling 24-hour safety window');
 assert.equal(context.reserve('alpha','different-alpha-key',alphaNow).dailyUsed,1,'quota counters are isolated by API key');
 const fresh=new Map(),storage2={getItem:k=>fresh.get(k)||null,setItem:(k,v)=>fresh.set(k,v)};
 const c2={...context,localStorage:storage2};
 vm.runInNewContext(html.slice(start,end)+'\nthis.reserve=reserveFreeProviderRequest;',c2);
 for(let i=0;i<7;i++)c2.reserve('twelve','twelve-key',now);
 assert.throws(()=>c2.reserve('twelve','twelve-key',now),/pro Minute/,'Twelve Data stops at seven requests per minute, below the Basic limit of eight');
 const batch=c2.reserve('twelve','twelve-batch-key',now,3);
 assert.equal(batch.minuteUsed,3,'Twelve Data multi-symbol calls reserve one credit per requested symbol');
 assert.equal(batch.dailyUsed,3,'Twelve Data daily usage counts per-symbol credits, not HTTP requests');
 assert.throws(()=>c2.reserve('twelve','twelve-batch-key',now,6),/pro Minute/,'Multi-symbol calls cannot exceed the remaining per-minute credit budget');
 for(let i=0;i<700;i++)c2.reserve('twelve','twelve-daily-key',now+i*60000);
 assert.throws(()=>c2.reserve('twelve','twelve-daily-key',now+700*60000),/Tagesbudget/,'Twelve Data stops at 700 daily credits, below the Basic limit of 800');
 assert.match(html,/await reserveProviderRequest\('alpha'/,'Alpha requests reserve quota before network dispatch');
 assert.match(html,/await reserveProviderRequest\('twelve',[\s\S]{0,180}Math\.max\(1,symbolCount\)/,'Twelve Data reserves credits for every requested symbol before network dispatch');

const reserveStart=html.indexOf('async function reserveProviderRequest(');
const reserveEnd=html.indexOf('function defaultMarketRelayProxy',reserveStart);
assert.ok(reserveStart>=0&&reserveEnd>reserveStart,'provider quota lock wrapper boundaries exist');
const reserveSource=html.slice(reserveStart,reserveEnd);
assert.match(reserveSource,/navigator\.locks\.request/,'API quota reservation is serialized across same-origin tabs');
assert.match(reserveSource,/QUOTA_LOCK/,'provider requests fail closed when Web Locks are unavailable');
assert.doesNotMatch(reserveSource,/return reserve\(\)/,'there is no unlocked localStorage read-modify-write fallback');

}

// API keys persist in local settings, survive backup restore, and never enter portable backups.
{
 const saveStart=html.indexOf('function settingsSave()'),saveEnd=html.indexOf('\nfunction validateTrainingEngineSource',saveStart);
 const applyStart=html.indexOf('function applySettings()'),applyEnd=html.indexOf('\nfunction bind()',applyStart);
 assert.ok(saveStart>=0&&saveEnd>saveStart&&applyStart>=0&&applyEnd>applyStart,'settings persistence functions exist');
 assert.match(html.slice(saveStart,saveEnd),/alphaKey.*twelveKey/,'settingsSave persists both API keys');
 assert.match(html.slice(applyStart,applyEnd),/alphaKey.*twelveKey/,'applySettings restores both API keys');
 assert.match(html,/delete backupState\.settings\.alphaKey;delete backupState\.settings\.twelveKey/,'portable backup excludes both API keys');
 assert.match(html,/localApiKeys=.*alphaKey.*twelveKey/,'backup restore preserves the locally stored API keys');
 const syncStart=html.indexOf('async function syncToServer()'),syncEnd=html.indexOf('\nfunction bindServerSync',syncStart);
 assert.ok(syncStart>=0&&syncEnd>syncStart,'server sync function exists');
 assert.match(html.slice(syncStart,syncEnd),/const syncState=structuredClone\(state\);if\(syncState\.settings\)\{delete syncState\.settings\.alphaKey;delete syncState\.settings\.twelveKey;\}/,'server sync excludes both local API keys');
 assert.doesNotMatch(html,/id=["']alphaTier["']|name=["']alphaTier["']|value=["']premium["']|function=TIME_SERIES_DAILY_ADJUSTED|outputsize=full|adjust=all/i,'UI and routing contain no paid-tier selection or endpoint');
}


// Hosted HTTPS builds automatically use the same-origin PHP relay for keyless market-data providers.
{
 const start=html.indexOf('function defaultMarketRelayProxy(');
 const end=html.indexOf('async function fetchText',start);
 assert.ok(start>=0&&end>start,'default same-origin relay helper boundaries exist');
 const context={URL};
 vm.runInNewContext(html.slice(start,end)+';this.__relay=defaultMarketRelayProxy;',context);
 const relay=(url,href)=>context.__relay(url,href);
 const hosted='https://quanttrend-preview.example/';
 const expected='https://quanttrend-preview.example/relay.php?url=';
 assert.equal(relay('https://query1.finance.yahoo.com/v8/finance/chart/EUNL.DE?range=5y&interval=1d',hosted),expected,
   'Yahoo chart requests use the same-origin relay on HTTPS hosting');
 assert.equal(relay('https://query2.finance.yahoo.com/v8/finance/chart/EUNL.DE?range=5y&interval=1d',hosted),expected,
   'Yahoo secondary chart host uses the same-origin relay');
 assert.equal(relay('https://stooq.com/q/d/l/?s=eunl.de&i=d',hosted),expected,
   'Stooq CSV requests use the same-origin relay on HTTPS hosting');
 assert.equal(relay('https://www.alphavantage.co/query?function=TIME_SERIES_DAILY&symbol=SPY&apikey=test',hosted),'',
   'Alpha Vantage API-key requests remain direct');
 assert.equal(relay('https://api.twelvedata.com/time_series?symbol=EUNL&apikey=test',hosted),'',
   'Twelve Data API-key requests remain direct');
 assert.equal(relay('https://query1.finance.yahoo.com/v8/finance/chart/EUNL.DE?token=test',hosted),'',
   'Any credential-bearing query bypasses automatic relay routing');
 assert.equal(relay('https://api.gdeltproject.org/api/v2/doc/doc?query=test',hosted),'',
   'Unrelated public data providers are not silently rerouted');
 assert.equal(relay('https://query1.finance.yahoo.com.evil.example/v8/finance/chart/EUNL.DE?range=5y',hosted),'',
   'Host suffix lookalikes are not trusted');
 assert.equal(relay('https://query1.finance.yahoo.com/v8/finance/chart/EUNL.DE?range=5y','http://trade.erdgebunden.de/'),
   '',
   'Remote HTTP origins never auto-proxy market requests');
 assert.equal(relay('https://query1.finance.yahoo.com/v8/finance/chart/EUNL.DE?range=5y','http://localhost:8765/app/index.html'),
   'http://localhost:8765/app/relay.php?url=',
   'Loopback development servers may use their same-origin relay over HTTP');
 assert.equal(relay('https://query1.finance.yahoo.com/v8/finance/chart/EUNL.DE?range=5y','file:///tmp/index.html'),'',
   'file:// builds do not assume a PHP relay exists');
 assert.ok(html.includes("proxy=configuredProxy||(!sensitive?defaultMarketRelayProxy(url,location.href):'')"),
   'A user-configured proxy overrides the safe automatic default');
 assert.ok(html.includes('if(!r.ok&&target!==url&&[404,405,501].includes(r.status))'),
   'Static hosts without PHP retain the existing direct-provider fallback');
}


// Credentials and private server sync are disabled on remote insecure HTTP origins.
{
 const start=html.indexOf('function isSecureAppOrigin(');
 const end=html.indexOf('const SECURE_APP_ORIGIN',start);
 assert.ok(start>=0&&end>start,'secure app-origin helper boundaries exist');
 const context={URL};
 vm.runInNewContext(html.slice(start,end)+';this.__secure=isSecureAppOrigin;',context);
 const secure=href=>context.__secure(href);
 assert.equal(secure('https://trade.erdgebunden.de/'),true,'HTTPS origins are trusted');
 assert.equal(secure('file:///home/user/tradar/index.html'),true,'local file builds remain usable');
 assert.equal(secure('http://localhost:8765/'),true,'localhost development remains usable');
 assert.equal(secure('http://127.0.0.1:8765/'),true,'IPv4 loopback remains usable');
 assert.equal(secure('http://[::1]:8765/'),true,'IPv6 loopback remains usable');
 assert.equal(secure('http://trade.erdgebunden.de/'),false,'remote HTTP origins are not trusted');
 assert.equal(secure('http://localhost.evil.example/'),false,'lookalike hostnames are not trusted');
 assert.equal(secure('ftp://trade.erdgebunden.de/'),false,'non-web protocols are not trusted');
 const syncStart=html.indexOf('function isSecureSyncOrigin(');
 const syncEnd=html.indexOf('const SECURE_APP_ORIGIN',syncStart);
 assert.ok(syncStart>=0&&syncEnd>syncStart,'secure sync-origin helper boundaries exist');
 const syncContext={URL};
 vm.runInNewContext(html.slice(syncStart,syncEnd)+';this.__secureSync=isSecureSyncOrigin;',syncContext);
 const secureSync=href=>syncContext.__secureSync(href);
 assert.equal(secureSync('https://trade.erdgebunden.de/'),true,'HTTPS allows private sync');
 assert.equal(secureSync('http://localhost:8765/'),true,'loopback allows local sync');
 assert.equal(secureSync('file:///home/user/tradar/index.html'),false,'file builds do not enable server sync');
 assert.equal(secureSync('http://trade.erdgebunden.de/'),false,'remote HTTP does not enable private sync');
 assert.match(html,/function keyFor\(p\)\{if\(!SECURE_APP_ORIGIN\)return ''/,
   'API provider keys are not used on remote insecure origins');
 const serverSyncStart=html.indexOf('async function syncToServer(){');
 const serverSyncEnd=html.indexOf('function bindServerSync',serverSyncStart);
 assert.ok(serverSyncStart>=0&&serverSyncEnd>serverSyncStart,'server sync function boundaries exist');
 assert.match(html.slice(serverSyncStart,serverSyncEnd),/if\(!SECURE_SYNC_ORIGIN\)throw Error/,
   'private server synchronization fails closed on remote insecure origins and file builds');
 assert.match(html,/id="insecureOriginWarning"/,'remote insecure origins display a visible warning');
 assert.match(html,/for\(const id of \['apiKey','alphaKey','twelveKey'\]\)/,
   'API key controls are disabled on remote insecure origins');
 assert.match(html,/for\(const id of \['syncToken','syncPull','syncPush'\]\)/,
   'private sync controls are disabled unless HTTPS or loopback is used');
}

assert.match(html,/Yahoo adjusted OHLC \(Adj-Close-Faktor; Volumen bleibt unbekannt; historisch revidierbar\)/,
 'adjusted Yahoo OHLC explicitly discloses unavailable volume basis in the local bridge UI');
