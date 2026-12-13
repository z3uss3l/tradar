# QuantTrend next steps — research, algorithms, persistence

**Status:** research-backed roadmap, not a claim that external methods improve returns. Research snapshot: 2026-12-10; repository activity below is GitHub metadata, not independent code-quality or profitability evidence. Re-check exact upstream commits, docs, tests, assumptions and licenses before implementation. This plan preserves the browser-first/offline path, keeps forecasts distinct from trade authorization, and does not add order execution.

## Priorities

1. Durable, versioned state and resumable training checkpoints with an external server handler, authenticated per-user storage, and explicit concurrency semantics.
2. Deterministic interruption/recovery tests and fault injection.
3. Profile known hot paths, then remove redundant work only where reference-equivalence tests prove correctness.
4. Evaluate candidate financial methods in controlled, chronological experiments; do not promote because a library is popular or a synthetic test passes.

No research method changes BUY/SELL thresholds, safety gates, probability vectors or live behavior without an explicit decision and independent validation.

## Broader source scan

### Maintained platforms and engineering patterns

| Source | Public signal observed 2026-12-10 | Concepts to examine | Fit / caveat |
|---|---|---|---|
| [Freqtrade](https://github.com/freqtrade/freqtrade) | 57.8k stars; pushed 2026-12-10; GPL-3.0 | Lookahead and recursive-analysis checks, reproducible strategy tests, separation of data and execution | Reuse test ideas, not crypto/order adapter or GPL source; QuantTrend is research-only. |
| [NautilusTrader](https://github.com/nautechsystems/nautilus_trader) | 32.2k stars; pushed 2026-12-10; Rust; LGPL-3.0 | Deterministic event ordering, replay, explicit state transitions | Useful for recovery/checkpoint concepts; a full execution engine is out of scope. |
| [QuantConnect LEAN](https://github.com/QuantConnect/Lean) | 23.0k stars; pushed 2026-12-10; Apache-2.0 | Event-driven time ordering, multi-asset data/execution models, realistic fill abstractions | Study execution assumptions for backtest audits; don't add complexity unsupported by daily OHLCV. |
| [Microsoft Qlib](https://github.com/microsoft/qlib) | 51.0k stars; pushed 2026-12-09; MIT | PIT data, fit/transform separation, experiment/artifact provenance | Good architecture reference; avoid importing a large platform/config-driven execution stack. |
| [skfolio](https://github.com/skfolio/skfolio) | 2.7k stars; pushed 2026-12-10; BSD-3-Clause | Composable estimators, risk models, walk-forward/stress evaluation | Compare against existing IDM/ERC, not add another allocator by default. |
| [vectorbt](https://github.com/polakowo/vectorbt) | 10.1k stars; pushed 2026-11-28; GitHub license metadata says `other` | Array operations, caching, batching | Profile-inspired patterns only; inspect license. Broad broadcasting can worsen mobile heap. |
| [PyBroker](https://github.com/edtechre/pybroker) | 3.7k stars; pushed 2026-12-08; README identifies Apache-2.0 with Commons Clause | Walk-forward training, model/data caching, bootstrap evaluation | Inspect legal terms and source; NumPy/Numba runtime does not fit the dependency-free browser app. |
| [QuantStats](https://github.com/ranaroussi/quantstats) | 8.0k stars; pushed 2026-11-02; Apache-2.0 | Risk/return reporting, drawdown and tail metrics | Cross-check definitions and edge cases, not duplicate existing metrics wholesale. |
| [FinRL](https://github.com/AI4Finance-Foundation/FinRL) | 17.3k stars; pushed 2026-12-08; MIT | Environment separation, transaction costs, benchmark comparisons for RL | RL is not a near-term candidate: state/action/reward design and data requirements differ; do not add an RL model to this UI on popularity alone. |
| [Backtrader](https://github.com/mementum/backtrader) | 23.9k stars; last push 2024-08-19; GPL-3.0 | Event loop and execution simulation as historical reference | Treat as mature/low recent repository activity, not evidence of latest methods; license and maintenance matter. |

### Research, educational and trader-community leads

- [PradoLab](https://github.com/ulkeeren/PradoLab) (updated 2026-12-03) advertises AFML-oriented triple-barrier labels, purged CV, meta-labeling, Deflated Sharpe and PBO. These overlap concepts already in QuantTrend; use it as an implementation/test checklist, not justification to add duplicate diagnostics.
- [polars-anta](https://github.com/huuan26/polars-anta) (pushed 2026-12-09; Apache-2.0; modest community size) advertises factor research, microstructure features, risk neutralization, multiple-testing checks and reproducibility. Review code/tests before trusting the claims. Risk neutralization is relevant only if future data supports a defensible exposure model.
- [Prediction-market microstructure study](https://github.com/RealNarcissus/prediction-market-microstructure) explicitly reports a backtest gain followed by negative live/paper results and retirement. It is not a comparable ETF result, but is a useful community example of why pre-registered retirement rules and prospective validation matter more than headline backtest returns.
- Community-curated maps: [awesome-quant](https://github.com/ernie55ernie/awesome-quant), [awesome-quant-trading](https://github.com/ZanePoe/awesome-quant-trading), and [awesome-ai-trading-research](https://github.com/ohselab/awesome-ai-trading-research). Treat lists as discovery indexes; verify papers, source, recency, licenses and data assumptions independently.
- Educational/platform references: [QuantConnect LEAN documentation](https://www.quantconnect.com/docs/v2) for event-time and fill-model concepts; [Freqtrade lookahead analysis](https://www.freqtrade.io/en/stable/lookahead-analysis/) for leakage-test patterns; [Hudson & Thames mlfinlab documentation](https://mlfinlab.com/) and López de Prado's *Advances in Financial Machine Learning* for purging, embargo, event labels and selection-bias concepts. Verify current availability/license and implement only the relevant tests/methods, not entire frameworks.
- Broad GitHub search is noisy: fresh repositories frequently have no license, tiny user bases or unverified performance claims. Prioritize transparent assumptions, tests, data provenance and independent validation over “latest”, stars, agent count, or README claims.

## Method map: what to reuse, combine, or decline

### Validation and research discipline — highest value

- Preserve point-in-time factor/news availability, matured labels, purged/embargoed chronological splits, and future-perturbation/truncation tests.
- Add a research protocol record per experiment: hypothesis, outcome, feature/config fingerprint, data cutoff, candidate count, frozen test window, costs, acceptance/retirement rule and result. Keep failed runs in the experiment registry to expose selection pressure.
- Use nested chronological selection where tuning is needed: inner history for parameter selection, later validation for model choice, and a locked final chronological segment for the reported estimate. Do not repeatedly reuse a holdout as if it remained untouched.
- Report CSCV/PBO and Deflated Sharpe as selection-risk diagnostics only, not certificates. Include the number of attempted variants and dependence caveats. Use block-aware paired uncertainty intervals when comparing models/strategies on identical dates; correct for multiple comparisons.
- Keep a simple causal baseline and report paired proper scores (LogLoss, Brier, calibration) on identical cases, plus coverage, costs and net-risk diagnostics. A higher accuracy or Sharpe alone is insufficient.
- Conformal prediction is an uncertainty-set diagnostic; time-series dependence weakens exchangeability guarantees. Continue labeling empirical coverage honestly and never treat it as a guaranteed risk bound.

### Execution realism — investigate only to the resolution of available data

- Audit daily-bar backtest assumptions: signal timestamp, next executable price, stop/target gaps, both barriers touched in one bar, fees on both legs, spread/slippage/market impact, corporate-action basis, missing sessions and benchmark alignment.
- QuantConnect/LEAN and NautilusTrader model explicit event ordering and fill semantics. Translate only invariants that can be tested using available daily OHLCV; do not claim intraday queue position, latency, market depth or realistic order-book fills without tick/quote data.
- Run a cost/stress envelope with predeclared spread/slippage and delayed-entry cases. Prefer showing a range and sensitivity table over optimizing one friction parameter against the same OOS period.
- Separate signal research from execution simulation and portfolio construction so each stage can be audited without modifying model probabilities.

### Portfolio and risk

- Existing IDM and shrinkage/ERC are distinct comparison arms. Share the aligned, common-date return panel and covariance calculation; avoid adding mean-variance, CVaR, HRP or another risk-parity allocator until the same frozen OOS comparison demonstrates incremental value.
- If studying portfolio optimization, add simple baselines first (equal weight, inverse volatility, existing IDM/ERC), constraints/turnover/costs, covariance stress tests, and stability across rolling windows. Optimizer output is not inherently robust; report concentration, turnover, sensitivity and failure cases.
- Evaluate drawdown, tail loss, turnover, liquidity and concentration alongside returns. Do not let a risk score computed from full history leak into an earlier allocation.
- Risk parity/portfolio weights are not independent confirmations of a directional forecast. Do not multiply overlapping outputs into an opaque “confidence” score.

### News, factors, and alternative data

- Keep event text priors as classification hypotheses, not return estimates. Require point-in-time first-seen timestamps, provenance, source quality, deduplication and explicit uncertainty. Missing feed coverage is unknown, not neutral.
- Candidate NLP/sentiment features require archived, timestamped inputs and leakage-safe temporal alignment. Modern transformer/LLM sentiment is not “plug and play”; version drift, hallucinated rationales, survivorship and historical availability are material risks.
- Test incremental information conditional on existing price/OOS features, with ablation on identical chronological folds and cost-adjusted outcomes. If historical point-in-time text is unavailable, do not claim a retrospective strategy benefit.
- Alternative data (options, macro revisions, order book, social feeds) should be deferred until licensing, survivorship, timestamp, coverage and reproducible data storage are solved.

### Regime models, deep learning, RL, agents

- Current HMM/regime and adaptive-weight methods are research candidates, not proven edge. Check state stability, label/feature causality and performance under regime relabeling and structural breaks.
- Deep sequence models and RL need more data, compute, stable environments, realistic costs and stronger leakage controls than this dependency-free daily-data browser app currently has. Defer pending a separate benchmark and deployment architecture decision.
- Multi-agent debate/LLM layers can produce persuasive but non-independent narratives. Keep deterministic risk vetoes auditable; agents must not change raw probabilities or bypass the safety gate. Measure incremental value against the existing single pipeline and account for prompt/model version changes.

## Non-duplicative performance plan

Keep the five-model engine, causal features, OOS metrics, current-result checks, event guard and safety gates: they have different roles. Keep adaptive ensemble, conformal, IDM and ERC as research/comparison arms, not four interchangeable production recommendations. Do not add a second correlation, volatility, bootstrap, portfolio allocator or OOD implementation without a coverage matrix proving an unserved requirement.

Profile before rewriting. Candidate exact-preserving improvements:

1. **Rolling feature statistics:** audit repeated `slice`/`map`/`mean`/`std`/sort scans in `dataset()`; use rolling sums/sums-of-squares and monotone deques for extrema where reference parity is proven. Exact medians/percentiles need an order-statistics structure; never silently approximate a feature.
2. **Indexes/cursors:** use timestamp/index maps and monotone cursors instead of repeated `.find()`/filter scans, preserving duplicate/revision, `available_at`, maturity and embargo semantics.
3. **Bounded top-k:** max-heap selection for kNN/OOD/analogs only where full order is not required; define deterministic ties and compare exact selected neighbors with a full-sort oracle.
4. **Prequential rolling state:** replace repeated prior-record filtering in adaptive/conformal calculations only with a tested cursor/queue and sufficient statistics that preserve `end < predictionIndex` and window membership exactly.
5. **Memory and render paths:** lazy research calculations, explicit cache invalidation keys, immutable data references, bounded audit/checkpoint payloads, and no duplicate large snapshot per progress tick.

One optimization per change. Test numerical parity, randomized/boundary fixtures, causality under truncation/future perturbation, cancellation and errors. Benchmark 500/2,000/10,000 bars on desktop and target mobile, recording runtime, operation counts and peak heap where supported. Do not introduce vectorized broadcast arrays if they increase peak memory.

## Versioned temp-state, database synchronization, training recovery

### File and envelope

Use a deterministic filename such as **`tempstateversion12.4.1_06_2026.json`**: prefix + app/engine version + UTC month + year. Keep `schemaVersion` separate; filename is not a compatibility check, account ID or concurrency token.

Envelope: format/schema/app version; `createdAt` UTC; monotonic revision, writer ID and canonical-payload checksum; validated state and data fingerprints; training run ID, asset, engine/config/data/factor fingerprints, phase/fold/model, progress, last valid result/checkpoint, status (`running`/`completed`/`cancelled`/`failed`) and diagnostic summary. No secrets, API keys, session credentials or executable code. Enforce payload/schema limits and reject invalid state/checksum/fingerprint without replacing last-known-good state.

### Synchronization model

- Keep IndexedDB for offline/local state. Add a PHP handler outside `index.html` and a transactional durable database (SQLite/PDO is a small self-hosted candidate); write the versioned JSON artifact atomically via temp file + flush + rename. DB is canonical server record; JSON is portable recovery artifact.
- On load, compare authenticated user-scoped server manifest with local IndexedDB; choose the newer **valid** monotonic revision, then reconcile using transaction/compare-and-swap. Wall-clock time alone is not ordering because client clocks drift.
- Same-revision divergent payloads or concurrent writes are conflicts, not “newer wins”: preserve both or require an explicit resolution. Isolate records by authenticated user and logical state stream. Without authentication, do not expose shared server persistence; remain local-only.
- Failed fetch, empty response, unsupported schema, bad checksum, stale writer, quota/DB failure, or partial write must leave previous valid state intact. Use strict JSON/content type, bounded request sizes, no-store, CSRF/origin protection and rate limits appropriate to the deployment.
- Migrate schema explicitly; validate and durably commit before switching. Keep old schema readable during migration; don't bump model compatibility just for a storage filename change.

### Training recovery phases

Existing IndexedDB/coalesced saves do not by themselves make the Worker resumable. Progress messages are not enough: exact config, phase state, accumulators and RNG state may be required.

1. Persist last fully validated completed result separately from in-progress status at safe boundaries (run start, completed fold/model, commit, cancel/error).
2. Define a serializable Worker resume contract with input fingerprints, config, phase/fold/model, selected parameter/search history, RNG state and required partial accumulators. Resume only on exact schema/engine/data/config match; otherwise restart and retain prior result.
3. Commit final result and checkpoint atomically as one revision. Partial predictions never become current. Worker failure/tab close keeps prior valid result.
4. Multi-tab lease/lock plus compare-and-swap; stale writer cannot overwrite newer completion.
5. Retain current and previous valid checkpoints plus bounded audit history; export/restore and cleanup are explicit. Never snapshot the full state on every progress tick.

## Delivery sequence / acceptance criteria

### P0 — safe persistence protocol
Specify envelope/checksum, naming, revision/conflict rules, auth and size limits. Implement isolated handler/SQLite migrations. Test old/new and concurrent revisions, corrupt JSON/checksum, schema mismatch, stale writer, offline mode, database failure, atomic replace, cross-user access and size limits. **Acceptance:** every failure preserves last valid local/server state; only valid newer revisions win within their authorized stream.

### P1 — recovery
Add deterministic Worker checkpoint boundaries and preserve last good result. Fault-inject reload/termination at each phase, cancel, storage quota error and changed fingerprints. **Acceptance:** resumed result equals uninterrupted run under deterministic seed; partial/corrupt results are never current.

### P2 — performance
Capture baseline dataset, model/fold, portfolio render, adaptive/conformal, OOD and serialization timings at representative history/factor sizes. One change at a time with reference parity + causality tests. **Acceptance:** documented mobile runtime/heap improvement, no material desktop regression, preserved cancellation/error semantics.

### P3 — method research
Pre-register hypothesis, candidates and retirement criteria; freeze chronological final windows; use identical cases, purging/embargo and costs. Compare proper probabilistic scores, executable net-risk, regime/stress slices and paired uncertainty; account for multiple testing. **Acceptance:** no promotion based solely on synthetic data, in-sample fit, one holdout repeatedly reused, or headline Sharpe.

## Sources / license / evidence caveats

- [Freqtrade](https://github.com/freqtrade/freqtrade) — GPL-3.0; [LEAN](https://github.com/QuantConnect/Lean) — Apache-2.0; [NautilusTrader](https://github.com/nautechsystems/nautilus_trader) — LGPL-3.0; [Qlib](https://github.com/microsoft/qlib) — MIT.
- [skfolio](https://github.com/skfolio/skfolio) — BSD-3-Clause; [QuantStats](https://github.com/ranaroussi/quantstats) — Apache-2.0; [FinRL](https://github.com/AI4Finance-Foundation/FinRL) — MIT.
- [Backtrader](https://github.com/mementum/backtrader) — GPL-3.0, last push observed 2024-08-19; [vectorbt](https://github.com/polakowo/vectorbt) — metadata `other`; [PyBroker](https://github.com/edtechre/pybroker) — README states Apache-2.0 with Commons Clause. Inspect exact current terms before reuse.
- [PradoLab](https://github.com/ulkeeren/PradoLab), [polars-anta](https://github.com/huuan26/polars-anta), [awesome-quant](https://github.com/ernie55ernie/awesome-quant), [awesome-quant-trading](https://github.com/ZanePoe/awesome-quant-trading), [awesome-ai-trading-research](https://github.com/ohselab/awesome-ai-trading-research), and [prediction-market microstructure](https://github.com/RealNarcissus/prediction-market-microstructure) are discovery/learning leads, not validated evidence of ETF returns.
- Repository counts/activity are time-sensitive metadata. Community lists, READMEs and self-reported results are not peer review. This roadmap is not a security/legal audit or evidence of profitability.

## Repository branch audit and pending work (2026-12-10)

This section records the repository state observed on 2026-12-10. Branch status is relative to `main` at the audit time. A branch being ahead is not a recommendation to merge it; a branch being behind does not mean its historical fix was never integrated by another route.

### Branches not represented by open pull requests

The GitHub pull-request search returned no open PRs for this repository. The following work therefore exists as branch refs, not as an active reviewed/merge queue.

| Branch | Head (short SHA) | Relation to `main` | Delta at audit | Disposition |
|---|---:|---:|---|---|
| `feat/versioned-state-checkpoint-sync` | `d1c346c2` | 2 ahead / 0 behind | Adds this roadmap in two commits; no application-code change | Keep as the documentation/integration planning branch. Implement only after P0/P1 contracts and security model are agreed. |
| `fix/mobile-render-and-persistence-pressure` | `172ca121` | 1 ahead / 51 behind | One unique `index.html` delta: permits the portfolio-owned operation to call market/source refresh and training through explicit `portfolioRun` options; adds bounded response handling in the same historical change set | Do not merge the branch wholesale. Rebase/port the behavioral intent onto current `main`, then add async ownership and browser tests. |
| `fix/priority-data-diagnostics-deeplinks` | `59cfdd3f` | 3 ahead / 53 behind | Unique `index.html` and dashboard-test deltas: ETF row diagnostics, market-attempt visibility, priority-only refresh without training, asset deep links, and regression sentinels | Do not merge the branch wholesale. Reconcile each UI/test delta against current `main`; retain only missing behavior and tests. |
| `feat/three-etf-dependency-diagnostics` | `688dce92` | 0 ahead / 78 behind | No unique diff against current `main` | Historical/stale ref; inspect history only if a regression is found. |
| `fix/auto-refresh-training-crash` | `5575f41f` | 0 ahead / 76 behind | No unique diff against current `main` | Historical/stale ref; current behavior must be tested on `main`. |
| `fix/qt12-current-result-validation` | `27df4666` | 0 ahead / 88 behind | No unique diff against current `main` | Historical/stale ref; current validation contract is already represented in `main`. |
| `fix/qt12-force-training-in-portfolio-run` | `1e2f7566` | 0 ahead / 72 behind | No unique diff against current `main` | Historical/stale ref; verify current portfolio-run behavior rather than cherry-picking. |
| `fix/serialize-heavy-operations-mobile` | `f86a2bc5` | 0 ahead / 44 behind | No unique diff against current `main` | Historical/stale ref; retain as forensic history only. |
| `fix/training-start-concurrency-lock` | `39eaab72` | 0 ahead / 74 behind | No unique diff against current `main` | Historical/stale ref; current operation-lock behavior must be tested. |
| `recovery/restore-complete-quanttrend` | `78742e3d` | 0 ahead / 54 behind | No unique diff against current `main` | Recovery snapshot is not a merge candidate; preserve as historical recovery point. |

The branch refs above must not be interpreted as ten independent pending patches. Most are ancestors or historical snapshots whose behavior has since moved into `main`. The two genuinely divergent fix branches are the mobile-operation and priority-diagnostics branches. Neither should be merged as-is because each is substantially behind current `main`; use three-way comparison or selective porting, then rerun the current test suite.

### Required reconciliation of the two divergent fix branches

1. **Portfolio-owned operation capability:** inspect the current `loadMarket`, `loadSources`, and `startTrain` guards. Keep the explicit capability distinction between a portfolio orchestrator and unrelated user-triggered work. Do not solve lock conflicts by globally weakening guards. The portfolio controller must own the operation lease/run ID, and nested calls must carry that exact owner token. A stale portfolio run must not mutate the selected asset or publish results after cancellation.
2. **Priority refresh:** preserve the distinction between refreshing market data and training. A data-only refresh must never start model training implicitly. Show provider attempts and per-asset failure codes; keep last-known-good bars and result visible on failure.
3. **Deep links:** apply the requested asset only after validated saved-state restoration, validate it against the supported asset universe, and update the URL only after a deliberate user selection. A malformed or unknown query parameter must not corrupt state.
4. **Regression tests:** retain the historical branch's intent—current result requires exactly five valid model probabilities, never substitutes a fake 0.5/0.5 fallback, displays training/provider diagnostics, and tests that priority refresh does not invoke training. Tests must exercise behavior, not only search for source substrings.
5. **Mobile pressure:** bound response and serialization sizes, avoid cloning the full state on progress events, and verify memory/latency on an actual mobile browser. Do not infer a performance improvement from code inspection alone.

### Versioned checkpoint branch: implementation contract

The branch name describes planned work, not completed server synchronization or resumable Worker execution. Its current unique contribution is `nextsteps.md`; it does not yet add a checkpoint endpoint, database, IndexedDB migration, synchronization protocol, or Worker resume implementation.

Before implementation, define these contracts explicitly:

- **State streams:** identify the logical stream (for example, application state versus a particular training run) and bind every record to an authenticated user. Never use a client-supplied user ID as authorization.
- **Monotonic revisions:** allocate revisions transactionally on the server. Use compare-and-swap against the expected revision/ETag. A browser-generated timestamp is informational metadata, not an ordering primitive.
- **Conflict handling:** same-revision divergent content, stale writers, and concurrent tabs are conflicts. Preserve the last-known-good state and surface a resolvable conflict; never silently choose the latest wall-clock timestamp.
- **Checkpoint atomicity:** a checkpoint is committed only at a safe, deterministic boundary. The last validated completed result remains a separate durable record. A partially trained model or partial prediction vector is never a current result.
- **Resume identity:** require exact schema, engine, code/build, asset, data, factor, feature-order, configuration, training-phase and deterministic RNG fingerprints. Any mismatch forces a clean restart from the last completed result.
- **Determinism:** persist all algorithm state required to resume (RNG state, optimizer/search state, fold/model cursor, accumulators and phase-specific intermediate state). Demonstrate equality between uninterrupted and resumed outputs; otherwise call the feature recovery-from-last-result, not resumable training.
- **Durability:** if SQLite/PDO is selected, use transactions and a unique key per authenticated user + state stream. Write JSON exports through a same-filesystem temporary file, flush/close, then atomic rename. The database is canonical; a JSON artifact is a recovery/export copy.
- **Security:** authenticated per-user access, CSRF/origin protection for cookie sessions, strict content type and payload bounds, schema/checksum/fingerprint validation, rate limits, no secrets in checkpoint payloads, and no shared endpoint before authorization is implemented. If authentication is unavailable, synchronization remains disabled and state stays local.
- **Failure semantics:** network loss, quota exhaustion, malformed data, unsupported schema, checksum mismatch, database failure, failed migration, stale revision, or partial write must preserve the previous valid copy. Do not delete the prior checkpoint until the replacement is durably committed and re-read/validated.
- **Retention:** retain at least the last known-good completed result and the last valid checkpoint; make cleanup bounded and explicit. Avoid unbounded full-state history or checkpointing on every progress event.

### Revised delivery order

1. **P0 — reconcile current behavior:** compare the two divergent fix-branch deltas with current `main`; selectively port only missing semantics and tests. Do not merge stale branch snapshots.
2. **P1 — operation ownership:** introduce a small operation lease/run ID with explicit nested ownership; test overlap, cancellation, stale completion and guaranteed cleanup before changing persistence.
3. **P2 — local checkpoint first:** define and validate the versioned envelope in IndexedDB/export/import. Prove last-known-good preservation and schema migration without any server sync.
4. **P3 — authenticated server sync:** implement server revisions, compare-and-swap, per-user authorization and conflict handling only after the deployment's authentication/session model is confirmed. No unauthenticated shared persistence.
5. **P4 — resumable Worker:** implement safe phase boundaries and exact deterministic resume state; compare resumed and uninterrupted outputs on deterministic fixtures and real engine workloads.
6. **P5 — mobile performance and recovery validation:** inject tab termination, network loss, storage quota failures, two-tab races and stale writes; measure memory and time on supported mobile browsers.
7. **P6 — performance optimization:** profile only after the above tests pass; preserve output parity and causal behavior.

### Branch lifecycle and merge policy

- Keep this branch as a documentation/planning branch until the contracts above have implementation and tests.
- Do not merge the old branch heads solely to clear the branch list. For each divergent delta, create a fresh branch from current `main`, port the minimal behavior, run the full current CI suite, and open a reviewable PR.
- Once a fresh port is merged and verified, close or delete only the superseded historical branch after preserving its commit reference. Never force-push over a branch that may contain unreviewed user work.
- Record the base SHA, source branch SHA, selected hunks, test results and resulting commit SHA in each reconciliation PR.
- A zero-ahead branch has no unmerged content relative to the audited `main`; do not cherry-pick it unless a later regression demonstrates that the behavior is absent.



## Branch reconciliation update (2026-12-11)

### Current main baseline

- QuantTrend 12.4.2 is merged into `main` via PR #10 (squash merge `2cd5b74cc18d4754294574c06397041f4503c966`).
- Versioned **local** IndexedDB checkpoints are implemented: SHA-256 integrity verification, bounded retention, validated restore, operation guards and a 32 MiB payload ceiling.
- External market/news response reads are bounded to 8 MiB before parsing.
- This does **not** implement authenticated server synchronization or deterministic resumable Worker training. Those remain separate future projects subject to the contracts above.

### Reconciliation audit against main (2026-12-11)

The repository contained ten non-main branch refs. All were compared against the then-current `main` head (`2cd5b74`).

| Branch | Ahead / behind | Current disposition |
|---|---:|---|
| `feat/quanttrend-12.4.2-versioned-checkpoints` | merged by PR #10 | Implemented in main; branch is now historical. |
| `feat/versioned-state-checkpoint-sync` | 3 / 1 | Its only application-independent delta is this roadmap. This document is being ported; its old checkpoint-sync name does not indicate server sync implementation. |
| `fix/mobile-render-and-persistence-pressure` | 1 / 52 | No remaining required code port. Main already contains the portfolio-run ownership option, stronger operation guards, bounded streaming response reads, sequential source fetching and render-pressure improvements. The old branch's full-state structured clones and per-source render behavior are superseded by more memory-conscious main behavior. |
| `fix/priority-data-diagnostics-deeplinks` | 3 / 54 | No remaining required code port. Main and current regression tests already contain the ETF diagnostics, provider-attempt visibility, data-only priority refresh, validated asset deep-link handling, shareable asset URLs and the related regression sentinels. |
| `feat/three-etf-dependency-diagnostics` | 0 / 79 | No unique commits relative to main. |
| `fix/auto-refresh-training-crash` | 0 / 77 | No unique commits relative to main. |
| `fix/qt12-current-result-validation` | 0 / 89 | No unique commits relative to main. |
| `fix/qt12-force-training-in-portfolio-run` | 0 / 73 | No unique commits relative to main. |
| `fix/serialize-heavy-operations-mobile` | 0 / 45 | No unique commits relative to main. |
| `fix/training-start-concurrency-lock` | 0 / 75 | No unique commits relative to main. |
| `recovery/restore-complete-quanttrend` | 0 / 55 | No unique commits relative to main; preserve as historical recovery reference. |

Ahead/behind counts describe Git ancestry, not whether patch content is absent. PRs #1–#10 were checked; all are closed and merged. The stale branch refs must not be merged wholesale or cherry-picked merely to make their graph appear linear.

### Remaining work after 12.4.2

1. **Operation ownership hardening:** current portfolio-run capability checks are present. A dedicated lease/run ID with stale-completion protection, cancellation and nested ownership should be introduced only with behavioral concurrency tests.
2. **Server synchronization:** remain disabled until the actual deployment authentication/session model is established and per-user authorization, CSRF/origin protection, transactional revisions and conflict handling can be verified.
3. **Deterministic Worker resume:** not implemented. Require exact engine/build/data/factor/feature/config/RNG fingerprints and prove resumed output equals uninterrupted output before describing training as resumable.
4. **Behavioral tests:** extend source-substring sentinels with runtime tests for overlapping operations, stale run completion, cancellation, asset switching, invalid deep links, data-only refresh and preservation of last-known-good state.
5. **Mobile profiling:** benchmark representative 500/2,000/10,000-bar workloads on target mobile browsers. Record runtime and peak heap; do not infer performance from source inspection alone.
6. **Data availability remains a production prerequisite:** the branch reconciliation does not resolve the previously observed ETF price-history coverage problem. A model must not be treated as current where validated real OHLC history is absent or insufficient.



## Fortschrittsabgleich und Persistenz-Audit (2026-12-12, aktualisiert)

Dieser Abschnitt ersetzt den vorangegangenen Statusabgleich. Historische technische Anforderungen und Recherche oberhalb dieses Abschnitts bleiben erhalten. Die Implementierung ist mit PR #14 in `main` gemergt (Merge-Commit `01a32f23db9da7b0e24d679a2edb3b642dbf2783`). Der Feature-Branch-CI-Lauf #51 war vollständig erfolgreich; der zusätzliche Main-Branch-Lauf wird separat kontrolliert.

### Implementierungsstatus

| Bereich | Ergebnis | Status |
|---|---|---|
| IndexedDB-Hauptzustand | State und monotone Revision/Writer-Metadaten werden in derselben Read/Write-Transaktion gespeichert. | Implementiert |
| Save-Fehler | `save()` verschluckt keine Schreibfehler mehr. Awaiter erhalten Rejects; Fire-and-forget-Aufrufer erzeugen keine unbehandelten Promise-Rejections. | Implementiert |
| IndexedDB-Fallback | Ein fehlgeschlagener IndexedDB-Write wird auf verifiziertes localStorage migriert. | Implementiert |
| localStorage-Atomarität | Zustand, Revision und Writer werden als ein verifiziertes Envelope in einem einzigen `setItem` gespeichert. | Implementiert |
| Mehrtab-Konflikte | BroadcastChannel-Warnung plus Revision-CAS vor jedem Write. Veraltete Tabs können keinen neueren Stand still überschreiben. | Implementiert |
| Checkpoint-DB | Blocked-/Versionchange-Behandlung und Zurücksetzen fehlgeschlagener Open-Promises für erneute Versuche. | Implementiert |
| Checkpoint-Integrität | SHA-256, Schema-Prüfung, Restore über validierten Importpfad, Transaktions-Commit und Retention von drei Versionen bleiben aktiv. | Implementiert |
| Trainings-Recovery | Vor Workerstart werden Bars, Faktoren, Modellparameter, Konfiguration und exakter Engine-Quelltext persistiert. Nach Reload ist ein Replay möglich. | Implementiert |
| Replay-Semantik | Ein unterbrochener Lauf startet mit identischen eingefrorenen Inputs deterministisch von vorn. Es ist ausdrücklich kein Resume mitten in einem Fold, Modellfit oder Optimizer-Schritt. | Implementiert und abgegrenzt |
| Server-API | `state-sync.php` mit Bearer-Token-Authentifizierung pro Benutzer, Origin-Prüfung, HTTPS-Zwang, SQLite-Transaktionen, Revision-CAS, SHA-256 und 32-MiB-Limit. | Implementiert |
| Server-JSON | Private benutzergebundene JSON-Recovery-Datei nach erfolgreichem DB-Commit; temporäre Datei, Flush/FSync, atomisches Rename, Readback und Hash-Prüfung. DB bleibt kanonisch. | Implementiert |
| Server-Recovery | Bei fehlendem DB-Datensatz kann eine gültige JSON-Kopie den Datensatz rekonstruieren. | Implementiert |
| Sync-UI | Explizite manuelle Server-Lade- und Sicherungsaktionen. Token nur in `sessionStorage`; kein automatischer Upload und keine dauerhafte Tokenablage. | Implementiert |
| Produktionskonfiguration | Der echte Webhost muss PHP `pdo_sqlite`, `QUANTTREND_SYNC_USERS` und ein persistentes privates `QUANTTREND_SYNC_DIR` außerhalb des DocumentRoot bereitstellen. | Hostingabhängig, nicht durch Repository-Zugriff konfigurierbar |

### Sicherheits- und Betriebsentscheidungen

- Es gibt keinen Standard-Token, keine offene Registrierung und keinen öffentlichen Schreib-Endpunkt.
- Benutzer werden über getrennte, zufällige Bearer-Tokens authentifiziert; auf dem Server liegen nur SHA-256-Token-Hashes.
- SQLite ist die kanonische Quelle. JSON ist ausschließlich eine private Recovery-Kopie und wird nie als öffentliches statisches Asset abgelegt.
- Der Client muss Serverrevisionen vergleichen. HTTP 409 bedeutet Konflikt; es gibt kein stilles Last-Write-Wins.
- Sync wird erst funktionsfähig, wenn der Hoster die beiden erforderlichen Umgebungsvariablen und `pdo_sqlite` bereitstellt. Bis dahin meldet die UI eine nicht konfigurierte Server-Synchronisierung.
- Das Hosting von `trade.erdgebunden.de` konnte aus dieser Repository-Sitzung nicht administriert werden. Die Domain und der neue Endpunkt waren über den verfügbaren öffentlichen Abruf nicht erreichbar. Daher wird kein Produktions-Deployment behauptet.

### Testabdeckung, jetzt in CI verankert

- [x] Browser-E2E: IndexedDB Save/Reload-Durabilität.
- [x] Browser-E2E: Checkpoint-Retention, SHA-256-Tampering und unveränderter lokaler Zustand bei fehlgeschlagenem Restore.
- [x] Browser-E2E: konkurrierende Tabs und CAS-Abweisung veralteter Writes.
- [x] Browser-E2E: localStorage-Fallback und Reload-Durabilität.
- [x] Browser-E2E: simuliertes QuotaExceededError-Szenario; beide Speicherwege schlagen fail-closed fehl und `save()` rejectet.
- [x] Browser-E2E: mobile Chromium-Emulation mit 500, 2.000 und 10.000 OHLC-Bars einschließlich Reload und Zeitmessung.
- [x] Browser-E2E: Recovery-Snapshot bleibt nach Reload vorhanden und bietet den Replay-Einstieg.
- [x] Engine-Regression: identische Bars, Konfiguration, Faktoren und Engine erzeugen identische OOS-Prognosen und aktuelle Wahrscheinlichkeiten bei Replay.
- [x] PHP-Integration: neue Benutzer, getrennte Benutzerstände, Bearer-Token-Prüfung, Origin-Schutz, stale revision, falscher Digest, SQLite Commit, JSON-Readback und Recovery aus JSON.
- [ ] Echter Hosting-Smoke-Test: erst nach Deployment der PHP-Datei und Setzen der Hosting-Variablen. Das kann nicht durch einen CI-Test auf GitHub ersetzt werden.
- [ ] Physische iOS-/Android-Geräte: Browser-Emulation deckt Viewport- und Persistenzlast ab, ersetzt aber keine reale Geräte-/Quota-Messung.

### Abgeschlossene Umsetzungsschritte

- [x] P0 — lokale Persistenzfehler sichtbar machen, atomare Writes und echte Browser-Verhaltenstests.
- [x] P1 — sichere, benutzergebundene SQLite-State-API mit Revisionskontrolle und manuellem Sync-Client.
- [x] P2 — atomare, private JSON-Recovery-Kopie nach DB-Commit.
- [x] P3 — Integrations- und Fehlerpfade für Konflikte, Authentifizierung, Origin, Prüfsummen, lokale Quota und Fallback.
- [x] P4 — Crash-Recovery über deterministischen Replay aus eingefrorenem vollständigem Trainingsinput. Kein Anspruch auf Fortsetzung mitten in einem Worker-Fit.
- [x] P5 — reproduzierbares mobiles Browser-Lastprofil in Chromium bei 500/2.000/10.000 Bars. Physische Geräteprüfung bleibt eine Hosting-/Geräteabnahme, kein fehlender Code-Step.

### Merge- und Betriebsstatus

- [x] Feature-Branch vollständig getestet: GitHub Actions Lauf #51 erfolgreich (Node 22, Node 24, Browser-E2E, PHP/SQLite).
- [x] PR #14 nach `main` gemergt; Merge-Commit `01a32f23db9da7b0e24d679a2edb3b642dbf2783`.
- [ ] Main-Branch-CI nach Merge abschließen und grün bestätigen.
- [ ] Produktionshost konfigurieren: PHP `pdo_sqlite`, `QUANTTREND_SYNC_USERS` und dauerhaftes privates `QUANTTREND_SYNC_DIR` außerhalb DocumentRoot.
- [ ] Authentifizierten Produktions-Roundtrip (PUT → GET → Revision-Konflikt → JSON-Recovery) ausführen.
- [ ] Optional: physische iOS-/Android-Quota- und Performance-Abnahme. Mobile Chromium-Emulation ist bereits automatisiert.

**Statusdefinition:** Alle im Repository umsetzbaren Persistenz-, Sync-, Recovery- und Testschritte sind implementiert und gemergt. Die verbleibenden Punkte benötigen Zugriff auf die tatsächliche Hosting-Konfiguration bzw. physische Geräte. Sie werden nicht als abgeschlossen ausgegeben, bevor sie real ausgeführt wurden.
