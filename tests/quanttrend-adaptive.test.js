'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const engineMatch = html.match(/<script id="engine" type="text\/plain">([\s\S]*?)<\/script>/);
assert.ok(engineMatch, 'embedded QuantTrend engine must exist');
const engine = engineMatch[1];
const E = new Function(engine + ';return {RESULT_VERSION,run,dataset,metrics,backtest,regimeAdaptiveEnsemble,conformalPredictionAudit,isProbabilityVector,shrinkageCovariance,equalRiskContribution};')();
const portfolioMatch = html.match(/function renderPortfolio\(\)\{([\s\S]*?)\n\}\nfunction renderContinuousSignal/);
assert.ok(portfolioMatch, 'portfolio renderer must exist');
const portfolioRenderer = portfolioMatch[0].replace(/\nfunction renderContinuousSignal[\s\S]*$/, '');
const adjustedVolumeGuardMatch = html.match(/function hasUnverifiedAdjustedYahooVolume\(set\)\{[\s\S]*?\n\}/);
assert.ok(adjustedVolumeGuardMatch, 'adjusted Yahoo/Alpha volume integrity guard must exist');

function fixture() {
  const count = 320;
  const rows = Array.from({ length: 360 }, (_, i) => ({
    i, end: i + 2, y: i % 3, hmmState: i % 2
  }));
  const oos = Array.from({ length: 5 }, (_, model) =>
    Array.from({ length: count }, (_, i) => {
      const y = i % 3;
      const regime = i % 2;
      const specialist = (model === 0 && regime === 0) || (model === 1 && regime === 1);
      const p = [0.1, 0.1, 0.1];
      p[y] = specialist ? 0.8 : (model < 2 ? 0.4 : 0.48);
      const rest = 1 - p[y];
      for (let k = 0; k < 3; k++) if (k !== y) p[k] = rest / 2;
      return { i, y, p, regimeState: regime, end: i + 2 };
    })
  );
  return { rows, oos, currentP: oos.map(series => series.at(-1).p) };
}

test('engine version is 12.4.2', () => {
  assert.equal(E.RESULT_VERSION, '12.4.2');
});

test('backtest preserves the full holding horizon when execution is delayed', () => {
  const bars = Array.from({ length: 10 }, (_, i) => ({
    date: new Date(Date.UTC(2026, 0, i + 1)).toISOString().slice(0, 10),
    open: 100, high: 100.5, low: 99.5, close: 100 + i * 0.1, volume: 100000
  }));
  const indicators = bars.map(() => ({ atr: 1 }));
  const prediction = [{ i: 2, p: [0.1, 0.1, 0.8], oodScale: 1 }];
  const config = {
    capital: 10000, allocation: 1, h: 2, k: 5, buy: 0.6, sell: 0.6,
    short: false, regimeMargin: 0, conformalEnabled: false, oodEnabled: false,
    forecastSizing: false, metaSizing: false, kelly: 0, riskFraction: 0,
    cost: 0.001, impactY: 0, maxParticipation: 1, borrowApr: 0,
    annual: 252, trailing: false
  };
  for (const delay of [0, 1, 2]) {
    const result = E.backtest(bars, indicators, prediction, { ...config, executionDelay: delay });
    assert.equal(result.trades.length, 1, 'the delayed signal must still be executed');
    assert.equal(result.trades[0].signal, bars[2].date);
    assert.equal(result.trades[0].entryDate, bars[3 + delay].date);
    assert.equal(result.trades[0].exitDate, bars[4 + delay].date);
    assert.equal(result.trades[0].reason, 'Zeitablauf');
  }
});

