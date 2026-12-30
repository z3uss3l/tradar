'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const start=html.indexOf('async function install(');
const end=html.indexOf('\nfunction providerSymbol()',start);
assert.ok(start>=0&&end>start,'install function is present and has a stable boundary');
const source=html.slice(start,end);

const bars=()=>[
 {date:'2026-12-21',open:100,high:102,low:99,close:101,volume:1000},
 {date:'2026-12-22',open:101,high:103,low:100,close:102,volume:1200}
];
const makeContext=({save=async()=>{},result={fingerprint:'previous-result'},parent={trainedAt:'2026-12-22'},health={mode:'loading',attempts:[]},asset='SPY',priority=[]}={})=>{
 const oldBars=bars(),oldFingerprint='old-fingerprint';
 const oldSet={bars:oldBars,source:'Stooq',basis:'raw',timezone:'America/New_York',fingerprint:oldFingerprint,fetchedAt:'2026-12-22T12:00:00.000Z'};
 const state={asset,sets:{[asset]:oldSet},results:{[asset]:result},parents:{[asset]:parent},marketHealth:{[asset]:health}};
 const effects=[];
 const context={
  state,ASSETS:{[asset]:['Test Asset','etf','USD']},ETF_PRIORITY:priority,
  sessionMarketFetches:new Map([[asset,'confirmed-live-fetch']]),
  marketTimezoneForAsset:()=> 'UTC',
  validateBars:rows=>({bars:rows.map(row=>({...row})).sort((a,b)=>a.date.localeCompare(b.date)),excluded:0}),
  hashData:async rows=>JSON.stringify(rows)===JSON.stringify(oldBars)?oldFingerprint:'sha256-'+JSON.stringify(rows).length,
  save,log:(...args)=>effects.push(['log',...args]),worker:null,
  settle:()=>effects.push(['settle']),render:()=>effects.push(['render']),
  message:(...args)=>effects.push(['message',...args]),
  discardWorker:()=>effects.push(['discardWorker']),setBusy:()=>effects.push(['setBusy']),
  effects
 };
 vm.createContext(context);
 vm.runInContext(source+'\nthis.runInstall=install;',context);
 return context;
};
(async()=>{
 let c=makeContext({save:async()=>{throw new Error('IndexedDB write failed');}});
 const originalSet=c.state.sets.SPY,originalResult=c.state.results.SPY,originalParent=c.state.parents.SPY,originalHealth=c.state.marketHealth.SPY;
 const rejectedBars=bars();rejectedBars[1].close=102.5;
 await assert.rejects(c.runInstall(rejectedBars,'Stooq','raw',true,'SPY','UTC'),/IndexedDB write failed/);
 assert.equal(c.state.sets.SPY,originalSet,'failed persistence restores the exact prior dataset object');
 assert.equal(c.state.results.SPY,originalResult,'failed persistence restores the prior model result');
 assert.equal(c.state.parents.SPY,originalParent,'failed persistence restores the prior training lineage');
 assert.equal(c.state.marketHealth.SPY,originalHealth,'failed persistence leaves prior market-health state untouched');
 assert.equal(c.sessionMarketFetches.get('SPY'),'confirmed-live-fetch','failed persistence does not clear the live-fetch marker');
 assert.deepEqual(c.effects,[],'failed persistence does not publish success UI or worker side effects');

 c=makeContext();
 const unchanged=await c.runInstall(bars(),'Stooq','raw',true,'SPY','UTC');
 assert.equal(unchanged,false,'same canonical bars do not invalidate a matching result');
 assert.equal(c.state.sets.SPY.timezone,'UTC','the explicitly validated provider timezone is persisted');
 assert.equal(c.state.results.SPY.fingerprint,'previous-result','unchanged series retains its model result');
 assert.ok(c.state.parents.SPY,'unchanged series retains its training lineage');
 assert.equal(c.sessionMarketFetches.has('SPY'),false,'successful persistence clears the session fetch marker');

 c=makeContext();
 const revised=bars();revised[1].close=102.5;
 const changed=await c.runInstall(revised,'Stooq','raw',true,'SPY','UTC');
 assert.equal(changed,true,'a changed canonical series is detected');
 assert.equal(Object.hasOwn(c.state.results,'SPY'),false,'changed market data invalidates the dependent model result');
 assert.equal(Object.hasOwn(c.state.parents,'SPY'),false,'changed market data invalidates the dependent training lineage');
 assert.ok(c.effects.some(effect=>effect[0]==='render'),'successful install updates the active UI after persistence');


 c=makeContext();
 c.state.sets.SPY.source='Yahoo Finance';c.state.sets.SPY.basis='adjusted';c.state.sets.SPY.fingerprint='legacy-adjusted-fingerprint';
 const migrated=await c.runInstall(bars(),'Yahoo Finance','adjusted',true,'SPY','UTC');
 assert.equal(migrated,true,'legacy adjusted Yahoo volume is migrated into a non-training archive');
 assert.ok(c.state.sets.SPY.bars.every(bar=>bar.volume===null),'adjusted Yahoo bars no longer expose unadjusted share volume');
 assert.equal(JSON.stringify(c.state.sets.SPY.rawVolumeArchive),JSON.stringify({'2026-12-21':[{value:1000,source:'Yahoo Finance',basis:'as-traded'}],'2026-12-22':[{value:1200,source:'Yahoo Finance',basis:'as-traded'}]}));
 assert.equal(c.state.sets.SPY.rawVolumeArchiveBasis,'source-qualified');
 assert.equal(c.state.sets.SPY.revisions,2,'volume-basis migration is recorded as a revision for each changed bar');
 assert.equal(Object.hasOwn(c.state.results,'SPY'),false,'migration invalidates model results trained on mixed price/volume bases');

 c=makeContext();
 const imported=await c.runInstall(bars(),'Import adjusted-history.csv','adjusted',false,'SPY','UTC');
 assert.equal(imported,true,'manual adjusted imports receive the same volume-integrity treatment as provider data');
 assert.ok(c.state.sets.SPY.bars.every(bar=>bar.volume===null),'manual adjusted imports cannot pass raw volume into model features');
 const importedArchive=c.state.sets.SPY.rawVolumeArchive;
 assert.equal(importedArchive['2026-12-21'].find(entry=>entry.source==='Stooq').basis,'as-traded','raw Stooq volume retains its raw-series provenance');
 assert.equal(importedArchive['2026-12-21'].find(entry=>entry.source==='Import adjusted-history.csv').basis,'unverified','manual import volume is not falsely certified as as-traded');



 {
  const start=html.indexOf('function validateRawVolumeArchive(');
  const end=html.indexOf('\nasync function mergeHistoricalAssetFromBackup(',start);
  assert.ok(start>=0&&end>start,'raw-volume archive validator has stable source boundaries');
  const context={};vm.createContext(context);
  vm.runInContext(html.slice(start,end)+'\nthis.validate=validateRawVolumeArchive;',context);
  const valid=context.validate({
   '2026-12-21':[{value:1000,source:'Yahoo Finance',basis:'as-traded'},{value:990,source:'Twelve Data',basis:'unverified'}],
   '2026-12-22':{value:1200,source:'Yahoo Finance',basis:'as-traded'}
  });
  assert.equal(valid['2026-12-21'].length,2,'distinct source provenance and eligibility states are retained');
  assert.equal(valid['2026-12-21'][1].basis,'unverified');
  assert.equal(valid['2026-12-22'][0].value,1200);
  const legacy=context.validate({'2026-12-21':1000},'Yahoo Finance');
  assert.equal(legacy['2026-12-21'][0].source,'legacy-unknown','legacy numeric archive does not invent source provenance');
  assert.equal(legacy['2026-12-21'][0].basis,'unverified','legacy numeric archive is not treated as verified as-traded volume');
  for(const malformed of [
   {'2026-02-30':[{value:1,source:'Yahoo',basis:'as-traded'}]},
   {'2026-12-21':[{value:-1,source:'Yahoo',basis:'as-traded'}]},
   {'2026-12-21':[{value:1,source:'Yahoo',basis:'adjusted'}]},
   {'2026-12-21':[{value:1,source:'Yahoo',basis:'as-traded'},{value:2,source:'Yahoo',basis:'as-traded'}]},
   {'2026-12-21':Array.from({length:9},(_,i)=>({value:i,source:'S'+i,basis:'as-traded'}))}
  ])assert.throws(()=>context.validate(malformed),'malformed archive must be rejected');
  assert.throws(()=>context.validate(Object.fromEntries(Array.from({length:30001},(_,i)=>['2026-'+String(Math.floor(i/31)+1).padStart(2,'0')+'-'+String(i%31+1).padStart(2,'0'),i]))),/30.000/);
 }
 assert.match(html,/set\.rawVolumeArchive=validateRawVolumeArchive\(set\.rawVolumeArchive,set\.source\)/,
  'full backup restore validates the archived source-volume data');
 assert.match(html,/next\.rawVolumeArchive=validateRawVolumeArchive\(candidate\.rawVolumeArchive,candidate\.source\)/,
  'historical backup recovery validates the archived source-volume data');
 {
  const start=html.indexOf('function journalVolumeBasisEligible(');
  const end=html.indexOf('\nfunction settle(',start);
  assert.ok(start>=0&&end>start,'journal volume-basis eligibility helper has stable source boundaries');
  const disallowedStart=html.indexOf('function isDisallowedLegacyProviderSource(');
  const disallowedEnd=html.indexOf('\nfunction hasUnverifiedAdjustedYahooVolume(',disallowedStart);
  assert.ok(disallowedStart>=0&&disallowedEnd>disallowedStart,'legacy provider eligibility dependency has stable source boundaries');
  const context={};vm.createContext(context);
  vm.runInContext(html.slice(disallowedStart,disallowedEnd)+'\n'+html.slice(start,end)+'\nthis.eligible=journalVolumeBasisEligible;',context);
  const eligible=context.eligible;
  assert.equal(eligible({volumeBasis:'source-native',anchor:{volume:100}}),true);
  assert.equal(eligible({volumeBasis:'source-native',basis:'adjusted',source:'Import adjusted-history.csv',anchor:{volume:null}}),false,'source-native volume is not proof of split-adjusted volume beside adjusted OHLC');
  assert.equal(eligible({basis:'adjusted',source:'Import adjusted-history.csv',anchor:{volume:1000}}),false,'adjusted manual-import journal rows without explicit volume provenance are excluded regardless of source label');
  assert.equal(eligible({volumeBasis:'not-provided',basis:'adjusted',source:'Import adjusted-history.csv',anchor:{volume:null}}),true,'explicitly absent volume is safe beside adjusted OHLC');
  assert.equal(eligible({volumeBasis:'not-provided',basis:'adjusted',source:'Import adjusted-history.csv',anchor:{volume:1000}}),false,'a not-provided label cannot certify a numeric adjusted-volume anchor');

  assert.equal(eligible({volumeBasis:'not-provided',anchor:{volume:null}}),true);
  assert.equal(eligible({volumeBasis:'not-provided',source:'Twelve Data Basic'}),false,'disallowed legacy Twelve Data journal rows are excluded even with explicit volume metadata');
  assert.equal(eligible({volumeBasis:'unverified'}),false);
  assert.equal(eligible({volumeBasis:null,basis:'adjusted',source:'Yahoo Finance'}),false);
  assert.equal(eligible({volumeBasis:'unexpected',basis:'adjusted',source:'Yahoo Finance'}),false);
  assert.equal(eligible({basis:'adjusted',source:'Yahoo Finance'}),false,'legacy adjusted-provider journal rows without explicit volume provenance are excluded');
  assert.equal(eligible({basis:'raw',source:'Stooq'}),true,'legacy raw-source journal rows remain eligible');
 }


 {
  const normalizeStart=html.indexOf('function normalizeRestoredMarketSet(');
  const normalizeEnd=html.indexOf('\nasync function mergeHistoricalAssetFromBackup(',normalizeStart);
  assert.ok(normalizeStart>=0&&normalizeEnd>normalizeStart,'full-restore market-data normalization has stable source boundaries');
  const validateStart=html.indexOf('function validateRawVolumeArchive(');
  const validateEnd=html.indexOf('\nfunction mergeRawVolumeArchives(',validateStart);
  const mergeEnd=html.indexOf('\nasync function mergeHistoricalAssetFromBackup(',validateEnd);
  const context={validateBars:rows=>({bars:rows.map(row=>({...row})),excluded:0}),marketTimezoneForAsset:()=> 'UTC'};
  vm.createContext(context);
  vm.runInContext(html.slice(validateStart,mergeEnd)+'\n'+html.slice(normalizeStart,normalizeEnd)+'\nthis.normalize=normalizeRestoredMarketSet;',context);
  const restored=context.normalize({
   source:'Import SPY.csv',basis:'adjusted',timezone:'UTC',
   bars:[
    {date:'2026-12-21',open:100,high:102,low:99,close:101,volume:1000},
    {date:'2026-12-22',open:101,high:103,low:100,close:102,volume:1200}
   ],
   rawVolumeArchive:{'2026-12-20':[{value:900,source:'Twelve Data',basis:'unverified'}]}
  },'SPY');
  assert.ok(restored.bars.every(bar=>bar.volume===null),'full restore removes unverified volume from adjusted model bars');
  assert.equal(restored.volumeBasis,'not-provided','full restore records adjusted model volume as explicitly unavailable');
  assert.equal(restored.rawVolumeArchiveBasis,'source-qualified');
  assert.equal(restored.rawVolumeArchive['2026-12-20'][0].basis,'unverified','full restore retains existing unverified provider provenance');
  assert.equal(restored.rawVolumeArchive['2026-12-21'][0].source,'Import SPY.csv');
  assert.equal(restored.rawVolumeArchive['2026-12-21'][0].basis,'unverified','generic manual-import volume is not certified as as-traded');
  assert.equal(restored.rawVolumeArchive['2026-12-21'][0].value,1000);
  assert.match(html,/delete s\.parents\?\.\[key\]/,'full restore invalidates stale training lineage when adjusted bars are normalized');
 }

 {
  const validatorStart=html.indexOf('function validateRawVolumeArchive(');
  const mergeStart=html.indexOf('async function mergeHistoricalAssetFromBackup(',validatorStart);
  const mergeEnd=html.indexOf('\nasync function searchRootHistoricalBackup(',mergeStart);
  assert.ok(validatorStart>=0&&mergeStart>validatorStart&&mergeEnd>mergeStart,'backup archive migration functions have stable source boundaries');
  const current={
   bars:[{date:'2026-12-20',open:100,high:102,low:99,close:101,volume:null}],
   source:'Yahoo Finance',basis:'adjusted',timezone:'UTC',
   rawVolumeArchive:{'2026-12-19':[{value:800,source:'Yahoo Finance',basis:'as-traded'}]}
  };
  const state={sets:{SPY:current},results:{SPY:{fingerprint:'old'}},parents:{SPY:{trainedAt:'old'}},marketHealth:{}};
  const context={
   state,busy:false,trainingStarting:false,marketLoading:false,
   sessionMarketFetches:new Map(),marketTimezoneForAsset:()=> 'UTC',
   validateBars:rows=>({bars:rows.map(row=>({...row})).sort((a,b)=>a.date.localeCompare(b.date)),excluded:0}),
   hashData:async rows=>'sha256-'+JSON.stringify(rows).length,
   save:async()=>{},render:()=>{},log:()=>{}
  };
  vm.createContext(context);
  vm.runInContext(html.slice(validatorStart,mergeEnd)+'\nthis.merge=mergeHistoricalAssetFromBackup;',context);
  const backup={sets:{SPY:{
   bars:[
    {date:'2026-12-20',open:100,high:102,low:99,close:101,volume:1200},
    {date:'2026-12-22',open:101,high:103,low:100,close:102,volume:1300}
   ],
   source:'Import adjusted-history.csv',basis:'adjusted',timezone:'UTC',
   rawVolumeArchive:{'2026-12-20':[{value:900,source:'Twelve Data',basis:'unverified'}]}
  }}};
  const merged=await context.merge(backup,'SPY','backup import');
  assert.equal(merged,true,'a newer validated backup can be merged');
  assert.ok(context.state.sets.SPY.bars.every(bar=>bar.volume===null),'adjusted backup bars cannot expose raw volume to model features');
  const archive=context.state.sets.SPY.rawVolumeArchive;
  assert.equal(archive['2026-12-19'][0].value,800,'historical archive entries from the current dataset survive a newer backup merge');
  assert.equal(archive['2026-12-20'][0].basis,'unverified','incoming backup provenance is retained');
  assert.equal(archive['2026-12-22'][0].value,1300,'raw volume from adjusted backup bars is archived');
  assert.equal(archive['2026-12-22'][0].basis,'unverified','manual-import volume is not falsely certified as as-traded');
  assert.equal(context.state.sets.SPY.rawVolumeArchiveBasis,'source-qualified');
 }

 let saves=0;
 c=makeContext({asset:'EUNL.DE',priority:['EUNL.DE'],save:async()=>{saves++;}});
 const prioritySet=c.state.sets['EUNL.DE'],priorityResult=c.state.results['EUNL.DE'],priorityParent=c.state.parents['EUNL.DE'];
 await assert.rejects(c.runInstall(bars(),'Twelve Data','adjusted',false,'EUNL.DE','UTC'),/mindestens 500 abgeschlossene Bars/);
 assert.equal(c.state.sets['EUNL.DE'],prioritySet,'an under-length priority-ETF response cannot replace the existing dataset');
 assert.equal(c.state.results['EUNL.DE'],priorityResult,'a rejected priority history cannot invalidate model results');
 assert.equal(c.state.parents['EUNL.DE'],priorityParent,'a rejected priority history cannot invalidate training lineage');
 assert.equal(saves,0,'a rejected priority history is stopped before persistence');
 console.log('Market installation atomicity, rollback, lineage invalidation and priority-history guard: passed');
})().catch(error=>{console.error(error);process.exitCode=1;});
