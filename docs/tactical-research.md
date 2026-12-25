# Tactical research and implementation provenance

Research snapshot: 2026-12-25. This document records architectural patterns reviewed for QuantTrend Tactical. It is not a claim that external frameworks were installed or that their performance claims were independently reproduced.

## Repositories reviewed

| Project | Main technical contribution | License observed | QuantTrend decision |
|---|---|---|---|
| [Microsoft Qlib](https://github.com/microsoft/qlib) | Loosely coupled data, features, models, portfolio construction, backtesting and workflow tracking; factor research and drift-aware modeling | MIT | Adopt modular pipeline boundaries, experiment reproducibility and factor/portfolio separation. Do not import its large Python runtime into the browser app. |
| [skfolio](https://github.com/skfolio/skfolio) | Risk models and portfolio optimization with cross-validation, shrinkage, risk budgeting, stress testing and scikit-learn conventions | BSD-3-Clause | Adopt explicit risk-model interfaces, constrained allocation and stress-test concepts. Independent JavaScript implementation first; no solver dependency. |
| [QuantConnect LEAN](https://github.com/QuantConnect/Lean) | Multi-asset engine, brokerage abstraction, order/fill modeling, portfolio state and event-driven simulation | Apache-2.0 | Adopt instrument/venue abstraction and separation of signal, risk, portfolio and execution simulation. No live execution integration. |
| [NautilusTrader](https://github.com/nautechsystems/nautilus_trader) | Deterministic event-driven architecture, explicit instrument identity, quote/trade data types, cache and research/simulation/live semantic consistency | LGPL-3.0 | Adopt event-time discipline, quote freshness, venue identity and deterministic state transitions. Avoid copying code or linking the library into this app. |
| [ml4t-backtest](https://github.com/ml4t/backtest) | Event-driven fills, bid/ask-aware execution, explicit accounting, portfolio constraints, parity checks and reproducible artifacts | MIT | Adopt quote-aware cost accounting, exit-first/next-bar semantics as future simulator requirements, and auditable run artifacts. |
| [Investing Algorithm Framework](https://github.com/coding-kitties/investing-algorithm-framework) | Vector research followed by event-driven validation, confluence cards, decision traces, scenario tests, walk-forward and Monte Carlo | License file must be rechecked before any source reuse | Adopt confluence evidence/veto structure, vector-to-event validation stages and scenario-based test design. No code copied. |
| [Freqtrade](https://github.com/freqtrade/freqtrade) | Explicit dry-run, backtest/live path, configurable fees/slippage, strategy plugins and walk-forward-style tuning | GPL-3.0 | Adopt dry-run/production separation and execution-cost stress scenarios. No code copied and no crypto execution stack. |

## License and code-reuse policy

The current Tactical core is an original implementation. No source files, function bodies, or nontrivial code fragments were copied from the repositories above. The implementation uses independently written JavaScript based on general, documented engineering concepts and standard financial formulas.

For future reuse:
- MIT, BSD-3-Clause and Apache-2.0 code may be considered only after checking the exact file-level notices, dependency licenses, attribution and patent/NOTICE obligations.
- LGPL-3.0 components require a separate linking/distribution review; they are not copied into this repository.
- GPL-3.0 code is excluded from direct reuse in this project unless a deliberate licensing decision is made.
- A public repository, public API, paper, README or observed product behavior is not permission to copy source code.
- Proprietary algorithms are not reverse-engineered from confidential material. Only independently documented public concepts or independently derived mathematical methods are implemented.
- Keep a provenance note for every borrowed code component and preserve required notices.

## Patterns translated into the first implementation

The Tactical core and user interface introduce:
- Instrument identity and type validation, including bond maturity, coupon and issuer credit-rating fields.
- Quote-aware execution cost estimates using bid/ask, fixed per-order fee, FX and other basis-point costs.
- Separate sale and purchase legs for a switch; tax remains explicitly unknown rather than being fabricated.
- Fail-closed data gates for bar count, chronological OHLC history, quote age, spread and verified bid/ask status.
- Net-advantage and hold-versus-switch hurdles, with a configurable cost multiplier.
- Explainable opportunity scoring with hard vetoes; a score can never override a failed data or cost gate.
- Explicit manual-only output and no order-execution capability.

The default broker is ING Direkt-Depot (ING-DiBa). A normal online order is modeled as EUR 4.90 plus 0.25% of order value, capped at EUR 69.90 per order. The default venue fee is EUR 0 and therefore represents ING Direkthandel only; exchange-specific venue fees must be passed explicitly (Xetra: EUR 2.90 per order; selected other German venues: EUR 1.90). For short-term or small-ticket decisions, the cost comparator also supports ING ETF savings-plan purchases at EUR 0 execution fee and EUR 0 venue fee, but only when the exact instrument is explicitly verified as savings-plan eligible and the selected execution is actually a savings-plan run. The ordinary sell order remains chargeable. This route is not treated as an instant one-off market order. Product spreads, FX costs, product costs, promotions and customer-specific tax effects remain separate and must be verified; no discount is assumed by default.

## Deliberate non-goals

- No broker API, credential handling, order submission, or automatic rebalancing.
- No recommendation generated from missing, stale or indicative-only quotes. Non-EUR instruments remain blocked until a verified FX conversion and the applicable ING currency-conversion costs are available.
- No assumed broker-independent spread constant. The scanner must use timestamped bid/ask quotes for the exact tradable instrument and venue.
- No automatic conversion of bond-fund yield into a guaranteed return.
- No promotion of a scoring model to production without chronological out-of-sample and prospective shadow validation.

Official broker fee reference (checked 25 December 2026): [ING Direkt-Depot – Konditionen und Ordergebühren](https://www.ing.de/sparen-anlegen/direkt-depot/konditionen/). Standard online order: EUR 4.90 + 0.25% of order value, maximum EUR 69.90; venue fees range from EUR 0 (Direkthandel) to EUR 14.90 depending on venue. The code defaults to Direkthandel's zero venue fee and requires explicit venue-fee input for exchange orders. Eligible ETF savings-plan purchases have a separate, explicitly gated zero-execution-fee path; normal purchases and sales retain the regular fee model. These are configurable estimates, not a live broker integration.

## Remaining research and implementation work

1. Refresh ING's official fee schedule and product-specific trading conditions before displaying a cost estimate; distinguish Direkthandel, Xetra and other venues, ETF promotions and individual Investing-Programm benefits.
2. Build an instrument master with ISIN, venue, currency, instrument type, maturity, coupon, issuer, rating, distribution policy and tradability metadata.
3. Add source adapters for timestamped bid/ask quotes and historical bars; do not infer executable quotes from daily close prices.
4. Implement bond cash-flow/yield-to-maturity calculations with accrued interest and redemption assumptions.
5. Add event-driven portfolio simulation with next-available quote execution, partial-fill and market-hours constraints.
6. Validate fee and spread calculations against manually reconstructed sample orders and the broker's actual execution confirmations. Confirm savings-plan eligibility and actual execution type for each ISIN before applying the zero-fee route.
7. Add a shadow candidate ranking only after the instrument master, quote adapters, FX conversion and chronological out-of-sample validation are complete.

## Test command

    node --test tests/tactical-core.test.js

The Tactical UI is a manual cost/data-quality gate, not a production signal generator. Passing tests establish deterministic calculation and veto behavior, not data coverage, broker quote availability, investment performance or profitability.
