# QuantTrend next steps — research, performance, and durable recovery

**Status:** implementation roadmap, not a claim that external methods improve returns. Prepared 2026-12-10 from the current `main` snapshot (`a2fd24056d0265ee503a412d780624efc077152e`) and public GitHub repository metadata. Re-check upstream release notes and commit diffs before implementation; stars and recent pushes are not evidence of method quality.

## Executive direction

Keep QuantTrend's browser-first, local inference and conservative decision gates. Do not import a trading framework or add a new model family just because it is available upstream. The highest-value next work is operational correctness:

1. Durable, versioned state + training checkpoints, with an external server handler and explicit conflict resolution.
2. Deterministic interruption/resume and fault-injection tests before optimizing training algorithms.
3. Profile known hot loops, then remove duplicate work using shared per-run results and indexed data structures.
4. Evaluate any research method as a separately reported, purged chronological experiment; never promote on in-sample fit or a single synthetic smoke test.

No method below should change BUY/SELL thresholds, safety gates, probability vectors, or live execution behavior without an independent decision and validation plan.

## Upstream scan (activity observed 2026-12-10)

| Project | Public repository signal | Concepts worth studying | Do not transplant blindly |
|---|---|---|---|
| [Freqtrade](https://github.com/freqtrade/freqtrade) | 57.8k stars; pushed 2026-12-10; GPL-3.0 | Lookahead/recursive-analysis checks, reproducible strategy testing, explicit data and execution boundaries | Crypto exchange adapters, bot/live-order path, Python dependencies, GPL code |
| [NautilusTrader](https://github.com/nautechsystems/nautilus_trader) | 32.2k stars; pushed 2026-12-10; Rust core; LGPL-3.0 | Deterministic event ordering, replayable event streams, explicit instrument/execution state | Full event-driven execution engine, Rust/Python stack, order routing; QuantTrend explicitly does not execute orders |
| [Microsoft Qlib](https://github.com/microsoft/qlib) | 51.0k stars; pushed 2026-12-09; MIT | Separation of point-in-time data, fit/transform phases, experiment/artifact provenance | Large data/model platform and configuration-driven code execution; preserve the current browser-only deployment option |
| [skfolio](https://github.com/skfolio/skfolio) | 2.7k stars; pushed 2026-12-10; BSD-3-Clause | Estimator/pipeline composition, portfolio risk models, walk-forward validation and stress tests | Another optimizer alongside the existing IDM and shrinkage ERC arms before a common OOS comparison |
| [vectorbt](https://github.com/polakowo/vectorbt) | 10.1k stars; pushed 2026-11-28; repository reports a nonstandard/other license | Array-oriented computation, caching, batching and avoiding repeated parameter work | Copying source without a license review; large broadcast tensors that increase mobile peak memory |
| [PyBroker](https://github.com/edtechre/pybroker) | 3.7k stars; pushed 2026-12-08; Apache-2.0 with Commons Clause per its README badge | Walk-forward training, cache/reuse of data and model artifacts, bootstrap evaluation | Numba/NumPy runtime or its licensing terms; no evidence that importing it helps this plain-JS app |

**Research rule:** these are architecture/method references. Before adapting code, inspect the exact upstream release/commit, tests, assumptions and license. Prefer an independent small implementation of a well-specified method over code copying. Record source, version/commit, license, adaptation, and test evidence in the audit documentation.

## Architecture fit and non-duplicative choices

### Keep, consolidate, and measure

- Keep the existing five-model engine, causal feature construction, purged walk-forward evaluation, OOS metrics, current-result checks, event guard and risk gates. They serve different purposes and should not be removed merely because they are expensive.
- Keep adaptive ensemble, conformal audit, IDM and shrinkage ERC as **research/comparison arms**, not as four interchangeable production recommendations. They answer different questions; report only when evidence and input requirements are met.
- Do not add a second correlation/dependency, volatility, bootstrap, portfolio allocator, or OOD implementation until a coverage matrix proves that its output is not already produced. Share common aligned-return and OOS input panels instead of recomputing them per renderer.
- Avoid rendering/calculating research panels on every UI render. Use explicit invalidation keys (asset, data fingerprint, model/result version, settings) and lazy computation; existing backtest memoization/cache patterns are a model to extend.
- Benchmark on a fixed fixture and representative large histories on a mobile browser. Record wall time, operation counts, peak heap where supported, and numerical equivalence/tolerances. An optimization is accepted only if outputs match and cancellation/error behavior is preserved.

### Highest-confidence algorithm cleanups to investigate

1. **One-pass rolling statistics.** Audit `dataset()` and research volatility paths for repeated `slice`, `map`, `mean`, `std`, sorting and percentile scans per bar. Replace repeated window recomputation with rolling sums/sums-of-squares and monotone deques for rolling extrema. For exact rolling medians/percentiles, use a tested two-heap/order-statistics structure only where profiles show benefit; do not silently approximate the feature definition. Compare every output with the current reference implementation on randomized and boundary fixtures, including missing factors and truncation/perturbation causality tests.
2. **Pre-index by timestamp/index.** Use maps or monotone cursors for joins and maturity lookups rather than repeated linear `.find()`/filter scans. Preserve strict `available_at`, label-end, embargo, and first-seen rules. Verify duplicate-date and revision behavior.
3. **Bounded top-k neighbors.** The current kNN/OOD/analog paths sort candidate distances even when only a small k is needed. A size-k max-heap can reduce selection from O(N log N) to O(N log k), with deterministic tie-breaks. Apply only where the complete ranking is not displayed or otherwise required; exact output parity is testable.
4. **Avoid quadratic repeated history filtering.** Adaptive ensemble and conformal routines repeatedly filter prior records for each time point. A cursor plus rolling queue and per-regime sufficient statistics can reduce repeated work, but only if maturity (`end < prediction index`) and rolling-window membership are maintained exactly. Add a slow reference oracle and compare every prediction's weights, evidence, threshold and set.
5. **Keep memory bounded.** Stream/partition large audits and checkpoint payloads; do not retain duplicate copies of bars, features, OOS rows, and JSON snapshots when immutable references or compact typed arrays suffice. Respect browser storage quotas and explicit maximum payload sizes.

These are candidates for profiling, not blanket rewrites. Favor incremental, independently measurable changes over merging multiple methods into one opaque score.

## Versioned temp-state, database synchronization, and training recovery

### Filename and schema convention

Use an explicit, deterministic filename such as **`tempstateversion12.4.1_06_2026.json`**: `tempstateversion` + application/engine version + `_` + two-digit month + `_` + four-digit year + `.json`. Compute the suffix from UTC at checkpoint creation. Keep `schemaVersion` separate from engine `appVersion`; do not infer compatibility from the filename. The filename is an artifact label, not a user/account identifier or a concurrency token.

A checkpoint envelope should include:

- `format`, `schemaVersion`, `appVersion`, `createdAt` (UTC), monotonic `revision`, `writerId`, and a checksum over canonical payload bytes;
- validated application state and data fingerprints;
- training run identity, asset, engine/config fingerprint, source/basis, bar/factor fingerprints, phase, completed fold/model, progress, and last valid result/checkpoint;
- status (`running`, `completed`, `cancelled`, `failed`) and diagnostic/error summary.

Do **not** save secrets, provider keys, session credentials, or executable code. Add payload/schema limits and reject malformed, incompatible, wrong-fingerprint or checksum-invalid checkpoints without replacing the last known-good state.

### Persistence and synchronization design

- Keep IndexedDB as the fast local/offline source; add a PHP handler outside `index.html` as the synchronization boundary. Use a durable transactional database (SQLite via PDO is an appropriate small self-hosted default) and a per-version JSON checkpoint file written atomically (temporary file + flush + rename). The database is the server's queryable durable record; the JSON file is a portable recovery artifact, not an alternative partially-written database.
- On load, fetch the authenticated user's server manifest/checkpoint and compare it with local IndexedDB. Choose the newer **valid** revision, then reconcile using a server transaction/compare-and-swap. Never trust wall-clock timestamps alone: browser clocks can drift. Use a monotonic revision/ETag and explicit conflict response; on concurrent divergent writes retain both versions or require a merge decision rather than silently dropping one.
- “Newer overwrites older” is safe only within one user/account and one logical state stream. Authenticate/authorize every read/write and isolate user IDs server-side. If the deployment has no authentication, keep persistence local-only; a shared anonymous endpoint risks leaking one user's market/research state to another.
- Never replace valid local data with a failed fetch, empty response, unsupported schema, invalid checksum, stale revision, or partial write. Surface sync status and preserve offline use. Use `Cache-Control: no-store`, strict content type, request-size limits, CSRF/origin protection appropriate to deployment, and rate limits.
- Treat a storage migration as explicit and testable. Keep old schema readable for migration; write the new schema only after validation and successful durable commit. Do not bump result compatibility just to rename files.

### Training progress / last valid state

The existing UI already has IndexedDB state persistence and a coalesced save queue; this is not yet a resumable training checkpoint. Worker progress messages alone are not sufficient to resume because the engine's model/search state and seeded RNG state must also be captured.

Implement in phases:

1. **Recovery baseline:** persist the last validated completed model result and current progress/status at safe boundaries (run start, completed fold/model, result commit, cancel/error). Keep the previous valid result until a complete new result passes all current validation.
2. **Resume contract:** define a serializable checkpoint for the worker: input fingerprints, exact config, phase/fold/model index, selected parameters/history, RNG state, and any partial accumulators required by that phase. Resume only if app/schema/engine/data/config fingerprints match exactly; otherwise offer a clean restart and retain the prior valid result.
3. **Atomic result commit:** store checkpoint and final result in one logical transaction/revision. A worker error or tab close must leave the preceding valid result recoverable. Cancellation should persist a cancelled checkpoint without presenting partial predictions as current.
4. **Multi-tab safety:** use a lease/lock plus compare-and-swap revision to prevent two tabs from advancing the same run concurrently. A stale writer must not overwrite a newer completed checkpoint.
5. **Retention:** retain the current and previous valid checkpoint plus a bounded audit trail; provide an explicit export/restore path and cleanup policy. Do not retain unbounded full snapshots on every progress tick.

## Delivery sequence / acceptance criteria

### P0 — safe persistence protocol

- Specify JSON envelope, canonical checksum, filename convention, revision semantics, authentication and payload limits.
- Add isolated PHP handler and SQLite schema/migrations; no database credentials or secrets in the browser bundle.
- Test older/newer revisions, same-time concurrent writes, corrupt JSON/checksum, schema mismatch, stale writer, offline server, DB failure, atomic file replacement, unauthorized cross-user access, and maximum payload.
- Acceptance: every failure leaves the last valid local and server records untouched; a valid newer record wins within its authorized state stream.

### P1 — resumable training

- Add worker checkpoint messages only at deterministic safe boundaries and persist the last valid result separately from in-progress state.
- Test reload/worker termination at each phase, cancel, storage quota error, changed engine/data/config fingerprints, and successful resume against uninterrupted output.
- Acceptance: resumed run is deterministic and equivalent to uninterrupted output; incomplete/corrupt results never become current.

### P2 — profile-driven performance

- Capture baselines for dataset generation, each model/fold, portfolio render, adaptive/conformal diagnostics, OOD scoring and serialization at 500/2,000/10,000 bars (and realistic supported factor counts).
- Implement one candidate optimization at a time; include reference parity tests and causality tests.
- Acceptance: documented runtime/peak-memory improvement on target mobile devices, no material regression on desktop, no changed numerical decisions beyond declared floating-point tolerance.

### P3 — method promotions, if warranted

- Use frozen, chronological test periods not used for feature/model selection; purging/embargo and transaction costs remain identical across candidates.
- Compare proper probabilistic scores (LogLoss/Brier/calibration) and executable net-risk metrics, plus regime/stress slices and paired uncertainty intervals. Correct for multiple candidates/experiments and report null/insufficient evidence honestly.
- Promote no research arm based solely on synthetic-data tests or a backtest tuned on its evaluation window.

## Sources and license notes

- Freqtrade: https://github.com/freqtrade/freqtrade — GPL-3.0.
- NautilusTrader: https://github.com/nautechsystems/nautilus_trader — LGPL-3.0.
- Microsoft Qlib: https://github.com/microsoft/qlib — MIT.
- skfolio: https://github.com/skfolio/skfolio — BSD-3-Clause.
- vectorbt: https://github.com/polakowo/vectorbt — GitHub metadata reports `other`; inspect current LICENSE and applicable edition before reuse.
- PyBroker: https://github.com/edtechre/pybroker — README advertises Apache-2.0 with Commons Clause; review current legal terms before reuse.
- Existing QuantTrend research references: [Freqtrade lookahead analysis](https://www.freqtrade.io/en/stable/lookahead-analysis/), [Qlib](https://github.com/microsoft/qlib), [PyBroker](https://github.com/edtechre/pybroker), [skfolio](https://github.com/skfolio/skfolio), [vectorbt](https://github.com/polakowo/vectorbt), [NautilusTrader](https://github.com/nautechsystems/nautilus_trader).

**Evidence boundary:** repository activity is a snapshot from GitHub metadata on 2026-12-10. This document is a technical research plan, not a deployment, security audit, legal opinion, or evidence of strategy profitability.
