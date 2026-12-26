# QuantTrend Research Lab

## Zweck und Grenze

Das Research Lab ist eine isolierte Shadow-Evaluation. Es verwendet vorhandene Out-of-sample-Prognosen aus dem produktiven Training und wertet diese in einem separaten Web Worker aus. Es trainiert keine neuen Produktionsmodelle und schreibt keine Wahrscheinlichkeiten, Parameter, Portfolio-Gewichte oder Handelsfreigaben zurück.

## Kandidaten

Das Protokoll `qt-research-shadow/1.3` präregistriert Asset, Engine-Version, Daten-Fingerprint, OOS-Holdout und Kandidatenliste. Es vergleicht fünf Basismodelle, statisches und regimeadaptives Ensemble, Log-Opinion-Pool, Median-Pool, entropiegewichteten Pool, uniforme Baseline, zwei Shrinkage-Varianten und zwei feste Temperaturtransformationen.

Metriken: LogLoss, Brier Score, ECE, Accuracy, Coverage, Selective Accuracy sowie Regime-Aufschlüsselung. Gepaarte Vergleiche gegen das statische Ensemble nutzen einen Moving-Block-Bootstrap mit zentrierter Nullverteilung, 2.000 Replikationen, 95-%-Perzentilintervall und Holm-Korrektur über sämtliche präregistrierten Nicht-Referenzkandidaten. Resampling-Blöcke dürfen keine Lücken in den ursprünglichen Bar-Indizes überqueren; ohne mindestens zwei gültige Blockstarts wird kein Bootstrap-Signal ausgegeben. Kandidaten mit weniger als 20 gepaarten Fällen bleiben mit p=1 in der Korrekturfamilie.

## Interpretation

- Der letzte chronologische Walk-forward-Block muss mit gültigen, ganzzahligen Grenzen präregistriert sein. Fehlende oder umgekehrte Grenzen brechen die Auswertung fail-closed ab; es gibt keinen Fallback auf sämtliche OOS-Daten.
- Doppelte Bar-Indizes und gepaarte Vergleiche mit unterschiedlichen Ziel-Labels werden abgewiesen. OOS-Reihen werden vor Blockresampling chronologisch sortiert.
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

`node tests/research-lab.test.js` deckt dynamische Kandidatenzahl, Holdout-Grenzen, doppelte Indizes, Label-Konsistenz, zentrierten Block-Bootstrap, Holm-Korrektur, unveränderte Eingabedaten und Deployment-Dateien ab. Der Browser-Persistenztest prüft zusätzlich die Prüfsummenvalidierung des separaten OHLCV-Bestands.


Protokoll 1.3 lehnt zusätzlich Wahrscheinlichkeitsvektoren ab, deren Komponenten nicht innerhalb einer Toleranz von 1e-5 zu 1 summieren. Ungültige Vektoren werden nicht stillschweigend auf den Simplex umnormiert. Persistierte Research-Historie und Ergebnisfelder werden vor HTML-Ausgabe typgeprüft und escaped.
