# QuantTrend 12.5.48

## 12.5.48
- Tactical-Quote-Mittelpunkte sowie Kosten-, Switch- und Nettovorteilsberechnungen sind gegen numerischen Overflow abgesichert.
- ING-Handelsplatzkosten werden aus dem offiziellen Gebührenraster abgeleitet; unbekannte Handelsplätze und Gebührenkonflikte sperren die Berechnung. Für ETFs sind Direkthandel (0 €), Stuttgart (1,90 €) und Xetra (2,90 €) modelliert. München bleibt wegen zusätzlicher Courtage ausgeschlossen; Euwax und Frankfurt Zertifikate bleiben wegen zusätzlicher produktabhängiger Entgelte gesperrt. Fremdwährungsquotes benötigen mindestens 25 bp ING-Devisenkosten (0,25 %); niedrigere oder fehlende Annahmen werden fail-closed abgelehnt.
- Event API same-origin validation now trusts forwarded scheme/port only from explicitly configured `QT_TRUSTED_PROXY_CIDRS`; untrusted forwarded headers are ignored and malformed proxy configuration fails closed.
- Free-only production routing uses only display-capable public sources (Yahoo Finance/Stooq and Binance for BTC). Alpha Vantage Free and Twelve Data Basic are not used as market-data sources because of their history and display-license limits; no paid route is enabled.
- Twelve Data Basic is restricted to personal/internal use; external display to users of an app requires separate commercial rights. Because this deployment's access restriction and display authorization have not been verified, its route remains conservatively disabled.
- Previously persisted Twelve Data Basic datasets are also source-locked: they are hidden from the active data view and cannot supply model results or training, even if their volume field is missing. The original stored payload is retained until an eligible provider backfill replaces it.
- Alpha Vantage Free compact history is capped at 100 daily bars, while every QuantTrend training run requires at least 500. Its route is therefore disabled for all assets; the locally stored key is not used to install an unusable short history or to trigger a paid endpoint.
- Reverse-proxy origin checks accept an explicit `QT_PUBLIC_ORIGINS` list or Render's documented `RENDER_EXTERNAL_URL`; no undocumented proxy IP range is assumed.
- Alpha Vantage Free and Twelve Data Basic are completely disabled in production routing for every asset. Any future reactivation requires a separately reviewed history-depth, display-license, instrument-coverage and quota gate. Every adjusted OHLC input, including Yahoo/Alpha/Twelve-Data responses and manual imports, is stored without model-ready volume; legacy, imported and newly observed volume values are preserved separately in `rawVolumeArchive` with per-source provenance; unknown Twelve Data volume semantics are explicitly marked `unverified` and excluded from model features until a separately verified split-adjusted volume series is available. Adjusted Yahoo histories are fully backfilled (not incrementally merged) because corporate actions can revise older bars.
- npm package and lockfile metadata now match the deployed application release.

## 12.5.47
- On HTTPS hosting with the same-origin PHP relay, Yahoo Finance and Stooq market-data requests now use that relay automatically; no manual proxy URL is required. API-key requests remain direct and are never forwarded through the relay.
- Remote insecure HTTP origins show a blocking warning and disable Alpha Vantage/Twelve Data keys, temporary API-key input and private server synchronization. HTTPS, local files and loopback development remain supported.
- Static hosts without PHP retain the existing direct-provider fallback when the same-origin relay returns 404/405/501. Remote HTTP origins do not enable automatic relay routing; loopback development servers are allowed.

## 12.5.46
- Free-only provider access: Alpha Vantage and Twelve Data API keys persist locally in the browser; portable backups omit credentials.
- Added conservative per-key quota reservations (Alpha Vantage: 20 rolling 24-hour calls and 4/minute; Twelve Data Basic: 700/UTC-day credits and 7/minute). Failed/retried attempts count toward the local safety budget. Clearing browser site data also clears local keys and counters; usage from other apps/devices is not visible.
- Removed paid-tier routing and Twelve Data ISIN/add-on fallback. Free Alpha Vantage compact history remains unavailable for priority ETFs requiring at least 500 bars.


