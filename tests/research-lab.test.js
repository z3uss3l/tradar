'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'..','research-lab-worker.js'),'utf8');
const uiSource=fs.readFileSync(path.join(__dirname,'..','research-lab.js'),'utf8');
function execute(data){const messages=[],self={postMessage:x=>messages.push(x)};vm.runInNewContext(source,{self,Math,Number,Array,Object,String,Map,Set});self.onmessage({data});return messages.at(-1);}
function fixture(){const models=Array.from({length:5},(_,m)=>Array.from({length:180},(_,i)=>{const y=i%3,p=[.12,.12,.12];p[y]=m===0&&i%2===0?.76:m===1&&i%2===1?.76:.48;const rest=1-p[y];for(let k=0;k<3;k++)if(k!==y)p[k]=rest/2;return {i,y,p,regimeState:i%2};}));const ensemble=models[0].map((r,i)=>({i,y:r.y,p:[0,1,2].map(k=>models.reduce((s,m)=>s+m[i].p[k],0)/5),regimeState:r.regimeState}));return {asset:'TEST',models,ensemble,adaptive:ensemble,holdout:{firstIndex:120,lastIndex:179},horizon:5,threshold:.65};}
test('15 Shadow-Kandidaten und Wahrscheinlichkeitsmetriken',()=>{const r=execute(fixture());assert.equal(r.type,'result',r.message);assert.equal(r.result.candidateCount,15);const b=r.result.results.find(x=>x.id==='ensemble');assert.equal(b.holdout.n,60);assert.ok(Number.isFinite(b.holdout.logloss));assert.ok(Number.isFinite(b.holdout.brier));assert.ok(Number.isFinite(b.holdout.ece));});
test('gepaarter Moving-Block-Bootstrap ist reproduzierbar',()=>{const d=fixture(),a=execute(d).result.results.find(x=>x.id==='base-0').paired,b=execute(d).result.results.find(x=>x.id==='base-0').paired;assert.equal(a.method,'paired-moving-block-bootstrap-centered-null');assert.deepEqual(Array.from(a.ci95),Array.from(b.ci95));});
test('Holm-Korrektur ist monoton und begrenzt',()=>{const r=execute(fixture()).result.results.filter(x=>Number.isFinite(x.paired?.pValueRaw)).sort((a,b)=>a.paired.pValueRaw-b.paired.pValueRaw);for(let i=0;i<r.length;i++){assert.ok(r[i].paired.pValueHolm>=r[i].paired.pValueRaw);assert.ok(r[i].paired.pValueHolm<=1);if(i)assert.ok(r[i].paired.pValueHolm>=r[i-1].paired.pValueHolm);}});
test('OOS-Eingabedaten bleiben unverändert',()=>{const d=fixture(),before=JSON.stringify(d);execute(d);assert.equal(JSON.stringify(d),before);});
test('ungültige Wahrscheinlichkeitsvektoren werden verworfen',()=>{const d=fixture();d.ensemble[120].p=[2,-1,0];const r=execute(d);assert.equal(r.type,'result');assert.ok(r.result.results.find(x=>x.id==='ensemble').holdout.n<60);});
test('Index, Docker und Pages liefern Worker und Runtime aus',()=>{const root=path.join(__dirname,'..'),html=fs.readFileSync(path.join(root,'index.html'),'utf8'),docker=fs.readFileSync(path.join(root,'Dockerfile'),'utf8'),pages=fs.readFileSync(path.join(root,'.github','workflows','deploy-pages.yml'),'utf8');assert.match(html,/<script src="\.\/research-lab\.js" defer><\/script>/);assert.match(docker,/research-lab\.js research-lab-worker\.js/);assert.match(pages,/cp (?:tactical-core\.js )?research-lab\.js research-lab-worker\.js _site\//);});

test('fehlende oder ungültige Holdout-Grenzen brechen fail-closed ab',()=>{
 const missing=fixture();delete missing.holdout;
 const a=execute(missing);assert.equal(a.type,'error');assert.match(a.message,/explizit definierter chronologischer Holdout/);
 const reversed=fixture();reversed.holdout={firstIndex:179,lastIndex:120};
 const b=execute(reversed);assert.equal(b.type,'error');assert.match(b.message,/explizit definierter chronologischer Holdout/);
});
test('doppelte OOS-Bar-Indizes werden nicht stillschweigend zusammengeführt',()=>{
 const d=fixture();d.models[0].push({...d.models[0][0]});
 const r=execute(d);assert.equal(r.type,'error');assert.match(r.message,/doppelte Bar-Indizes/);
});
test('gepaarte Kandidaten mit unterschiedlichen Ziel-Labels werden abgewiesen',()=>{
 const d=fixture();d.ensemble[120]={...d.ensemble[120],y:(d.ensemble[120].y+1)%3};
 const r=execute(d);assert.equal(r.type,'error');assert.match(r.message,/unterschiedliche Ziel-Labels/);
});
test('Kandidatenzahl entspricht dem tatsächlich registrierten Kandidatensatz',()=>{
 const d=fixture();d.adaptive=[];
 const r=execute(d);assert.equal(r.type,'result');assert.equal(r.result.candidateCount,14);
});
test('ungeordnete OOS-Reihen werden vor Blockresampling chronologisch sortiert',()=>{
 const d=fixture();d.models=d.models.map(rows=>rows.slice().reverse());d.ensemble=d.ensemble.slice().reverse();
 const r=execute(d);assert.equal(r.type,'result',r.message);
 const base=r.result.results.find(x=>x.id==='ensemble');
 assert.equal(base.holdout.n,60);
 assert.equal(r.result.holdout.firstIndex,120);
});
test('gepaarter Bootstrap liefert zentrierten Nulltest und reproduzierbare Grenzen',()=>{
 const r=execute(fixture());const p=r.result.results.find(x=>x.id==='base-0').paired;
 assert.equal(p.method,'paired-moving-block-bootstrap-centered-null');
 assert.equal(p.pValueMethod,'centered-two-sided-add-one');
 assert.equal(p.bootstrapSamples,2000);
 assert.ok(p.pValueRaw>=0&&p.pValueRaw<=1);
 assert.ok(p.ci95[0]<=p.delta&&p.delta<=p.ci95[1]);
});

test('Research Lab preregisters the actual candidate set and verifies worker output',()=>{
 const lab=fs.readFileSync(path.join(__dirname,'..','research-lab.js'),'utf8');
 assert.match(lab,/protocol:'qt-research-shadow\/1\.3'/);
 assert.match(lab,/candidateIds:input\.adaptive\.length\?candidateIds\.slice\(0,6\)\.concat\('adaptive',candidateIds\.slice\(6\)\):candidateIds/);
 assert.match(lab,/worker\.postMessage\(input\)/);
 assert.match(lab,/result\.candidateCount!==rec\.prereg\?\.candidateIds\?\.length/);
 assert.match(lab,/JSON\.stringify\(result\.candidateIds\)!==JSON\.stringify\(rec\.prereg\?\.candidateIds\)/);

 assert.match(lab,/result\.holdout\?\.firstIndex!==expected\.firstIndex/);
 assert.doesNotMatch(lab,/holdout:r\.holdoutBlock\|\|\{\}/);
});

test('Kandidatenmetriken und Referenzmetriken verwenden dieselben gepaarten Holdout-Bars',()=>{
 const d=fixture();d.adaptive=d.adaptive.filter(row=>row.i!==120);
 const r=execute(d);assert.equal(r.type,'result',r.message);
 const adaptive=r.result.results.find(x=>x.id==='adaptive');
 assert.equal(adaptive.holdout.n,59);
 assert.equal(adaptive.holdoutReference.n,59);
 assert.equal(adaptive.paired.n,59);
 assert.equal(adaptive.pairedCoverage,59/60);
});
test('negative Holdout-Indizes werden fail-closed abgewiesen',()=>{
 const d=fixture();d.holdout={firstIndex:-1,lastIndex:179};
 const r=execute(d);assert.equal(r.type,'error');assert.match(r.message,/explizit definierter chronologischer Holdout/);
});

test('Research Lab input digest covers the actual OOS input, not only preregistration metadata',()=>{
 const lab=fs.readFileSync(path.join(__dirname,'..','research-lab.js'),'utf8');
 assert.match(lab,/record\.inputDigest=await digestSHA256\(JSON\.stringify\(input\)\)/);
 assert.match(lab,/record\.preregDigest=await digestSHA256\(JSON\.stringify\(prereg\)\)/);
 assert.match(lab,/preregDigest:rec\.preregDigest,inputDigest:rec\.inputDigest/);
});

test('Research Lab does not present a stored hash as a cryptographic seal',()=>{
 const lab=fs.readFileSync(path.join(__dirname,'..','research-lab.js'),'utf8');
 assert.match(lab,/SHA-256-Digests gespeichert/);
 assert.match(lab,/Legacy-Digest · Eingabe nicht gehasht/);
 assert.doesNotMatch(lab,/SHA-256 versiegelt/);
});

test('Block-Bootstrap überschreitet keine Lücken in den ursprünglichen Bar-Indizes',()=>{
 const d=fixture();
 const remap=rows=>rows.slice(0,60).map((row,index)=>({...row,i:index<30?120+index:170+index}));
 d.models=d.models.map(remap);
 d.ensemble=remap(d.ensemble);
 d.adaptive=remap(d.adaptive);
 d.holdout={firstIndex:120,lastIndex:229};
 const r=execute(d);assert.equal(r.type,'result',r.message);
 const p=r.result.results.find(x=>x.id==='base-0').paired;
 assert.equal(p.method,'paired-moving-block-bootstrap-centered-null');
 assert.equal(p.contiguousRuns,2);
 assert.equal(p.blockLength,12);
 assert.equal(p.validBlockStarts,38);
});

test('Wahrscheinlichkeitsvektoren außerhalb des Simplex werden verworfen statt umnormiert',()=>{
 const d=fixture();d.ensemble[120].p=[.8,.8,.8];
 const r=execute(d);assert.equal(r.type,'result',r.message);
 assert.equal(r.result.results.find(x=>x.id==='ensemble').holdout.n,59);
});
test('Research-Protokollversion 1.3 ist zwischen UI-Präregistrierung und Worker konsistent',()=>{
 const r=execute(fixture());assert.equal(r.type,'result',r.message);
 assert.equal(r.result.protocol,'qt-research-shadow/1.3');
 assert.match(uiSource,/protocol:'qt-research-shadow\/1\.3'/);
});
test('Importierte Research-Historie escaped Asset-Felder und validiert Kandidatenzahlen',()=>{
 const injected='<img src=x onerror=alert(1)>',history={innerHTML:''},window={};
 const state={researchLab:{version:1,autoRun:true,hypotheses:[],lastAutoRun:{},runs:[{
  asset:injected,status:'completed',createdAt:'2026-12-25T10:00:00Z',protocol:'qt-research-shadow/1.3',
  candidateCount:injected,fingerprint:'abc',recordDigest:'digest',preregDigest:'prereg',
  result:{results:[{id:'ensemble',holdout:{logloss:.4,brier:.2}}]}
 }]}};
 vm.runInNewContext(uiSource,{window,document:{getElementById:()=>history},state});
 window.__QT_RESEARCH_LAB__.render();
 assert.ok(history.innerHTML.includes('&lt;img src=x onerror=alert(1)&gt;'));
 assert.ok(!history.innerHTML.includes(injected));
 assert.ok(history.innerHTML.includes('0 Kandidaten'));
});
test('Gespeicherte Research-Ergebnisse validieren Holdout-Zahlen und Holm-p-Werte vor HTML-Ausgabe',()=>{
 assert.match(uiSource,/Number\.isSafeInteger\(h\.n\)/);
 assert.match(uiSource,/esc\(count\)/);
 assert.match(uiSource,/Number\.isFinite\(p\?\.pValueHolm\)/);
 assert.doesNotMatch(uiSource,/<td>'\+r\.holdout\.n/);
});
