'use strict';
const fs=require('fs');
const s=fs.readFileSync(require('path').join(__dirname,'..','index.html'),'utf8');
const checks=[
 ['dashboard signal slot exists',s.includes('id="qt12DashboardSignal"')],
 ['dashboard slot is fed from QT12 assessment',s.includes('const dashboardStrip=$(\'qt12DashboardSignal\')')],
 ['legacy decision panel receives ETF recommendation',s.includes('const dashboardDecision=$(\'decision\')')],
 ['training setup errors are persisted',s.includes('state.qt12TrainingErrors[state.asset]=String(e?.message||e)')],
 ['worker errors are persisted',s.includes('state.qt12TrainingErrors[asset]=String(e.message||\'Unbekannter Workerfehler\')')],
 ['training error is shown in ETF row',s.includes("'Training fehlgeschlagen: '+trainingError")],
 ['current result validates five current model probabilities',s.includes('Array.isArray(r.currentP)&&r.currentP.length===5')],
 ['current result does not confuse OOS ensemble row count with model count',!s.includes('r.ensemble?.length===5')],
 ['no fake probability fallback',!s.includes('up:0.5,down:0.5')],
 ['diagnostic codes are rendered in ETF rows',s.includes("x.diagnostic||'MODEL_READY'")],
 ['market provider failures are rendered in ETF rows',s.includes('x.marketAttempts.map')],
 ['priority-only data refresh button exists',s.includes('id="qt12RefreshData"')],
 ['priority-only refresh does not start model training',!s.slice(s.indexOf('async refreshPriorityMarkets()'),s.indexOf('async waitForTraining')).includes('startTrain')],
 ['deep-link asset parameter is applied after loading saved state',s.includes("new URLSearchParams(location.search).get('asset')")],
 ['ETF selection is reflected in shareable URL',s.includes("shareUrl.searchParams.set('asset',selectedAsset)")],
 ['versioned local checkpoint controls are present',s.includes('id="checkpointSave"')&&s.includes('id="checkpointRestore"')],
 ['checkpoint snapshots are SHA-256 sealed',s.includes('async function checkpointDigest(payload)')&&s.includes('digest!==record.digest')],
 ['checkpoint writes are transactional and bounded to three versions',s.includes("db.transaction('checkpoints','readwrite')")&&s.includes('history.slice(3)')],
 ['checkpoint retention status matches the three-version policy',s.includes('maximal 3 Versionen lokal gespeichert.')&&!s.includes('maximal 5 Versionen lokal gespeichert.')],
 ['checkpoint restore uses the existing validated backup restore path',s.includes('await restore(JSON.stringify(record.state))')],
 ['external market responses are capped at 8 MiB before parsing',s.includes('const maxResponseBytes=8*1024*1024')],
 ['response-size diagnostics report the enforced 8 MiB limit',s.includes('Antwort überschreitet das mobile Sicherheitslimit von 8 MiB')&&!s.includes('Antwort überschreitet das mobile Sicherheitslimit von 20 MiB')],
 ['checkpoint creation is blocked during active operations',s.includes('if(busy||trainingStarting||marketLoading||sourceLoading)throw Error(\'Checkpoint erst')],
 ['missing optional API keys do not imply Yahoo/Stooq are unavailable',s.includes('Yahoo Finance und Stooq werden weiterhin ohne API-Key versucht.')]
];
const loadSourcesBody=s.slice(s.indexOf('async function loadSources'),s.indexOf('function sourceLabel'));
const qualityFeedsBody=s.slice(s.indexOf('function fetchQualityFeeds'),s.indexOf('function renderQualityFeeds'));
const syncEventsBody=s.slice(s.indexOf('async function syncEventsServer'),s.indexOf('function buildEventStudyCases'));
checks.push(
 ['quality/news feeds are fetched sequentially on mobile',qualityFeedsBody.includes('Math.min(1,queue.length)')],
 ['category sources are fetched sequentially on mobile',loadSourcesBody.includes('Math.min(1,keys.length)')],
 ['category progress does not trigger a full event/factor render per source',!loadSourcesBody.slice(0,loadSourcesBody.indexOf('finally{')).includes('renderEvents()')],
 ['final category render is retained after source acquisition',loadSourcesBody.includes('finally{sourceLoading=false;')&&loadSourcesBody.includes('renderEvents()')],
 ['PHP event API responses are streamed and bounded before JSON parsing',s.includes('async function readBoundedResponseText')&&s.includes('JSON.parse(await readBoundedResponseText(res))')],
 ['server event classification responses are streamed and bounded',syncEventsBody.includes('JSON.parse(await readBoundedResponseText(response))')],
 ['event archive first-seen lookup is indexed once per synchronization',syncEventsBody.includes('firstSeenByStory=new Map()')&&!syncEventsBody.includes('.find(a=>a.title===x.title&&a.url===x.url)')]
);
let failed=0;for(const [name,ok] of checks){console.log((ok?'PASS':'FAIL')+': '+name);if(!ok)failed++;}
if(failed)process.exit(1);
