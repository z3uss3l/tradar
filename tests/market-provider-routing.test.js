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
vm.runInNewContext(routeSource+'\\nthis.__routes=marketRoutes("EUNL.DE");',context);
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
console.log('Market provider routing: priority ETFs skip impossible Alpha compact history; Twelve Data uses MIC symbol and documented symbol-parameter ISIN fallback; keyless Yahoo/Stooq preserved');
