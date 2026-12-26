'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

function harness(options={}){
 const elements=new Map(),timers=new Map(),workers=[];
 let timerId=0,digestCalls=0,saveCalls=0;
 const getElementById=id=>{
  if(!elements.has(id))elements.set(id,{id,textContent:'',innerHTML:'',className:'',disabled:false,checked:false,value:'',listeners:{},addEventListener(type,fn){this.listeners[type]=fn;}});
  return elements.get(id);
 };
 class FakeWorker{
  constructor(url){this.url=String(url);this.terminated=false;workers.push(this);}
  postMessage(input){this.input=input;if(options.postMessageError)throw Error('postMessage failed');}
  terminate(){this.terminated=true;}
 }
 const state={
  asset:'SPY',
  sets:{SPY:{fingerprint:'fixture-fingerprint',source:'fixture',basis:'unknown'}},
  results:{SPY:{
   fingerprint:'fixture-fingerprint',source:'fixture',basis:'unknown',version:'12.5.31',trainedAt:'2026-12-26T00:00:00.000Z',
   oos:Array.from({length:5},()=>[{i:1,y:0,p:[.8,.1,.1]}]),
   ensemble:[{i:1,y:0,p:[.8,.1,.1]}],adaptiveEnsemble:[],baselines:[],
   holdoutBlock:{firstIndex:0,lastIndex:100},cfg:{h:5}
  }},
  researchLab:{version:1,autoRun:false,hypotheses:[],runs:[],lastAutoRun:{}}
 };
 const window={__QT_BOOT_READY__:Promise.resolve(true)};
 const context={
  window,document:{baseURI:'https://quanttrend.test/',getElementById},
  state,APP_VERSION:'12.5.31',
  Worker:FakeWorker,URL,
  qtFinishExperiment:async()=>{},
  digestSHA256:async()=>{
   digestCalls++;
   if(options.failDigestAt===digestCalls)throw Error('simulated digest failure');
   return 'digest-'+digestCalls;
  },
  save:async()=>{
   saveCalls++;
   if(options.failSave)throw Error('simulated persistence failure');
  },
  log:()=>{},
  setTimeout:(fn,ms)=>{const id=++timerId;timers.set(id,{fn,ms});return id;},
  clearTimeout:id=>timers.delete(id)
 };
 vm.createContext(context);
 vm.runInContext(fs.readFileSync(path.join(__dirname,'..','research-lab.js'),'utf8'),context);
 return {context,state,elements,timers,workers,getElementById,counts:()=>({digestCalls,saveCalls}),flush:()=>new Promise(resolve=>setImmediate(resolve))};
}

async function start(h){
 await h.flush();
 await h.context.window.__QT_RESEARCH_LAB__.run();
 assert.equal(h.workers.length,1);
 return h.workers[0];
}

test('Research Lab routes Worker message deserialization errors through one persisted failure',async()=>{
 const h=harness(),worker=await start(h);
 assert.equal(typeof worker.onmessageerror,'function');
 worker.onmessageerror(new Error('clone failure'));
 await h.flush();await h.flush();
 const record=h.state.researchLab.runs[0];
 assert.equal(record.status,'failed');
 assert.match(record.error,/deserialisiert/);
 assert.equal(worker.terminated,true);
 assert.equal(h.timers.size,0);
 assert.ok(h.counts().saveCalls>=2);
 assert.equal(h.getElementById('qtResearchRun').disabled,false);
});

test('Research Lab timeout terminates a silent Worker and persists the failure',async()=>{
 const h=harness(),worker=await start(h);
 const [[timerId,timer]]=Array.from(h.timers.entries());
 assert.equal(timer.ms,120000);
 timer.fn();
 await h.flush();await h.flush();
 const record=h.state.researchLab.runs[0];
 assert.equal(record.status,'failed');
 assert.match(record.error,/120 Sekunden/);
 assert.equal(worker.terminated,true);
 assert.equal(h.timers.has(timerId),false);
});

test('Research Lab digest failure does not strand completion or skip persistence',async()=>{
 const h=harness({failDigestAt:3}),worker=await start(h);
 const ids=['base-0','base-1','base-2','base-3','base-4','ensemble','log-opinion-pool','median-pool','entropy-pool','prior','prior-shrink-0.10','prior-shrink-0.20','temperature-0.8','temperature-1.2'];
 const metrics={n:20,logloss:.5,brier:.2,ece:.1,accuracy:.7,coverage:.8,selectiveAccuracy:.7};
 const result={
  protocol:'qt-research-shadow/1.1',asset:'SPY',candidateCount:ids.length,candidateIds:ids,
  holdout:{firstIndex:0,lastIndex:100,n:20},
  results:ids.map(id=>({id,label:id,holdout:metrics,paired:id==='ensemble'?null:{delta:0,ci95:[-.1,.1],pValueHolm:.5},pairedCoverage:1,lowerLogLossThanIncumbent:false})),
  interpretation:'test',limitations:[]
 };
 worker.onmessage({data:{type:'result',result}});
 await h.flush();await h.flush();
 const record=h.state.researchLab.runs[0];
 assert.equal(record.status,'completed');
 assert.equal(record.resultDigest,null);
 assert.match(record.digestError,/Ergebnis-Digest fehlgeschlagen/);
 assert.ok(record.recordDigest);
 assert.ok(h.counts().saveCalls>=2,'completed result must still be persisted');
 assert.equal(worker.terminated,true);
 assert.equal(h.getElementById('qtResearchRun').disabled,false);
});

