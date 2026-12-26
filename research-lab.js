(()=>{
'use strict';
const $=id=>document.getElementById(id),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const WORKER_TIMEOUT_MS=120000;
let worker=null,active=null,pending=null,workerTimer=null,finishing=false,starting=false;
function lab(){
 let x=state.researchLab;
 if(!x||typeof x!=='object'||Array.isArray(x)){
  if(x!==undefined)state.researchLabCorruptBackup=x;
  x={version:1,autoRun:true,hypotheses:[],runs:[],lastAutoRun:{}};
  state.researchLab=x;
 }
 if(!Array.isArray(x.hypotheses)){x.invalidHypotheses=x.hypotheses??null;x.hypotheses=[];}
 if(!Array.isArray(x.runs)){x.invalidRuns=x.runs??null;x.runs=[];}
 if(!x.lastAutoRun||typeof x.lastAutoRun!=='object'||Array.isArray(x.lastAutoRun)){
  x.invalidLastAutoRun=x.lastAutoRun??null;x.lastAutoRun={};
 }
 return x;
}
function status(t,k){$('qtResearchStatus').textContent=t;$('qtResearchStatus').className='notice'+(k==='error'?' red':k==='ok'?' green':'');}
function fmt(x){return Number.isFinite(x)?x.toFixed(5):'—';}function pct(x){return Number.isFinite(x)?(100*x).toFixed(2)+' %':'—';}
function renderHypotheses(){
 const x=lab(),hypotheses=x.hypotheses.filter(h=>h&&typeof h==='object'&&!Array.isArray(h));
 $('qtResearchHypotheses').innerHTML=hypotheses.map(h=>{
  const title=typeof h.title==='string'?h.title:'Unbenannte Hypothese';
  const category=typeof h.class==='string'&&['A','B','C'].includes(h.class.toUpperCase())?h.class.toUpperCase():'B';
  const body=typeof h.body==='string'?h.body:'';
  const stateLabel=typeof h.status==='string'?h.status:'Operationalisierung erforderlich';
  return '<article class="qt-research-item"><div class="row between"><b>'+esc(title)+'</b><span class="qt-research-tag '+category.toLowerCase()+'">Klasse '+category+'</span></div><p>'+esc(body)+'</p><p class="sub">'+esc(stateLabel)+'</p></article>';
 }).join('')||'<p class="sub">Noch keine Hypothesen.</p>';
}
function renderHistory(){const rows=lab().runs.filter(r=>r&&typeof r==='object'&&!Array.isArray(r)).slice().reverse().slice(0,30);$('qtResearchHistory').innerHTML=rows.map(r=>{const b=Array.isArray(r.result?.results)?r.result.results.find(x=>x&&x.id==='ensemble'):null;const count=Number.isSafeInteger(r.candidateCount)&&r.candidateCount>=0?r.candidateCount:0;return '<article class="qt-research-item"><div class="row between"><b>'+esc(r.asset)+' · '+esc(r.status)+'</b><span class="sub">'+esc(new Date(r.createdAt).toLocaleString('de-DE'))+'</span></div><p class="sub">'+esc(r.protocol)+' · ' +count+' Kandidaten · Fingerprint '+esc(String(r.fingerprint||'').slice(0,18))+'… · '+(r.digestError?'Digest unvollständig · '+esc(r.digestError):r.recordDigest?(r.preregDigest?'SHA-256-Digests gespeichert':'Legacy-Digest · Eingabe nicht gehasht'):'nicht abgeschlossen')+'</p><p>'+(b?'Referenz LogLoss '+fmt(b.holdout.logloss)+' · Brier '+fmt(b.holdout.brier):esc(r.error||'Keine Ergebnisse'))+'</p></article>';}).join('')||'<p class="sub">Noch keine abgeschlossenen Läufe.</p>';}
function renderResult(result){
 const rows=Array.isArray(result?.results)?result.results:[];
 $('qtResearchResults').innerHTML=rows.map(r=>{
  const h=r?.holdout&&typeof r.holdout==='object'?r.holdout:{};
  const p=r?.paired&&typeof r.paired==='object'?r.paired:null;
  const d=p?fmt(p.delta):'Referenz';
  const ci=Array.isArray(p?.ci95)?'['+p.ci95.map(fmt).join('; ')+']':'—';
  const holm=Number.isFinite(p?.pValueHolm)?p.pValueHolm.toFixed(4):'—';
  const count=Number.isSafeInteger(h.n)&&h.n>=0?h.n:'—';
  const v=r?.id==='ensemble'?'Referenz':r?.lowerLogLossThanIncumbent?'<span class="qt-research-good">Explorativer Hinweis · Holm p '+holm+'</span>':p?'Kein bestätigter Vorteil':'—';
  return '<tr><td>'+esc(r?.label??'')+'</td><td>'+esc(count)+'</td><td>'+pct(r?.pairedCoverage)+'</td><td>'+fmt(h.logloss)+'</td><td>'+fmt(h.brier)+'</td><td>'+fmt(h.ece)+'</td><td>'+pct(h.accuracy)+'</td><td>'+pct(h.coverage)+'</td><td>'+pct(h.selectiveAccuracy)+'</td><td>'+d+'</td><td>'+ci+'</td><td>'+v+'</td></tr>';
 }).join('');
 const b=rows.find(x=>x?.id==='ensemble'),holdout=result?.holdout||{};
 $('qtResearchContext').textContent=String(result?.asset??'')+' · '+(Number.isSafeInteger(result?.candidateCount)?result.candidateCount:rows.length)+' Kandidaten · Holdout '+String(holdout.firstIndex??'—')+'–'+String(holdout.lastIndex??'—')+' · N='+(Number.isSafeInteger(b?.holdout?.n)?b.holdout.n:'—');
 $('qtResearchCaveat').textContent=String(result?.interpretation??'')+' '+(Array.isArray(result?.limitations)?result.limitations.map(String).join(' '):'');
}
async function run(auto=false,result=null){
 if(active||finishing||starting){if(auto){pending={auto:true,result};return;}throw Error('Ein Research-Lauf läuft bereits.');}
 starting=true;
 try{
 const asset=state.asset,set=state.sets?.[asset],stored=state.results?.[asset];
 let r=result||stored;
 if(result&&!result.fingerprint&&stored&&stored.ensemble===result.ensemble&&stored.oos===result.oos)r=stored;
 if(!r){starting=false;throw Error('Zuerst ein Asset erfolgreich trainieren.');}
 if(!set||r.fingerprint!==set.fingerprint||r.source!==set.source||r.basis!==set.basis){starting=false;throw Error('Research-Lauf gesperrt: Trainingsergebnis gehört nicht exakt zum aktuell geladenen Datenstand.');}
 if(!Array.isArray(r.oos)||r.oos.length!==5||!Array.isArray(r.ensemble)||!r.holdoutBlock||!Number.isSafeInteger(r.holdoutBlock.firstIndex)||!Number.isSafeInteger(r.holdoutBlock.lastIndex)||r.holdoutBlock.lastIndex<=r.holdoutBlock.firstIndex){starting=false;throw Error('Das Trainingsergebnis enthält keine fünf vollständigen OOS-Reihen oder einen ungültigen Holdout.');}
 const input={asset,models:r.oos,ensemble:r.ensemble,adaptive:r.adaptiveEnsemble||[],prior:r.baselines||[],holdout:r.holdoutBlock,horizon:r.cfg?.h||5,threshold:(()=>{const v=$('confidence')?.value,n=Number(v);return v!==''&&Number.isFinite(n)?Math.max(0,Math.min(1,n)):.65;})()};
 const fingerprint=state.sets?.[asset]?.fingerprint||r.fingerprint||'unknown',createdAt=new Date().toISOString(),id='qtrl-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8);
 const candidateIds=['base-0','base-1','base-2','base-3','base-4','ensemble','log-opinion-pool','median-pool','entropy-pool','prior','prior-shrink-0.10','prior-shrink-0.20','temperature-0.8','temperature-1.2'];
 const prereg={protocol:'qt-research-shadow/1.3',asset,fingerprint,source:set.source,basis:set.basis,engineVersion:r.version||APP_VERSION,trainedAt:r.trainedAt||null,holdout:input.holdout,candidateIds:input.adaptive.length?candidateIds.slice(0,6).concat('adaptive',candidateIds.slice(6)):candidateIds,declaredBeforeEvaluation:true};
 const record={id,asset,createdAt,fingerprint,source:set.source,basis:set.basis,protocol:prereg.protocol,prereg,inputDigest:null,preregDigest:null,status:'running',result:null,error:null};
 const x=lab();x.runs.push(record);if(x.runs.length>120)x.runs=x.runs.slice(-120);if(auto)x.lastAutoRun[asset]=r.trainedAt||createdAt;
 active=record;starting=false;$('qtResearchRun').disabled=true;$('qtResearchStop').disabled=false;
 status((auto?'Automatische':'Manuelle')+' Shadow-Evaluation wird vorbereitet: '+asset);
 try{
  try{
   record.inputDigest=await digestSHA256(JSON.stringify(input));
   record.preregDigest=await digestSHA256(JSON.stringify(prereg));
  }catch(e){
   record.digestError='Eingabe-/Präregistrierungs-Digest fehlgeschlagen: '+String(e?.message||e);
   log('warn','Research Lab: '+record.digestError+' Auswertung läuft ohne vollständige Digest-Abdeckung weiter.');
  }
  if(active!==record)return;
  await save();
  if(active!==record)return;
  renderHistory();
  worker=new Worker(new URL('./research-lab-worker.js',document.baseURI));
  worker.onmessage=e=>{
   if(e.data?.type==='error')settle('failed',null,e.data.message||'Worker-Auswertung fehlgeschlagen.');
   else if(e.data?.type==='result')settle('completed',e.data.result);
   else settle('failed',null,'Worker hat eine unbekannte Nachricht geliefert.');
  };
  worker.onmessageerror=()=>settle('failed',null,'Worker-Nachricht konnte nicht deserialisiert werden.');
  worker.onerror=e=>{e.preventDefault?.();settle('failed',null,e.message||'Worker-Laufzeitfehler.');};
  workerTimer=setTimeout(()=>settle('failed',null,'Research-Worker nach 120 Sekunden ohne Abschlussmeldung beendet.'),WORKER_TIMEOUT_MS);
  status((auto?'Automatische':'Manuelle')+' Shadow-Evaluation läuft: '+asset);
  worker.postMessage(input);
 }catch(e){
  starting=false;
  await finish('failed',null,e.message||'Research-Worker konnte nicht gestartet werden.');
  throw e;
 }
 }catch(e){
  starting=false;
  if(active?.status==='running'&&!worker){
   try{await finish('failed',null,String(e?.message||e));}
   catch(finishError){log('error','Research-Setup konnte nicht sauber abgeschlossen werden: '+String(finishError?.message||finishError));}
  }
  throw e;
 }
}
function settle(s,result,error){
 finish(s,result,error).catch(e=>{
  status('Research-Abschluss fehlgeschlagen: '+String(e?.message||e),'error');
  log('error','Research Lab Abschluss: '+String(e?.message||e));
 });
}
async function finish(s,result,error){
 const rec=active;if(!rec||finishing)return;
 finishing=true;
 if(workerTimer!==null){clearTimeout(workerTimer);workerTimer=null;}
 if(worker){worker.onmessage=null;worker.onmessageerror=null;worker.onerror=null;worker.terminate();worker=null;}
 if(s==='completed'){
  const currentSet=state.sets?.[rec.asset];
  if(!currentSet||currentSet.fingerprint!==rec.fingerprint||currentSet.source!==rec.source||currentSet.basis!==rec.basis){s='failed';result=null;error='Research-Ergebnis verworfen: Kursdaten-Fingerprint, Quelle oder Preisbasis haben sich während der Auswertung geändert.';}
  const expected=rec.prereg?.holdout||{};
  if(!result){
   s='failed';error=error||'Research-Worker lieferte kein Ergebnis.';
  }else if(result.protocol!==rec.protocol||result.asset!==rec.asset||
     result.candidateCount!==rec.prereg?.candidateIds?.length||
     !Array.isArray(result.candidateIds)||JSON.stringify(result.candidateIds)!==JSON.stringify(rec.prereg?.candidateIds)||
     !Array.isArray(result.results)||result.results.length!==result.candidateCount||
     result.holdout?.firstIndex!==expected.firstIndex||result.holdout?.lastIndex!==expected.lastIndex){
   s='failed';result=null;error='Research-Ergebnis stimmt nicht mit der vorab registrierten Version, Kandidatenmenge oder Holdout-Grenze überein.';
  }
 }
 rec.status=s;rec.completedAt=new Date().toISOString();rec.error=error||null;
 let digestError=rec.digestError||null,persistError=null;
 try{
  if(result){
   rec.result=result;rec.candidateCount=result.candidateCount;
   try{rec.resultDigest=await digestSHA256(JSON.stringify(result));}
   catch(e){rec.resultDigest=null;digestError='Ergebnis-Digest fehlgeschlagen: '+String(e?.message||e);}
   try{
    renderResult(result);
    const hints=result.results.filter(x=>x.lowerLogLossThanIncumbent).length;
    status(rec.asset+': '+result.candidateCount+' Kandidaten ausgewertet · '+hints+' explorative Hinweise. Keine Produktionsübernahme.','ok');
    log('ok','Research Lab: '+rec.asset+' · '+result.candidateCount+' Shadow-Kandidaten · keine Produktionswirkung.');
   }catch(e){log('error','Research Lab Ergebnisdarstellung: '+String(e?.message||e));}
  }else status('Research-Lauf '+s+': '+(error||'ohne Ergebnis'),'error');
  if(digestError)rec.digestError=digestError;
  try{
   rec.recordDigest=await digestSHA256(JSON.stringify({id:rec.id,createdAt:rec.createdAt,protocol:rec.protocol,asset:rec.asset,fingerprint:rec.fingerprint,source:rec.source,basis:rec.basis,preregDigest:rec.preregDigest,inputDigest:rec.inputDigest,digestError:rec.digestError||null,candidateCount:rec.candidateCount,status:rec.status,completedAt:rec.completedAt,resultDigest:rec.resultDigest||null,error:rec.error}));
  }catch(e){rec.recordDigest=null;digestError=(digestError?digestError+' · ':'')+'Protokoll-Digest fehlgeschlagen: '+String(e?.message||e);rec.digestError=digestError;}
  try{await save();}
  catch(e){persistError=e;log('error','Research Lab konnte den abgeschlossenen Lauf nicht persistieren: '+String(e?.message||e));}
  try{renderHistory();}catch(e){log('error','Research Lab Historie: '+String(e?.message||e));}
 }finally{
  active=null;finishing=false;
  $('qtResearchRun').disabled=false;$('qtResearchStop').disabled=true;
 }
 if(persistError)status('Research-Lauf '+s+' abgeschlossen, aber nicht dauerhaft gespeichert: '+String(persistError?.message||persistError),'error');
 else if(digestError)status('Research-Lauf '+s+' gespeichert; kryptografischer Digest nicht vollständig verfügbar. '+digestError,'error');
 if(pending&&!persistError){
  const p=pending;pending=null;
  Promise.resolve().then(()=>run(true,p.result)).catch(e=>status(e.message,'error'));
 }else if(pending){pending=null;status('Automatische Folgeauswertung ausgesetzt: vorheriger Lauf konnte nicht gespeichert werden.','error');}
}
async function stop(){
 if(!active)return;
 pending=null;
 await finish('cancelled',null,'Manuell abgebrochen');
}
function addHypothesis(){const title=$('qtResearchHypTitle').value.trim(),body=$('qtResearchHypBody').value.trim(),kind=$('qtResearchHypClass').value;if(!title||!body)return status('Titel und Beschreibung sind erforderlich.','error');lab().hypotheses.push({id:'hyp-'+Date.now().toString(36),createdAt:new Date().toISOString(),title,body,class:kind,status:kind==='C'?'not-falsifiable':'needs-operationalization'});$('qtResearchHypTitle').value='';$('qtResearchHypBody').value='';save().then(()=>{renderHypotheses();status('Hypothese registriert; keine Produktionswirkung.','ok');}).catch(e=>status('Hypothese wurde nicht dauerhaft gespeichert: '+String(e?.message||e),'error'));}
function init(){const x=lab();if(!x.hypotheses.some(h=>h&&typeof h==='object'&&typeof h.title==='string'&&h.title.trim()))x.hypotheses.push({id:'seed-fractal',createdAt:new Date().toISOString(),title:'Fraktale und multifraktale Skalierung',class:'B',status:'needs-operationalization',body:'Kausaler Schätzer, Mindesthistorie, Nullmodell und inkrementeller OOS-Vergleich müssen vorab festgelegt werden.'},{id:'seed-entropy',createdAt:new Date().toISOString(),title:'Entropie- und Komplexitätsmaße',class:'B',status:'needs-operationalization',body:'Gegen Volatilitäts- und Trendbaselines auf identischen Zeitfenstern testen.'},{id:'seed-nonlocal',createdAt:new Date().toISOString(),title:'Nichtlokale / quanten-inspirierte Zustandsmodelle',class:'B',status:'needs-operationalization',body:'Eine präzise kausale Abbildung und beobachtbare Vorhersage sind zunächst zu definieren.'},{id:'seed-unfalsifiable',createdAt:new Date().toISOString(),title:'Nicht operationalisierte verborgene Marktordnung',class:'C',status:'not-falsifiable',body:'Derzeit keine definierte Beobachtung oder mögliche Widerlegung; keine numerische Gütebewertung.'});let interrupted=false;for(const r of x.runs)if(r&&typeof r==='object'&&!Array.isArray(r)&&r.status==='running'){r.status='interrupted';r.error='Browser-Sitzung vor Abschluss beendet';interrupted=true;}if(interrupted)save().catch(e=>log('error','Unterbrochene Research-Läufe konnten nicht persistiert werden: '+String(e?.message||e)));$('qtResearchAuto').checked=x.autoRun!==false;$('qtResearchAuto').addEventListener('change',()=>{lab().autoRun=$('qtResearchAuto').checked;save().catch(e=>status('Einstellung konnte nicht gespeichert werden: '+String(e?.message||e),'error'));});$('qtResearchRun').addEventListener('click',()=>run(false).catch(e=>status(e.message,'error')));$('qtResearchStop').addEventListener('click',()=>stop().catch(e=>status(e.message,'error')));$('qtResearchHypAdd').addEventListener('click',addHypothesis);renderHypotheses();renderHistory();const last=x.runs.slice().reverse().find(r=>r&&typeof r==='object'&&r.status==='completed'&&r.result);if(last)renderResult(last.result);const previous=qtFinishExperiment;qtFinishExperiment=async function(id,s,e,r){await previous(id,s,e,r);if(s==='completed'&&r&&lab().autoRun!==false)Promise.resolve().then(()=>run(true,r)).catch(err=>{status('Automatische Auswertung fehlgeschlagen: '+err.message,'error');log('warn','Research Lab: '+err.message);});};}
window.__QT_RESEARCH_LAB__={run:()=>run(false),stop,render:renderHistory};window.__QT_BOOT_READY__?.then(ok=>{if(ok){try{init();}catch(e){status('Research Lab konnte nicht initialisiert werden: '+e.message,'error');log('error','Research Lab init: '+e.message);}}});
})();