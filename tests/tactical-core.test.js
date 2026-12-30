'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const T=require('../tactical-core.js');
const now=Date.parse('2026-12-25T10:00:00Z');
const quote=(bid=99.9,ask=100.1)=>({bid,ask,timestamp:now,source:'test-feed',venue:'ING-Direkthandel',currency:'EUR',realQuote:true});
const bars=(n=140)=>Array.from({length:n},(_,i)=>({timestamp:now-(n-i)*86400000,close:100+i*.01}));
const instrument={id:'US0378331005',name:'Test AG',isin:'US0378331005',type:'equity',currency:'EUR',venue:'ING-Direkthandel'};
test('Instrumentenregister validiert ISIN, Typ und Anleihe-Metadaten',()=>{
 assert.equal(T.validateInstrument(instrument).valid,true);
 assert.equal(T.validateInstrument({...instrument,isin:'broken'}).valid,false);
 assert.equal(T.validateInstrument({...instrument,type:'corporate_bond'}).valid,false);
 assert.equal(T.validateInstrument({...instrument,type:'corporate_bond',maturityEpoch:now+86400000,couponRatePct:3,creditRating:'A'}).valid,true);
});
test('ING-Direkt-Depot-Orderkosten enthalten 4,90 EUR plus 0,25 Prozent und halben Spread',()=>{
 assert.equal(T.DEFAULTS.broker,'ing');
 const c=T.orderCost({notionalEUR:500,side:'buy',quote:quote()});
 assert.equal(c.valid,true);
 assert.equal(c.orderFeeEUR,6.15);
 assert.equal(c.venueFeeEUR,0);
 assert.ok(Math.abs(c.spreadCostEUR-.5)<1e-10);
 assert.ok(Math.abs(c.totalEUR-6.65)<1e-10);
 const capped=T.orderCost({notionalEUR:50000,side:'sell',quote:quote()});
 assert.equal(capped.orderFeeEUR,69.90);
 const xetraQuote={...quote(),venue:'Xetra'};
 const xetra=T.orderCost({notionalEUR:500,side:'buy',quote:xetraQuote});
 assert.equal(xetra.venueFeeEUR,2.90);
 assert.ok(Math.abs(xetra.totalEUR-9.55)<1e-10);
 const other=T.orderCost({notionalEUR:500,side:'buy',quote:{...quote(),venue:'Stuttgart'}});
 assert.equal(other.venueFeeEUR,1.90);
 const foreign=T.orderCost({notionalEUR:500,side:'buy',quote:{...quote(),venue:'USA / Kanada'}});
 assert.equal(foreign.venueFeeEUR,14.90);
 const foreignNoFx=T.orderCost({notionalEUR:500,side:'buy',quote:{...quote(),venue:'USA / Kanada',currency:'USD'}});
 assert.equal(foreignNoFx.valid,false,'foreign-currency orders require an explicit FX conversion assumption');
 const foreignZeroFx=T.orderCost({notionalEUR:500,side:'buy',quote:{...quote(),venue:'USA / Kanada',currency:'USD'},fxBps:0});
 assert.equal(foreignZeroFx.valid,false,'ING foreign exchange markup must not be silently omitted');
 assert.match(foreignZeroFx.reason,/mindestens 25 bp/);
 assert.match(foreignNoFx.reason,/Fremdwährungsumrechnung/);
 const foreignWithFx=T.orderCost({notionalEUR:500,side:'buy',quote:{...quote(),venue:'USA / Kanada',currency:'USD'},fxBps:25});
 assert.equal(foreignWithFx.fxCostEUR,1.25);
 const foreignAboveMinimum=T.orderCost({notionalEUR:500,side:'buy',quote:{...quote(),venue:'USA / Kanada',currency:'USD'},fxBps:30});
 assert.equal(foreignAboveMinimum.fxCostEUR,1.50);
 const fakeSavingsVenue=T.orderCost({notionalEUR:500,side:'buy',quote:{...quote(),venue:'ETF-Sparplan'}});
 assert.equal(fakeSavingsVenue.valid,false,'a savings-plan label must not make a normal single order free of venue charges');
 const unknownVenue=T.orderCost({notionalEUR:500,side:'buy',quote:{...quote(),venue:'Unbekannter Handelsplatz'}});
 assert.equal(unknownVenue.valid,false);
 const munich=T.orderCost({notionalEUR:500,side:'buy',quote:{...quote(),venue:'München'}});
 assert.equal(munich.valid,false,'Munich brokerage cannot be approximated with the flat 1.90 EUR venue fee');
 assert.match(unknownVenue.reason,/nicht verifiziert/);
 const mismatchedFee=T.orderCost({notionalEUR:500,side:'buy',quote:xetraQuote,venueFeeEUR:0});
 assert.equal(mismatchedFee.valid,false);
 assert.match(mismatchedFee.reason,/widerspricht/);
});
test('ING-ETF-Sparplankäufe sind nur bei bestätigter Sparplanfähigkeit provisionsfrei',()=>{
 const plan=T.orderCost({notionalEUR:300,side:'buy',quote:quote(),executionType:'etf_savings_plan',ingEtfSavingsPlanEligible:true,instrumentType:'equity_fund'});
 assert.equal(plan.valid,true);
 assert.equal(plan.orderFeeEUR,0);
 assert.equal(plan.venueFeeEUR,0);
 const inconsistent=T.orderCost({notionalEUR:300,side:'buy',quote:quote(),venueFeeEUR:2.90,executionType:'etf_savings_plan',ingEtfSavingsPlanEligible:true,instrumentType:'equity_fund'});
 assert.equal(inconsistent.valid,false,'a savings-plan order must not carry a conflicting venue fee');
 assert.ok(Math.abs(plan.totalEUR-.3)<1e-10);
 const unknown=T.orderCost({notionalEUR:300,side:'buy',quote:quote(),executionType:'etf_savings_plan',instrumentType:'equity_fund'});
 assert.equal(unknown.valid,false);
 const nonEtf=T.orderCost({notionalEUR:300,side:'buy',quote:quote(),executionType:'etf_savings_plan',ingEtfSavingsPlanEligible:true,instrumentType:'equity'});
 assert.equal(nonEtf.valid,false);
 const sell=T.orderCost({notionalEUR:300,side:'sell',quote:quote(),executionType:'etf_savings_plan',ingEtfSavingsPlanEligible:true,instrumentType:'equity_fund'});
 assert.equal(sell.valid,false);
 const switched=T.switchCost({sellNotionalEUR:300,buyNotionalEUR:300,fromQuote:quote(),toQuote:quote(),buyExecutionType:'etf_savings_plan',ingEtfSavingsPlanEligible:true,buyInstrumentType:'equity_fund'});
 assert.equal(switched.valid,true);
 assert.equal(switched.sell.orderFeeEUR,5.65);
 assert.equal(switched.buy.orderFeeEUR,0);
});
test('Wechselkosten addieren Verkauf und Kauf separat; Steuern bleiben unbekannt',()=>{
 const c=T.switchCost({sellNotionalEUR:300,buyNotionalEUR:300,fromQuote:quote(),toQuote:quote(99.8,100.2)});
 assert.equal(c.valid,true);
 assert.equal(c.feesEUR,11.3);
 assert.equal(c.orderFeesEUR,11.3);
 assert.equal(c.venueFeesEUR,0);
 assert.equal(c.taxEUR,null);
 assert.equal(c.taxStatus,'not-estimated');
 assert.ok(c.totalEUR>2);
});
test('Quote-Mittelpunkt und Spread bleiben bei großen endlichen Preisen numerisch stabil',()=>{
 const extreme=T.quoteMetrics(quote(1e308,1.1e308),now);
 assert.equal(extreme.valid,true);
 assert.ok(Number.isFinite(extreme.mid));
 assert.ok(Number.isFinite(extreme.spreadBps));
 assert.ok(extreme.spreadBps>80);
 const quality=T.assessDataQuality({bars:bars(),quote:quote(1e308,1.1e308),now});
 assert.equal(quality.eligible,false,'an overflowed midpoint must not turn a wide spread into zero basis points');
 assert.ok(quality.reasons.some(x=>x.includes('Spread über Grenzwert')));
 const tiny=T.quoteMetrics(quote(Number.MIN_VALUE,Number.MIN_VALUE*2),now);
 assert.equal(tiny.valid,true);
 assert.ok(Number.isFinite(tiny.mid));
});
test('Fehlende, veraltete oder nicht echte Quotes blockieren fail-closed',()=>{
 assert.equal(T.quoteMetrics(null,now).valid,false);
 const old={...quote(),timestamp:now-3600000};
 assert.ok(T.assessDataQuality({bars:bars(),quote:old,now}).reasons.some(x=>x.includes('veraltet')));
 const indicative={...quote(),realQuote:false};
 assert.ok(T.assessDataQuality({bars:bars(),quote:indicative,now}).reasons.some(x=>x.includes('nicht als echter')));
});
test('Historienlänge ist instrumentabhängig und ungültige Reihen werden abgewiesen',()=>{
 assert.equal(T.assessDataQuality({bars:bars(119),quote:quote(),now,instrumentType:'equity'}).eligible,false);
 assert.equal(T.assessDataQuality({bars:bars(20),quote:quote(),now,instrumentType:'government_bond'}).eligible,true);
 const unsorted=bars();unsorted[5].timestamp=unsorted[4].timestamp;
 assert.ok(T.assessDataQuality({bars:unsorted,quote:quote(),now}).reasons.some(x=>x.includes('chronologisch')));
});
test('Nettovorteil berücksichtigt Gebühren und Sicherheitsmultiplikator',()=>{
 const a=T.calculateNetAdvantage({grossExpectedReturnPct:3,capitalEUR:300,roundTripCostEUR:2,switchCostEUR:2,uncertaintyPct:.2});
 assert.equal(a.eligible,false);
 assert.ok(a.netEUR>0);
 assert.ok(a.netEUR<a.hurdleEUR);
 const b=T.calculateNetAdvantage({grossExpectedReturnPct:8,capitalEUR:300,roundTripCostEUR:2,switchCostEUR:2,uncertaintyPct:.1});
 assert.equal(b.eligible,true);
});
test('Halten wird gegenüber Wechsel bevorzugt, wenn inkrementeller Vorteil die Kosten nicht schlägt',()=>{
 const a=T.compareHoldVsSwitch({currentExpectedReturnPct:2,candidateExpectedReturnPct:3,capitalEUR:300,switchCostEUR:4,uncertaintyPct:.2});
 assert.equal(a.eligible,false);
 const b=T.compareHoldVsSwitch({currentExpectedReturnPct:1,candidateExpectedReturnPct:6,capitalEUR:300,switchCostEUR:2,uncertaintyPct:.1});
 assert.equal(b.eligible,true);
});
test('Opportunity-Scoring blockiert Kandidaten ohne echte Quote und gibt keine Order frei',()=>{
 const input={instrument,capitalEUR:300,bars:bars(),quote:quote(),now,roundTripCostEUR:2,switchCostEUR:0,uncertaintyPct:.1,
 signals:{expectedReturnPct:8,forecastConfidence:.8,riskScore:.2,momentumScore:.7,fundamentalScore:.6,liquidityScore:.8}};
 const good=T.scoreOpportunity(input);
 assert.equal(good.eligible,true);
 assert.equal(good.execution,'manual-only');
 assert.equal(good.orderExecutionAvailable,false);
 const bad=T.scoreOpportunity({...input,quote:{...quote(),realQuote:false}});
 assert.equal(bad.eligible,false);
});