## 12.5.45
- Fixed provider-access diagnostics for German-listed ETFs: missing Twelve Data and Alpha Vantage keys are now surfaced when those providers are eligible.


Browserbasierte Research- und Entscheidungsumgebung für ETF- und Marktanalysen. QuantTrend trennt Prognose, Risikoanalyse und Entscheidung; es führt keine Orders aus.

**Aktueller Main-Stand:** 12.5.48
**Produktiver Einstiegspunkt:** `index.html`  
**Release-Prüfung:** Versionsangaben in der Anwendung und in dieser Dokumentation beziehen sich auf denselben Stand. Historische Modul-, Datenformat- und Archivversionen bleiben davon unabhängig.

## Release 12.5.44

- Die Auswahl Alpha Vantage Free/Premium wird als nicht geheime Provider-Einstellung dauerhaft gespeichert und nach dem Laden des Arbeitsstands wiederhergestellt.
- Änderungen am Alpha-Vantage-Zugang aktualisieren unmittelbar die Provider-Hinweise; API-Schlüssel selbst bleiben weiterhin ausschließlich sitzungsgebunden und werden nicht exportiert.

## Release 12.5.43

- Marktinstallationen werden jetzt erst nach erfolgreicher dauerhafter Speicherung als erfolgreich bestätigt.
- Schlägt IndexedDB-/localStorage-Persistenz fehl, werden der vorherige Datensatz und das vorherige Ergebnis im Arbeitsspeicher wiederhergestellt; Live-Fetch-Marker und UI-Nebenwirkungen werden nicht vorzeitig committed.
- Neue Regressionstests prüfen Rollback bei Schreibfehlern sowie erfolgreiche Speicherung und Ergebnisinvalidierung.
- Die Mindesthistorie von 500 Bars für Prioritäts-ETFs wird innerhalb von `install()` vor jeder Zustandsänderung geprüft; ein verkürzter Datensatz kann weder persistiert werden noch bestehende Ergebnisse invalidieren.

## Release 12.5.42

- Der Marktanbieter-Import übergibt die bereits validierte Börsen-Zeitzone jetzt auch an die Installation.
- Ein alter Zeitzonenwert eines gespeicherten oder importierten Datensatzes kann dadurch neue Provider-Bars nicht mehr mit einer abweichenden Tagesgrenze erneut validieren.
- Regressionstest sichert die durchgängige Weitergabe der Provider-Zeitzone vom Abruf bis zur Installation.

## Release 12.5.41

- Die lokale Market-Bridge verwirft jetzt vorhandene, aber ungültige Volumenwerte statt sie stillschweigend als fehlendes Volumen umzudeuten.
- Ausschließlich tatsächlich fehlende Volumenangaben bleiben `null`; gültige Null- und positive Volumenwerte bleiben erhalten.
- Regressionstests decken negative, nicht endliche, nicht numerische und boolesche Volumenwerte sowie legitime fehlende Werte ab.

## Release 12.5.40

- Der aktivierte OOD-Schutz blockiert Backtest-Einstiege jetzt bei fehlender, nicht endlicher oder außerhalb 0..1 liegender OOD-Skalierung.
- Ein OOD-Scale von null bleibt ein hartes Veto; gültige Werte zwischen null und eins reduzieren die Positionsgröße.
- Regressionstests decken fehlende, ungültige, blockierende, reduzierte und ausdrücklich deaktivierte OOD-Gates ab.

## Release 12.5.39

- Der Backtest-Horizont berücksichtigt jetzt zusätzlich die konfigurierte Ausführungsverzögerung.
- Verzögerte OOS-Einstiege werden nicht mehr vorzeitig am bisherigen Testende geschlossen.
- Regressionstests prüfen die vollständige Haltedauer bei 0, 1 und 2 Bars Ausführungsverzug.

