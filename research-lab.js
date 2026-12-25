(()=>{
'use strict';
const PROTOCOL='qt-research-shadow/1.1';
const $=id=>document.getElementById(id),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let worker=null,active=null,pending=null;
function lab(){state.researchLab||={version:1,autoRun:true,hypotheses:[],runs:[],lastAutoRun:{}};const x=state.researchLab;x.hypotheses||=[];x.runs||=[];x.lastAutoRun||={};return x;}
function status(t,k){$('qtResearchStatus').textContent=t;$('qtResearchStatus').className='notice'+(k==='error'?' red':k==='ok'?' green':'');}
function fmt(x){return Number.isFinite(x)?x.toFixed(5):'—';}function pct(x){return Number.isFinite(x)?(100*x).toFixed(2)+' %':'—';}
function renderHypotheses(){const x=lab();$('qtResearchHypotheses').innerHTML=x.hypotheses.map(h=>'<article class="qt-research-item"><div class="row between"><b>'+esc(h.title)+'</b><span class="qt-research-tag '+esc(h.class.toLowerCase())+'">Klasse '+esc(h.class)+'</span></div><p>'+esc(h.body)+'</p><p class="sub">'+esc(h.status||'Operationalisierung erforderlich')+'</p></article>').join('')||'<p class="sub">Noch keine Hypothesen.</p>';}
function renderHistory(){
 const rows=lab().runs.slice().reverse().slice(0,30);
 $('qtResearchHistory').innerHTML=rows.map(r=>{
  const resultRows=Array.isArray(r.result?.results)?r.result.results:[];
  const b=resultRows.find(x=>x?.id==='ensemble');
  const count=Number.isSafeInteger(r.candidateCount)&&r.candidateCount>=0?r.candidateCount:0;
  const holdout=b?.holdout&&typeof b.holdout==='object'?b.holdout:{};
  const reference=b?'Referenz LogLoss '+fmt(holdout.logloss)+' · Brier '+fmt(holdout.brier):esc(r.error||'Keine Ergebnisse');
  return '<article class="qt-research-item"><div class="row between"><b>'+esc(r.asset)+' · '+esc(r.status)+'</b><span class="sub">'+esc(new Date(r.createdAt).toLocaleString('de-DE'))+'</span></div><p class="sub">'+esc(r.protocol)+' · '+count+' Kandidaten · Fingerprint '+esc(String(r.fingerprint||'').slice(0,18))+'… · '+(r.recordDigest?'SHA-256 versiegelt':'nicht versiegelt')+'</p><p>'+reference+'</p></article>';
 }).join('')||'<p class="sub">Noch keine abgeschlossenen Läufe.</p>';
}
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
  return '<tr><td>'+esc(r?.label??'')+'</td><td>'+esc(count)+'</td><td>'+fmt(h.logloss)+'</td><td>'+fmt(h.brier)+'</td><td>'+fmt(h.ece)+'</td><td>'+pct(h.accuracy)+'</td><td>'+pct(h.coverage)+'</td><td>'+pct(h.selectiveAccuracy)+'</td><td>'+d+'</td><td>'+ci+'</td><td>'+v+'</td></tr>';
 }).join('');
 const b=rows.find(x=>x?.id==='ensemble'),holdout=result?.holdout||{};
 $('qtResearchContext').textContent=String(result?.asset??'')+' · '+(Number.isSafeInteger(result?.candidateCount)?result.candidateCount:rows.length)+' Kandidaten · Holdout '+String(holdout.firstIndex??'—')+'–'+String(holdout.lastIndex??'—')+' · N='+(Number.isSafeInteger(b?.holdout?.n)?b.holdout.n:'—');
 $('qtResearchCaveat').textContent=String(result?.interpretation??'')+' '+(Array.isArray(result?.limitations)?result.limitations.map(String).join(' '):'');
}
async function run(auto=false,result=null){
 if(worker){if(auto){pending={auto:true,result};return;}throw Error('Ein Research-Lauf läuft bereits.');}
 const asset=state.asset,r=result||state.results?.[asset];
 if(!r)throw Error('Zuerst ein Asset erfolgreich trainieren.');
 if(!Array.isArray(r.oos)||r.oos.length!==5||!Array.isArray(r.ensemble))throw Error('Das Trainingsergebnis enthält keine fünf vollständigen OOS-Reihen.');
 const input={asset,models:r.oos,ensemble:r.ensemble,adaptive:r.adaptiveEnsemble||[],prior:r.baselines||[],holdout:r.holdoutBlock||{},horizon:r.cfg?.h||5,threshold:Number($('confidence')?.value)||.65};
 const fingerprint=state.sets?.[asset]?.fingerprint||r.fingerprint||'unknown';
 const createdAt=new Date().toISOString(),id='qtrl-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8);
 const prereg={protocol:PROTOCOL,asset,fingerprint,engineVersion:r.version||APP_VERSION,trainedAt:r.trainedAt||null,holdout:input.holdout,
  candidateIds:['base-0','base-1','base-2','base-3','base-4','ensemble','adaptive','log-opinion-pool','median-pool','entropy-pool','prior','prior-shrink-0.10','prior-shrink-0.20','temperature-0.8','temperature-1.2'],
  declaredBeforeEvaluation:true};
 const inputDigest=await digestSHA256(JSON.stringify(input));
 const preregDigest=await digestSHA256(JSON.stringify(prereg));
 const record={id,asset,createdAt,fingerprint,protocol:prereg.protocol,prereg,inputDigest,preregDigest,status:'running',candidateCount:15,result:null,error:null};
 const x=lab();x.runs.push(record);if(x.runs.length>120)x.runs=x.runs.slice(-120);
 if(auto)x.lastAutoRun[asset]=r.trainedAt||createdAt;
 await save();renderHistory();status((auto?'Automatische':'Manuelle')+' Shadow-Evaluation läuft: '+asset);
 $('qtResearchRun').disabled=true;$('qtResearchStop').disabled=false;active=record;
 try{
  worker=new Worker(new URL('./research-lab-worker.js',document.baseURI));
  worker.onmessage=e=>{if(e.data?.type==='error')finish('failed',null,e.data.message);else if(e.data?.type==='result')finish('completed',e.data.result);};
  worker.onerror=e=>finish('failed',null,e.message||'Workerfehler');
  worker.postMessage(input);
 }catch(e){await finish('failed',null,e.message);throw e;}
}
async function finish(s,result,error){
 const rec=active;if(!rec)return;
 if(worker){worker.terminate();worker=null;}
 active=null;$('qtResearchRun').disabled=false;$('qtResearchStop').disabled=true;
 rec.status=s;rec.completedAt=new Date().toISOString();rec.error=error||null;
 if(result){
  rec.result=result;rec.candidateCount=result.candidateCount;rec.resultDigest=await digestSHA256(JSON.stringify(result));
  renderResult(result);
  status(rec.asset+': '+result.candidateCount+' Kandidaten ausgewertet · '+result.results.filter(x=>x.lowerLogLossThanIncumbent).length+' explorative Hinweise. Keine Produktionsübernahme.','ok');
  log('ok','Research Lab: '+rec.asset+' · '+result.candidateCount+' Shadow-Kandidaten · keine Produktionswirkung.');
 }else status('Research-Lauf '+s+': '+(error||'ohne Ergebnis'),'error');
 rec.recordDigest=await digestSHA256(JSON.stringify({id:rec.id,status:rec.status,completedAt:rec.completedAt,inputDigest:rec.inputDigest,preregDigest:rec.preregDigest||null,resultDigest:rec.resultDigest||null,error:rec.error}));
 await save();renderHistory();
 if(pending){const p=pending;pending=null;Promise.resolve().then(()=>run(true,p.result)).catch(e=>status(e.message,'error'));}
}
function stop(){if(!worker)return;const r=active;worker.terminate();worker=null;active=null;$('qtResearchRun').disabled=false;$('qtResearchStop').disabled=true;if(r){r.status='cancelled';r.error='Manuell abgebrochen';r.completedAt=new Date().toISOString();r.recordDigest=null;save();renderHistory();}status('Research-Lauf abgebrochen.');pending=null;}
function addHypothesis(){const title=$('qtResearchHypTitle').value.trim(),body=$('qtResearchHypBody').value.trim(),kind=$('qtResearchHypClass').value;if(!title||!body)return status('Titel und Beschreibung sind erforderlich.','error');lab().hypotheses.push({id:'hyp-'+Date.now().toString(36),createdAt:new Date().toISOString(),title,body,class:kind,status:kind==='C'?'not-falsifiable':'needs-operationalization'});$('qtResearchHypTitle').value='';$('qtResearchHypBody').value='';save();renderHypotheses();status('Hypothese registriert; keine Produktionswirkung.','ok');}
function init(){const x=lab();if(!x.hypotheses.length)x.hypotheses=[{id:'seed-fractal',createdAt:new Date().toISOString(),title:'Fraktale und multifraktale Skalierung',class:'B',status:'needs-operationalization',body:'Kausaler Schätzer, Mindesthistorie, Nullmodell und inkrementeller OOS-Vergleich müssen vorab festgelegt werden.'},{id:'seed-entropy',createdAt:new Date().toISOString(),title:'Entropie- und Komplexitätsmaße',class:'B',status:'needs-operationalization',body:'Gegen Volatilitäts- und Trendbaselines auf identischen Zeitfenstern testen.'},{id:'seed-nonlocal',createdAt:new Date().toISOString(),title:'Nichtlokale / quanten-inspirierte Zustandsmodelle',class:'B',status:'needs-operationalization',body:'Eine präzise kausale Abbildung und beobachtbare Vorhersage sind zunächst zu definieren.'},{id:'seed-unfalsifiable',createdAt:new Date().toISOString(),title:'Nicht operationalisierte verborgene Marktordnung',class:'C',status:'not-falsifiable',body:'Derzeit keine definierte Beobachtung oder mögliche Widerlegung; keine numerische Gütebewertung.'}];for(const r of x.runs)if(r.status==='running'){r.status='interrupted';r.error='Browser-Sitzung vor Abschluss beendet';}$('qtResearchAuto').checked=x.autoRun!==false;$('qtResearchAuto').addEventListener('change',()=>{lab().autoRun=$('qtResearchAuto').checked;save();});$('qtResearchRun').addEventListener('click',()=>run(false).catch(e=>status(e.message,'error')));$('qtResearchStop').addEventListener('click',stop);$('qtResearchHypAdd').addEventListener('click',addHypothesis);renderHypotheses();renderHistory();const last=x.runs.slice().reverse().find(r=>r.status==='completed'&&r.result);if(last)renderResult(last.result);const previous=qtFinishExperiment;qtFinishExperiment=async function(id,s,e,r){await previous(id,s,e,r);if(s==='completed'&&r&&lab().autoRun!==false)Promise.resolve().then(()=>run(true,r)).catch(err=>{status('Automatische Auswertung fehlgeschlagen: '+err.message,'error');log('warn','Research Lab: '+err.message);});};}
window.__QT_RESEARCH_LAB__={run:()=>run(false),stop,render:renderHistory};window.__QT_BOOT_READY__?.then(ok=>{if(ok){try{init();}catch(e){status('Research Lab konnte nicht initialisiert werden: '+e.message,'error');log('error','Research Lab init: '+e.message);}}});
})();