test('Opportunity-Gate verwendet die instrumentabhängige Mindesthistorie',()=>{
 const input={instrument:{...instrument,type:'government_bond'},bars:bars(20),quote:quote(),capitalEUR:1000,signals:{expectedReturnPct:5,forecastConfidence:.8,riskScore:.2,momentumScore:.7,fundamentalScore:.6,liquidityScore:.8}};
 const r=T.scoreOpportunity(input,{minBarsBond:20});
 assert.equal(r.dataQuality.minBars,20);
 assert.equal(r.dataQuality.barCount,20);
});

test('ISIN-Prüfziffer und vollständige Quote-Metadaten werden validiert',()=>{
 assert.equal(T.validIsin('IE00B4L5Y983'),true);
 assert.equal(T.validIsin('IE00B4L5Y984'),false);
 assert.equal(T.validateInstrument({...instrument,isin:'US0378331006'}).valid,false);
 assert.equal(T.quoteMetrics({...quote(),timestamp:now+1},now).valid,false);
 assert.equal(T.quoteMetrics({...quote(),timestamp:null},now).valid,false);
 assert.equal(T.orderCost({notionalEUR:300,side:'buy',quote:{...quote(),realQuote:false}}).valid,false);
});
test('Instrumentenwährung und Handelsplatz müssen exakt zur Quote passen',()=>{
 const q=quote();
 const good=T.assessDataQuality({bars:bars(),quote:q,now,instrument:{...instrument,isin:'US0378331005',currency:'EUR',venue:'ING-Direkthandel'},instrumentType:'equity'});
 assert.equal(good.eligible,true);
 const wrongCurrency=T.assessDataQuality({bars:bars(),quote:{...q,currency:'USD'},now,instrument:{...instrument,isin:'US0378331005',currency:'EUR',venue:'LSX'},instrumentType:'equity'});
 assert.ok(wrongCurrency.reasons.some(x=>x.includes('Quote-Währung')));
 const wrongVenue=T.assessDataQuality({bars:bars(),quote:{...q,venue:'XETR'},now,instrument:{...instrument,isin:'US0378331005',currency:'EUR',venue:'LSX'},instrumentType:'equity'});
 assert.ok(wrongVenue.reasons.some(x=>x.includes('Handelsplatz')));
});
test('Ungültige Unsicherheits- und Wechselhürdenparameter werden nicht stillschweigend akzeptiert',()=>{
 assert.equal(T.compareHoldVsSwitch({currentExpectedReturnPct:1,candidateExpectedReturnPct:2,capitalEUR:300,switchCostEUR:2,uncertaintyPct:-1}).valid,false);
 assert.equal(T.calculateNetAdvantage({grossExpectedReturnPct:5,capitalEUR:300,roundTripCostEUR:2,config:{switchCostMultiplier:-1}}).valid,false);
 const scored=T.scoreOpportunity({instrument,bars:bars(),quote:quote(),capitalEUR:300,roundTripCostEUR:NaN,signals:{expectedReturnPct:8,forecastConfidence:.8,riskScore:.2,momentumScore:1.2,fundamentalScore:.6,liquidityScore:.8}});
 assert.equal(scored.eligible,false);
 assert.ok(scored.vetoReasons.some(x=>x.includes('momentumScore')));
 assert.ok(scored.vetoReasons.some(x=>x.includes('Kosten- oder Hürdenannahmen')));
});

