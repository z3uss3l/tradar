'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const http=require('node:http');
const path=require('node:path');
const {chromium}=require('playwright');

const root=path.resolve(__dirname,'..');
const server=http.createServer((req,res)=>{
  const pathname=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname);
  const target=path.resolve(root,'.'+pathname);
  if(!target.startsWith(root+path.sep)){res.writeHead(403).end();return;}
  fs.readFile(target,(error,data)=>{
    if(error){res.writeHead(404).end();return;}
    const ext=path.extname(target);
    res.writeHead(200,{'Content-Type':ext==='.html'?'text/html; charset=utf-8':ext==='.js'?'text/javascript; charset=utf-8':'application/octet-stream','Cache-Control':'no-store'});
    res.end(data);
  });
});

(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const address=server.address(),url='http://127.0.0.1:'+address.port+'/index.html?qt-test=1';
 const browser=await chromium.launch({headless:true});
 const failures=[];
 async function context(){return browser.newContext();}
 async function open(ctx){const page=await ctx.newPage();page.on('pageerror',e=>failures.push(e.message));await page.goto(url,{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>!!window.__QT_PERSISTENCE_TEST__&&!!window.__QT_BOOT_READY__);await page.evaluate(()=>window.__QT_BOOT_READY__);await page.waitForFunction(()=>document.querySelector('#storage')?.textContent!=='Speicher wird geprüft …');return page;}
 try{
  // First-run UI defaults to beginner mode; level and manually expanded sections survive reload.
  {
   const ctx=await context(),page=await open(ctx);
   assert.equal(await page.locator('html').getAttribute('data-qt-view'),'beginner','new installations start in beginner mode');
   assert.equal(await page.locator('#qtViewGroup-lab').getAttribute('open'),null,'advanced sections start collapsed');
   await page.locator('[data-qt-view="expert"]').click();
   assert.equal(await page.locator('html').getAttribute('data-qt-view'),'expert');
   await page.locator('#qtViewGroup-lab > summary').click();
   assert.equal(await page.locator('#qtViewGroup-lab').getAttribute('open'),null,'manual detail collapse is applied');
   await page.waitForFunction(()=>JSON.parse(localStorage.getItem('qt_view_open_v1')||'{}').lab===false);
   await page.reload({waitUntil:'domcontentloaded'});await page.waitForFunction(()=>!!window.__QT_PERSISTENCE_TEST__);await page.waitForFunction(()=>document.documentElement.dataset.qtView==='expert');
   assert.equal(await page.locator('#qtViewGroup-lab').getAttribute('open'),null,'manual detail state survives reload');
   assert.equal(await page.locator('#qtViewGroup-research').getAttribute('open'),'','expert level retains the other expanded research sections');
   await ctx.close();
  }
  // A sealed local checkpoint contributes a missing selected asset without replacing other stored assets.
  {
   const ctx=await context(),page=await open(ctx);
   await page.evaluate(async()=>{
    const t=window.__QT_PERSISTENCE_TEST__,fixture=structuredClone(t.getState());
    const bars=Array.from({length:90},(_,i)=>{const close=80+i*.2;return {date:new Date(Date.UTC(2021,0,1+i)).toISOString().slice(0,10),open:close,high:close+1,low:close-1,close,volume:90000};});
    fixture.asset='EUNL.DE';fixture.sets={...fixture.sets,SPY:{source:'unrelated-fixture',basis:'adjusted',bars:bars.map((bar,i)=>({...bar,open:bar.open+20,high:bar.high+20,low:bar.low+20,close:bar.close+20}))},'EUNL.DE':{source:'checkpoint-fixture',basis:'adjusted',bars}};
    t.setState(fixture);await t.save();await t.createLocalCheckpoint();
    const missing=structuredClone(t.getState());missing.asset='EUNL.DE';delete missing.sets['EUNL.DE'];t.setState(missing);await t.save();
   });
   const recovered=await page.evaluate(async()=>{const t=window.__QT_PERSISTENCE_TEST__,s=t.getState();s.asset='EUNL.DE';delete s.sets['EUNL.DE'];t.setState(s);return window.__QT_STARTUP_TEST__.preflightHistoricalData();});
   assert.equal(recovered.status,'checkpoint','preflight should merge the selected asset from a sealed checkpoint');
   assert.equal(await page.evaluate(()=>window.__QT_PERSISTENCE_TEST__.getState().sets['EUNL.DE'].bars.length),90);
   assert.ok(await page.evaluate(()=>!!window.__QT_PERSISTENCE_TEST__.getState().sets.SPY),'unrelated SPY history must remain intact');
   await ctx.close();
  }
  // With no historical data, a valid same-origin root backup is discovered and merged without replacing unrelated state.
  {
   const ctx=await context(),page=await open(ctx);
   const payload=await page.evaluate(()=>{
    const t=window.__QT_PERSISTENCE_TEST__,s=structuredClone(t.getState());
    const bars=Array.from({length:90},(_,i)=>{const close=100+i*.1;return {date:new Date(Date.UTC(2020,0,1+i)).toISOString().slice(0,10),open:close,high:close+1,low:close-1,close,volume:100000};});
    s.sets={'EUNL.DE':{source:'root-backup-fixture',basis:'adjusted',bars}};s.results={};s.asset='EUNL.DE';return JSON.stringify(s);
   });
   await page.route('**/quanttrend-backup-manifest.json',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({files:['QuantTrend-Backup-2026-12-11.json']})}));
   await page.route('**/QuantTrend-Backup-2026-12-11.json',route=>route.fulfill({status:200,contentType:'application/json',body:payload}));
   await page.evaluate(async()=>{const t=window.__QT_PERSISTENCE_TEST__,s=t.getState();s.sets={};s.results={};s.asset='EUNL.DE';await t.save();});
   const diagnostic=await page.evaluate(async()=>{const t=window.__QT_STARTUP_TEST__,p=await t.preflightHistoricalData();return {result:p,log:window.__QT_PERSISTENCE_TEST__.getState().log.slice(-30),preflight:document.querySelector('#dataPreflight')?.textContent};});
   const recovered=diagnostic.result;
   assert.equal(recovered.status,'root-backup','startup preflight should find the root backup; diagnostic='+JSON.stringify(diagnostic));
   assert.equal(await page.evaluate(()=>window.__QT_PERSISTENCE_TEST__.getState().sets['EUNL.DE'].bars.length),90);
   assert.equal(await page.evaluate(()=>window.__QT_PERSISTENCE_TEST__.getState().sets['EUNL.DE'].source),'root-backup-fixture');
   assert.match(await page.locator('#dataPreflight').innerText(),/Root-Sicherung/);
   await ctx.close();
  }
  // IndexedDB save -> reload -> state survives.
  {
   const ctx=await context(),page=await open(ctx);
   await page.evaluate(async()=>{const t=window.__QT_PERSISTENCE_TEST__;t.getState().settings.persistenceProbe='idb-'+Date.now();await t.save();});
   const expected=await page.evaluate(()=>window.__QT_PERSISTENCE_TEST__.getState().settings.persistenceProbe);
   await page.reload({waitUntil:'domcontentloaded'});await page.waitForFunction(()=>!!window.__QT_PERSISTENCE_TEST__);
   const actual=await page.evaluate(()=>window.__QT_PERSISTENCE_TEST__.getState().settings.persistenceProbe);
   assert.equal(actual,expected,'IndexedDB state must survive reload');
   await ctx.close();
  }
  // Market history is stored separately and is not rewritten on ordinary state saves.
  {
   const ctx=await context(),page=await open(ctx);
   await page.evaluate(async()=>{
    const t=window.__QT_PERSISTENCE_TEST__,s=t.getState(),bars=Array.from({length:600},(_,i)=>{const close=100+i*.01;return {date:new Date(Date.UTC(2020,0,1+i)).toISOString().slice(0,10),open:close,high:close+1,low:close-1,close,volume:100000};});
    s.sets.SPY={bars,source:'persistence-market-test',basis:'raw',fingerprint:await t.hashBars(bars),fetchedAt:'2026-12-17T00:00:00.000Z',currency:'USD',interval:'1d'};await t.save();
   });
   const first=await page.evaluate(async()=>{
    const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('quanttrend_research_v9',2);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
    return await new Promise((resolve,reject)=>{const tx=db.transaction(['state','marketData'],'readonly'),stateReq=tx.objectStore('state').get('main'),dataReq=tx.objectStore('marketData').get('SPY');let a,b;stateReq.onsuccess=()=>{a=stateReq.result;};dataReq.onsuccess=()=>{b=dataReq.result;};tx.oncomplete=()=>{db.close();resolve({stateBars:a.sets.SPY.bars.length,storedBars:b.bars.length,storedFingerprint:b.fingerprint,storedAt:b.fetchedAt});};tx.onerror=()=>reject(tx.error);});
   });
   assert.equal(first.stateBars,0,'working-state record must not duplicate OHLCV bars');
   assert.equal(first.storedBars,600,'dedicated marketData store must contain the complete real bar series');
   await page.evaluate(async()=>{const t=window.__QT_PERSISTENCE_TEST__;t.getState().settings.ordinarySave='without-market-rewrite';await t.save();});
   const after=await page.evaluate(async()=>{
    const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('quanttrend_research_v9',2);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
    return await new Promise((resolve,reject)=>{const tx=db.transaction('marketData','readonly'),r=tx.objectStore('marketData').get('SPY');r.onsuccess=()=>resolve({count:r.result.bars.length,fingerprint:r.result.fingerprint,fetchedAt:r.result.fetchedAt});tx.oncomplete=()=>db.close();tx.onerror=()=>reject(tx.error);});
   });
   assert.deepEqual(after,{count:600,fingerprint:first.storedFingerprint,fetchedAt:first.storedAt},'ordinary application saves must not rewrite unchanged market history');
   await page.reload({waitUntil:'domcontentloaded'});await page.waitForFunction(()=>!!window.__QT_PERSISTENCE_TEST__);
   assert.equal(await page.evaluate(()=>window.__QT_PERSISTENCE_TEST__.getState().sets.SPY.bars.length),600,'market history must hydrate from the dedicated store after reload');
   // Simulate a pre-migration IndexedDB record and verify one-time migration.
   await page.evaluate(async()=>{
    const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('quanttrend_research_v9',2);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
    await new Promise((resolve,reject)=>{const tx=db.transaction(['state','marketData'],'readwrite'),stateStore=tx.objectStore('state'),market=tx.objectStore('marketData'),r=stateStore.get('main');r.onsuccess=()=>{const legacy=r.result,record=market.get('SPY');record.onsuccess=()=>{legacy.sets.SPY.bars=record.result.bars;delete legacy.sets.SPY.marketDataStored;delete legacy.sets.SPY.barCount;delete legacy.sets.SPY.lastDate;stateStore.put(legacy,'main');market.delete('SPY');};};tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>reject(tx.error);});
   });
   await page.reload({waitUntil:'domcontentloaded'});await page.waitForFunction(()=>!!window.__QT_PERSISTENCE_TEST__);
   assert.equal(await page.evaluate(()=>window.__QT_PERSISTENCE_TEST__.getState().sets.SPY.bars.length),600,'legacy embedded history must migrate without loss');
   const migrated=await page.evaluate(async()=>{
    const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('quanttrend_research_v9',2);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
    return await new Promise((resolve,reject)=>{const tx=db.transaction(['state','marketData'],'readonly'),s=tx.objectStore('state').get('main'),m=tx.objectStore('marketData').get('SPY');tx.oncomplete=()=>{db.close();resolve({inline:s.result.sets.SPY.bars.length,external:m.result.bars.length});};tx.onerror=()=>reject(tx.error);});
   });
   assert.deepEqual(migrated,{inline:0,external:600},'legacy migration must leave a compact state record and complete market store');
   await ctx.close();
  }
  // A failed IndexedDB write must not close the database or fall back to an oversized localStorage copy.
  {
   const ctx=await context(),page=await open(ctx);
   const result=await page.evaluate(async()=>{
    const t=window.__QT_PERSISTENCE_TEST__,prototype=IDBObjectStore.prototype,original=prototype.put;
    const close=100+Math.random(),bars=[{date:'2026-01-01',open:close,high:close+1,low:close-1,close,volume:1000}];t.getState().sets.SPY={bars,source:'failure-fixture',basis:'raw',fingerprint:await t.hashBars(bars)};
    prototype.put=function(...args){
     if(this.name==='marketData')throw new DOMException('simulated quota exhaustion','QuotaExceededError');
     return original.apply(this,args);
    };
    let rejected=false,errorName='';
    try{await t.save();}catch(error){rejected=true;errorName=error.name;}
    const retained=t.hasDatabase();
    const status=document.querySelector('#storage')?.textContent||'';
    prototype.put=original;
    await t.save();
    return {rejected,errorName,retained,status,healthyAfterRetry:t.hasDatabase()};
   });
   assert.equal(result.rejected,true,'failed IndexedDB transaction must reject');
   assert.equal(result.errorName,'QuotaExceededError','original storage error must remain visible');
   assert.equal(result.retained,true,'failed transaction must not close IndexedDB');
   assert.match(result.status,/IndexedDB-Schreibfehler/,'UI must identify the actual primary-store failure');
   assert.equal(result.healthyAfterRetry,true,'database remains available for a later successful retry');
   await ctx.close();
  }
  // Checkpoint retention, integrity failure, and restore without mutating state on failure.
  {
   const ctx=await context(),page=await open(ctx);
   page.on('dialog',dialog=>dialog.accept());
   await page.evaluate(async()=>{const t=window.__QT_PERSISTENCE_TEST__;t.getState().settings.checkpointValue='original';await t.save();for(let i=0;i<4;i++){t.getState().settings.checkpointValue='checkpoint-'+i;await t.save();await t.createLocalCheckpoint();}});
   const rows=await page.evaluate(async()=>{const db=await window.__QT_PERSISTENCE_TEST__.checkpointDatabase();return await new Promise((resolve,reject)=>{const tx=db.transaction('checkpoints','readonly'),r=tx.objectStore('checkpoints').getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});});
   assert.equal(rows.filter(x=>x.id!=='latest').length,3,'only three checkpoint snapshots are retained');
   await page.evaluate(async()=>{const db=await window.__QT_PERSISTENCE_TEST__.checkpointDatabase();await new Promise((resolve,reject)=>{const tx=db.transaction('checkpoints','readwrite'),store=tx.objectStore('checkpoints'),r=store.get('latest');r.onsuccess=()=>{const latest=r.result,one=store.get(latest.ref);one.onsuccess=()=>{const record=one.result;record.digest='0'.repeat(64);store.put(record);store.put({...latest,digest:'0'.repeat(64)});};};tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});});
   const before=await page.evaluate(()=>JSON.stringify(window.__QT_PERSISTENCE_TEST__.getState()));
   const rejected=await page.evaluate(async()=>{try{await window.__QT_PERSISTENCE_TEST__.restoreLatestLocalCheckpoint();return false;}catch(e){return /Prüfsumme/.test(e.message);}});
   assert.equal(rejected,true,'tampered checkpoint must be rejected');
   assert.equal(await page.evaluate(()=>JSON.stringify(window.__QT_PERSISTENCE_TEST__.getState())),before,'failed restore must not mutate current state');
   await ctx.close();
  }
  // A stale tab must not overwrite a newer IndexedDB revision.
  {
   const ctx=await context(),first=await open(ctx);
   await first.evaluate(async()=>window.__QT_PERSISTENCE_TEST__.save());
   const second=await open(ctx);
   const initialRevision=await first.evaluate(()=>window.__QT_PERSISTENCE_TEST__.getRevision());
   await second.waitForFunction(revision=>window.__QT_PERSISTENCE_TEST__.getRevision()===revision,initialRevision);
   await first.evaluate(async()=>{const t=window.__QT_PERSISTENCE_TEST__;t.getState().settings.concurrentWriter='first';await t.save();});
   await second.waitForFunction(()=>window.__QT_PERSISTENCE_TEST__.getConflict()===true);
   const rejected=await second.evaluate(async()=>{try{await window.__QT_PERSISTENCE_TEST__.save();return false;}catch(e){return e.code==='QT_CONFLICT';}});
   assert.equal(rejected,true,'stale tab write must fail with a conflict');
   await ctx.close();
  }
  // Corrupt marketData records must not hydrate, be overwritten, or silently fall back.
  {
   const ctx=await context(),page=await open(ctx);
   await page.evaluate(async()=>{
    const t=window.__QT_PERSISTENCE_TEST__,bars=Array.from({length:90},(_,i)=>{const close=100+i*.1;return {date:new Date(Date.UTC(2020,0,1+i)).toISOString().slice(0,10),open:close,high:close+1,low:close-1,close,volume:100000};});
    t.getState().sets.SPY={bars,source:'integrity-fixture',basis:'raw',fingerprint:await t.hashBars(bars)};
    await t.save();
    const db=await new Promise((resolve,reject)=>{const request=indexedDB.open('quanttrend_research_v9',2);request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});
    await new Promise((resolve,reject)=>{const tx=db.transaction('marketData','readwrite'),store=tx.objectStore('marketData'),request=store.get('SPY');request.onsuccess=()=>{const record=request.result;record.bars[10].close+=.25;store.put(record);};tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>reject(tx.error);});
   });
   await page.reload({waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>!!window.__QT_PERSISTENCE_TEST__&&document.querySelector('#storage')?.textContent.includes('Marktdatenintegrität'));
   const state=await page.evaluate(()=>({bars:window.__QT_PERSISTENCE_TEST__.getState().sets?.SPY?.bars?.length||0,error:window.__QT_PERSISTENCE_TEST__.getLastError()?.code||null}));
   assert.equal(state.bars,0,'corrupted market data must never be hydrated');
   assert.equal(state.error,'QT_MARKET_DATA_INTEGRITY','corruption must be reported as a dedicated integrity error');
   await ctx.close();
  }
  // Legacy FNV fingerprints written by browsers without SubtleCrypto remain readable.
  {
   const ctx=await context(),page=await open(ctx);
   await page.evaluate(async()=>{
    const t=window.__QT_PERSISTENCE_TEST__,bars=Array.from({length:75},(_,i)=>{const close=80+i*.2;return {date:new Date(Date.UTC(2021,0,1+i)).toISOString().slice(0,10),open:close,high:close+1,low:close-1,close,volume:50000};});
    const serialized=JSON.stringify(bars);let hash=2166136261;
    for(const character of serialized){hash^=character.charCodeAt(0);hash=Math.imul(hash,16777619);}
    t.getState().sets.SPY={bars,source:'legacy-fnv-fixture',basis:'raw',fingerprint:'fnv32-'+(hash>>>0).toString(16)};
    await t.save();
   });
   await page.reload({waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>window.__QT_PERSISTENCE_TEST__?.getState().sets?.SPY?.bars?.length===75);
   const result=await page.evaluate(()=>window.__QT_PERSISTENCE_TEST__.getState().sets.SPY.bars.length);
   assert.equal(result,75,'legacy FNV-fingerprinted market data must still hydrate');
   await ctx.close();
  }
  // localStorage fallback remains durable when IndexedDB is unavailable.
  {
   const ctx=await context();
   await ctx.addInitScript(()=>Object.defineProperty(window,'indexedDB',{configurable:true,value:undefined}));
   const page=await open(ctx);
   assert.match(await page.locator('#storage').innerText(),/localStorage/);
   await page.evaluate(async()=>{const t=window.__QT_PERSISTENCE_TEST__;t.getState().settings.persistenceProbe='fallback-'+Date.now();await t.save();});
   const expected=await page.evaluate(()=>window.__QT_PERSISTENCE_TEST__.getState().settings.persistenceProbe);
   await page.reload({waitUntil:'domcontentloaded'});await page.waitForFunction(()=>!!window.__QT_PERSISTENCE_TEST__);
   assert.equal(await page.evaluate(()=>window.__QT_PERSISTENCE_TEST__.getState().settings.persistenceProbe),expected,'localStorage fallback must survive reload');
   await ctx.close();
  }
  // When both durable stores fail, save must reject rather than report success.
  {
   const ctx=await context();
   await ctx.addInitScript(()=>{
    Object.defineProperty(window,'indexedDB',{configurable:true,value:undefined});
    const original=Storage.prototype.setItem;
    Storage.prototype.setItem=function(key,value){if(String(key).startsWith('quanttrend'))throw new DOMException('quota exceeded','QuotaExceededError');return original.call(this,key,value);};
   });
   const page=await open(ctx);
   const rejected=await page.evaluate(async()=>{try{await window.__QT_PERSISTENCE_TEST__.save();return false;}catch(e){return /fehlgeschlagen/.test(e.message);}});
   assert.equal(rejected,true,'save must reject when IndexedDB and localStorage both fail');
   assert.match(await page.locator('#storage').innerText(),/Speicherung fehlgeschlagen/);
   await ctx.close();
  }
  // Mobile viewport and large state payloads: 500, 2,000, and 10,000 OHLC bars.
  {
   const ctx=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true}),page=await ctx.newPage();
   page.on('pageerror',e=>failures.push(e.message));
   await page.goto(url,{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>!!window.__QT_PERSISTENCE_TEST__&&!!window.__QT_BOOT_READY__);await page.evaluate(()=>window.__QT_BOOT_READY__);await page.waitForFunction(()=>document.querySelector('#storage')?.textContent!=='Speicher wird geprüft …');
   const metrics=await page.evaluate(async()=>{
    const t=window.__QT_PERSISTENCE_TEST__,out=[];
    for(const count of [500,2000,10000]){
     const bars=Array.from({length:count},(_,i)=>{const close=100+i*.001;return {date:new Date(Date.UTC(1990,0,1+i)).toISOString().slice(0,10),open:close,high:close+1,low:close-1,close,volume:100000};});
     t.getState().sets.SPY={bars,source:'persistence-test',basis:'adjusted',fingerprint:await t.hashBars(bars)};
     const start=performance.now();await t.save();out.push({bars:count,ms:performance.now()-start,bytes:new TextEncoder().encode(JSON.stringify(t.getState())).byteLength});
    }
    return out;
   });
   assert.deepEqual(metrics.map(x=>x.bars),[500,2000,10000]);
   assert.ok(metrics.every(x=>x.ms<15000),'each mobile save must complete within 15 seconds');
   await page.reload({waitUntil:'domcontentloaded'});await page.waitForFunction(()=>!!window.__QT_PERSISTENCE_TEST__);
   assert.equal(await page.evaluate(()=>window.__QT_PERSISTENCE_TEST__.getState().sets.SPY.bars.length),10000,'10,000 OHLC bars survive mobile viewport reload');
   console.log('Mobile persistence profile: '+JSON.stringify(metrics));
   await ctx.close();
  }
  // Training recovery never executes an engine source imported from an untrusted backup.
  {
   const ctx=await context(),page=await open(ctx);
   const validation=await page.evaluate(()=>{
    const t=window.__QT_PERSISTENCE_TEST__,trusted=document.querySelector('#engine').textContent;
    let rejected=false;try{t.validateTrainingEngineSource('self.postMessage({type:"result",result:{}})')}catch(error){rejected=/nicht vertrauenswürdigen Engine-Quelltext/.test(error.message);}
    return {rejected,accepted:t.validateTrainingEngineSource(trusted)===trusted};
   });
   assert.equal(validation.rejected,true,'arbitrary imported worker source must be rejected');
   assert.equal(validation.accepted,true,'the exact embedded engine source remains replayable');
   await ctx.close();
  }
  // An interrupted training job keeps the exact input snapshot needed for deterministic replay.
  {
   const ctx=await context(),page=await open(ctx);
   await page.evaluate(async()=>{
    const t=window.__QT_PERSISTENCE_TEST__,s=t.getState(),bars=s.sets.SPY.bars;
    s.qt12TrainingRecovery={schema:1,asset:'SPY',fingerprint:s.sets.SPY.fingerprint,source:s.sets.SPY.source,basis:s.sets.SPY.basis,bars:structuredClone(bars),factors:[],parents:null,cfg:{h:5,folds:2},engineSource:document.querySelector('#engine').textContent,capturedAt:new Date().toISOString(),status:'running',runId:'replay-test'};
    await t.save();
   });
   await page.reload({waitUntil:'domcontentloaded'});await page.waitForFunction(()=>!!window.__QT_PERSISTENCE_TEST__);
   assert.equal(await page.locator('#trainingRecoveryPanel').isVisible(),true,'interrupted training replay prompt is visible after reload');
   assert.match(await page.locator('#trainingRecoveryInfo').innerText(),/deterministisch von vorn/);
   await ctx.close();
  }
  assert.deepEqual(failures,[],'browser page must not emit uncaught errors');
  console.log('PASS: IndexedDB reload durability, checkpoint retention/integrity, cross-tab CAS, localStorage fallback, and fail-closed storage errors');
 } finally {
  await browser.close();
  await new Promise(resolve=>server.close(resolve));
 }
})().catch(error=>{console.error(error);process.exitCode=1;});
