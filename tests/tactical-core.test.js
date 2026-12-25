'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const T=require('../tactical-core.js');
const now=Date.parse('2026-12-25T10:00:00Z');
const quote=(bid=99.9,ask=100.1)=>({bid,ask,timestamp:now,source:'test-feed',venue:'LSX',currency:'EUR',realQuote:true});
const bars=(n=140)=>Array.from({length:n},(_,i)=>({timestamp:now-(n-i)*86400000,close:100+i*.01}));
const instrument={id:'DE0000000001',name:'Test AG',isin:'DE0000000001',type:'equity',currency:'EUR',venue:'LSX'};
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
 const xetra=T.orderCost({notionalEUR:500,side:'buy',quote:quote(),venueFeeEUR:2.90});
 assert.ok(Math.abs(xetra.totalEUR-9.55)<1e-10);
});
test('ING-ETF-Sparplankäufe sind nur bei bestätigter Sparplanfähigkeit provisionsfrei',()=>{
 const plan=T.orderCost({notionalEUR:300,side:'buy',quote:quote(),executionType:'etf_savings_plan',ingEtfSavingsPlanEligible:true,instrumentType:'equity_fund'});
 assert.equal(plan.valid,true);
 assert.equal(plan.orderFeeEUR,0);
 assert.equal(plan.venueFeeEUR,0);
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
