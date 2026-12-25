'use strict';
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const norm=p=>{
 if(!Array.isArray(p)||p.length!==3||p.some(x=>!Number.isFinite(x)||x<0||x>1))return null;
 const z=p.reduce((a,b)=>a+b,0);
 return z>0&&Math.abs(z-1)<=1e-5?p.map(x=>x/z):null;
};
function clean(rows){
 if(!Array.isArray(rows))return [];
 const out=[],seen=new Set();
 for(const r of rows){
  if(!r||!Number.isSafeInteger(r.i))continue;
  if(seen.has(r.i))throw Error('Research Lab: doppelter OOS-Index '+r.i+'.');
  seen.add(r.i);
  const p=norm(r.p);
  if(Number.isSafeInteger(r.y)&&r.y>=0&&r.y<3&&p)
   out.push({i:r.i,y:r.y,p,regimeState:Number.isInteger(r.regimeState)?r.regimeState:null});
 }
 return out.sort((a,b)=>a.i-b.i);
}
const loss=r=>-Math.log(Math.max(1e-12,r.p[r.y]));
function metrics(rows,t){if(!rows.length)return {n:0,logloss:null,brier:null,ece:null,accuracy:null,coverage:null,selectiveAccuracy:null};let ll=0,br=0,ok=0,cov=0,sel=0,selok=0,bins=Array.from({length:10},()=>({n:0,p:0,y:0}));for(const r of rows){ll+=loss(r);br+=r.p.reduce((s,p,k)=>s+(p-(k===r.y?1:0))**2,0);const conf=Math.max(...r.p),hit=r.p.indexOf(conf)===r.y;ok+=hit?1:0;cov+=conf>=t?1:0;if(conf>=t){sel++;selok+=hit?1:0;}const b=bins[Math.min(9,Math.floor(conf*10))];b.n++;b.p+=conf;b.y+=hit?1:0;}return {n:rows.length,logloss:ll/rows.length,brier:br/rows.length,ece:bins.reduce((s,b)=>s+b.n/rows.length*(b.n?Math.abs(b.p/b.n-b.y/b.n):0),0),accuracy:ok/rows.length,coverage:cov/rows.length,selectiveAccuracy:sel?selok/sel:null};}
function transform(rows,fn){return rows.map(r=>({i:r.i,y:r.y,p:norm(fn(r.p)),regimeState:r.regimeState})).filter(r=>r.p);}
function combine(models,method){
 const maps=models.map(clean),by=maps.map(m=>new Map(m.map(r=>[r.i,r])));
 const common=maps[0].filter(r=>maps.every(m=>m.has(r.i))).map(r=>r.i);
 return common.map(i=>{
  const rs=by.map(m=>m.get(i));
  if(rs.some(r=>r.y!==rs[0].y))throw Error('Research Lab: widersprüchliche Zielklassen bei OOS-Index '+i+'.');
  const p=[0,1,2].map(k=>{
   const v=rs.map(r=>r.p[k]);
   if(method==='median'){v.sort((a,b)=>a-b);return v[Math.floor(v.length/2)];}
   if(method==='log')return Math.exp(v.reduce((sum,x)=>sum+Math.log(Math.max(1e-12,x)),0)/v.length);
   if(method==='entropy'){const w=rs.map(r=>1/(.05+r.p.reduce((sum,x)=>sum-x*Math.log(Math.max(x,1e-12)),0)));return v.reduce((sum,x,j)=>sum+x*w[j],0)/w.reduce((a,b)=>a+b,0);}
   return v.reduce((a,b)=>a+b,0)/v.length;
  });
  return {i,y:rs[0].y,p:norm(p),regimeState:rs[0].regimeState};
 });
}
function bootstrap(candidate,base,horizon,seed){
 const b=new Map(base.map(r=>[r.i,r])),pairs=candidate.filter(r=>b.has(r.i)).map(r=>{
  const reference=b.get(r.i);
  if(r.y!==reference.y)throw Error('Research Lab: Kandidat und Referenz haben unterschiedliche Zielklassen bei OOS-Index '+r.i+'.');
  return {i:r.i,d:loss(r)-loss(reference)};
 }).sort((a,b)=>a.i-b.i);
 if(pairs.length<20)return null;
 const n=pairs.length,block=clamp(Math.round(Math.sqrt(horizon*n/2)),2,Math.max(2,Math.floor(n/3))),B=800,vals=[];
 let x=seed>>>0;
 const rand=()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return (x>>>0)/4294967296;};
 const observed=pairs.reduce((sum,r)=>sum+r.d,0)/n;
 for(let k=0;k<B;k++){
  let sum=0,count=0;
  while(count<n){const start=Math.floor(rand()*n);for(let j=0;j<block&&count<n;j++,count++)sum+=pairs[(start+j)%n].d;}
  vals.push(sum/n);
 }
 vals.sort((a,b)=>a-b);
 const lo=vals[Math.floor(.025*(B-1))],hi=vals[Math.floor(.975*(B-1))];
 // The bootstrap distribution is centered at the observed effect. Test H0: delta=0
 // against the centered error distribution, not against the uncentered bootstrap means.
 const extreme=vals.reduce((count,value)=>count+(Math.abs(value-observed)>=Math.abs(observed)?1:0),0);
 const p=Math.min(1,(extreme+1)/(B+1));
 return {method:'paired-circular-block-bootstrap',pValueMethod:'centered-bootstrap-null',n,blockLength:block,ci95:[lo,hi],pValueRaw:p,delta:observed};
}
function evaluate(input){
 if(!input||!Array.isArray(input.models)||input.models.length!==5)throw Error('Research Lab benötigt fünf vorhandene OOS-Modellreihen.');
 const models=input.models.map(clean),ensemble=clean(input.ensemble),adaptive=clean(input.adaptive),prior=clean(input.prior);
 if(models.some(m=>!m.length)||!ensemble.length||!adaptive.length)throw Error('Research Lab benötigt fünf Basismodellreihen, das statische Ensemble und das adaptive Ensemble.');
 const h=input.holdout;
 if(!h||!Number.isSafeInteger(h.firstIndex)||!Number.isSafeInteger(h.lastIndex)||h.firstIndex>h.lastIndex)
  throw Error('Research Lab benötigt einen expliziten, gültigen chronologischen Holdout-Block. Eine Auswertung aller OOS-Zeilen als Holdout ist nicht zulässig.');
 const threshold=input.threshold===undefined ? 0.65 : input.threshold;
 if(!Number.isFinite(threshold)||threshold<0||threshold>1)throw Error('Research Lab: Konfidenzschwelle muss zwischen 0 und 1 liegen.');
 const horizon=input.horizon===undefined?5:input.horizon;
 if(!Number.isSafeInteger(horizon)||horizon<1)throw Error('Research Lab: ungültiger Prognosehorizont.');
 const modelMaps=models.map(m=>new Map(m.map(r=>[r.i,r])));
 const common=models[0].filter(r=>modelMaps.every(m=>m.has(r.i)));
 if(!common.length||common.some(r=>modelMaps.some(m=>m.get(r.i).y!==r.y)))
  throw Error('Research Lab: Basismodellreihen besitzen keine konsistenten gemeinsamen OOS-Zielklassen.');
 const c=[];const add=(id,label,rows,family)=>c.push({id,label,rows:clean(rows),family});models.forEach((m,i)=>add('base-'+i,'Basismodell '+(i+1),m,'base'));add('ensemble','Statisches Fünf-Modell-Ensemble',ensemble,'reference');if(adaptive.length)add('adaptive','Regimeadaptives Ensemble',adaptive,'pool');add('log-opinion-pool','Log-Opinion-Pool',combine(models,'log'),'pool');add('median-pool','Median-Pool',combine(models,'median'),'pool');add('entropy-pool','Entropiegewichteter Pool',combine(models,'entropy'),'pool');const pRows=prior.length?prior:ensemble.map(r=>({i:r.i,y:r.y,p:[1/3,1/3,1/3],regimeState:r.regimeState})),priorByIndex=new Map(pRows.map(r=>[r.i,r]));add('prior','Uniforme Baseline',pRows,'baseline');for(const q of [.1,.2])add('prior-shrink-'+q.toFixed(2),'Ensemble-Schrumpfung '+Math.round(q*100)+' %',ensemble.map(r=>{const p=priorByIndex.get(r.i)?.p||[1/3,1/3,1/3];return {...r,p:r.p.map((v,k)=>(1-q)*v+q*p[k])};}),'transform');for(const t of [.8,1.2])add('temperature-'+t,'Temperatur T='+t,transform(ensemble,r=>{const z=r.map(x=>Math.log(Math.max(1e-12,x))/t),m=Math.max(...z),e=z.map(x=>Math.exp(x-m)),sum=e.reduce((a,b)=>a+b,0);return e.map(x=>x/sum); }),'transform');const inside=r=>r.i>=h.firstIndex&&r.i<=h.lastIndex,base=c.find(x=>x.id==='ensemble'),ref=base.rows.filter(inside);if(ref.length<20)throw Error('Research Lab: mindestens 20 Referenzfälle im expliziten Holdout-Block erforderlich.');const results=c.map((x,index)=>{const hold=x.rows.filter(inside),groups={};for(const r of hold){const k=Number.isInteger(r.regimeState)?'Regime '+r.regimeState:'unbekannt';(groups[k]||=[]).push(r);}return {id:x.id,label:x.label,family:x.family,all:metrics(x.rows,threshold),holdout:metrics(hold,threshold),byRegime:Object.fromEntries(Object.entries(groups).map(([k,v])=>[k,metrics(v,threshold)])),paired:x.id==='ensemble'?null:bootstrap(hold,ref,horizon,0x51f15e+index),lowerLogLossThanIncumbent:false};});const tested=results.filter(r=>r.paired&&Number.isFinite(r.paired.pValueRaw)).sort((a,b)=>a.paired.pValueRaw-b.paired.pValueRaw);let floor=0;tested.forEach((r,i)=>{floor=Math.max(floor,Math.min(1,(tested.length-i)*r.paired.pValueRaw));r.paired.pValueHolm=floor;r.lowerLogLossThanIncumbent=!!(r.paired.ci95[1]<0&&floor<.05);});return {protocol:'qt-research-shadow/1.0',asset:input.asset,createdAt:new Date().toISOString(),candidateCount:results.length,holdout:{firstIndex:h.firstIndex??null,lastIndex:h.lastIndex??null,n:ref.length},threshold,results,interpretation:'Shadow-Evaluation vorhandener OOS-Prognosen. Negative Δ LogLoss bedeuten niedrigeren Kandidaten-LogLoss als die statische Referenz. Ein vollständig negatives 95-%-Intervall plus Holm-p < 0,05 ist nur ein explorativer Hinweis.',limitations:['Keine eigenständige Neutrainierung alternativer Modellarchitekturen.','Kein unabhängiger Holdout, falls derselbe Block bereits betrachtet oder zur Auswahl verwendet wurde.','Bootstrap- und p-Werte sind Näherungen; Kandidaten und Zeitfenster sind abhängig.','Wahrscheinlichkeitsgüte ist kein Renditenachweis.','Keine automatische Modellpromotion oder Produktionswirkung.']};}
self.onmessage=e=>{try{self.postMessage({type:'result',result:evaluate(e.data)});}catch(error){self.postMessage({type:'error',message:String(error?.message||error)});}};
