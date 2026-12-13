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
  ASSETS:{'EUNL.DE':['iShares Core MSCI World UCITS','etf','EUR']},
  ETF_META:{'EUNL.DE':{exchangeSymbol:'EUNL'}},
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
assert.equal(alpha.length,2,'Alpha Vantage full/compact routes are available for German ETF');
assert.equal(twelve.length,1,'Twelve Data route is available for German ETF');
assert.ok(alpha.every(r=>new URL(r.url).searchParams.get('symbol')==='EUNL.DEX'),
  'Alpha Vantage receives its documented XETRA suffix');
assert.equal(new URL(twelve[0].url).searchParams.get('symbol'),'EUNL:XETR',
  'Twelve Data receives the previously working exchange-qualified XETRA ticker');
assert.equal(new URL(twelve[0].url).searchParams.has('exchange'),false,
  'Twelve Data uses the exchange-qualified ticker rather than a separate exchange parameter');
assert.ok(routes.some(r=>r.p==='stooq'),'Stooq remains an independent fallback');
console.log('Market provider routing: German ETF API fallbacks passed');
