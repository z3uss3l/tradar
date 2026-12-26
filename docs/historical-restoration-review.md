# Historische Wiederherstellungsprüfung – QuantTrend 12.5.33

## Bewertungsmaßstab

Historische Implementierungen werden nicht wegen ihres Alters oder Umfangs übernommen. Maßgeblich ist ein nachweisbarer Beitrag zu Prognosegüte, Preis-/Datenintegrität, statistischer Validität, Risikokontrolle, Reproduzierbarkeit, Ausfallsicherheit oder Ausführungsrealismus. Ein Modellname, zusätzliche Kennzahl oder größere Codebasis gilt nicht als Qualitätsnachweis.

## Übernommen und in den aktuellen Stand integriert

| Bereich | Historischer Stand / Fundstelle | Entscheidung und Begründung |
|---|---|---|
| Alpha Vantage Premium | Commits `9c637629` und `840d958b` (Full-History-Versuch, danach Free-Tier-Korrektur) | **Gezielt erweitert:** Free bleibt standardmäßig `compact`/raw. Ein ausdrücklich wählbarer Premium-Modus nutzt `TIME_SERIES_DAILY_ADJUSTED` und `outputsize=full`; OHLC wird aus dem Adjusted-Close-Faktor abgeleitet. Unvollständige Adjustment-Felder werden fail-closed abgelehnt. |
| Twelve Data | Historische MIC-/ISIN-Routen und `fix/twelve-data-isin-mic-regression` | **Gezielt erweitert:** XETRA-Symbol/MIC und ISIN-Fallback bleiben erhalten. Tagesdaten werden explizit mit `adjust=all` angefordert, damit Dividenden- und Splitbereinigung nicht dem Anbieter-Default überlassen bleibt. Inkrementelle Abrufe behalten die Adjustierung bei. |
| Research Lab | `audit/quanttrend-12.5.26`, `audit/quanttrend-12.5.27-reconciled`, `review/12.5.26-researchlab-integrity` | **Beibehalten, nicht zurückkopiert:** Protokoll 1.1, getrennte Eingabe-/Präregistrierungs-Digests, Ergebnis-/Record-Digests, zentrierter Bootstrap und Holdout-Prüfungen sind im aktuellen Main bereits vorhanden. Die aktuelle Lifecycle-/Recovery-Härtung ist weiter fortgeschritten. |
| Event Intelligence | `feat/event-intelligence-pit-sync` | **Beibehalten, nicht zurückkopiert:** Main enthält die Regex-Negationskorrektur, validierte Headline-Grenzen, gerichtete Netto-Rendite, Neutralitätsfilter und zusätzliche Event-Study-Regressionen. Der ältere Branch ist keine bessere Basis. |
| Tactical Research / ING Cost Gate | `feat/tactical-research-core`, `feat/tactical-ui-cost-gate-12-5-23-verified` | **Beibehalten, nicht zurückkopiert:** Die heutigen Module und Tests enthalten strengere Instrumentenidentität, echte und zeitlich gültige Bid/Ask-Quotes, Datenqualitäts-Vetos und Kosten-/Wechselhürden. Die älteren Branches sind an diesen Stellen schwächer. |
| Bridge, Relay und Persistenz | `feat/12.5.30-bridge-cache-freshness`, `feat/persistence-hardening-sync` | **Beibehalten, nicht zurückkopiert:** Main enthält die weiterentwickelte Bridge mit Cache-/Timezone-/Redirect-Schutz, Regressionstests und optionale abgesicherte State-Synchronisierung. |
| Prioritäts-ETF-Routing | `fix/priority-etf-history-routing`, `fix/twelve-data-isin-mic-regression` | **Beibehalten:** Symbol-/MIC-/ISIN-Routen, Mindesthistorie, Backfill-Abdeckung und Überlappungsvalidierung sind bereits in Main vorhanden. |

## Nicht übernommen / bewusst verworfen

