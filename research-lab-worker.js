'use strict';

const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));

function normalizeProbabilityVector(values){
  if(!Array.isArray(values)||values.length!==3||
     values.some(value=>!Number.isFinite(value)||value<0||value>1))return null;
  const total=values.reduce((sum,value)=>sum+value,0);
  return total>0&&Math.abs(total-1)<=1e-5?values.map(value=>value/total):null;
}

function clean(rows,name='OOS-Reihe'){
  if(!Array.isArray(rows))throw Error(name+' muss ein Array sein.');
  const seen=new Set(),result=[];
  for(const row of rows){
    if(!row||!Number.isSafeInteger(row.i)||row.i<0)continue;
    if(seen.has(row.i))throw Error(name+' enthält doppelte Bar-Indizes: '+row.i+'.');
    seen.add(row.i);
    const probability=normalizeProbabilityVector(row.p);
    if(!Number.isInteger(row.y)||row.y<0||row.y>2||!probability)continue;
    result.push({
      i:row.i,
      y:row.y,
      p:probability,
      regimeState:Number.isInteger(row.regimeState)?row.regimeState:null
    });
  }
  result.sort((a,b)=>a.i-b.i);
  return result;
}

const loss=row=>-Math.log(Math.max(1e-12,row.p[row.y]));

function metrics(rows,threshold){
  if(!rows.length)return {n:0,logloss:null,brier:null,ece:null,accuracy:null,coverage:null,selectiveAccuracy:null};
  let logloss=0,brier=0,correct=0,covered=0,selected=0,selectedCorrect=0;
  const bins=Array.from({length:10},()=>({n:0,confidence:0,accuracy:0}));
  for(const row of rows){
    logloss+=loss(row);
    brier+=row.p.reduce((sum,p,classIndex)=>sum+(p-(classIndex===row.y?1:0))**2,0);
    const confidence=Math.max(...row.p),hit=row.p.indexOf(confidence)===row.y;
    correct+=hit?1:0;
    covered+=confidence>=threshold?1:0;
    if(confidence>=threshold){selected++;selectedCorrect+=hit?1:0;}
    const bin=bins[Math.min(9,Math.floor(confidence*10))];
    bin.n++;bin.confidence+=confidence;bin.accuracy+=hit?1:0;
  }
  return {
    n:rows.length,
    logloss:logloss/rows.length,
    brier:brier/rows.length,
    ece:bins.reduce((sum,bin)=>sum+bin.n/rows.length*
      (bin.n?Math.abs(bin.confidence/bin.n-bin.accuracy/bin.n):0),0),
    accuracy:correct/rows.length,
    coverage:covered/rows.length,
    selectiveAccuracy:selected?selectedCorrect/selected:null
  };
}

function transform(rows,fn){
  return rows.map(row=>({
    i:row.i,y:row.y,p:normalizeProbabilityVector(fn(row.p)),regimeState:row.regimeState
  })).filter(row=>row.p);
}

function combine(models,method){
  const maps=models.map((rows,index)=>clean(rows,'Basismodell '+(index+1)));
  const byIndex=maps.map(rows=>new Map(rows.map(row=>[row.i,row])));
  const common=maps[0].filter(row=>byIndex.every(map=>map.has(row.i))).map(row=>row.i);
  return common.map(index=>{
    const rows=byIndex.map(map=>map.get(index));
    if(rows.some(row=>row.y!==rows[0].y))
      throw Error('Die fünf Basismodelle liefern unterschiedliche Labels für Bar '+index+'.');
    const probabilities=[0,1,2].map(classIndex=>{
      const values=rows.map(row=>row.p[classIndex]);
      if(method==='median'){
        values.sort((a,b)=>a-b);
        return values[Math.floor(values.length/2)];
      }
      if(method==='log')
        return Math.exp(values.reduce((sum,value)=>sum+Math.log(Math.max(1e-12,value)),0)/values.length);
      if(method==='entropy'){
        const weights=rows.map(row=>1/(.05+row.p.reduce((sum,p)=>sum-p*Math.log(Math.max(p,1e-12)),0)));
        return values.reduce((sum,value,index)=>sum+value*weights[index],0)/weights.reduce((a,b)=>a+b,0);
      }
      return values.reduce((sum,value)=>sum+value,0)/values.length;
    });
    return {i:index,y:rows[0].y,p:normalizeProbabilityVector(probabilities),regimeState:rows[0].regimeState};
  });
}

