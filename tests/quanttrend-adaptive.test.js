'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const match = html.match(/<script id="engine" type="text\/plain">([\s\S]*?)<\/script>/);
assert.ok(match, 'embedded QuantTrend engine must exist');
const engine = match[1];
const E = new Function(engine + ';return {RESULT_VERSION,run,metrics,regimeAdaptiveEnsemble,conformalPredictionAudit,isProbabilityVector,shrinkageCovariance,equalRiskContribution};')();
const portfolioMatch = html.match(/function renderPortfolio\\(\\)\\{([\\s\\S]*?)\\n\\}\\nfunction renderContinuousSignal/);
assert.ok(portfolioMatch, 'portfolio renderer must exist');
const portfolioRenderer = portfolioMatch[0].replace(/\\nfunction renderContinuousSignal[\\s\\S]*$/, '');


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

test('engine version is 12.4.0', () => {
  assert.equal(E.RESULT_VERSION, '12.4.0');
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
  const code = 'let portfolioReport=null;\\n' + portfolioRenderer +
    '\\nrenderPortfolio();return {portfolioReport,summary:elements.portfolioSummary.textContent,rows:elements.portfolioRows.innerHTML};';
  const output = new Function('state', '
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
});
, 'ASSETS', 'backtestSettings', 'result', 'E', 'esc', 'pct', 'fmt', 'elements', code)(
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
});