| Historischer Bestandteil | Fundstelle | Entscheidung und Begründung |
|---|---|---|
| Vollständiger Rollback auf `recovery/restore-complete-quanttrend` | Branch-SHA `78742e3d` | **Verworfen:** Der Branch ist gegenüber Main zurückliegend und enthält keine eigenen Commits vor Main. Ein Rücksetzen würde spätere Integritäts-, Sicherheits- und Datenkorrekturen verlieren. |
| Alte Tactical-Implementierung als Ganzes | `feat/tactical-research-core` | **Verworfen:** Sie enthält nicht die heutigen strengeren Instrumenten- und Quote-Vetos. Nur fachlich sinnvolle Konzepte bleiben über die aktuellen Module erhalten. |
| Alte Research-Lab-/Event-Implementierungen als Ganzes | Audit-/Feature-Branches | **Verworfen:** Main enthält die relevanten Methoden bereits in weiterentwickelter Form; ein Cherry-Pick würde ältere Protokoll- und Prüfpfade zurückbringen. |
| Tote Portfolio-Zwischenvariable | Commit `c861db0c` | **Nicht wiederhergestellt:** Entfernte lokale Variable `oldResult` war nach dem Umbau ungenutzt; kein verlorener Portfolio- oder Prognosepfad. |
| Veraltete `returns()`-/`align()`-Hilfsfunktionen | Commit `2f510d7f` | **Nicht wiederhergestellt:** Die Abhängigkeitsanalyse berechnet gemeinsame Handelstage und logarithmische Renditen direkt in `pair()`; die entfernten Hilfsfunktionen sind redundant. |
| Inkompatible v12.0.7-Test-/Artefaktdateien | Commits `78742e3d`, `f25c0020`, `bcd9af93`, `f0aca13e` | **Nicht wiederhergestellt:** Historische Test-/Checksum-Artefakte wurden ausdrücklich als inkompatibel entfernt. Sie sind keine produktiven Funktionen und ersetzen nicht die aktuelle Regression-Suite. |
| Unvollständige Research-Lab-Runtime-Verdrahtung | Commits `cc7f9dfc`, `b714f773`, danach `7c72861c` | **Kein Rollback:** Die Zwischenversion wurde wegen unvollständiger Laufzeitintegration zurückgenommen; das isolierte Research Lab wurde anschließend wiederhergestellt und ist in Main vorhanden. |

## Noch nicht durch Live-Zugang belegbar

- Der Alpha-Vantage-Premium-Key und seine Berechtigung sind nicht in dieser Repository-Prüfung verfügbar. Die Premium-Auswahl ist deshalb explizit und standardmäßig deaktiviert; die API-Antwort muss die Berechtigung bestätigen.
- Twelve Data und Alpha Vantage wurden hier nicht mit persönlichen Schlüsseln live abgefragt. Unit-/Regressionstests belegen Request-Aufbau und Parserverhalten, nicht die tatsächliche Abdeckung einzelner ETF-Symbole oder die Verfügbarkeit des Tarifs.
- CI-Erfolg belegt keine produktive IONOS-/Render-Datenversorgung und keinen realen ETF-Kurslauf.
- Keine der Änderungen ist ein Renditenachweis. Prognoseverbesserungen müssen weiterhin leak-frei und out-of-sample gegen dieselbe Baseline gemessen werden.

## Versions- und Implementierungsstand

- Zielversion: **12.5.33**
- Die Änderungen bewahren Free-Tier-Default, Sitzungsschlüssel, Mindesthistorie, Backfill-/Overlap-Prüfungen, getrennte Datenquellen und die Grenze ohne Orderausführung.
- Tests für Provider-Routen, Adjustierungsbasis, Alpha-Parser und inkrementelle Requests wurden ergänzt. Der CI-Lauf muss nach dem Branch-Push noch erfolgreich abgeschlossen werden.
