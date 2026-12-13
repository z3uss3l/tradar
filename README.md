# QuantTrend

Browserbasierte Research- und Entscheidungsumgebung für ETF- und Marktanalysen. QuantTrend trennt Prognose, Risikoentscheidung und Ausführung. Die Anwendung führt keine Broker-Orders aus.

## Funktionsumfang

- Fünf lokale Modellfamilien mit zeitlich geordnetem Training und Out-of-sample-Auswertung.
- Regimeanalyse, probabilistische Kalibrierung, Conformal Prediction und alternative Ensemble-Arme.
- Portfolio- und Risikobewertung einschließlich Kostenannahmen, Liquiditätsgrenzen und Drawdown-Kennzahlen.
- Ereignis- und Nachrichtenanalyse mit expliziter Quellen- und Datenqualitätsdiagnostik.
- Lokale Persistenz mit versionierten Checkpoints, Integritätsprüfung und Wiederherstellung.
- Research Lab für isolierte Shadow-Evaluation alternativer Modell- und Pooling-Varianten.
- Browserbasierte Bedienoberfläche; PHP-Endpunkte ergänzen serverseitige Ereignis-, Relay- und optionale Synchronisierungsfunktionen.

## Research Lab

Nach erfolgreichem Training kann ein separater Web Worker vorhandene OOS-Prognosen gegen bis zu 15 Kandidatenarme auswerten. Berichtet werden unter anderem LogLoss, Brier Score, ECE, Accuracy, Coverage sowie gepaarte Block-Bootstrap-Intervalle und Holm-adjustierte Vergleiche.

Hypothesen werden nach Evidenzklasse geführt: A (direkt falsifizierbar), B (explorativ und operationalisierungsbedürftig) und C (derzeit nicht falsifizierbar). Nicht falsifizierbare Ansätze erhalten keine künstlichen Gütewerte. Research-Ergebnisse verändern weder Produktionswahrscheinlichkeiten noch Handelsfreigaben; es gibt keine automatische Modellpromotion.

Details: [Research-Lab-Dokumentation](docs/research-lab.md).

## Architektur

- `index.html`: vollständige Browseranwendung einschließlich Modell-Worker und UI.
- `research-lab.js` / `research-lab-worker.js`: getrennte Shadow-Auswertung.
- `events.php`: serverseitige Ereignisklassifikation.
- `relay.php`: kontrollierter Same-Origin-Relay.
- `state-sync.php`: optionale private JSON-Synchronisierung mit Authentisierung und Revisionsprüfung.
- `quanttrend_bridge.py`: optionale lokale Marktdaten-Bridge.
- `event_catalog.json`: versionierter Ereigniskatalog.

## Start und Deployment

Die statische Oberfläche kann über einen lokalen HTTP-Server oder einen Webserver bereitgestellt werden. Für serverseitige Funktionen ist PHP 8.3+ mit cURL erforderlich.

Docker:

```bash
docker build -t quanttrend .
docker run --rm -p 8080:80 quanttrend
```

GitHub Pages veröffentlicht eine separate statische Variante. GitHub Pages führt kein PHP aus; `events.php`, `relay.php` und `state-sync.php` stehen dort nicht zur Verfügung. Der Pages-Workflow weist darauf hin und veröffentlicht nur die dafür vorgesehenen Frontend-Dateien. Die PHP-basierte Hosting-Instanz bleibt davon getrennt.

## Tests

```bash
node tests/research-lab.test.js
node tests/qt12_decision_tests.js
node tests/qt12_dependency_tests.js
node tests/qt12_priority_tests.js
node tests/qt12_dashboard_integration_tests.js
node tests/quanttrend-adaptive.test.js
php tests/events-regression.php
php tests/state_sync_integration.php
```

Der CI-Workflow führt die vorgesehenen JavaScript- und PHP-Regressionstests aus.

## Daten- und Evidenzgrenzen

- Prognosegüte ist nur anhand realer, korrekt zeitgestempelter und unangetasteter OOS-Daten zu beurteilen.
- Synthetische Fixtures dienen Funktionstests, nicht dem Nachweis von Rendite oder Prognosevorteilen.
- Fehlende oder unvollständige Kursdaten werden nicht durch erfundene Werte ersetzt.
- Research-Kandidaten bleiben experimentell, bis eine getrennte prospektive Shadow-Periode und eine explizite Freigabe vorliegen.
- Keine automatische Orderausführung und keine Garantie zukünftiger Ergebnisse.

## Lizenz und Nutzung

Dieses Repository ist ein technisches Research-Projekt. Vor produktiver Nutzung sind Datenanbieterbedingungen, Hosting-Sicherheit, Zugangsdatenverwaltung und die jeweils geltenden regulatorischen Anforderungen eigenständig zu prüfen.