test('enabled OOD gate fails closed when scale metadata is missing or invalid', () => {
  const bars = Array.from({ length: 10 }, (_, i) => ({
    date: new Date(Date.UTC(2026, 0, i + 1)).toISOString().slice(0, 10),
    open: 100, high: 100.5, low: 99.5, close: 100 + i * 0.1, volume: 100000
  }));
  const indicators = bars.map(() => ({ atr: 1 }));
  const config = {
    capital: 10000, allocation: 1, h: 2, k: 5, buy: 0.6, sell: 0.6,
    short: false, regimeMargin: 0, conformalEnabled: false, oodEnabled: true,
    forecastSizing: false, metaSizing: false, kelly: 0, riskFraction: 0,
    cost: 0.001, impactY: 0, maxParticipation: 1, borrowApr: 0,
    annual: 252, trailing: false
  };
  const run = record => E.backtest(bars, indicators, [record], config);
  assert.equal(run({ i: 2, p: [0.1, 0.1, 0.8] }).trades.length, 0,
    'missing OOD metadata must not silently bypass the enabled gate');
  assert.equal(run({ i: 2, p: [0.1, 0.1, 0.8], oodScale: 0 }).trades.length, 0,
    'an OOD veto scale of zero must block entry');
  assert.equal(run({ i: 2, p: [0.1, 0.1, 0.8], oodScale: 1.1 }).trades.length, 0,
    'out-of-range OOD metadata must block entry');
  const full = run({ i: 2, p: [0.1, 0.1, 0.8], oodScale: 1 });
  const reduced = run({ i: 2, p: [0.1, 0.1, 0.8], oodScale: 0.5 });
  assert.equal(full.trades.length, 1);
  assert.equal(reduced.trades.length, 1);
  assert.ok(reduced.trades[0].pnl < full.trades[0].pnl,
    'a valid OOD scale below one must reduce position size and PnL exposure');
  const disabled = E.backtest(bars, indicators, [{ i: 2, p: [0.1, 0.1, 0.8] }],
    { ...config, oodEnabled: false });
  assert.equal(disabled.trades.length, 1,
    'the explicitly disabled OOD gate must preserve the ungated research path');
});

test('dataset feature names include every external factor in model order', () => {
  const bars = Array.from({ length: 90 }, (_, i) => {
    const close = 100 + i * 0.1 + Math.sin(i / 5);
    return { date: new Date(Date.UTC(2024, 0, 1 + i)).toISOString().slice(0, 10),
      open: close, high: close + 1, low: close - 1, close, volume: 100000 };
  });
  const factors = Array.from({ length: 22 }, (_, i) => ({
    key: 'external_' + String(i + 1).padStart(2, '0'),
    observed_at: bars.at(-1).date + 'T12:00:00Z',
    available_at: bars.at(-1).date + 'T12:00:00Z',
    value: i / 10, max_age_days: 120
  }));
  const data = E.dataset(bars, { fracD: 0.4, factorAge: 120, h: 5, k: 2 }, factors);
  assert.equal(data.names.length, 52);
  assert.equal(data.rows.at(-1).x.length, 52);
  assert.deepEqual(data.names.slice(-22), factors.map(f => 'Faktor: ' + f.key));
});

test('regime-conditioned weights are normalized, capped and specialize by regime', () => {
  const { rows, oos, currentP } = fixture();
  const calm = E.regimeAdaptiveEnsemble(oos, rows, currentP, 330, 0);
  const stress = E.regimeAdaptiveEnsemble(oos, rows, currentP, 330, 1);
  for (const result of [calm, stress]) {
    assert.ok(Math.abs(result.currentWeights.reduce((a, b) => a + b, 0) - 1) < 1e-10);
    assert.ok(Math.max(...result.currentWeights) <= 0.400000001);
    assert.ok(E.isProbabilityVector(result.currentP, 1e-8));
  }
  assert.ok(calm.currentWeights[0] > calm.currentWeights[1]);
  assert.ok(stress.currentWeights[1] > stress.currentWeights[0]);
});

test('adaptive ensemble is prequential and ignores future OOS changes', () => {
  const { rows, oos, currentP } = fixture();
  const cutoff = 180;
  const changed = oos.map(series => series.map(row =>
    row.i >= cutoff ? { ...row, p: [0.98, 0.01, 0.01] } : row
  ));
  const a = E.regimeAdaptiveEnsemble(oos, rows, currentP, cutoff, 0);
  const b = E.regimeAdaptiveEnsemble(changed, rows, currentP, cutoff, 0);
  assert.deepEqual(a.currentWeights, b.currentWeights);
  assert.deepEqual(a.records.map(row => row.i), b.records.map(row => row.i));
  assert.ok(a.records.every(row => row.i < cutoff));
});

