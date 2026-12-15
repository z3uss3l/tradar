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
  ETF_META:{'EUNL.DE':{exchangeSymbol:'EUNL',twelveMic:'XETR'},'XMAW.DE':{exchangeSymbol:'XMAW',twelveMic:'XHAM'},'IQQE.DE':{exchangeSymbol:'IQQE',twelveMic:'XETR'}},
  $:id=>elements[id],
  keyFor:p=>elements[p==='alpha'?'alphaKey':'twelveKey'].value,
  marketSymbol:(asset,p,override='')=>override||asset,
  yahooBars:()=>[],
  csv:()=>[],
  alphaBars:()=>[],
  log:()=>{},
  encodeURIComponent,
  URL
};
vm.runInNewContext(routeSource+'\nthis.__routes=marketRoutes("EUNL.DE");',context);
const routes=context.__routes;
const alpha=routes.filter(r=>r.p==='alpha');
const twelve=routes.filter(r=>r.p==='twelve');
assert.equal(alpha.length,1,'Alpha Vantage uses one free-tier compact-history route');
assert.equal(twelve.length,1,'Twelve Data route is available for German ETF');
assert.ok(alpha.every(r=>new URL(r.url).searchParams.get('symbol')==='EUNL.DEX'),
  'Alpha Vantage receives its XETRA suffix');
assert.equal(new URL(alpha[0].url).searchParams.get('outputsize'),'compact',
  'Alpha Vantage never requests premium-only full history on the free route');
assert.equal(new URL(twelve[0].url).searchParams.get('symbol'),'EUNL',
  'Twelve Data receives the actual exchange ticker, not an ISIN query');
assert.equal(new URL(twelve[0].url).searchParams.get('mic_code'),'XETR',
  'Twelve Data receives the documented XETRA MIC code');
assert.match(twelve[0].source,/XETRA/,'Provider diagnostics identify the XETRA listing');
for(const [asset,symbol,mic] of [['EUNL.DE','EUNL','XETR'],['XMAW.DE','XMAW','XHAM'],['IQQE.DE','IQQE','XETR']]){
  vm.runInNewContext(routeSource+'\\nthis.__routes=marketRoutes('+JSON.stringify(asset)+');',context);
  const route=context.__routes.find(r=>r.p==='twelve');
  assert.ok(route,'Twelve Data route exists for '+asset);
  assert.equal(new URL(route.url).searchParams.get('symbol'),symbol,asset+' uses its exchange ticker');
  assert.equal(new URL(route.url).searchParams.get('mic_code'),mic,asset+' uses its verified provider MIC');
}
assert.ok(routes.some(r=>r.p==='stooq'),'Stooq remains an independent fallback');
console.log('Market provider routing: EUNL/XETR, XMAW/XHAM and IQQE/XETR routes passed');