function pairRows(candidateRows,baseRows){
  const baseByIndex=new Map(baseRows.map(row=>[row.i,row]));
  const pairs=[];
  for(const candidate of candidateRows){
    const incumbent=baseByIndex.get(candidate.i);
    if(!incumbent)continue;
    if(candidate.y!==incumbent.y)
      throw Error('Gepaarter Vergleich hat unterschiedliche Ziel-Labels bei Bar '+candidate.i+'.');
    pairs.push({i:candidate.i,candidate,reference:incumbent,d:loss(candidate)-loss(incumbent)});
  }
  return pairs;
}

function bootstrap(pairs,horizon,seed){
  if(pairs.length<20)return null;
  const n=pairs.length;
  let blockLength=clamp(Math.round(Math.sqrt(horizon*n/2)),2,Math.max(2,Math.floor(n/3)));
  const findBlockStarts=length=>{
    const starts=[];
    for(let start=0;start<=n-length;start++){
      let contiguous=true;
      for(let offset=1;offset<length;offset++){
        if(pairs[start+offset].i!==pairs[start+offset-1].i+1){contiguous=false;break;}
      }
      if(contiguous)starts.push(start);
    }
    return starts;
  };
  let blockStarts=findBlockStarts(blockLength);
  while(blockLength>=2&&blockStarts.length<2){
    blockLength--;
    blockStarts=findBlockStarts(blockLength);
  }
  if(blockLength<2||blockStarts.length<2)return null;
  let contiguousRuns=0,inRun=false;
  for(let i=0;i<n;i++){
    const contiguous=i>0&&pairs[i].i===pairs[i-1].i+1;
    if(!inRun||!contiguous)contiguousRuns++;
    inRun=true;
  }
  const bootstrapSamples=2000,means=[];
  let randomState=seed>>>0;
  const random=()=>{
    randomState^=randomState<<13;
    randomState^=randomState>>>17;
    randomState^=randomState<<5;
    return (randomState>>>0)/4294967296;
  };
  const observed=pairs.reduce((sum,pair)=>sum+pair.d,0)/n;
  for(let sample=0;sample<bootstrapSamples;sample++){
    let sum=0,count=0;
    while(count<n){
      const start=blockStarts[Math.floor(random()*blockStarts.length)];
      const length=Math.min(blockLength,n-count);
      for(let offset=0;offset<length;offset++,count++)
        sum+=pairs[start+offset].d;
    }
    means.push(sum/n);
  }
  means.sort((a,b)=>a-b);
  const lower=means[Math.floor(.025*(bootstrapSamples-1))];
  const upper=means[Math.floor(.975*(bootstrapSamples-1))];
  // Test H0: mean paired loss difference = 0 by centering the moving-block
  // bootstrap distribution around zero. Blocks never cross missing bar indices.
  const centered=means.map(value=>value-observed);
  const extreme=centered.filter(value=>Math.abs(value)>=Math.abs(observed)).length;
  const pValue=Math.min(1,(extreme+1)/(bootstrapSamples+1));
  return {
    method:'paired-moving-block-bootstrap-centered-null',
    n,
    blockLength,
    contiguousRuns,
    validBlockStarts:blockStarts.length,
    bootstrapSamples,
    ci95:[lower,upper],
    pValueRaw:pValue,
    pValueMethod:'centered-two-sided-add-one',
    delta:observed
  };
}

