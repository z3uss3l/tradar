'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'..','research-lab-worker.js'),'utf8');
const uiSource=fs.readFileSync(path.join(__dirname,'..','research-lab.js'),'utf8');
function execute(data){const messages=[],self={postMessage:x=>messages.push(x)};vm.runInNewContext(source,{self,Math,Number,Array,Object,String,Map,Set});self.onmessage({data});return messages.at(-1);}
function fixture(){const models=Array.from({length:5},(_,m)=>Array.from({length:180},(_,i)=>{const y=i%3,p=[.12,.12,.12];p[y]=m===0&&i%2===0?.76:m===1&&i%2===1?.76:.48;const rest=1-p[y];for(let k=0;k<3;k++)if(k!==y)p[k]=rest/2;return {i,y,p,regimeState:i%2};}));const ensemble=models[0].map((r,i)=>({i,y:r.y,p:[0,1,2].map(k=>models.reduce((s,m)=>s+m[i].p[k],0)/5),regimeState:r.regimeState}));return {asset:'TEST',models,ensemble,adaptive:ensemble,holdout:{firstIndex:120,lastIndex:179},horizon:5,threshold:.65};}
test('15 Shadow-Kandidaten und Wahrscheinlichkeitsmetriken',()=>{const r=execute(fixture());assert.equal(r.type,'result',r.message);assert.equal(r.result.candidateCount,15);assert.equal(r.result.protocol,'qt-research-shadow/1.1');const b=r.result.results.find(x=>x.id==='ensemble');assert.equal(b.holdout.n,60);assert.ok(Number.isFinite(b.holdout.logloss));assert.ok(Number.isFinite(b.holdout.brier));assert.ok(Number.isFinite(b.holdout.ece));});
test('gepaarter zirkulärer Block-Bootstrap ist reproduzierbar',()=>{const d=fixture(),a=execute(d).result.results.find(x=>x.id==='base-0').paired,b=execute(d).result.results.find(x=>x.id==='base-0').paired;assert.equal(a.method,'paired-circular-block-bootstrap');assert.equal(a.pValueMethod,'centered-bootstrap-null');assert.deepEqual(Array.from(a.ci95),Array.from(b.ci95));});
test('Holm-Korrektur ist monoton und begrenzt',()=>{const r=execute(fixture()).result.results.filter(x=>Number.isFinite(x.paired?.pValueRaw)).sort((a,b)=>a.paired.pValueRaw-b.paired.pValueRaw);for(let i=0;i<r.length;i++){assert.ok(r[i].paired.pValueHolm>=r[i].paired.pValueRaw);assert.ok(r[i].paired.pValueHolm<=1);if(i)assert.ok(r[i].paired.pValueHolm>=r[i-1].paired.pValueHolm);}});
test('OOS-Eingabedaten bleiben unverändert',()=>{const d=fixture(),before=JSON.stringify(d);execute(d);assert.equal(JSON.stringify(d),before);});
test('ungültige Wahrscheinlichkeitsvektoren werden verworfen',()=>{const d=fixture();d.ensemble[120].p=[2,1,1];const r=execute(d);assert.equal(r.type,'result');assert.ok(r.result.results.find(x=>x.id==='ensemble').holdout.n<60);});
test('Index, Docker und Pages liefern Worker und Runtime aus',()=>{const root=path.join(__dirname,'..'),html=fs.readFileSync(path.join(root,'index.html'),'utf8'),docker=fs.readFileSync(path.join(root,'Dockerfile'),'utf8'),pages=fs.readFileSync(path.join(root,'.github','workflows','deploy-pages.yml'),'utf8');assert.match(html,/<script src="\.\/research-lab\.js" defer><\/script>/);assert.match(docker,/research-lab\.js research-lab-worker\.js/);assert.match(pages,/cp (?:tactical-core\.js )?research-lab\.js research-lab-worker\.js _site\//);});

test('fehlender Holdout wird fail-closed abgelehnt',()=>{const d=fixture();delete d.holdout;const r=execute(d);assert.equal(r.type,'error');assert.match(r.message,/expliziten.*Holdout-Block/);});
test('widersprüchliche Zielklassen zwischen Modellen werden abgelehnt',()=>{const d=fixture();d.models[1][120].y=(d.models[1][120].y+1)%3;const r=execute(d);assert.equal(r.type,'error');assert.match(r.message,/Zielklassen/);});
test('doppelte OOS-Indizes werden abgelehnt',()=>{const d=fixture();d.models[0].push({...d.models[0][120]});const r=execute(d);assert.equal(r.type,'error');assert.match(r.message,/doppelter OOS-Index/);});

test('Research protocol is versioned and persisted results render untrusted values safely',()=>{
 assert.match(uiSource,/const PROTOCOL='qt-research-shadow\/1\.1'/);
 assert.match(source,/protocol:'qt-research-shadow\/1\.1'/);
 assert.match(uiSource,/protocol:PROTOCOL/);
 assert.match(uiSource,/inputDigest=await digestSHA256\(JSON\.stringify\(input\)\)/);
 assert.match(uiSource,/preregDigest=await digestSHA256\(JSON\.stringify\(prereg\)\)/);
 assert.match(uiSource,/preregDigest:rec\.preregDigest\|\|null/);
 assert.match(uiSource,/Number\.isSafeInteger\(r\.candidateCount\)/);
 assert.match(uiSource,/Number\.isSafeInteger\(h\.n\)/);
 assert.match(uiSource,/esc\(count\)/);
 assert.doesNotMatch(uiSource,/<td>'\+r\.holdout\.n/);
});

test('importierte Research-Historie kann keine HTML-Injektion über Asset oder Kandidatenzahl auslösen',()=>{
 const injected='<img src=x onerror=alert(1)>';
 const history={innerHTML:''},window={};
 const state={researchLab:{version:1,autoRun:true,hypotheses:[],lastAutoRun:{},runs:[{
  asset:injected,status:'completed',createdAt:'2026-12-25T10:00:00Z',protocol:'qt-research-shadow/1.1',
  candidateCount:injected,fingerprint:'abc',recordDigest:'sealed',
  result:{results:[{id:'ensemble',holdout:{logloss:.4,brier:.2}}]}
 }]}};
 const context={window,document:{getElementById:()=>history},state,APP_VERSION:'12.5.26'};
 vm.runInNewContext(uiSource,context);
 window.__QT_RESEARCH_LAB__.render();
 assert.ok(history.innerHTML.includes('&lt;img src=x onerror=alert(1)&gt;'));
 assert.ok(!history.innerHTML.includes(injected));
 assert.ok(history.innerHTML.includes('0 Kandidaten'));
});
