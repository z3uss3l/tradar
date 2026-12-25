# QuantTrend Research Lab

## Zweck und Grenze

Das Research Lab ist eine isolierte Shadow-Evaluation. Es verwendet vorhandene Out-of-sample-Prognosen aus dem produktiven Training und wertet diese in einem separaten Web Worker aus. Es trainiert keine neuen Produktionsmodelle und schreibt keine Wahrscheinlichkeiten, Parameter, Portfolio-Gewichte oder Handelsfreigaben zurück.

## Kandidaten

Das Protokoll `qt-research-shadow/1.1` präregistriert Asset, Engine-Version, Daten-Fingerprint, OOS-Holdout und Kandidatenliste. Es vergleicht fünf Basismodelle, statisches und regimeadaptives Ensemble, Log-Opinion-Pool, Median-Pool, entropiegewichteten Pool, uniforme Baseline, zwei Shrinkage-Varianten und zwei feste Temperaturtransformationen.

Metriken: LogLoss, Brier Score, ECE, Accuracy, Coverage, Selective Accuracy sowie Regime-Aufschlüsselung. Gepaarte Vergleiche gegen das statische Ensemble nutzen einen zirkulären Block-Bootstrap mit 95-%-Perzentilintervall. Der zweiseitige p-Wert wird aus der um den beobachteten Effekt zentrierten Bootstrap-Fehlerverteilung gegen H0: Δ LogLoss = 0 berechnet; die Holm-Korrektur umfasst alle auswertbaren Kandidatenvergleiche.

## Interpretation

- Der letzte chronologische Walk-forward-Block ist nur dann ein unabhängiger Holdout, wenn er nicht bereits betrachtet oder zur Modellauswahl genutzt wurde. Fehlen gültige Holdout-Grenzen, bricht das Research Lab ab, statt stillschweigend alle OOS-Zeilen als Holdout zu behandeln.
- Bootstrap-Intervalle und p-Werte sind Näherungen; abhängige Kandidaten und wiederholte Auswertung verhindern pauschale Signifikanzbehauptungen. Eingabereihen werden nach eindeutigen OOS-Indizes sortiert; doppelte Indizes, widersprüchliche Zielklassen und ungültige Wahrscheinlichkeitsvektoren werden verworfen bzw. fail-closed abgelehnt.
- Wahrscheinlichkeitsgüte ist kein Renditenachweis.
- Keine automatische Modellpromotion. Ein Produktionswechsel benötigt eine getrennte prospektive Shadow-Periode und explizite Freigabe.
- Hypothesenregister: A (direkt falsifizierbar), B (Operationalisierung erforderlich), C (derzeit nicht falsifizierbar). C-Hypothesen erhalten keine numerische Qualitätsbewertung.

## Persistenz und Integrität

Hypothesen, abgeschlossene/abgebrochene Läufe und Prüfsummen werden im versionierten lokalen Anwendungszustand gespeichert. `inputDigest` bindet die exakte an den Worker übergebene OOS-Eingabe; `preregDigest` bindet Protokollversion, Asset, Daten-Fingerprint, Engine-Kompatibilitätsversion, Holdout-Grenzen und Kandidatenliste. `resultDigest` bindet das Ergebnis; `recordDigest` verbindet diese Prüfsummen mit dem Laufstatus. SHA-256-Prüfsummen belegen lokale Konsistenz, aber keine Manipulationssicherheit gegenüber Geräteinhabern oder einen externen Zeitstempel.

## Ressourcen

Der Worker wird nur beim Start einer Evaluation erzeugt und nach Abschluss oder Abbruch beendet. Es werden kompakte OOS-Reihen verarbeitet; OHLCV- und Feature-Matrizen werden nicht dupliziert. Der Hauptthread führt keine Bootstrap-Schleifen aus.

## Tests

`node tests/research-lab.test.js` deckt Kandidatenzahl, Metriken, reproduzierbaren Block-Bootstrap, zentrierten Nulltest, Holm-Korrektur, unveränderte Eingabedaten, ungültige Wahrscheinlichkeiten, fehlende Holdout-Grenzen, doppelte Indizes, widersprüchliche Zielklassen und Deployment-Dateien ab.
