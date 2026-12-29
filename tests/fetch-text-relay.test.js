'use strict';

const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {test}=require('node:test');

const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const helperStart=html.indexOf('function defaultMarketRelayProxy(');
const fetchStart=html.indexOf('async function fetchText(',helperStart);
const fetchEnd=html.indexOf('function resetNetworkFailures',fetchStart);
assert.ok(helperStart>=0&&fetchStart>helperStart&&fetchEnd>fetchStart,'relay helper and fetchText source boundaries exist');
const source=html.slice(helperStart,fetchEnd);

function response(status=200,body='provider-data'){
 return {ok:status>=200&&status<300,status,headers:{get:()=>null},body:null,text:async()=>body,json:async()=>({})};
}

function harness({href='https://preview.example/',proxy='',responses=[]}={}){
 const calls=[],reservations=[];
 const queue=responses.slice();
 const context={
  URL,
  Date,
  Math,
  Number,
  String,
  Array,
  Object,
  JSON,
  Set,
  Map,
  TextEncoder,
  TextDecoder,
  AbortController,
  setTimeout,
  clearTimeout,
  navigator:{onLine:true},
  location:new URL(href),
  $:id=>id==='proxyUrl'?{value:proxy}:{value:''},
  networkEpoch:0,
  networkControllers:new Set(),
  circuit:new Map(),
  providerCircuitKey:host=>host,
  fault:(code,message)=>Object.assign(new Error(message),{code}),
  reserveProviderRequest:async(...args)=>{reservations.push(args);},
  fetch:async target=>{calls.push(target);return queue.length?queue.shift():response();},
  delay:async()=>{},
  log:()=>{},
  rateLimit:(host,until)=>Object.assign(new Error(host+' rate limited until '+until),{code:'HTTP_429'})
 };
 vm.runInNewContext(source+';this.__fetchText=fetchText;',context);
 return {context,calls,reservations};
}

test('Yahoo query1 and Stooq use the same-origin PHP relay on HTTPS hosting',async()=>{
 for(const url of [
  'https://query1.finance.yahoo.com/v8/finance/chart/EUNL.DE?range=5y&interval=1d',
  'https://stooq.com/q/d/l/?s=eunl.de&i=d'
 ]){
  const h=harness();
  assert.equal(await h.context.__fetchText(url),'provider-data');
  assert.equal(h.calls.length,1);
  assert.equal(h.calls[0],'https://preview.example/relay.php?url='+encodeURIComponent(url));
 }
});

test('API-key provider requests stay direct and reserve quota before dispatch',async()=>{
 const alpha='https://www.alphavantage.co/query?function=TIME_SERIES_DAILY&symbol=SPY&apikey=test-alpha';
 const h=harness({proxy:'https://custom-proxy.example/fetch?url='});
 assert.equal(await h.context.__fetchText(alpha),'provider-data');
 assert.deepEqual(h.calls,[alpha]);
 assert.equal(h.reservations.length,1);
 assert.equal(h.reservations[0][0],'alpha');
 assert.equal(h.reservations[0][1],'test-alpha');

 const twelve='https://api.twelvedata.com/time_series?symbol=EUNL,XMAW&apikey=test-twelve';
 const h2=harness({proxy:'https://custom-proxy.example/fetch?url='});
 assert.equal(await h2.context.__fetchText(twelve),'provider-data');
 assert.deepEqual(h2.calls,[twelve]);
 assert.equal(h2.reservations[0][0],'twelve');
 assert.equal(h2.reservations[0][2],2);
});

test('an explicitly configured HTTPS proxy overrides the automatic same-origin relay',async()=>{
 const url='https://query1.finance.yahoo.com/v8/finance/chart/EUNL.DE?range=5y';
 const h=harness({proxy:'https://custom-proxy.example/fetch?url='});
 assert.equal(await h.context.__fetchText(url),'provider-data');
 assert.equal(h.calls[0],'https://custom-proxy.example/fetch?url='+encodeURIComponent(url));
});

test('static hosts fall back directly when their same-origin relay is absent',async()=>{
 const url='https://query1.finance.yahoo.com/v8/finance/chart/EUNL.DE?range=5y';
 const h=harness({href:'https://pages.example/tradar/',responses:[response(404,'not found'),response(200,'direct-provider-data')]});
 assert.equal(await h.context.__fetchText(url),'direct-provider-data');
 assert.equal(h.calls.length,2);
 assert.equal(h.calls[0],'https://pages.example/tradar/relay.php?url='+encodeURIComponent(url));
 assert.equal(h.calls[1],url);
});

test('remote HTTP origins never auto-route through a relay',async()=>{
 const url='https://query1.finance.yahoo.com/v8/finance/chart/EUNL.DE?range=5y';
 const h=harness({href:'http://trade.erdgebunden.de/'});
 assert.equal(await h.context.__fetchText(url),'provider-data');
 assert.deepEqual(h.calls,[url]);
});

test('unsupported hosts and credential-bearing Yahoo URLs are never auto-routed',async()=>{
 const h=harness();
 const unsupported='https://api.gdeltproject.org/api/v2/doc/doc?query=test';
 assert.equal(await h.context.__fetchText(unsupported),'provider-data');
 assert.deepEqual(h.calls,[unsupported]);
 const h2=harness();
 const credentialed='https://query1.finance.yahoo.com/v8/finance/chart/EUNL.DE?token=private';
 assert.equal(await h2.context.__fetchText(credentialed),'provider-data');
 assert.deepEqual(h2.calls,[credentialed]);
});
