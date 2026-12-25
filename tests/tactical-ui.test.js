'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const html=fs.readFileSync('index.html','utf8');
const ui=fs.readFileSync('tactical-ui.js','utf8');
test('Tactical-Kostenprüfung ist in die produktive Oberfläche eingebunden',()=>{
 for(const id of ['tactical','qtTacticalBid','qtTacticalAsk','qtTacticalQuoteTime','qtTacticalQuoteSource','qtTacticalRealQuote','qtTacticalCalculate','qtTacticalResult'])assert.match(html,new RegExp('id="'+id+'"'));
 assert.match(html,/tactical-ui\.js/);
 assert.match(html,/tactical-core\.js/);
 assert.match(ui,/T\.orderCost\(/);
 assert.match(ui,/T\.assessDataQuality\(/);
 assert.match(ui,/realQuote:true/);
 assert.match(ui,/!\$\('qtTacticalRealQuote'\)\.checked/);
 assert.match(ui,/timestamp>Date\.now\(\)/);
 assert.match(ui,/Modellwahrscheinlichkeiten werden nicht in erwartete Renditen umgerechnet/);
 assert.match(ui,/orderExecutionAvailable|Keine Orderausführung/);
});
test('Tactical-Ansicht erzeugt keine synthetischen Quotes oder Renditeprognosen',()=>{
 assert.doesNotMatch(ui,/Math\.random|Date\.now\(\).*bid|close\s*\*\s*\(1\s*[+-]/);
 assert.match(ui,/Geld- und Briefkurs fehlen/);
 assert.match(ui,/Kursquelle fehlt/);
 assert.match(ui,/nicht in erwartete Renditen umgerechnet/);
});