function evaluate(input){
  if(!input||!Array.isArray(input.models)||input.models.length!==5)
    throw Error('Research Lab benötigt genau fünf vorhandene OOS-Modellreihen.');
  const models=input.models.map((rows,index)=>clean(rows,'Basismodell '+(index+1)));
  if(models.some(rows=>!rows.length))
    throw Error('Mindestens eine Basismodell-OOS-Reihe ist leer oder enthält keine gültigen Prognosen.');
  const ensemble=clean(input.ensemble,'Ensemble-OOS-Reihe');
  const hasAdaptive=Array.isArray(input.adaptive)&&input.adaptive.length>0;
  const adaptive=clean(input.adaptive||[],'Adaptives Ensemble');
  const prior=clean(input.prior||[],'Baseline-OOS-Reihe');
  if(!ensemble.length)throw Error('Keine gültigen OOS-Prognosen des Referenz-Ensembles vorhanden.');

  const holdout=input.holdout;
  if(!holdout||!Number.isSafeInteger(holdout.firstIndex)||
     !Number.isSafeInteger(holdout.lastIndex)||holdout.firstIndex<0||holdout.lastIndex<0||holdout.firstIndex>holdout.lastIndex)
    throw Error('Kein gültiger, explizit definierter chronologischer Holdout. Research-Auswertung abgebrochen.');
  const horizon=Number.isFinite(input.horizon)&&input.horizon>0?
    clamp(Math.round(input.horizon),1,250):5;
  const threshold=Number.isFinite(input.threshold)?clamp(input.threshold,0,1):.65;
  const inHoldout=row=>row.i>=holdout.firstIndex&&row.i<=holdout.lastIndex;

  const candidates=[];
  const add=(id,label,rows,family)=>candidates.push({id,label,rows:clean(rows,id),family});
  models.forEach((rows,index)=>add('base-'+index,'Basismodell '+(index+1),rows,'base'));
  add('ensemble','Statisches Fünf-Modell-Ensemble',ensemble,'reference');
  if(hasAdaptive)add('adaptive','Regimeadaptives Ensemble',adaptive,'pool');
  add('log-opinion-pool','Log-Opinion-Pool',combine(models,'log'),'pool');
  add('median-pool','Median-Pool',combine(models,'median'),'pool');
  add('entropy-pool','Entropiegewichteter Pool',combine(models,'entropy'),'pool');
  const priorByIndex=new Map(prior.map(row=>[row.i,row]));
  const priorRows=prior.length?prior:ensemble.map(row=>({
    i:row.i,y:row.y,p:[1/3,1/3,1/3],regimeState:row.regimeState
  }));
  add('prior','Uniforme Baseline',priorRows,'baseline');
  for(const shrinkage of [.1,.2]){
    add('prior-shrink-'+shrinkage.toFixed(2),
      'Ensemble-Schrumpfung '+Math.round(shrinkage*100)+' %',
      ensemble.map(row=>{
        const priorRow=priorByIndex.get(row.i);
        const priorProbability=priorRow?.p||[1/3,1/3,1/3];
        return {...row,p:row.p.map((value,index)=>(1-shrinkage)*value+shrinkage*priorProbability[index])};
      }),'transform');
  }
  for(const temperature of [.8,1.2]){
    add('temperature-'+temperature,'Temperatur T='+temperature,
      transform(ensemble,probabilities=>{
        const logits=probabilities.map(value=>Math.log(Math.max(1e-12,value))/temperature);
        const maximum=Math.max(...logits);
        const exponentials=logits.map(value=>Math.exp(value-maximum));
        const total=exponentials.reduce((sum,value)=>sum+value,0);
        return exponentials.map(value=>value/total);
      }),'transform');
  }

  const reference=candidates.find(candidate=>candidate.id==='ensemble');
  const referenceHoldout=reference.rows.filter(inHoldout);
  if(referenceHoldout.length<20)
    throw Error('Der explizite Holdout enthält weniger als 20 gültige Referenzprognosen.');
  const results=candidates.map((candidate,index)=>{
    const holdoutRows=candidate.rows.filter(inHoldout);
    const pairs=pairRows(holdoutRows,referenceHoldout);
    const pairedCandidateRows=pairs.map(pair=>pair.candidate);
    const pairedReferenceRows=pairs.map(pair=>pair.reference);
    const groups={};
    for(const row of pairedCandidateRows){
      const key=Number.isInteger(row.regimeState)?'Regime '+row.regimeState:'unbekannt';
      (groups[key]||=[]).push(row);
    }
    return {
      id:candidate.id,
      label:candidate.label,
      family:candidate.family,
      all:metrics(candidate.rows,threshold),
      holdout:metrics(pairedCandidateRows,threshold),
      holdoutReference:candidate.id==='ensemble'?null:metrics(pairedReferenceRows,threshold),
      pairedCoverage:referenceHoldout.length?pairs.length/referenceHoldout.length:0,
      byRegime:Object.fromEntries(Object.entries(groups).map(([key,rows])=>[key,metrics(rows,threshold)])),
      paired:candidate.id==='ensemble'?null:bootstrap(pairs,horizon,0x51f15e+index),
      lowerLogLossThanIncumbent:false
    };
  });

  // Holm's family-wise correction includes every preregistered non-reference
  // candidate. A candidate with too few paired observations receives p=1;
  // it must not silently disappear from the multiple-testing family.
  const comparisons=results.filter(result=>result.id!=='ensemble')
    .map(result=>({result,p:result.paired?.pValueRaw??1}))
    .sort((a,b)=>a.p-b.p||a.result.id.localeCompare(b.result.id));
  let adjustedFloor=0;
  comparisons.forEach((comparison,index)=>{
    adjustedFloor=Math.max(adjustedFloor,
      Math.min(1,(comparisons.length-index)*comparison.p));
    if(comparison.result.paired){
      comparison.result.paired.pValueHolm=adjustedFloor;
      comparison.result.lowerLogLossThanIncumbent=
        comparison.result.paired.ci95[1]<0&&adjustedFloor<.05;
    }
  });

  return {
    protocol:'qt-research-shadow/1.3',
    asset:input.asset,
    createdAt:new Date().toISOString(),
    candidateCount:results.length,
    candidateIds:results.map(result=>result.id),
    holdout:{
      firstIndex:holdout.firstIndex,
      lastIndex:holdout.lastIndex,
      n:referenceHoldout.length
    },
    threshold,
    results,
    interpretation:'Shadow-Evaluation vorhandener OOS-Prognosen. Negative Δ LogLoss bedeuten niedrigeren Kandidaten-LogLoss als die statische Referenz. Ein vollständig negatives 95-%-Intervall plus Holm-korrigiertem p < 0,05 ist nur ein explorativer Hinweis.',
    limitations:[
      'Keine eigenständige Neutrainierung alternativer Modellarchitekturen.',
      'Kein unabhängiger Holdout, falls derselbe Block bereits betrachtet oder zur Auswahl verwendet wurde.',
      'Block-Bootstrap- und p-Werte sind Näherungen; Kandidaten und Zeitfenster sind abhängig.',
      'Wahrscheinlichkeitsgüte ist kein Renditenachweis.',
      'Keine automatische Modellpromotion oder Produktionswirkung.',
      'Moving-Block-Resampling verwendet ausschließlich Fenster mit aufeinanderfolgenden Bar-Indizes; wenn weniger als zwei gültige Blockstarts existieren, wird kein Bootstrap-Signal ausgegeben.'
    ]
  };
}

self.onmessage=event=>{
  try{
    self.postMessage({type:'result',result:evaluate(event.data)});
  }catch(error){
    self.postMessage({type:'error',message:String(error?.message||error)});
  }
};
