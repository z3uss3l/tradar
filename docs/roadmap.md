# Aktive technische Roadmap

## P0 – Daten- und Betriebsintegrität

- Verfügbarkeit echter Kursreihen für das ETF-Universum end-to-end verifizieren.
- Datenabdeckung, Provider-Fallbacks, Zeitstempel und Split-/Dividendenbehandlung pro Asset sichtbar halten.
- Hosting-Konfiguration für optionale JSON-Synchronisierung und persistentes privates Datenverzeichnis prüfen.
- Vorhandene Produktionsdaten auf mögliche Altbestände aus einer früheren SQLite-Synchronisierung prüfen; keine automatische Migration ohne gesicherten Bestand.

## P1 – Forschungs- und Modellvalidierung

- Modellvergleiche strikt auf identischen, zeitlich sauberen OOS-Fenstern durchführen.
- Prequentiale Kalibrierung, Conformal-Coverage und Drift getrennt von Renditekennzahlen überwachen.
- Fractional Differentiation, CUSUM, HMM und adaptive Ensemble-Komponenten durch Ablation gegen eine unveränderte Baseline prüfen.
- Frühere Gesprächsnotizen zu Online-Hedge-Ensemble und Lévy-Area-Path-Signature gegen konkrete Quellcode-/Commit-Artefakte abgleichen; sie sind im aktuellen Main-Stand nicht nachgewiesen.
- Keine automatische Promotion neuer Modellvarianten.

## P2 – Wartbarkeit

- Grosse Inline-Bereiche in `index.html` nur entlang getesteter, stabiler Schnittstellen extrahieren.
- Async-Operationen mit einheitlichem Ownership-, Cancellation- und Cleanup-Modell verwalten.
- Regressionstests für jede extrahierte Grenze beibehalten; gespeicherte State-Kompatibilität nicht stillschweigend brechen.

## Abnahmekriterien

- Keine synthetischen Kursdaten im produktiven Datenpfad.
- Keine Änderung an Produktionswahrscheinlichkeiten ohne reproduzierbaren OOS-Nachweis.
- Alle relevanten CI-Jobs grün.
- Kein Order-Execution-Pfad.
- Release- und Deployment-Status getrennt von lokalen Testergebnissen dokumentieren.