test('conformal calibration uses matured prior outcomes and ignores future predictions', () => {
  const { rows, oos, currentP } = fixture();
  const adaptive = E.regimeAdaptiveEnsemble(oos, rows, currentP, 330, 0);
  const cutoff = 200;
  const changed = adaptive.records.map(row =>
    row.i >= cutoff ? { ...row, p: [0.98, 0.01, 0.01] } : row
  );
  const a = E.conformalPredictionAudit(adaptive.records, rows, cutoff, 0, adaptive.currentP);
  const b = E.conformalPredictionAudit(changed, rows, cutoff, 0, adaptive.currentP);
  assert.equal(a.currentThreshold, b.currentThreshold);
  assert.deepEqual(a.currentSet, b.currentSet);
  assert.ok(a.currentEvidence >= 60);
  assert.ok(a.evaluated > 0);
  assert.ok(a.coverage >= 0 && a.coverage <= 1);
});

test('ACI adapts its target quantile only after matured OOS errors and annotates each signal', () => {
  const rows = Array.from({ length: 240 }, (_, i) => ({
    i, end: i + 2, y: i < 100 ? 0 : 2, hmmState: 0
  }));
  const predictions = rows.map(row => ({
    i: row.i, end: row.end, y: row.y, regimeState: 0,
    p: [0.96, 0.02, 0.02]
  }));
  const audit = E.conformalPredictionAudit(
    predictions, rows, 240, 0, [0.96, 0.02, 0.02],
    { alpha: 0.10, gamma: 0.05, window: 120, minEvidence: 30 }
  );
  const early = audit.records.find(row => row.i === 80);
  const late = audit.records.find(row => row.i === 120);
  assert.ok(audit.updates > 0);
  assert.ok(early && late);
  assert.ok(early.conformalSet === null || Array.isArray(early.conformalSet));
  assert.ok(Number.isFinite(early.conformalAlpha));
  assert.ok(Number.isFinite(late.conformalAlpha));
  assert.ok(late.conformalAlpha < early.conformalAlpha,
    'persistent matured miscoverage must lower adaptive alpha and widen the set');
  assert.equal(audit.currentEvidence, 118);
  assert.ok(audit.records.every(row => Object.hasOwn(row, 'conformalSet')));
});

test('insufficient OOS evidence falls back to equal model weights and no conformal set', () => {
  const { rows, oos, currentP } = fixture();
  const short = oos.map(series => series.slice(0, 25));
  const result = E.regimeAdaptiveEnsemble(short, rows, currentP, 100, 0);
  assert.equal(result.currentWeightSource, 'equal-insufficient-history');
  assert.deepEqual(result.currentWeights, [0.2, 0.2, 0.2, 0.2, 0.2]);
  const conformal = E.conformalPredictionAudit(result.records, rows, 100, 0, result.currentP);
  assert.equal(conformal.currentThreshold, null);
  assert.equal(conformal.currentSet, null);
});

test('shrinkage covariance is finite, symmetric and suitable for risk budgeting', () => {
  const returns = Array.from({ length: 120 }, (_, i) => [
    0.01 * Math.sin(i / 7) + 0.003 * Math.cos(i / 3),
    0.012 * Math.sin(i / 7) + 0.004 * Math.sin(i / 5),
    0.008 * Math.cos(i / 9) + 0.002 * Math.sin(i / 4)
  ]);
  const fit = E.shrinkageCovariance(returns);
  assert.ok(fit.shrinkage >= 0 && fit.shrinkage <= 1);
  assert.equal(fit.observations, 120);
  for (let i = 0; i < fit.matrix.length; i++) {
    assert.ok(fit.matrix[i][i] > 0);
    for (let j = 0; j < fit.matrix.length; j++) {
      assert.ok(Number.isFinite(fit.matrix[i][j]));
      assert.ok(Math.abs(fit.matrix[i][j] - fit.matrix[j][i]) < 1e-12);
    }
  }
});

test('equal-risk-contribution converges for 2, 8 and 12 assets', () => {
  for (const n of [2, 8, 12]) {
    const returns = Array.from({ length: 100 }, (_, t) =>
      Array.from({ length: n }, (_, j) =>
        0.008 * Math.sin(t / 7 + j * 0.13) +
        0.002 * Math.cos(t / 3 + j * 0.31) +
        0.001 * Math.sin(t / 11 + j)
      )
    );
    const fit = E.shrinkageCovariance(returns);
    const erc = E.equalRiskContribution(fit.matrix);
    assert.ok(Math.abs(erc.weights.reduce((a, b) => a + b, 0) - 1) < 1e-10);
    assert.ok(erc.weights.every(w => w > 0));
    assert.ok(erc.residual < 1e-6);
    for (const contribution of erc.riskContributions) {
      assert.ok(Math.abs(contribution - 1 / n) < 1e-6);
    }
  }
});