## Release 12.5.38

- Nicht endliche Spread-/Altersberechnungen werden fail-closed abgelehnt.
- Regressionstests decken extreme endliche Bid-/Ask-Werte und den Schutz vor einem fälschlich als null ausgewiesenen Spread ab.

## Release 12.5.37

- Reverse-Proxy-Header werden in Event-API und State-Synchronisierung ausschließlich bei explizit freigegebenen `QT_TRUSTED_PROXY_CIDRS` ausgewertet.
- Die lokale HTTP-Ausnahme der State-Synchronisierung basiert auf der tatsächlichen Socket-Peer-Adresse (`REMOTE_ADDR`), nicht auf dem manipulierbaren `Host`-Header.
- Regressionstests decken direkte Header-Spoofing-Versuche, ungültige CIDR-Listen und explizit vertrauenswürdige Proxy-Verbindungen ab.

## Kernfunktionen

- Fünf lokale Basismodelle mit Walk-Forward-Validierung und kalibrierten Wahrscheinlichkeiten.
- Regimeadaptive Modellkombination, Conformal-/Unsicherheitsdiagnostik und kausale Marktmerkmale.
- ETF-Dashboard mit priorisierter Asset-Auswertung, Portfolio- und Risikobewertung sowie konservativem Backtest.
- Ereignis- und Nachrichtenanalyse mit Quellen- und Datenqualitätsdiagnostik.
- Lokale Persistenz mit versionierten Checkpoints, Integritätsprüfung und Wiederherstellung.
- Separater IndexedDB-Marktdatenbestand: historische OHLCV-Reihen werden einmalig übernommen, vor jeder Hydrierung strukturell und per Fingerprint geprüft und danach inkrementell fortgeschrieben; inkonsistente Datensätze werden fail-closed gesperrt.
- Research Lab v1.1 zur isolierten Shadow-Evaluation vorhandener Out-of-sample-Prognosen mit explizitem Holdout, gepaartem zentriertem Block-Bootstrap und Holm-Korrektur; keine automatische Modellpromotion.
- Optionale lokale Market-Data-Bridge sowie kontrollierter PHP-Relay für freigegebene öffentliche HTTPS-Datenquellen.
- Optionale private JSON-Synchronisierung über PHP; standardmässig deaktiviert.

## Repository-Struktur

| Pfad | Verantwortung |
|---|---|
| `index.html` | Browseranwendung und produktiver Modell-/Entscheidungsfluss |
| `research-lab.js`, `research-lab-worker.js` | isolierte Shadow-Evaluation im Web Worker |
| `tactical-core.js`, `tactical-ui.js` | ING-Tactical-Kern und sichtbare Kosten-/Datenprüfung mit manuell bestätigten echten Bid/Ask-Quotes; keine Orderausführung |
| `events.php`, `event_catalog.json` | Ereignisintelligenz und validierter Ereigniskatalog |
| `relay.php`, `relay-validation.php` | kontrollierter Same-Origin-Relay und strikt validierte Provider-Parameter für freigegebene HTTPS-Ziele |
| `state-sync.php` | optionale private State-Synchronisierung |
| `quanttrend_bridge.py` | lokale, read-only Daten-/Markt-Bridge |
| `start_quanttrend_bridge.sh`, `start_quanttrend_bridge.bat` | Startskripte für Linux/macOS-Shell und Windows |
| `backup.html` | browserseitiger Export und Wiederherstellung |
| `.github/workflows/` | Regressionstests und Deployment |
| `tests/` | automatisierte Engine-, UI-, Datenrouting-, Persistenz- und PHP-Tests |
| `docs/` | Architektur, Betrieb, Testberichte und archivierte Entwicklungsunterlagen |

## Lokale Bridge: Cache, Aktualisierung und Datenfrische

