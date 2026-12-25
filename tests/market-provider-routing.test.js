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
  ASSETS:{'EUNL.DE':['iShares Core MSCI World UCITS','etf','EUR'],'XMAW.DE':['Xtrackers MSCI AC World Screened','etf','EUR'],'IQQE.DE':['iShares MSCI EM UCITS','etf','EUR']},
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
assert.equal(alpha.length,0,'Alpha Vantage compact history is excluded from automatic priority-ETF routing because 100 bars cannot satisfy the 500-bar gate');
assert.ok(context.logs.some(m=>m.includes('übersprungen')&&m.includes('mindestens 500')),'Priority routing explains why Alpha Vantage Free Tier is skipped');
assert.equal(twelve.length,2,'Twelve Data tries both exchange symbol and ISIN for German ETF');
elements.provider.value='alpha';
vm.runInNewContext(routeSource+'\nthis.__routes=marketRoutes("EUNL.DE");',context);
const explicitAlpha=context.__routes.filter(r=>r.p==='alpha');
assert.equal(explicitAlpha.length,1,'Alpha Vantage remains available when explicitly selected');
assert.equal(new URL(explicitAlpha[0].url).searchParams.get('symbol'),'EUNL.DEX','Explicit Alpha Vantage uses the XETRA ticker suffix');
assert.equal(new URL(explicitAlpha[0].url).searchParams.get('outputsize'),'compact','Explicit Alpha Vantage stays within the free-tier compact history limit');
elements.provider.value='auto';
assert.equal(new URL(twelve[0].url).searchParams.get('symbol'),'EUNL',
  'Twelve Data first tries the exchange symbol');
assert.equal(new URL(twelve[1].url).searchParams.get('symbol'),'IE00B4L5Y983',
  'Twelve Data uses the documented symbol parameter for the optional ISIN-access fallback');
assert.equal(new URL(twelve[1].url).searchParams.has('isin'),false,
  'Twelve Data does not send an unsupported standalone isin query parameter');
assert.equal(new URL(twelve[0].url).searchParams.get('mic_code'),'XETR',
  'Twelve Data receives the documented XETRA MIC code');
assert.match(twelve[0].source,/XETR/,'Provider diagnostics identify the XETRA listing');
for(const [asset,symbol,mic] of [['EUNL.DE','EUNL','XETR'],['XMAW.DE','XMAW','XETR'],['IQQE.DE','IQQE','XETR']]){
  vm.runInNewContext(routeSource+'\nthis.__routes=marketRoutes('+JSON.stringify(asset)+');',context);
  const twelveRoutes=context.__routes.filter(r=>r.p==='twelve');
  assert.equal(twelveRoutes.length,2,'Twelve Data has symbol and ISIN fallback routes for '+asset);
  assert.equal(new URL(twelveRoutes[0].url).searchParams.get('symbol'),symbol,asset+' first uses its exchange symbol');
  assert.equal(new URL(twelveRoutes[0].url).searchParams.get('mic_code'),mic,asset+' symbol route uses its provider MIC');
  assert.equal(new URL(twelveRoutes[1].url).searchParams.get('symbol'),context.ETF_META[asset].isin,asset+' second route uses the symbol parameter for the ISIN-access fallback');
  assert.equal(new URL(twelveRoutes[1].url).searchParams.has('mic_code'),false,asset+' ISIN route remains unconstrained by a potentially mismatched MIC');
}
assert.ok(routes.some(r=>r.p==='stooq'),'Stooq remains an independent fallback');
// No API keys: the two keyless public providers must remain routable.
for(const id of ['twelveKey','alphaKey'])elements[id].value='';
vm.runInNewContext(routeSource+'\nthis.__routes=marketRoutes("EUNL.DE");',context);
assert.deepEqual(Array.from(new Set(context.__routes.map(r=>r.p))),['yahoo','yahoo','stooq'].filter((p,i,a)=>a.indexOf(p)===i),
  'Without API keys, Yahoo Finance and Stooq remain the automatic ETF routes');
// Incremental refreshes request only the last seven days plus an overlap, not the full five-year history.
{
 const source=html.slice(html.indexOf('function marketDataFresh('),html.indexOf('\nasync function loadMarket',html.indexOf('function marketDataFresh(')));
 const context={dateNow:()=> '2026-12-17',URL,Date};
 vm.runInNewContext(source+'\nthis.__incremental=incrementalMarketRoute;',context);
 const last='2026-12-10';
 const yahoo=context.__incremental({p:'yahoo',url:'https://query1.finance.yahoo.com/v8/finance/chart/EUNL.DE?range=5y&interval=1d'},last);
 assert.equal(yahoo.incremental,true);
 assert.equal(new URL(yahoo.url).searchParams.has('range'),false);
 assert.equal(Number(new URL(yahoo.url).searchParams.get('period1')),Math.floor(Date.parse('2026-12-03T00:00:00Z')/1000));
 const stooq=context.__incremental({p:'stooq',url:'https://stooq.com/q/d/l/?s=eunl.de&i=d'},last);
 assert.equal(new URL(stooq.url).searchParams.get('d1'),'20261203');
 assert.equal(new URL(stooq.url).searchParams.get('d2'),'20261217');
 const twelve=context.__incremental({p:'twelve',url:'https://api.twelvedata.com/time_series?interval=1day&outputsize=5000&symbol=EUNL'},last);
 assert.equal(new URL(twelve.url).searchParams.get('start_date'),'2026-12-03');
 assert.equal(new URL(twelve.url).searchParams.get('end_date'),'2026-12-17');
}
console.log('Market provider routing: priority ETFs skip impossible Alpha compact history; Twelve Data uses MIC symbol and documented symbol-parameter ISIN fallback; keyless Yahoo/Stooq preserved');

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

{
 const start=html.indexOf('function sameMarketSeries(');
 const end=html.indexOf('\nfunction marketDataFresh',start);
 assert.ok(start>=0&&end>start,'market series compatibility helper exists');
 const context={};
 vm.runInNewContext(html.slice(start,end)+'\nthis.__same=sameMarketSeries;',context);
 const route={p:'yahoo',source:'Yahoo Finance EUNL.DE',basis:'unknown'};
 assert.equal(context.__same({source:route.source,basis:'adjusted'},route),true,
  'Yahoo adjusted basis is resolved by the parser, so the unknown route hint must not force a full five-year backfill');
 assert.equal(context.__same({source:route.source,basis:'unknown'},route),true);
 assert.equal(context.__same({source:route.source,basis:'raw'},route),false);
 assert.equal(context.__same({source:'Stooq EUNL.DE',basis:'unknown'},route),false);
 assert.equal(context.__same({source:'Twelve Data EUNL',basis:'adjusted'},{p:'twelve',source:'Twelve Data EUNL',basis:'unknown'}),false,
  'unknown basis is a wildcard only for Yahoo, whose adapter can resolve adjusted OHLC');
}
