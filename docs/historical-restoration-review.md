# Historische Wiederherstellungsprüfung – QuantTrend 12.5.33

## Bewertungsmaßstab

Historische Implementierungen werden nicht wegen ihres Alters oder Umfangs übernommen. Maßgeblich ist ein nachweisbarer Beitrag zu Prognosegüte, Preis-/Datenintegrität, statistischer Validität, Risikokontrolle, Reproduzierbarkeit, Ausfallsicherheit oder Ausführungsrealismus. Ein Modellname, zusätzliche Kennzahl oder größere Codebasis gilt nicht als Qualitätsnachweis.

## Übernommen und in den aktuellen Stand integriert

| Bereich | Historischer Stand / Fundstelle | Entscheidung und Begründung |
|---|---|---|
| Alpha Vantage Premium | Commits `9c637629` und `840d958b` (Full-History-Versuch, danach Free-Tier-Korrektur) | **Gezielt erweitert:** Free bleibt standardmäßig `compact`/raw. Ein ausdrücklich wählbarer Premium-Modus nutzt `TIME_SERIES_DAILY_ADJUSTED` und `outputsize=full`; OHLC wird aus dem Adjusted-Close-Faktor abgeleitet. Unvollständige Adjustment-Felder werden fail-closed abgelehnt. |
| Yahoo-Quota und inkrementelle adjustierte Historie | Commits `6cd31c8c`, `c578d46c`, `a7f67ae9`, `7e78da72` | **Gezielt übernommen:** query1/query2 teilen sich jetzt im Browser einen Yahoo-429-Circuit; adjustierte Yahoo-Bestände bleiben inkrementell kompatibel statt bei jedem Abruf einen vollständigen 5-Jahres-Backfill auszulösen. Eine adjustierte Bestandsreihe darf nicht durch raw/unknown ersetzt werden. Die providerweite serverseitige Relay-Quota aus `ad6ecb01` war bereits in Main vorhanden und wurde nicht erneut kopiert. |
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
- Tests für Provider-Routen, Adjustierungsbasis, Alpha-Parser, inkrementelle Requests, Yahoo-Circuit und Preisbasis-Downgrade wurden ergänzt. PR-CI #639 und der Post-Merge-Main-Lauf #640 waren erfolgreich (Regression Node 22/24, PHP-Persistenz 8.1/8.3). GitHub-Pages-Deployment #262 war erfolgreich. Der produktive IONOS-/Render-Livebetrieb und reale ETF-Providerantworten bleiben unbestätigt.

## Weitere geprüfte Branches und Regressionen

| Branch / Änderung | Befund im aktuellen Main | Entscheidung |
|---|---|---|
| `feat/qt12-beginner-ui-startup-recovery` | Startup-/Recovery-Oberfläche und Browser-Persistenztests sind vorhanden. | Nicht zurückkopiert; aktueller Lifecycle ist maßgeblich. |
| `feat/three-etf-dependency-diagnostics` | Abhängigkeitsanalyse mit gemeinsamen Handelstagen, logarithmischen Renditen, Beta und Lead-Lag ist vorhanden. | Beibehalten; ältere Branch-Version ist kein Ersatz für die aktuelle Implementierung. |
| `fix/priority-data-diagnostics-deeplinks` | Providerfehler, ETF-Diagnosecodes, priorisierte Refresh-Aktion und Asset-Deep-Links sind im Main und in Integrationstests abgedeckt. | Bereits integriert. |
| `fix/mobile-render-and-persistence-pressure` | Main enthält den serialisierten Trainingsstart, den ETF-Lauf-Vorrang und ein engeres 8-MiB-Limit für externe Antworten. | Bereits weiterentwickelt; keine Rückübernahme des älteren Patches. |
| `fix/checkpoint-retention-copy-and-ci-runtime` | Main verwendet Node 22/24, aktuelle Actions-Runtime und Checkpoint-/Persistenztests. | Bereits integriert. |
| `feat/quanttrend-12.4.2-versioned-checkpoints`, `feat/persistence-hardening-sync` | Versionierte Checkpoints, Fingerprints, Recovery-Prüfungen und optionale State-Synchronisierung sind vorhanden. | Bereits integriert; keine ältere Persistenzimplementierung zurücksetzen. |
| `fix/auto-refresh-training-crash`, `fix/training-start-concurrency-lock`, `fix/qt12-current-result-validation`, `fix/qt12-force-training-in-portfolio-run` | Diese Branches liegen hinter Main und enthalten keine zusätzlichen Commits, die gegenüber Main zurückzuholen wären. | Kein Rollback. |

Die Prüfung unterscheidet damit zwischen **historisch vorhanden**, **heute bereits integriert** und **tatsächlich fehlend**. Ein alter Branch wird nicht als fehlende Funktion gezählt, wenn Main die Funktion bereits in einer strengeren oder getesteten Form enthält.

## Technische Referenzen (am 26.12.2026 geprüft)

- Alpha Vantage: [API-Dokumentation](https://www.alphavantage.co/documentation/) – `TIME_SERIES_DAILY` Free/Premium-Ausgabegrößen und Premium-Status der adjustierten Daily-API.
- Twelve Data: [Preisadjustierung](https://support.twelvedata.com/en/articles/5179064-are-the-prices-adjusted) und [API-Parameter `adjust`](https://twelvedata.com/docs/momentum-indicators) – Tagesdaten standardmäßig splitbereinigt; `all` schließt Dividenden ein.

Die Anbieterreferenzen belegen den Request-Vertrag, nicht die Berechtigung oder Datenabdeckung eines individuellen API-Keys.