test('Ungültige Qualitätsgrenzwerte, Zeitreferenz und Instrumentprofile sperren fail-closed',()=>{
 const base={bars:bars(),quote:quote(),now,instrumentType:'equity',instrument};
 for(const config of [
  {maxSpreadBps:NaN},
  {maxQuoteAgeMinutes:NaN},
  {minBarsEquity:NaN},
  {minBarsFund:0},
  {requireRealQuotes:'false'}
 ]){
  const result=T.assessDataQuality({...base,config});
  assert.equal(result.eligible,false);
  assert.ok(result.reasons.some(reason=>reason.includes('Grenzwerte')));
 }
 assert.equal(T.assessDataQuality({...base,now:NaN}).eligible,false);
 assert.equal(T.quoteMetrics(quote(),NaN).valid,false);
 assert.ok(T.assessDataQuality({...base,instrumentType:'equity_fund'}).reasons.some(reason=>reason.includes('Instrumenttyp')));
 assert.ok(T.assessDataQuality({...base,instrumentType:'unknown'}).reasons.some(reason=>reason.includes('Prüfprofil')));
});

test('Opportunity-Scoring ohne Instrumentenidentität wird fail-closed gesperrt',()=>{
 const input={bars:bars(),quote:quote(),now,capitalEUR:300,roundTripCostEUR:2,switchCostEUR:0,uncertaintyPct:.1,
  signals:{expectedReturnPct:8,forecastConfidence:.8,riskScore:.2,momentumScore:.7,fundamentalScore:.6,liquidityScore:.8}};
 const result=T.scoreOpportunity(input);
 assert.equal(result.eligible,false);
 assert.ok(result.vetoReasons.some(reason=>reason.includes('Instrumentenidentität fehlt')));
});

test('Abgeleitete Kosten und Nettovorteile sperren numerischen Overflow fail-closed',()=>{
 const huge=T.orderCost({notionalEUR:1e308,side:'buy',quote:quote(),fxBps:1e308});
 assert.equal(huge.valid,false);
 assert.match(huge.reason,/nicht-endliche Werte/);
 const advantage=T.calculateNetAdvantage({grossExpectedReturnPct:1e308,capitalEUR:300});
 assert.equal(advantage.valid,false);
 assert.match(advantage.reason,/nicht-endliche Werte/);
 const comparison=T.compareHoldVsSwitch({
  currentExpectedReturnPct:-1e308,candidateExpectedReturnPct:1e308,
  capitalEUR:300,switchCostEUR:0
 });
 assert.equal(comparison.valid,false);
 assert.match(comparison.reason,/nicht-endliche Werte/);
 const extremeQuote=quote(Number.MIN_VALUE,1e308);
 const switching=T.switchCost({
  sellNotionalEUR:1e308,buyNotionalEUR:1e308,
  fromQuote:extremeQuote,toQuote:extremeQuote
 });
 assert.equal(switching.valid,false);
 assert.match(switching.reason,/numerisch nicht endlich/);
});