Die lokale Bridge cached validierte OHLCV-Reihen atomar und führt für unadjustierte Reihen inkrementelle Aktualisierungen mit überlappender Historie aus. Stimmen mindestens zwei überlappende Bars nicht in ihren OHLC-Werten überein, wird die Delta-Aktualisierung verworfen und die vollständige Historie neu geladen. Ein Full-Backfill ersetzt den Cache nur, wenn er jeden bisher gespeicherten Handelstag enthält und den bisherigen Zeitraum vollständig abdeckt; sonst bleibt der alte Bestand explizit stale. Adjustierte Yahoo-Reihen werden wegen rückwirkender Corporate-Action-Anpassungen stets vollständig neu geladen. Provider-Kontingente werden pro UTC-Tag lokal geführt. HTTP-429-Antworten lösen einen persistenten, providerbezogenen exponentiellen Cooldown mit Beachtung von `Retry-After` aus; während der Pause werden keine weiteren Provideranfragen gesendet. Yahoo-Zeitzonen werden mit Python `zoneinfo` ausgewertet; unter Windows muss bei fehlender IANA-Zeitzonendatenbank das Paket `tzdata` verfügbar sein (`python -m pip install tzdata`). Die Bridge fällt bei fehlender Zeitzone nicht stillschweigend auf UTC zurück. Ein Cache-Fallback wird im Antwortobjekt explizit als `stale` markiert; die Browseroberfläche lehnt solche Daten vor Installation und Training ab. Der PHP-Relay gibt weiterhin keine abgelaufenen Cache-Antworten als aktuelle Marktdaten aus.

## Robustheitskorrekturen in 12.5.36

- Research- und Trainings-Worker besitzen jetzt Fehlerkanäle für nicht deserialisierbare Nachrichten sowie Inaktivitäts-Watchdogs. Der Trainings-Watchdog wird bei Fortschrittsmeldungen zurückgesetzt; der Research-Worker wird nach 120 Sekunden ohne Abschlussmeldung beendet.
- Research-Abschlüsse bleiben auch bei fehlgeschlagenem SHA-256-Digest speicherbar. Digest- und Persistenzfehler werden explizit ausgewiesen; sie hinterlassen keinen unbehandelten Promise-Fehler und keinen dauerhaft blockierten Laufzustand.
- Bridge-Cache-Einträge mit ungültigen oder mehr als 60 Sekunden in der Zukunft liegenden Zeitstempeln werden verworfen.
- Yahoo-Tageskerzen werden anhand von `exchangeTimezoneName` auf den lokalen Handelstag der Börse abgebildet; die Zeitzone bleibt im Browser- und Bridge-Cache erhalten. Alte Yahoo-Bridge-Caches ohne Zeitzonenmetadaten werden einmalig verworfen und neu geladen; Stooq-Caches können ihre Börsenzeitzone aus dem Symbol ableiten.
- CSV-Import unterstützt deutsche Dezimalkommas und eindeutig gruppierte US-Werte wie `1,234.56`. Mehrdeutige Werte werden nicht automatisch als US-Tausender interpretiert.
- Inkrementelle Kursupdates prüfen OHLC-Überlappungen; ein ersetzender Full-Backfill muss zusätzlich jeden zuvor gespeicherten Handelstag enthalten.
- HTTP-429-Antworten erzeugen einen persistenten providerbezogenen Cooldown mit exponentiellem Backoff; lokale Wiederholungen während der Sperre verlängern sie nicht. Die lokale Bridge versieht jede Sperre zusätzlich mit einer Generation: ein parallel laufender erfolgreicher Abruf darf nur die beim Start beobachtete Generation zurücksetzen und kann eine neuere 429-Sperre nicht löschen.
- PHP-Relay-Cacheeinträge mit zukünftiger Änderungszeit werden verworfen; Diagnose-Rate-Limits verwenden private, begrenzte und fail-closed geprüfte Dateien.
- Ereignisstudien verwenden zweiseitige, zentrierte Block-Bootstrap-p-Werte; richtungsneutrale, sich aufhebende Ereignissignale gehen nicht in gerichtete Renditeauswertungen ein.
- Die Event-Intelligence-POST-Endpunkte begrenzen Anfragen auf 30 pro Client-IP und Minute. Der private, größenbegrenzte Zustand wird unter exklusivem `flock()` aktualisiert; beschädigte oder nicht verfügbare Speicherung wird fail-closed mit HTTP 503 behandelt, Überschreitungen mit HTTP 429 und `Retry-After`.