test('Research Lab cancellation during digest preparation never starts an orphan Worker',async()=>{
 const h=harness();let release,first=true;
 h.context.digestSHA256=async()=>{if(first){first=false;return await new Promise(resolve=>{release=resolve;});}return 'digest-ready';};
 await h.flush();
 const running=h.context.window.__QT_RESEARCH_LAB__.run();
 await h.flush();
 await h.context.window.__QT_RESEARCH_LAB__.stop();
 release('input-digest');
 await running;await h.flush();
 assert.equal(h.workers.length,0);
 assert.equal(h.state.researchLab.runs[0].status,'cancelled');
});

test('Research Lab rejects a completed result if the underlying market-data fingerprint changed',async()=>{
 const h=harness(),worker=await start(h);
 h.state.sets.SPY.fingerprint='changed-fingerprint';
 const ids=['base-0','base-1','base-2','base-3','base-4','ensemble','log-opinion-pool','median-pool','entropy-pool','prior','prior-shrink-0.10','prior-shrink-0.20','temperature-0.8','temperature-1.2'];
 const metrics={n:20,logloss:.5,brier:.2,ece:.1,accuracy:.7,coverage:.8,selectiveAccuracy:.7};
 const result={protocol:'qt-research-shadow/1.1',asset:'SPY',candidateCount:ids.length,candidateIds:ids,holdout:{firstIndex:0,lastIndex:100,n:20},results:ids.map(id=>({id,label:id,holdout:metrics,paired:null,pairedCoverage:1,lowerLogLossThanIncumbent:false})),interpretation:'test',limitations:[]};
 worker.onmessage({data:{type:'result',result}});
 await h.flush();await h.flush();
 assert.equal(h.state.researchLab.runs[0].status,'failed');
 assert.match(h.state.researchLab.runs[0].error,/Fingerprint/);
});

test('Research Lab Worker runtime errors are prevented and settled exactly once',async()=>{
 const h=harness(),worker=await start(h);
 let prevented=false;
 worker.onerror({message:'runtime error',preventDefault(){prevented=true;}});
 await h.flush();await h.flush();
 assert.equal(prevented,true);
 assert.equal(h.state.researchLab.runs[0].status,'failed');
 assert.equal(h.counts().saveCalls,2);
 assert.equal(worker.terminated,true);
});

test('Research Lab recovers malformed persisted containers while retaining their raw values',async()=>{
 const h=harness();h.state.researchLab='corrupt-research-state';
 const worker=await start(h);
 assert.equal(h.state.researchLabCorruptBackup,'corrupt-research-state');
 assert.equal(Array.isArray(h.state.researchLab.runs),true);
 assert.equal(h.state.researchLab.runs.length,1);
 await h.context.window.__QT_RESEARCH_LAB__.stop();
 await h.flush();
 assert.equal(h.state.researchLab.runs[0].status,'cancelled');
 assert.equal(worker.terminated,true);
});

test('Research Lab preserves malformed optional collections for recovery and remains renderable',async()=>{
 const h=harness();h.state.researchLab.hypotheses={legacy:'kept'};h.state.researchLab.runs=[];
 await h.flush();
 h.context.window.__QT_RESEARCH_LAB__.render();
 assert.deepEqual(h.state.researchLab.invalidHypotheses,{legacy:'kept'});
 assert.equal(Array.isArray(h.state.researchLab.hypotheses),true);
 assert.equal(h.state.researchLab.hypotheses.length,4,'default hypotheses are seeded after recovery');
});

test('Research Lab releases its startup lock after a preparation exception',async()=>{
 const h=harness(),confidence=h.getElementById('confidence');
 Object.defineProperty(confidence,'value',{configurable:true,get(){throw Error('simulated setup exception');}});
 await assert.rejects(h.context.window.__QT_RESEARCH_LAB__.run(),/simulated setup exception/);
 assert.equal(vm.runInContext('starting',h.context),false);
 assert.equal(vm.runInContext('active',h.context),null);
 Object.defineProperty(confidence,'value',{configurable:true,writable:true,value:'0.65'});
 const worker=await start(h);
 assert.equal(worker.terminated,false);
 await h.context.window.__QT_RESEARCH_LAB__.stop();
 await h.flush();
 assert.equal(worker.terminated,true);
});
