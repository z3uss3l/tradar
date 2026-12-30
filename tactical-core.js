/* QuantTrend Tactical core
 * Independent implementation informed by public concepts from Qlib, skfolio,
 * LEAN, NautilusTrader and ml4t-backtest. No third-party source code copied.
 * No broker connection and no order-execution capability.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==="object"&&module.exports) module.exports=api;
  if(root) root.QuantTrendTactical=api;
})(typeof globalThis!=="undefined"?globalThis:this,function(){
  "use strict";
  const VERSION="0.1.0";
  // Portfolio position, drawdown and turnover limits are reserved until those inputs are wired; they are not active gates in this core.
  const DEFAULTS=Object.freeze({
    broker:"ing",
    orderBaseFeeEUR:4.90,
    orderVariableFeeRate:0.0025,
    orderFeeCapEUR:69.90,
    venueFeeEUR:null,
    fxBps:null,
    fxMinimumBps:25,
    maxSpreadBps:80,
    maxQuoteAgeMinutes:30,
    minBarsEquity:120,
    minBarsFund:60,
    minBarsBond:20,
    switchCostMultiplier:2,
    maxSinglePositionPct:1,
    maxDrawdownPct:0.25,
    minMedianDailyTurnoverEUR:100000,
    requireRealQuotes:true
  });
  const TYPES=new Set(["equity","government_bond","corporate_bond","money_market_fund","bond_fund","equity_fund"]);
  const finite=n=>typeof n==="number"&&Number.isFinite(n);
  const allFinite=(...values)=>values.every(finite);
  function validIsin(isin){
    if(typeof isin!=="string"||!/^[A-Z]{2}[A-Z0-9]{10}$/.test(isin)) return false;
    let expanded="";
    for(const char of isin) expanded+=/[A-Z]/.test(char)?String(char.charCodeAt(0)-55):char;
    let sum=0,doubleDigit=false;
    for(let i=expanded.length-1;i>=0;i--){
      let digit=Number(expanded[i]);
      if(doubleDigit){digit*=2;if(digit>9)digit-=9;}
      sum+=digit;doubleDigit=!doubleDigit;
    }
    return sum%10===0;
  }
  const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n));
  const round=(n,d=4)=>Number(n.toFixed(d));
  function validateInstrument(x){
    const errors=[];
    if(!x||typeof x!=="object") return {valid:false,errors:["Instrument fehlt."]};
    if(!TYPES.has(x.type)) errors.push("Nicht unterstützter Instrumenttyp.");
    if(typeof x.id!=="string"||!x.id.trim()) errors.push("Instrument-ID fehlt.");
    if(typeof x.name!=="string"||!x.name.trim()) errors.push("Instrumentname fehlt.");
    if(!validIsin(x.isin)) errors.push("ISIN fehlt, hat ein ungültiges Format oder eine falsche Prüfziffer.");
    if(typeof x.currency!=="string"||!/^[A-Z]{3}$/.test(x.currency)) errors.push("ISO-Währung fehlt.");
    if(typeof x.venue!=="string"||!x.venue.trim()) errors.push("Handelsplatz fehlt.");
    if(x.type==="government_bond"||x.type==="corporate_bond"){
      if(!finite(x.maturityEpoch)) errors.push("Anleihefälligkeit fehlt.");
      if(!finite(x.couponRatePct)||x.couponRatePct<0) errors.push("Kuponangabe fehlt oder ist ungültig.");
      if(x.type==="corporate_bond"&&!x.creditRating) errors.push("Bonitätsangabe fehlt.");
    }
    return {valid:errors.length===0,errors};
  }
  function quoteMetrics(q,now=Date.now()){
    if(!finite(now)||now<0) return {valid:false,reason:"Zeitreferenz für die Quote-Prüfung ist ungültig."};
    if(!q||!finite(q.bid)||!finite(q.ask)||q.bid<=0||q.ask<q.bid)
      return {valid:false,reason:"Kein gültiges Geld-/Briefkurs-Paar."};
    if(!finite(q.timestamp)) return {valid:false,reason:"Quote-Zeitstempel fehlt oder ist ungültig."};
    if(q.timestamp>now) return {valid:false,reason:"Quote-Zeitstempel liegt in der Zukunft."};
    if(typeof q.source!=="string"||!q.source.trim()) return {valid:false,reason:"Quote-Quelle fehlt."};
    if(typeof q.venue!=="string"||!q.venue.trim()) return {valid:false,reason:"Quote-Handelsplatz fehlt."};
    if(typeof q.currency!=="string"||!/^[A-Z]{3}$/.test(q.currency)) return {valid:false,reason:"Quote-Währung fehlt oder ist ungültig."};
    // Stable midpoint: (bid + ask) can overflow even when both quotes are finite.
    const mid=q.bid+(q.ask-q.bid)/2;
    const spreadBps=((q.ask-q.bid)/mid)*10000;
    const ageMinutes=(now-q.timestamp)/60000;
    if(!finite(mid)||mid<=0||!finite(spreadBps)||spreadBps<0||!finite(ageMinutes)||ageMinutes<0)
      return {valid:false,reason:"Geld-/Briefkurs ergibt keine endliche Spread- oder Altersberechnung."};
    return {valid:true,bid:q.bid,ask:q.ask,mid,spreadBps,ageMinutes,
      source:q.source,venue:q.venue,currency:q.currency,realQuote:q.realQuote===true};
  }
  function ingVenueFeeEUR(venue){
    if(typeof venue!=="string"||!venue.trim()) return null;
    const value=venue.trim().toLocaleLowerCase("de-DE");
    if(/euwax|frankfurt zertifikate/.test(value)) return null; // Derivative venues carry product-specific transaction charges and are outside the ETF-only UI.
    if(/direkthandel|\botc\b/.test(value)) return 0;
    if(/münchen|munchen|munich/.test(value)) return null; // ING adds brokerage (Courtage), which is not modeled here.
    if(/stuttgart/.test(value)) return 1.90;
    if(/xetra|frankfurt|düsseldorf|duesseldorf|hamburg|hannover/.test(value)) return 2.90;
    if(/usa|kanada|canada|\bnyse\b|\bnasdaq\b|\btsx\b/.test(value)) return 14.90;
    if(/etf[- ]?sparplan/.test(value)) return 0;
    return null;
  }
  function orderCost({notionalEUR,side,quote,baseFeeEUR=DEFAULTS.orderBaseFeeEUR,variableFeeRate=DEFAULTS.orderVariableFeeRate,feeCapEUR=DEFAULTS.orderFeeCapEUR,venueFeeEUR=DEFAULTS.venueFeeEUR,fxBps=DEFAULTS.fxBps,otherBps=0,executionType="single_order",ingEtfSavingsPlanEligible=false,instrumentType=null}){
    if(!finite(notionalEUR)||notionalEUR<=0) throw new RangeError("notionalEUR muss positiv sein.");
    if(!["buy","sell"].includes(side)) throw new TypeError("side muss buy oder sell sein.");
    if(!finite(baseFeeEUR)||baseFeeEUR<0||!finite(variableFeeRate)||variableFeeRate<0||!finite(feeCapEUR)||feeCapEUR<baseFeeEUR||(venueFeeEUR!==null&&(!finite(venueFeeEUR)||venueFeeEUR<0))||(fxBps!==null&&(!finite(fxBps)||fxBps<0))||!finite(otherBps)||otherBps<0)
      throw new RangeError("Kostenparameter sind ungültig.");
    const qm=quoteMetrics(quote);
    if(!qm.valid) return {valid:false,reason:qm.reason};
    if(!qm.realQuote) return {valid:false,reason:"Kostenberechnung benötigt einen ausdrücklich bestätigten echten Geld-/Briefkurs."};
    if(qm.currency!=="EUR"&&(fxBps===null||fxBps<DEFAULTS.fxMinimumBps))
      return {valid:false,reason:"ING-Fremdwährungsumrechnung für "+qm.currency+" muss mindestens "+DEFAULTS.fxMinimumBps+" bp (0,25 %) betragen; geringere oder fehlende Annahmen werden fail-closed abgelehnt."};
    const effectiveFxBps=fxBps===null?0:fxBps;
    if(!["single_order","etf_savings_plan"].includes(executionType))
      throw new TypeError("Nicht unterstützte ING-Ausführungsart.");
    if(executionType==="etf_savings_plan"&&venueFeeEUR!==null&&venueFeeEUR!==0)
      return {valid:false,reason:"ING-ETF-Sparpläne werden ohne Handelsplatzgebühr ausgeführt; eine abweichende Gebühreneingabe wird abgelehnt."};
    const scheduledVenueFeeEUR=executionType==="etf_savings_plan"?0:ingVenueFeeEUR(qm.venue);
    if(scheduledVenueFeeEUR===null)
      return {valid:false,reason:"ING-Handelsplatzgebühr für „"+qm.venue+"“ ist nicht verifiziert; Kostenfreigabe wird fail-closed abgebrochen."};
    if(executionType==="single_order"&&venueFeeEUR!==null&&Math.abs(venueFeeEUR-scheduledVenueFeeEUR)>1e-9)
      return {valid:false,reason:"Angegebene Handelsplatzgebühr widerspricht dem hinterlegten ING-Preisverzeichnis für „"+qm.venue+"“."};
    if(executionType==="etf_savings_plan"&&(side!=="buy"||ingEtfSavingsPlanEligible!==true||!["equity_fund","bond_fund"].includes(instrumentType)))
      return {valid:false,reason:"Gebührenfreie ETF-Sparplanausführung ist nur für ausdrücklich als ING-sparplanfähig bestätigte Käufe zulässig."};
    const orderFeeEUR=executionType==="etf_savings_plan"?0:Math.min(feeCapEUR,baseFeeEUR+notionalEUR*variableFeeRate);
    const effectiveVenueFeeEUR=scheduledVenueFeeEUR;
    const spreadCost=notionalEUR*(qm.spreadBps/20000);
    const fxCost=notionalEUR*effectiveFxBps/10000,otherCost=notionalEUR*otherBps/10000;
    const feeEUR=orderFeeEUR+effectiveVenueFeeEUR;
    const totalEUR=feeEUR+spreadCost+fxCost+otherCost;
    const executionReference=side==="buy"?qm.ask:qm.bid;
    if(!allFinite(orderFeeEUR,effectiveVenueFeeEUR,feeEUR,spreadCost,fxCost,otherCost,totalEUR,executionReference))
      return {valid:false,reason:"Kostenberechnung erzeugt nicht-endliche Werte; Eingaben oder Kostenannahmen sind außerhalb des numerisch sicheren Bereichs."};
    return {valid:true,executionType,orderFeeEUR,venueFeeEUR:effectiveVenueFeeEUR,feeEUR,spreadCostEUR:spreadCost,fxCostEUR:fxCost,
      otherCostEUR:otherCost,totalEUR,spreadBps:qm.spreadBps,mid:qm.mid,executionReference};
  }
  function switchCost({sellNotionalEUR,buyNotionalEUR,fromQuote,toQuote,baseFeeEUR=DEFAULTS.orderBaseFeeEUR,variableFeeRate=DEFAULTS.orderVariableFeeRate,feeCapEUR=DEFAULTS.orderFeeCapEUR,fromVenueFeeEUR=DEFAULTS.venueFeeEUR,toVenueFeeEUR=DEFAULTS.venueFeeEUR,fromFxBps=DEFAULTS.fxBps,toFxBps=DEFAULTS.fxBps,otherBps=0,buyExecutionType="single_order",ingEtfSavingsPlanEligible=false,buyInstrumentType=null}){
    const common={baseFeeEUR,variableFeeRate,feeCapEUR,otherBps};
    const sell=orderCost({notionalEUR:sellNotionalEUR,side:"sell",quote:fromQuote,venueFeeEUR:fromVenueFeeEUR,fxBps:fromFxBps,...common});
    const buy=orderCost({notionalEUR:buyNotionalEUR,side:"buy",quote:toQuote,venueFeeEUR:toVenueFeeEUR,fxBps:toFxBps,executionType:buyExecutionType,ingEtfSavingsPlanEligible,instrumentType:buyInstrumentType,...common});
    if(!sell.valid||!buy.valid) return {valid:false,reason:sell.reason||buy.reason};
    const totals={
      feesEUR:sell.feeEUR+buy.feeEUR,
      orderFeesEUR:sell.orderFeeEUR+buy.orderFeeEUR,
      venueFeesEUR:sell.venueFeeEUR+buy.venueFeeEUR,
      spreadEUR:sell.spreadCostEUR+buy.spreadCostEUR,
      fxEUR:sell.fxCostEUR+buy.fxCostEUR,
      otherEUR:sell.otherCostEUR+buy.otherCostEUR,
      totalEUR:sell.totalEUR+buy.totalEUR
    };
    if(!allFinite(...Object.values(totals)))
      return {valid:false,reason:"Kombinierte Wechselkosten sind numerisch nicht endlich; Vergleich wird fail-closed abgebrochen."};
    return {valid:true,sell,buy,...totals,taxEUR:null,taxStatus:"not-estimated",
      note:"Steuerwirkung ist individuell und wird nicht als pauschale Gebühr erfunden."};
  }
  function assessDataQuality({bars,quote,now=Date.now(),instrumentType="equity",instrument=null,config={}}){
    const cfg={...DEFAULTS,...config},reasons=[];
    if(!finite(cfg.maxSpreadBps)||cfg.maxSpreadBps<0||
       !finite(cfg.maxQuoteAgeMinutes)||cfg.maxQuoteAgeMinutes<0||
       !Number.isSafeInteger(cfg.minBarsEquity)||cfg.minBarsEquity<1||
       !Number.isSafeInteger(cfg.minBarsFund)||cfg.minBarsFund<1||
       !Number.isSafeInteger(cfg.minBarsBond)||cfg.minBarsBond<1||
       typeof cfg.requireRealQuotes!=="boolean"){
      reasons.push("Qualitäts-Grenzwerte sind ungültig; Datenfreigabe bleibt gesperrt.");
    }
    if(!finite(now)||now<0) reasons.push("Zeitreferenz für die Datenqualitätsprüfung ist ungültig.");
    if(instrument){
      const identity=validateInstrument(instrument);
      if(!identity.valid) reasons.push(...identity.errors);
      if(instrument.type!==instrumentType) reasons.push("Instrumenttyp stimmt nicht mit dem Prüfprofil überein.");
      if(quote&&instrument.currency&&quote.currency!==instrument.currency) reasons.push("Quote-Währung stimmt nicht mit der Instrumentwährung überein.");
      if(quote&&instrument.venue&&quote.venue!==instrument.venue) reasons.push("Quote-Handelsplatz stimmt nicht mit dem Instrumentenhandelsplatz überein.");
    }
    if(!Array.isArray(bars)) reasons.push("Historische Kursreihe fehlt.");
    const count=Array.isArray(bars)?bars.length:0;
    if(!TYPES.has(instrumentType)) reasons.push("Nicht unterstütztes Datenqualitäts-Prüfprofil.");
    const min=instrumentType==="government_bond"||instrumentType==="corporate_bond"?cfg.minBarsBond:
      instrumentType==="money_market_fund"||instrumentType==="bond_fund"||instrumentType==="equity_fund"?cfg.minBarsFund:cfg.minBarsEquity;
    if(count<min) reasons.push("Historie zu kurz: "+count+"/"+min+" Datenpunkte.");
    if(Array.isArray(bars)){
      let prev=-Infinity;
      for(const b of bars){
        if(!b||!finite(b.timestamp)||!finite(b.close)||b.close<=0||b.timestamp<=prev){reasons.push("Kursreihe enthält ungültige oder nicht chronologische Daten.");break;}
        prev=b.timestamp;
      }
    }
    const qm=quoteMetrics(quote,now);
    if(!qm.valid) reasons.push(qm.reason);
    else {
      if(qm.spreadBps>cfg.maxSpreadBps) reasons.push("Spread über Grenzwert.");
      if(qm.ageMinutes===null||qm.ageMinutes>cfg.maxQuoteAgeMinutes) reasons.push("Geld-/Briefkurs ist veraltet.");
      if(cfg.requireRealQuotes&&!qm.realQuote) reasons.push("Kurs ist nicht als echter Geld-/Briefkurs verifiziert.");
    }
    return {eligible:reasons.length===0,reasons,barCount:count,minBars:min,quote:qm};
  }
  function calculateNetAdvantage({grossExpectedReturnPct,capitalEUR,roundTripCostEUR=0,uncertaintyPct=0,switchCostEUR=0,config={}}){
    const cfg={...DEFAULTS,...config};
    if(!finite(grossExpectedReturnPct)||!finite(capitalEUR)||capitalEUR<=0||
       !finite(roundTripCostEUR)||roundTripCostEUR<0||!finite(uncertaintyPct)||uncertaintyPct<0||
       !finite(switchCostEUR)||switchCostEUR<0||!finite(cfg.switchCostMultiplier)||cfg.switchCostMultiplier<0)
      return {valid:false,eligible:false,reason:"Ungültige Rendite-, Kosten- oder Hürdenannahmen."};
    const grossEUR=capitalEUR*grossExpectedReturnPct/100;
    const costsEUR=roundTripCostEUR+switchCostEUR;
    const uncertaintyEUR=capitalEUR*uncertaintyPct/100;
    const netEUR=grossEUR-costsEUR-uncertaintyEUR;
    const hurdleEUR=costsEUR*cfg.switchCostMultiplier;
    const netReturnPct=netEUR/capitalEUR*100;
    if(!allFinite(grossEUR,costsEUR,uncertaintyEUR,netEUR,hurdleEUR,netReturnPct))
      return {valid:false,eligible:false,reason:"Nettovorteil-Berechnung erzeugt nicht-endliche Werte; Entscheidung bleibt gesperrt."};
    return {valid:true,eligible:netEUR>0&&netEUR>=hurdleEUR,grossEUR,costsEUR,
      uncertaintyEUR,netEUR,hurdleEUR,netReturnPct,
      reason:netEUR<=0?"Erwarteter Vorteil wird durch Kosten und Unsicherheit aufgezehrt.":
        netEUR<hurdleEUR?"Nettovorteil unterschreitet die Wechselhürde.":"Wechselhürde erfüllt; weitere Risiko- und Datenprüfungen bleiben erforderlich."};
  }
  function scoreOpportunity(input,config={}){
    const cfg={...DEFAULTS,...config},veto=[];
    if(!input?.instrument)veto.push("Instrumentenidentität fehlt; Opportunity-Scoring wird fail-closed abgebrochen.");
    const data=assessDataQuality({...input,instrumentType:input&&input.instrumentType||(input&&input.instrument&&input.instrument.type),config:cfg});
    veto.push(...data.reasons);
    const s=input&&input.signals||{};
    const required=["expectedReturnPct","forecastConfidence","riskScore","momentumScore","fundamentalScore","liquidityScore"];
    for(const k of required) if(!finite(s[k])) veto.push("Signal fehlt oder ist nicht endlich: "+k+".");
    for(const k of ["riskScore","forecastConfidence","momentumScore","fundamentalScore","liquidityScore"])
      if(finite(s[k])&&(s[k]<0||s[k]>1)) veto.push(k+" ausserhalb 0..1.");
    const net=calculateNetAdvantage({grossExpectedReturnPct:s.expectedReturnPct,capitalEUR:input&&input.capitalEUR,
      roundTripCostEUR:input?.roundTripCostEUR??0,uncertaintyPct:input?.uncertaintyPct??0,
      switchCostEUR:input?.switchCostEUR??0,config:cfg});
    if(!net.valid) veto.push(net.reason);
    else if(!net.eligible) veto.push(net.reason);
    const score=required.every(k=>finite(s[k]))?
      clamp(100*(.25*clamp(s.forecastConfidence,0,1)+.20*clamp(s.momentumScore,0,1)+
      .15*clamp(s.fundamentalScore,0,1)+.10*clamp(s.liquidityScore,0,1)+
      .30*(1-clamp(s.riskScore,0,1))),0,100):null;
    return {version:VERSION,instrumentId:input&&input.instrument&&input.instrument.id||null,
      score:score===null?null:round(score,2),eligible:veto.length===0,vetoReasons:[...new Set(veto)],
      dataQuality:data,netAdvantage:net,execution:"manual-only",orderExecutionAvailable:false};
  }
  function compareHoldVsSwitch({currentExpectedReturnPct,candidateExpectedReturnPct,capitalEUR,switchCostEUR,uncertaintyPct=0,config={}}){
    if(!finite(currentExpectedReturnPct)||!finite(candidateExpectedReturnPct)||!finite(capitalEUR)||capitalEUR<=0||
       !finite(switchCostEUR)||switchCostEUR<0||!finite(uncertaintyPct)||uncertaintyPct<0)
      return {valid:false,eligible:false,reason:"Ungültige Vergleichsdaten oder Unsicherheitsannahme."};
    const cfg={...DEFAULTS,...config};
    if(!finite(cfg.switchCostMultiplier)||cfg.switchCostMultiplier<0)
      return {valid:false,eligible:false,reason:"Ungültiger Wechselkosten-Multiplikator."};
    const grossIncrementalEUR=capitalEUR*(candidateExpectedReturnPct-currentExpectedReturnPct)/100;
    const uncertaintyEUR=capitalEUR*Math.max(0,uncertaintyPct)/100;
    const netIncrementalEUR=grossIncrementalEUR-switchCostEUR-uncertaintyEUR;
    const hurdleEUR=switchCostEUR*cfg.switchCostMultiplier;
    if(!allFinite(grossIncrementalEUR,uncertaintyEUR,netIncrementalEUR,hurdleEUR))
      return {valid:false,eligible:false,reason:"Hold-vs-Switch-Berechnung erzeugt nicht-endliche Werte; Entscheidung bleibt gesperrt."};
    return {valid:true,eligible:netIncrementalEUR>0&&netIncrementalEUR>=hurdleEUR,
      grossIncrementalEUR,uncertaintyEUR,switchCostEUR,netIncrementalEUR,hurdleEUR,
      reason:netIncrementalEUR>=hurdleEUR&&netIncrementalEUR>0?"Wechselhürde gegenüber Halten erfüllt.":"Halten ist nach Kosten und Unsicherheit vorzuziehen."};
  }
  return Object.freeze({VERSION,DEFAULTS,TYPES,validateInstrument,validIsin,quoteMetrics,orderCost,switchCost,
    assessDataQuality,calculateNetAdvantage,scoreOpportunity,compareHoldVsSwitch});
});