## Marktdatenversorgung und Mindesthistorie

Alle trainierbaren Assets benötigen mindestens 500 abgeschlossene Tagesbars. Alpha Vantage Free `TIME_SERIES_DAILY` mit `outputsize=compact` liefert höchstens 100 Bars; deshalb ist die Alpha-Vantage-Kursroute für alle Assets deaktiviert. Der lokal gespeicherte API-Key wird nicht für eine nicht trainierbare Kurzserie oder einen kostenpflichtigen `outputsize=full`-Abruf verwendet. Es gibt keine Premium-Route. Twelve Data Basic ist laut offizieller Tarifbeschreibung auf persönliche/interne Nutzung begrenzt; externe Anzeige für App-Nutzer erfordert eine gesonderte kommerzielle Berechtigung. Da eine solche Berechtigung und eine interne Zugriffsbeschränkung für dieses Deployment nicht nachgewiesen sind, bleibt Twelve Data Basic für alle Assets konservativ deaktiviert. Deutsche XETRA-Listings sind zusätzlich nicht im Basic-Marktumfang enthalten. Die lokal gespeicherten API-Keys bleiben erhalten, werden aber nicht für diese nicht zulässigen bzw. unzureichenden Kursrouten verwendet. Es gibt keinen kostenpflichtigen ISIN-/Add-on-Fallback. Die konservativen lokalen Quota-Ledger (20 Alpha-Vantage-Aufrufe pro rollierenden 24 Stunden/vier pro Minute; 700 Twelve-Data-Credits pro UTC-Tag/sieben pro Minute) bleiben als Schutz für eine mögliche spätere Freigabe bestehen. Beide Anbieter sind derzeit aus dem Produktionsrouting entfernt: Alpha Vantage Free liefert zu wenige Bars, Twelve Data Basic erlaubt keine externe Anzeige ohne gesonderte kommerzielle Berechtigung. Falls eine zulässige Route künftig aktiviert wird, werden Kontingentreservierungen mit Web Locks tabübergreifend serialisiert; ohne Web Locks wird fail-closed blockiert. Das lokale Ledger gilt nicht geräteübergreifend; der Anbieter erzwingt zusätzlich seine eigenen Kontingente. Sie erfassen keine Nutzung außerhalb dieser App oder auf anderen Geräten und werden beim Löschen der Website-Daten entfernt; sie sind daher eine konservative lokale Schutzschicht, keine globale Anbieterquoten-Garantie. Providerantworten unterhalb der Mindesthistorie werden nicht übernommen. Ein grüner CI-Lauf bestätigt keine Live-Datenverfügbarkeit; diese muss im Diagnoseprotokoll der Laufzeitumgebung nachgewiesen werden.

Die historische Wiederherstellungsprüfung und die begründeten Übernahme-/Verwerfungsentscheidungen stehen in [`docs/historical-restoration-review.md`](docs/historical-restoration-review.md).

## Entwicklung und Tests

Voraussetzungen: Node.js für JavaScript-Tests, PHP 8.1+ für PHP-Syntax- und Integrationstests. Der Browser-Persistenztest benötigt die in der CI installierten Playwright-Abhängigkeiten.

