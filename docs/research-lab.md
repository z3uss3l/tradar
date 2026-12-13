# QuantTrend Research Lab

## Zweck und Grenze

Das Research Lab ist eine isolierte Shadow-Evaluation. Es verwendet vorhandene Out-of-sample-Prognosen aus dem produktiven Training und wertet diese in einem separaten Web Worker aus. Es trainiert keine neuen Produktionsmodelle und schreibt keine Wahrscheinlichkeiten, Parameter, Portfolio-Gewichte oder Handelsfreigaben zurück.

## Kandidaten

Das Protokoll `qt-research-shadow/1.0` präregistriert Asset, Engine-Version, Daten-Fingerprint, OOS-Holdout und Kandidatenliste. Es vergleicht fünf Basismodelle, statisches und regimeadaptives Ensemble, Log-Opinion-Pool, Median-Pool, entropiegewichteten Pool, neutrale Prior-Baseline, zwei Shrinkage-Varianten und zwei feste Temperaturtransformationen.

Metriken: LogLoss, Brier Score, ECE, Accuracy, Coverage, Selective Accuracy sowie Regime-Aufschlüsselung. Gepaarte Vergleiche gegen das statische Ensemble nutzen einen zirkulären Block-Bootstrap mit 95-%-Intervall und Holm-Korrektur über die Kandidatenvergleiche.

## Interpretation

- Der letzte chronologische Walk-forward-Block ist nur dann ein unabhängiger Holdout, wenn er nicht bereits betrachtet oder zur Modellauswahl genutzt wurde.
- Bootstrap-Intervalle und p-Werte sind Näherungen; abhängige Kandidaten und wiederholte Auswertung verhindern pauschale Signifikanzbehauptungen.
- Wahrscheinlichkeitsgüte ist kein Renditenachweis.
- Keine automatische Modellpromotion. Ein Produktionswechsel benötigt eine getrennte prospektive Shadow-Periode und explizite Freigabe.
- Hypothesenregister: A (direkt falsifizierbar), B (Operationalisierung erforderlich), C (derzeit nicht falsifizierbar). C-Hypothesen erhalten keine numerische Qualitätsbewertung.

## Persistenz und Integrität

Hypothesen, abgeschlossene/abgebrochene Läufe und Prüfsummen werden im versionierten lokalen Anwendungszustand gespeichert. SHA-256-Prüfsummen belegen lokale Konsistenz, aber keine Manipulationssicherheit gegenüber Geräteinhabern oder einen externen Zeitstempel.

## Ressourcen

Der Worker wird nur beim Start einer Evaluation erzeugt und nach Abschluss oder Abbruch beendet. Es werden kompakte OOS-Reihen verarbeitet; OHLCV- und Feature-Matrizen werden nicht dupliziert. Der Hauptthread führt keine Bootstrap-Schleifen aus.

## Tests

`node tests/research-lab.test.js` deckt Kandidatenzahl, Metriken, reproduzierbaren Block-Bootstrap, Holm-Korrektur, unveränderte Eingabedaten, ungültige Wahrscheinlichkeiten und Deployment-Dateien ab.
