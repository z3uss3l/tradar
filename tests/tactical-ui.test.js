'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const html=fs.readFileSync('index.html','utf8');
const ui=fs.readFileSync('tactical-ui.js','utf8');
const docker=fs.readFileSync('Dockerfile','utf8');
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

test('Produktionsimage und UI-Auslieferung enthalten alle Tactical-Module',()=>{
 assert.match(docker,/index\.html tactical-core\.js tactical-ui\.js/);
 assert.ok(html.includes(fs.readFileSync('VERSION','utf8').trim()));
 assert.ok(!html.includes('</script>\\\\n<script src="./tactical-ui.js"'));
 assert.match(ui,/assetMeta\[2\]!=='EUR'/);
 assert.match(ui,/FX-Umrechnung inklusive ING-Devisenkosten/);
 assert.match(ui,/instrumentType,instrument/);
});

test('Tactical UI discloses portfolio and turnover controls that are not assessed',()=>{
 assert.match(ui,/Portfolio-Positionslimit, Drawdown-Grenze und Mindest-Tagesumsatz werden mangels Portfolio-\/ADV-Eingaben nicht geprüft/);
});

test('Tactical UI labels venue charges as assumptions rather than live ING data',()=>{
 assert.match(ui,/Hinterlegte Handelsplatzannahmen: Direkthandel 0,00 €, Xetra 2,90 €, Stuttgart 1,90 € je Seite; nicht live von ING abgerufen/);
});

test('Tactical UI labels the ING order fee schedule as a static assumption',()=>{
 assert.match(ui,/Hinterlegte ING-Standardorder-Annahme: 4,90 € \+ 0,25 % \(max\. 69,90 €\) je Seite; nicht live von ING abgerufen/);
});

test('Tactical UI rejects unknown ING venues instead of defaulting them to zero fees',()=>{
 assert.match(ui,/const venueFees=\{direct:0,other:1\.90,xetra:2\.90\}/);
 assert.match(ui,/Object\.hasOwn\(venueFees,venue\)/);
 assert.match(ui,/Unbekannter ING-Handelsplatz/);
});

test('Tactical UI discloses the exact supported ING venues and excludes Munich brokerage',()=>{
 assert.match(ui,/Direkthandel 0,00 €/);
 assert.match(ui,/Xetra 2,90 €/);
 assert.match(ui,/Stuttgart \/ Euwax \/ Frankfurt Zertifikate 1,90 € je Seite/);
 assert.match(ui,/München wird wegen zusätzlicher, hier nicht modellierter Courtage nicht angeboten/);
 assert.match(ui,/Euwax und Frankfurt Zertifikate sind wegen zusätzlicher produktabhängiger Entgelte nicht freigegeben/);
 assert.match(ui,/Tactical-UI akzeptiert nur EUR-Quotes/);
});