```bash
for file in tests/*.js; do node --check "$file"; done
node tests/qt12_decision_tests.js
node tests/qt12_dependency_tests.js
node tests/qt12_priority_tests.js
node tests/qt12_dashboard_integration_tests.js
node tests/quanttrend-adaptive.test.js
node tests/market-provider-routing.test.js
node tests/market-backup-freshness.test.js
node tests/research-lab.test.js
node --test tests/*.test.js
python3 -m unittest discover -s tests -p 'test_*.py'
php -l events.php && php -l relay.php && php -l state-sync.php
php tests/events-regression.php
php tests/state_sync_integration.php
```

Die CI führt zusätzlich den Browser-Persistenztest mit Playwright aus. Ein grüner Testlauf belegt technische Eigenschaften, nicht die Profitabilität einer Strategie. Live-Datenverfügbarkeit, Provider-Limits, API-Zugangsdaten und produktive Hosting-Konfiguration müssen separat in der jeweiligen Laufzeitumgebung geprüft werden.

## Sicherheits- und Entscheidungsgrenze

QuantTrend liefert Analysen und Entscheidungshilfen. Es besitzt keinen Order-Execution-Pfad. Optionale Server-Synchronisierung benötigt explizite Host-Konfiguration und private Zugangsdaten; es werden keine Standardtokens ausgeliefert. Die lokale Market-Data-Bridge bindet ausschliesslich an `127.0.0.1`, validiert Host, Origin und Provider-URLs und verfolgt keine Redirects; der PHP-Relay validiert Yahoo-Symbole nach URL-Decodierung und begrenzt die Abfrageparameter der Marktprovider. Das Apache-Image ergänzt grundlegende Response-Security-Header. Die State-Synchronisierung berücksichtigt bei Same-Origin-Prüfungen das vom TLS-terminierenden Proxy gesetzte öffentliche Schema und den öffentlichen Port. Der Relay teilt Yahoo-429-Backoff host- und symbolübergreifend, schützt sein Cache-Verzeichnis gegen Symlinks und erzwingt private Berechtigungen. Die State-Synchronisierung begrenzt bereits das Einlesen des Request-Bodys, lehnt unsichere Speicherpfade ab und prüft Modus 0700. Tactical-Opportunity-Scoring bleibt ohne vollständige Instrumentenidentität gesperrt; ungültige Kalenderdaten werden in der Event-Analyse nicht normalisiert.

### Event-API-Rate-Limit

Die rechenintensiven POST-Aktionen von `events.php` sind auf 30 Anfragen pro Client-IP und 60-Sekunden-Fenster begrenzt. Überschreitungen liefern HTTP 429 und `Retry-After`. Der gemeinsame Zustand liegt in einer privaten Datei außerhalb des Webroots (Verzeichnis-Modus 0700, Datei-Modus 0600), wird mit `flock()` serialisiert und ist auf 10.000 Client-Einträge bzw. 2 MiB begrenzt. Beschädigter Zustand, unsichere Dateirechte und Speicherfehler führen fail-closed zu HTTP 503. Die Begrenzung gilt pro Anwendungsinstanz, nicht als verteilter globaler Zähler über mehrere Replikate.

Direkte Client-Adressen werden aus `REMOTE_ADDR` übernommen. Reverse-Proxy-Header werden standardmäßig nicht vertraut. `X-Forwarded-For` der Event-API sowie `X-Forwarded-Proto` und `X-Forwarded-Port` werden nur ausgewertet, wenn `REMOTE_ADDR` zu einem explizit konfigurierten Netz in `QT_TRUSTED_PROXY_CIDRS` gehört. Die Variable muss als kommaseparierte CIDR-Liste ausschließlich die tatsächlichen Proxy-Adressen bzw. eng begrenzten Proxy-Netze enthalten; private Adressbereiche werden nicht pauschal freigegeben. Der Proxy muss die tatsächliche Client-IP an die rechte Seite der `X-Forwarded-For`-Kette anhängen. Für Same-Origin-Prüfungen auf TLS-terminierenden Hosts ist alternativ eine explizite Origin-Allowlist `QT_PUBLIC_ORIGINS` (kommaseparierte HTTPS-/HTTP-Origins ohne Pfad) vorgesehen. Auf Render wird `RENDER_EXTERNAL_URL` automatisch als öffentliche Origin-Allowlist berücksichtigt; zusätzliche Custom Domains müssen in `QT_PUBLIC_ORIGINS` stehen. Wenn weder diese Allowlist noch ein verifiziertes Proxy-CIDR konfiguriert ist, werden Forwarded-Header ignoriert und die Origin-Prüfung bleibt fail-closed.

