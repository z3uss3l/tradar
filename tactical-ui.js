(()=>{
'use strict';
const $=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=v=>Number.isFinite(v)?v.toLocaleString('de-DE',{style:'currency',currency:'EUR'}):'—';
const pct=v=>Number.isFinite(v)?v.toLocaleString('de-DE',{maximumFractionDigits:2})+' %':'—';
function status(message,kind='notice'){$('qtTacticalResult').innerHTML='<div class="notice '+kind+'">'+esc(message)+'</div>';}
function render(){
 const asset=state.asset,set=state.sets?.[asset],meta=ETF_META?.[asset],instrumentType='equity_fund';
 $('qtTacticalAsset').textContent=asset+' · '+(ASSETS?.[asset]?.[0]||'');
 $('qtTacticalBars').textContent=Array.isArray(set?.bars)?set.bars.length+' Bars · letzter Schluss '+(set.bars.at(-1)?.date||'—'):'Keine aktive Kursreihe';
 $('qtTacticalIsin').textContent=meta?.isin||'ISIN im Register nicht hinterlegt';
 const forecast=typeof QT12!=='undefined'&&QT12.etfs.includes(asset)?QT12.assess(asset):null;
 $('qtTacticalForecast').textContent=forecast&&forecast.up!==null?forecast.action+' · '+forecast.direction+' · Modellfreigabe '+(forecast.tradeAllowed?'JA':'NEIN'):'Keine aktuelle ETF-Modellbewertung';
 $('qtTacticalInstrumentWarning').hidden=!!meta;
}
function calculate(){
 try{
  const T=window.QuantTrendTactical;if(!T)throw Error('Tactical-Kern wurde nicht geladen.');
  const asset=state.asset,set=state.sets?.[asset],meta=ETF_META?.[asset],assetMeta=ASSETS?.[asset];
  if(assetMeta?.[1]!=='etf')throw Error('Tactical-Kostenprüfung ist ausschließlich für registrierte ETFs freigeschaltet.');
  if(!meta?.isin)throw Error('Für '+asset+' ist keine verifizierte ISIN im Instrumentenregister hinterlegt. Kostenprüfung wird fail-closed abgebrochen.');
  if(assetMeta[2]!=='EUR')throw Error('Kostenprüfung gesperrt: Das Instrument notiert in '+assetMeta[2]+'. Eine belastbare FX-Umrechnung inklusive ING-Devisenkosten ist nicht hinterlegt.');
  if(!set||!Array.isArray(set.bars))throw Error('Keine aktive historische Kursreihe vorhanden.');
  const bid=Number($('qtTacticalBid').value),ask=Number($('qtTacticalAsk').value),capital=Number($('qtTacticalCapital').value);
  const timestamp=Date.parse($('qtTacticalQuoteTime').value),source=$('qtTacticalQuoteSource').value.trim();
  if(!Number.isFinite(bid)||!Number.isFinite(ask)||bid<=0||ask<bid)throw Error('Geld- und Briefkurs fehlen oder sind ungültig.');
  if(!Number.isFinite(capital)||capital<=0)throw Error('Anlagebetrag muss positiv sein.');
  if(!Number.isFinite(timestamp)||timestamp>Date.now())throw Error('Zeitstempel fehlt oder liegt in der Zukunft.');
  if(!source)throw Error('Kursquelle fehlt.');
  if(!$('qtTacticalRealQuote').checked)throw Error('Quote nicht als tatsächlich abgelesener Geld-/Briefkurs bestätigt.');
  const venue=$('qtTacticalVenue').value;
  const venueFees={direct:0,other:1.90,xetra:2.90};
  const venueNames={direct:'ING-Direkthandel',other:'Stuttgart',xetra:'Xetra'};
  if(!Object.hasOwn(venueFees,venue))throw Error('Unbekannter ING-Handelsplatz; Gebührenberechnung wird fail-closed abgebrochen.');
  const venueFeeEUR=venueFees[venue],venueName=venueNames[venue];
  const instrument={id:asset,name:assetMeta[0],isin:meta.isin,type:instrumentType,currency:assetMeta[2],venue:venueName};
  const validation=T.validateInstrument(instrument);if(!validation.valid)throw Error(validation.errors.join(' '));
  const quote={bid,ask,timestamp,source,venue:venueName,currency:instrument.currency,realQuote:true};
  const bars=set.bars.map(b=>({timestamp:Date.parse(b.date+'T23:59:59.999Z'),close:b.close}));
  const quality=T.assessDataQuality({bars,quote,now:Date.now(),instrumentType,instrument});
  const buy=T.orderCost({notionalEUR:capital,side:'buy',quote,venueFeeEUR});
  const sell=T.orderCost({notionalEUR:capital,side:'sell',quote,venueFeeEUR});
  if(!buy.valid||!sell.valid)throw Error(buy.reason||sell.reason||'Kostenberechnung fehlgeschlagen.');
  const total=buy.totalEUR+sell.totalEUR,breakEven=total/capital*100;
  const qm=T.quoteMetrics(quote);
  const blockers=[...quality.reasons];
  if(!quality.eligible)blockers.push('Daten-/Quote-Gate nicht erfüllt.');
  $('qtTacticalResult').innerHTML=
   '<div class="grid three" style="margin-bottom:12px">'+
    '<div class="qt12-stat"><small>Kaufkosten</small><b>'+money(buy.totalEUR)+'</b><span class="sub">Provision '+money(buy.orderFeeEUR)+' · Handelsplatz '+money(buy.venueFeeEUR)+'</span></div>'+
    '<div class="qt12-stat"><small>Verkaufskosten</small><b>'+money(sell.totalEUR)+'</b><span class="sub">Provision '+money(sell.orderFeeEUR)+' · Handelsplatz '+money(sell.venueFeeEUR)+'</span></div>'+
    '<div class="qt12-stat"><small>Round-trip / Break-even</small><b>'+money(total)+'</b><span class="sub">Mindestens '+pct(breakEven)+' Kursbewegung, vor Produkt-/Steuerkosten</span></div></div>'+
   '<div class="notice '+(quality.eligible?'ok':'warn')+'"><b>'+ (quality.eligible?'Daten-Gate erfüllt':'Keine Handelsfreigabe') +'</b><br>'+esc(quality.eligible?'Quote und Historie erfüllen die technischen Mindestprüfungen. Das ist keine Kauf-/Verkaufsempfehlung.':blockers.join(' · '))+'</div>'+
   '<div class="sub">'+esc(asset+' · '+instrument.isin+' · '+venueName+' · Quelle: '+source)+'<br>Bid '+money(bid)+' · Ask '+money(ask)+' · Spread '+qm.spreadBps.toFixed(2)+' bp · Quotealter '+qm.ageMinutes.toFixed(1)+' min · Historie '+quality.barCount+'/'+quality.minBars+' Bars.</div>'+
   '<p class="sub">Hinterlegte ING-Standardorder-Annahme: 4,90 € + 0,25 % (max. 69,90 €) je Seite; nicht live von ING abgerufen. Hinterlegte Handelsplatzannahmen: Direkthandel 0,00 €, Xetra 2,90 €, Stuttgart 1,90 € je Seite; nicht live von ING abgerufen. Nur Stuttgart wird mit 1,90 € angesetzt; Euwax und Frankfurt Zertifikate sind wegen zusätzlicher produktabhängiger Entgelte nicht freigegeben. München wird wegen zusätzlicher, hier nicht modellierter Courtage nicht angeboten. Spread ist aus dem eingegebenen Bid/Ask abgeleitet. Annahme: Kauf- und Verkaufs-Kurswert bleiben gleich hoch wie der eingegebene Anlagebetrag. Das Tactical-UI akzeptiert nur EUR-Quotes; Fremdwährungsumrechnung, Produktkosten, Steuern, Marktimpact und individuelle ING-Aktionen sind nicht enthalten. Portfolio-Positionslimit, Drawdown-Grenze und Mindest-Tagesumsatz werden mangels Portfolio-/ADV-Eingaben nicht geprüft. Modellwahrscheinlichkeiten werden nicht in erwartete Renditen umgerechnet. Keine Orderausführung; jede Entscheidung bleibt manuell.</p>';
 }catch(error){status(error.message,'warn');}
}
function init(){
 const panel=$('tactical');if(!panel)return;
 if(!window.QuantTrendTactical){status('Tactical-Kern fehlt. Deployment-Assets prüfen.','warn');return;}
 $('qtTacticalCalculate').addEventListener('click',calculate);
 $('asset').addEventListener('change',()=>{render();status('Instrument gewechselt. Geld-/Briefkurs erneut aus der aktuellen Quelle übernehmen.');});
 const original=QT12.render.bind(QT12);QT12.render=function(){const value=original();render();return value;};
 render();
}
window.__QT_TACTICAL_UI__={render,calculate};
window.__QT_BOOT_READY__?.then(ok=>{if(ok){try{init();}catch(error){status('Tactical-Ansicht konnte nicht initialisiert werden: '+error.message,'warn');log('error','Tactical UI: '+error.message);}}});
})();