test('adjusted Yahoo/Alpha volume integrity guard rejects mixed-basis legacy bars', () => {
  const guard = new Function(adjustedVolumeGuardMatch[0] + ';return hasUnverifiedAdjustedYahooVolume;')();
  assert.equal(guard({source:'Yahoo Finance',basis:'adjusted',bars:[{volume:1000}]}),true);
  assert.equal(guard({source:'Alpha Vantage',basis:'adjusted',bars:[{volume:1000}]}),true);
  assert.equal(guard({source:'Twelve Data Basic',basis:'adjusted',bars:[{volume:1000}]}),true,'legacy Twelve Data adjusted history is excluded until replaced by an eligible source');
  assert.ok(html.includes("function isDisallowedLegacyProviderSource(set){return !!(set&&/twelve data/i.test(String(set.source||'')));}"), 'legacy Twelve Data Basic datasets are source-ineligible even when their volume field is missing');
  assert.ok(html.includes("return isDisallowedLegacyProviderSource(set)||hasUnverifiedAdjustedYahooVolume(set)?null:state.results[state.asset]"), 'legacy Twelve Data data cannot expose an old main-panel model result');
  assert.ok(html.includes("active=()=>isDisallowedLegacyProviderSource(state.sets[state.asset])?null:state.sets[state.asset]"), 'legacy Twelve Data data is hidden from the active market-data view');
  assert.ok(html.includes("if(isDisallowedLegacyProviderSource(set)||hasUnverifiedAdjustedYahooVolume(set))return null"), 'ETF recommendations reject all ineligible adjusted-provider data');
  assert.ok(html.includes("currentResult(asset){const r=state.results?.[asset],set=state.sets?.[asset];if(isDisallowedLegacyProviderSource(set)||hasUnverifiedAdjustedYahooVolume(set))return null;"), 'ETF recommendations reject stale model results while adjusted Yahoo/Alpha volume basis is unverified');
  assert.equal(guard({source:'Yahoo Finance',basis:'adjusted',bars:[{volume:null}]}),false);
  assert.equal(guard({source:'Stooq',basis:'raw',bars:[{volume:1000}]}),false);

  assert.ok(html.includes("const rawVolumeArchive=structuredClone(old?.rawVolumeArchive||{})"), 'adjusted raw-volume archive staging deep-clones nested source entries before a write');
  assert.ok(html.includes("source:itemSource,basis:item.basis==='as-traded'&&!/legacy-unknown|twelve/i.test(itemSource)?'as-traded':'unverified'"), 'legacy volume archive values without trusted source provenance remain explicitly unverified');
  assert.ok(html.includes("function marketBasisCompatible(current,incoming){return isDisallowedLegacyProviderSource(current)||current?.basis!=='adjusted'||incoming==='adjusted'}"), 'quarantined Twelve Data data cannot block an eligible raw provider replacement');
  assert.ok(html.includes("if(current&&!isDisallowedLegacyProviderSource(current)&&!compatible&&checked.bars.length<Math.max(500,current.bars.length)"), 'eligible provider backfill is not forced to match the length of a quarantined Twelve Data Basic legacy dataset');
  assert.ok(html.includes("function hasHistoricalData(asset=state.asset,minimum=51){\n const set=state.sets?.[asset],bars=isDisallowedLegacyProviderSource(set)?null:set?.bars;"), 'legacy Twelve Data data is not treated as an eligible historical dataset');
  assert.ok(html.includes("if((!state.sets?.[asset]||isDisallowedLegacyProviderSource(state.sets?.[asset]))&&SNAPSHOTS?.[asset]?.bars?.length>=51)"), 'eligible historical snapshots may replace quarantined legacy provider data');
  assert.ok(html.includes("if((!state.sets[asset]||isDisallowedLegacyProviderSource(state.sets[asset]))&&SNAPSHOTS[asset])"), 'provider refresh may install an eligible real snapshot over quarantined legacy data');
  assert.ok(html.includes("Twelve-Data-Basic-Altbestand bleibt unverändert archiviert, ist aber für sichtbare App-Nutzung gesperrt."), 'failed refresh never labels a disallowed legacy dataset as usable');
  assert.ok(html.includes("function contextFactors(){const enabled=$('crossMarket').checked,sets=['SPY','QQQ','BTC'].map(a=>{const live=state.sets[a];return isDisallowedLegacyProviderSource(live)?SNAPSHOTS[a]:live||SNAPSHOTS[a]});"), 'cross-market training factors exclude legacy Twelve Data data');
  assert.ok(html.includes("p.volumeBasis!=='unverified'&&(p.volumeBasis!==undefined||!(p.basis==='adjusted'&&/(?:yahoo|alpha|twelve)/i.test(String(p.source||''))))"), 'prospective journal/reflection metrics exclude unverified adjusted-volume lineage');
  assert.ok(html.includes("if(isDisallowedLegacyProviderSource(set))throw Error('Twelve Data Basic Altbestand ist für sichtbare App-Nutzung nicht freigegeben; Event-Studie erst nach zulässigem Provider-Backfill.')"), 'event studies reject unlicensed legacy market data');
  assert.ok(html.includes("const set=state.sets?.[asset],bars=isDisallowedLegacyProviderSource(set)?null:set?.bars"), 'cross-ETF dependency diagnostics exclude unlicensed history');
  assert.ok(html.includes("gespeicherter Twelve-Data-Basic-Altbestand gesperrt"), 'market preflight explicitly marks legacy Twelve Data history as blocked');
  assert.ok(html.includes("state.eventStudies[asset]={at:new Date().toISOString(),catalogVersion:serverEventCatalogVersion,study:res,priceFingerprint,priceSource,priceBasis};"), 'event studies store exact source provenance');
  assert.ok(html.includes("state.eventAnalogs[asset]={at:new Date().toISOString(),queryId:headline.id,priceFingerprint,priceSource,priceBasis,result};"), 'event analogs store exact source provenance');
  assert.ok(html.includes("benchmarkBasisVerified:asset==='SPY'||!!benchmark&&benchmark.basis==='adjusted'"), 'event studies do not treat a missing or quarantined SPY benchmark as verified');
  assert.ok(html.includes("p.source===currentSet.source&&p.basis===currentSet.basis"), 'champion training records are grouped by the exact current provider and price basis');
  assert.ok(html.includes("source:currentSet.source,basis:currentSet.basis,model:best"), 'champion records retain provider and price-basis provenance');
  assert.ok(html.includes("p.source===set.source&&p.basis===set.basis"), 'adaptive reflection memory uses only predictions from the current provider and price basis');
  assert.ok(html.includes("if(changed&&state.champions)delete state.champions[asset]"), 'market-data revisions invalidate derived champion state');
  assert.ok(html.includes("delete nextChampions[asset]"), 'historical backup replacement invalidates source-specific champion state');
  assert.ok(html.includes("state.sets?.[asset]?.source!==priceSource||state.sets?.[asset]?.basis!==priceBasis||state.sets?.[asset]?.fingerprint!==priceFingerprint"), 'event results are discarded if the underlying market dataset changes while analysis is running');
  assert.ok(html.includes("[a,set?.source||'',set?.fingerprint||'',set?.bars?.length||0,set?.basis||'',set?.bars?.at(-1)?.date||'']"), 'cross-ETF dependency cache is invalidated when provider provenance changes without a price fingerprint change');
  assert.ok(html.includes("const set=state.sets?.[state.asset],eligible=!!set&&!isDisallowedLegacyProviderSource(set)"), 'event exports require an eligible current market-data source');
});
test('multi-asset portfolio renderer reports shrinkage ERC beside the legacy IDM arm', () => {
  const assets = ['A', 'B', 'C'];
  const sets = {};
  const results = {};
  for (let a = 0; a < assets.length; a++) {
    let price = 100;
    const bars = Array.from({ length: 220 }, (_, i) => {
      const ret = 0.0002 + (0.006 + a * 0.002) * Math.sin(i / 11 + a * 0.21) +
        0.002 * Math.cos(i / 7 + a * 0.3);
      const close = price * Math.exp(ret);
      price = close;
      return { date: new Date(Date.UTC(2020, 0, 1 + i)).toISOString().slice(0, 10), close };
    });
    sets[assets[a]] = { bars, fingerprint: 'fp' + a, source: 'test', basis: 'adjusted' };
    results[assets[a]] = {
      version: E.RESULT_VERSION, fingerprint: 'fp' + a, source: 'test', basis: 'adjusted',
      ensemble: [{}], ind: [{}], cfg: {}
    };
  }
  const state = { results, sets, asset: 'A' };
  const elements = {
    portfolioSummary: { textContent: '' },
    portfolioRows: { innerHTML: '', replaceChildren() {} },
    portfolioExport: { disabled: true },
    researchVolTarget: { value: '10' }
  };
  const $ = id => elements[id];
  const ASSETS = { A: ['A', 'equity'], B: ['B', 'equity'], C: ['C', 'equity'] };
  const backtestSettings = () => ({});
  const result = () => results.A;
  const portfolioEngine = {
    ...E,
    backtest: bars => {
      const returns = [], curve = [];
      for (let i = 120; i < bars.length; i++) {
        returns.push(bars[i].close / bars[i - 1].close - 1);
        curve.push({ date: bars[i].date });
      }
      return { returns, curve };
    }
  };
  const esc = value => String(value);
  const pct = value => Number.isFinite(value) ? (value * 100).toFixed(2) + ' %' : '—';
  const fmt = value => Number.isFinite(value) ? value.toFixed(5) : '—';
  const code = 'let portfolioReport=null;\n' + adjustedVolumeGuardMatch[0] + '\n' + portfolioRenderer +
    '\nrenderPortfolio();return {portfolioReport,summary:elements.portfolioSummary.textContent,rows:elements.portfolioRows.innerHTML};';
  const output = new Function('state', '$', 'ASSETS', 'backtestSettings', 'result', 'E', 'esc', 'pct', 'fmt', 'elements', code)(
    state, $, ASSETS, backtestSettings, result, portfolioEngine, esc, pct, fmt, elements
  );
  assert.equal(output.portfolioReport.assets.length, 3);
  assert.ok(Math.abs(output.portfolioReport.erc.riskWeights.reduce((a, b) => a + b, 0) - 1) < 1e-10);
  assert.ok(output.portfolioReport.erc.residual < 1e-6);
  assert.ok(output.summary.includes('ERC mit Shrinkage'));
  assert.equal((output.rows.match(/<tr>/g) || []).length, 3);
});