### Relay-Diagnose

Der Endpunkt `relay.php?diagnostics=1` ist standardmässig deaktiviert. Für einen zeitlich begrenzten administrativen Diagnosezugriff muss serverseitig die Umgebungsvariable `QT_DIAGNOSTICS_TOKEN` mit mindestens 32 zufälligen Zeichen gesetzt werden. Der Token wird ausschliesslich als HTTP-Header `X-QuantTrend-Diagnostics-Token` übertragen, niemals als URL-Parameter. Der Endpunkt begrenzt erfolgreiche Diagnosezugriffe auf sechs Aufrufe pro Client und Minute. Ohne gesetzten Token antwortet der Endpunkt mit HTTP 404.

Beispiel für einen lokalen Token und einen manuellen Diagnoseaufruf:

```bash
# QT_DIAGNOSTICS_TOKEN zuvor im Hosting als geschützte Environment-Variable setzen.
# Für den manuellen Aufruf denselben Wert lokal sicher in die Shell übernehmen:
read -rsp "QT_DIAGNOSTICS_TOKEN: " QT_DIAGNOSTICS_TOKEN; echo
curl -H "X-QuantTrend-Diagnostics-Token: $QT_DIAGNOSTICS_TOKEN" \
  "https://trade.erdgebunden.de/relay.php?diagnostics=1&asset=SPY"
unset QT_DIAGNOSTICS_TOKEN
```

Der Token muss als geschützte Environment-Variable im Hosting hinterlegt werden. Er gehört weder in `index.html` noch in Browser-Storage, Logs oder URL-Parameter.

## Dokumentation

- [Research Lab](docs/research-lab.md)
- [Architektur](docs/architecture.md)
- [Aktive Roadmap](docs/roadmap.md)
- [Dokumentationsindex](docs/README.md)
- [Deployment mit GitHub Pages](docs/github-pages-deployment.md)
- [Archivierte Entwicklungsstände](docs/archive/)

Archivierte Release-Notizen, Audits und Testberichte dokumentieren historische Stände. Ihre Versionsnummern werden nicht auf die aktuelle Produktversion umgeschrieben.


## QuantTrend Tactical (initialer Kern)

Der unabhängige Tactical-Kern wird zunächst isoliert geladen und getestet. Er validiert Instrumentenstammdaten, echte Geld-/Briefkurse, Quote-Frische, Historienlänge, ING-Direkt-Depot-Ordergebühren, kostenfreie ING-ETF-Sparplankäufe (nur bei bestätigter Sparplanfähigkeit) und Wechselkosten. Fehlende Spreads oder Steuerwirkungen werden nicht erfunden. Die Tactical-Ansicht berechnet für das aktive ETF-Instrument Kauf-/Verkaufskosten und Break-even aus einer manuell übernommenen, ausdrücklich bestätigten echten Bid/Ask-Quote. Sie wandelt Modellwahrscheinlichkeiten nicht in erwartete Renditen um. Fehlende Stammdaten, Quotes oder Mindesthistorie sperren die Datenfreigabe. Sparplanfähigkeit wird nicht unterstellt. Es werden keine Orders ausgeführt. Forschungsgrundlagen, Lizenzprüfung und offene Integrationsschritte: [Tactical Research](docs/tactical-research.md).
