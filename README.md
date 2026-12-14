# QuantTrend 12.5.0

Browserbasierte Research- und Entscheidungsumgebung für ETF- und Marktanalysen. QuantTrend trennt Prognose, Risikoanalyse und Entscheidung; es führt keine Orders aus.

## Kernfunktionen

- Fünf lokale Basismodelle mit Walk-Forward-Validierung und kalibrierten Wahrscheinlichkeiten.
- Regimeadaptive Modellkombination, Conformal-/Unsicherheitsdiagnostik und kausale Marktmerkmale.
- ETF-Dashboard, Portfolio- und Risikobewertung sowie konservativer Backtest.
- Ereignis- und Nachrichtenanalyse mit Quellen- und Datenqualitätsdiagnostik.
- Lokale Persistenz mit versionierten Checkpoints, Integritätsprüfung und Wiederherstellung.
- Optionale private JSON-Synchronisierung über PHP; standardmässig deaktiviert.

## Repository-Struktur

| Pfad | Verantwortung |
|---|---|
| `index.html` | Browseranwendung und produktiver Modell-/Entscheidungsfluss |
| `events.php`, `event_catalog.json` | Ereignisintelligenz |
| `relay.php` | kontrollierter Same-Origin-Relay |
| `state-sync.php` | optionale private State-Synchronisierung |
| `quanttrend_bridge.py` | lokaler Daten-/Markt-Bridge-Prozess |
| `backup.html` | browserseitiger Export und Wiederherstellung |
| `.github/workflows/` | Regressionstests und Deployment |
| `tests/` | automatisierte Engine-, UI-, Persistenz- und PHP-Tests |
| `docs/` | Architektur, Betrieb, Testberichte und archivierte Entwicklungsunterlagen |

## Entwicklung und Tests

```bash
for file in tests/*.js; do node --check "$file"; done
node tests/qt12_decision_tests.js
node tests/qt12_dependency_tests.js
node tests/qt12_priority_tests.js
node tests/qt12_dashboard_integration_tests.js
node tests/quanttrend-adaptive.test.js
php -l events.php && php -l relay.php && php -l state-sync.php
php tests/events-regression.php
php tests/state_sync_integration.php
```

Die CI führt zusätzlich den Browser-Persistenztest mit Playwright aus. Ein grüner Testlauf belegt technische Eigenschaften, nicht die Profitabilität einer Strategie.

## Sicherheits- und Entscheidungsgrenze

QuantTrend liefert Analysen und Entscheidungshilfen. Es besitzt keine Orderausführung. Optionale Server-Synchronisierung benötigt explizite Host-Konfiguration und private Zugangsdaten; es werden keine Standardtokens ausgeliefert.

## Dokumentation

- [Research Lab](docs/research-lab.md)
- [Architektur](docs/architecture.md)
- [Aktive Roadmap](docs/roadmap.md)
- [Dokumentationsindex](docs/README.md)
- [Deployment mit GitHub Pages](docs/github-pages-deployment.md)
- [Archivierte Entwicklungsstände](docs/archive/)