test('full training run returns valid adaptive probabilities and conformal diagnostics', () => {
  let price = 100;
  const bars = Array.from({ length: 820 }, (_, i) => {
    const ret = 0.00005 + 0.001 * Math.sin(i / 17) + 0.00045 * Math.cos(i / 7);
    const open = price * (1 + 0.0003 * Math.sin(i / 5));
    const close = price * Math.exp(ret);
    const high = Math.max(open, close) * (1 + 0.0015 + 0.0004 * Math.abs(Math.sin(i / 11)));
    const low = Math.min(open, close) * (1 - 0.0015 - 0.0004 * Math.abs(Math.cos(i / 13)));
    price = close;
    return {
      date: new Date(Date.UTC(2020, 0, 1 + i)).toISOString().slice(0, 10),
      open, high, low, close, volume: 1000000
    };
  });
  const cfg = {
    h: 5, k: 2, window: 300, folds: 2, candidates: 2, confidence: 0.65,
    factorAge: 120, searchStrategy: 'greedy', embargo: 2, fracD: 0.4,
    regimeAdaptive: false
  };
  const result = E.run(bars, cfg, [], null, () => {});
  assert.equal(result.adaptiveEnsemble.length, result.ensemble.length);
  assert.ok(E.isProbabilityVector(result.adaptiveCurrentP, 1e-8));
  assert.ok(result.adaptiveWeights.every(Number.isFinite));
  assert.ok(Math.abs(result.adaptiveWeights.reduce((a, b) => a + b, 0) - 1) < 1e-8);
  assert.ok(result.adaptiveConformal);
  assert.ok(result.adaptiveConformal.evaluated >= 0);
  assert.ok(E.metrics(result.adaptiveEnsemble).n > 0);
  const replay = E.run(bars, cfg, [], null, () => {});
  assert.deepEqual(replay.ensemble.map(({i,y,p})=>({i,y,p})), result.ensemble.map(({i,y,p})=>({i,y,p})), 'same frozen bars/config/engine must replay identical OOS predictions');
  assert.deepEqual(replay.currentP, result.currentP, 'same frozen training inputs must replay identical current probabilities');
});
