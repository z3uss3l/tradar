'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const start=html.indexOf('async function mergeHistoricalAssetFromBackup(');
const end=html.indexOf('\nasync function searchRootHistoricalBackup',start);
assert.ok(start>=0&&end>start,'backup merge function is present');
const source=html.slice(start,end);
const bars=(last,n=80)=>Array.from({length:n},(_,i)=>({date:new Date(Date.parse(last+'T00:00:00Z')-(n-1-i)*864e5).toISOString().slice(0,10),open:100,high:101,low:99,close:100,volume:1000}));
const makeContext=({current,last,live=false,busy=false}={})=>{
 const state={sets:{SPY:{bars:current||bars(last||'2026-12-10'),source:'Twelve Data SPY',basis:'raw'}},results:{SPY:{fingerprint:'keep'}},parents:{SPY:{keep:true}},marketHealth:{SPY:{mode:live?'live':'cache'}}};
 const context={state,STORAGE_SCHEMA:1,busy,trainingStarting:false,marketLoading:false,marketTimezoneForAsset:()=> 'UTC',log:()=>{},sessionMarketFetches:new Map(live?[['SPY','live-fingerprint']]:[]),validateBars:x=>({bars:x,excluded:0}),hashData:async()=> 'backup-fingerprint',save:async()=>{},render:()=>{}};
 vm.createContext(context);vm.runInContext(source+'\nthis.merge=mergeHistoricalAssetFromBackup;',context);return context;
};
(async()=>{
 let c=makeContext({live:true});
 const live=c.state.sets.SPY;
 assert.equal(await c.merge({sets:{SPY:{bars:bars('2026-12-12')}}},'SPY','backup'),false,'a delayed backup must never replace a session-confirmed live dataset');
 assert.equal(c.state.sets.SPY,live,'live set identity remains unchanged');

 c=makeContext({last:'2026-12-10'});
 const previous=c.state.sets.SPY;
 assert.equal(await c.merge({sets:{SPY:{bars:bars('2026-10-23',1255)}}},'SPY','backup'),false,'more bars with an older final date are not fresher');
 assert.equal(c.state.sets.SPY,previous,'older historical backup remains rejected');

 c=makeContext({last:'2026-10-23'});
 assert.equal(await c.merge({sets:{SPY:{bars:bars('2026-12-12',80),source:'newer backup',basis:'raw'}}},'SPY','backup'),true,'a genuinely newer validated backup may be merged');
 assert.equal(c.state.sets.SPY.bars.at(-1).date,'2026-12-12');
 console.log('Historical backup freshness and live-data protection: passed');
})().catch(error=>{console.error(error);process.exitCode=1;});
