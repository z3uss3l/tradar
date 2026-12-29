# Phase-0-Baseline – QuantTrend 12.5.46

**Prüfdatum:** 2026-12-29  
**Repository:** `z3uss3l/tradar`  
**Prüf-Branch:** `audit/phase-0-baseline-12-5-46`  
**Ausgangsbranch:** `main`  
**Ausgangs-Commit:** `698ede41768b50d1699419f131824e25396fd233`  
**Projektversion:** `12.5.46`

> Dieser Bericht dokumentiert die bisher abgeschlossene Baseline-Prüfung. Er ist ausdrücklich kein vollständiges Security-Audit und keine Freigabe für produktive Handelsentscheidungen. Nicht durchgeführte Prüfungen werden als offen ausgewiesen.

## 1. Repository-Baseline

Die GitHub-API liefert für den Ausgangs-Commit einen vollständigen rekursiven Tree (kein abgeschnittener Tree).

| Merkmal | Ergebnis |
|---|---:|
| Getrackte Dateien | 57 |
| Testdateien | 23 |
| GitHub-Actions-Workflows | 2 |
| `index.html` | 1.044.256 Bytes |
| `events.php` | 75.817 Bytes |
| `quanttrend_bridge.py` | 34.542 Bytes |
| Version | 12.5.46 |
| Ausgangs-Commit | `698ede41768b50d1699419f131824e25396fd233` |

### Root-Inventar und Abhängigkeiten

Im geprüften Tree sind nicht vorhanden:

- `package.json`, `package-lock.json`, `pnpm-lock.yaml`, `yarn.lock`
- `requirements.txt`, `pyproject.toml`, `uv.lock`, `Pipfile` / `Pipfile.lock`
- `composer.json`, `composer.lock`
- `.gitignore`
- `.env`-Dateien
- eine Repository-Lizenzdatei

Die Python-Bridge importiert in der geprüften Datei ausschließlich Python-Standardbibliotheken. Die README weist auf das optionale Paket `tzdata` für Windows-Systeme ohne IANA-Zeitzonendatenbank hin. PHP verwendet im Repository keinen Composer-basierten Abhängigkeitsbaum.

**Einordnung:** Das Fehlen von Paketmanifesten ist bei der build-freien Browseranwendung nicht automatisch ein Fehler. Die CI installiert Playwright jedoch ad hoc mit `npm install --no-save playwright`, ohne eine im Repository festgeschriebene Version und ohne Lockfile. Damit ist die Browser-Testlaufzeit nicht vollständig reproduzierbar.

Das Fehlen von `.gitignore` ist ein Repository-Hygienerisiko: lokale Cache-, Test-, Build- oder Secret-Dateien werden nicht durch eine zentrale Ignore-Regel vor versehentlichem Commit geschützt. Es wurde im aktuellen Tree keine `.env`-Datei gefunden; das ersetzt keinen Secret-Scan.

**Korrektur nach der Baseline:** PR #55 hat inzwischen `.gitignore`, `package.json` und `package-lock.json` ergänzt. Playwright 1.66.1 ist als CI-only-Dev-Dependency exakt gepinnt; der Browser-Testlauf verwendet `npm ci`. Das ursprüngliche Fehlen der Manifeste bleibt als Befund des Ausgangs-Commits 12.5.46 dokumentiert, ist im aktuellen Main aber behoben.

Das Fehlen einer Lizenz ist für ein öffentlich sichtbares Repository relevant: Die öffentliche Lesbarkeit allein erteilt Dritten keine pauschalen Nutzungs-, Änderungs- oder Weiterverbreitungsrechte.

## 2. CI-Baseline

Für den Ausgangs-Commit wurden die beiden zugehörigen Push-Workflows abgefragt.

### QuantTrend Regression Tests

Workflow-Run: [52284570749](https://github.com/z3uss3l/tradar/actions/runs/52284570749)  
Ergebnis: **success**

Alle vier Jobs/Matrix-Ausführungen waren erfolgreich:

- Node.js 22: Regression, Browser-Persistenz, Security-Tests, Docker-Build und Fachtests.
- Node.js 24: dieselben Prüfgruppen erfolgreich.
- PHP 8.1: Syntax-, Event- und State-Sync-Integrationstests erfolgreich.
- PHP 8.3: Syntax-, Event- und State-Sync-Integrationstests erfolgreich.

### GitHub Pages Deployment

Workflow-Run: [52284570790](https://github.com/z3uss3l/tradar/actions/runs/52284570790)  
Ergebnis: **success**

Der statische Pages-Build und das Deployment waren erfolgreich.

**Grenze des Nachweises:** GitHub Pages ist ein statischer Frontend-Build. Der Workflow dokumentiert ausdrücklich, dass PHP-Endpunkte dort nicht ausgeführt werden. Der erfolgreiche Pages-Deploy beweist daher weder den Render-PHP-Betrieb noch die Live-Kursdatenversorgung. Nach dem Merge von PR #53 liefert die öffentliche Pages-Seite inzwischen die Version 12.5.46. Die PHP-Endpunkte `/events.php` und `/relay.php` sind dort nicht verfügbar (Abruf nicht gefunden); Pages bleibt daher ein statischer Frontend-Nachweis und kein vollständiges PHP-Deployment. Die Render-Preview liefert auch nach dem Main-Merge weiterhin `12.5.44`.

Die CI führt keinen vollständigen Live-Provider-Datenlauf aus. Sie prüft insbesondere keine Verfügbarkeit der externen Anbieter, keine aktuell gültigen API-Schlüssel und keine produktive Render-Konfiguration.

Im Repository existieren nur der Regressionstest-Workflow und der GitHub-Pages-Deployment-Workflow. Ein automatisierter Deploy-Workflow für die Hauptdomain `trade.erdgebunden.de` (IONOS) ist nicht vorhanden. Damit ist der in GitHub geprüfte `main`-Stand nicht automatisch mit dem IONOS-Produktionsstand synchronisiert. Die konkrete externe/manuelle Upload-Prozedur ist noch zu ermitteln.

## 3. Deployment-Architektur und Preview

### Render-Konfiguration

`render.yaml` definiert:

- Render Web Service
- Docker-Runtime
- Free-Plan
- Region Frankfurt
- Health-Check: `/events.php?action=health`
- Auto-Deploy bei Commit

Das Dockerfile basiert auf `php:8.3-apache` und kopiert die Browseranwendung sowie die PHP-Endpunkte in das Apache-Webroot.

**Betriebsgrenze:** Der konfigurierte Render-Service verwendet den Free-Plan. Render dokumentiert Free-Web-Services ausdrücklich als nicht für Produktion vorgesehen: Sie fahren nach 15 Minuten ohne eingehenden Traffic herunter, benötigen beim nächsten Request ungefähr eine Minute zum Aufwachen und besitzen ein ephemeres Dateisystem. Der beobachtete anfängliche HTTP-503 mit anschließend erfolgreichem Abruf ist mit einem solchen Cold Start vereinbar, beweist ihn aber nicht. Die Render-URL ist daher als Preview zu behandeln, nicht als produktiver Verfügbarkeitsendpunkt. Quelle: [Render – Deploy for Free](https://render.com/docs/free).

**Wichtige Feststellung:** `quanttrend_bridge.py` wird nicht in das Render-Container-Image kopiert. Die Bridge ist laut Architektur und UI eine optionale lokale Komponente. Ihr Fehlen im Render-Image ist deshalb für sich genommen kein Defekt und darf nicht als Ursache der Preview-Störung behauptet werden.

### Auffälliger Datenpfad für die Preview

Im Frontend ist das Feld `proxyUrl` optional und sitzungsgebunden. `fetchText()` verwendet den eingetragenen Proxy nur, wenn der Nutzer eine Proxy-URL konfiguriert hat. Die standardmäßigen Yahoo- und Stooq-Routen werden ansonsten direkt aus dem Browser aufgerufen.

Die PHP-Relay-Komponente ist im Render-Image vorhanden, wird durch den standardmäßigen Provider-Datenpfad aber nicht automatisch als Same-Origin-Relay ausgewählt.

Fundstellen am Ausgangs-Commit:

- `index.html:2397` – `fetchText()` und optionale Proxy-Verwendung
- `index.html:2444-2450` – automatische Provider-Reihenfolge
- `index.html:2466-2473` – Yahoo-, Stooq-, Alpha- und Twelve-Data-Routen
- `index.html:2480` – API-Key-Hinweise
- `Dockerfile` – PHP-Relay wird ausgeliefert

Die automatische Prioritätsroute verwendet bei konfiguriertem Twelve-Data-Key zunächst Twelve Data, danach Yahoo und Stooq. Alpha Vantage Free wird für die priorisierten ETFs wegen der maximal 100 Bars aus dem Compact-Endpunkt übersprungen.

**Prüfhypothese:** Der nicht automatisch genutzte Same-Origin-Relay kann bei einer Browser-Preview relevant sein, wenn Yahoo oder Stooq direkte Browserzugriffe per CORS blockieren oder anderweitig nicht erreichbar sind. Das könnte zu `NO_PRICE_DATA` beitragen. Die konkrete Ursache des fehlenden Kursdatenbestands in der Preview ist noch nicht nachgewiesen; dafür fehlen Browser-Netzwerkfehler und Provider-Antworten aus einer echten interaktiven Sitzung.

Die Live-Abfrage war zunächst mit HTTP 503 nicht abrufbar; ein erneuter Abruf lieferte anschließend die öffentliche HTML-Seite und beide Endpunkte. Die Root-Seite und `/VERSION` liefern `12.5.44`. Die Oberfläche zeigt weiterhin die Alpha-Vantage-Free/Premium-Auswahl und erklärt API-Keys als ausschließlich sitzungsgebunden. Im initialen HTML steht „Keine Zeitreihe“ und „Noch nicht trainiert“. `/events.php?action=health` antwortet mit `ok: true`, `quanttrend-events/11.3` und Katalog `11.3.0`. Damit ist der PHP-Health-Endpunkt erreichbar, aber die ausgelieferte Anwendungsversion ist nachweislich älter als `main` 12.5.46. Die Versionshistorie zeigt Release 12.5.45 in Commit `aefdbcea169aa28242c58aa49cedfc6280dcf4aa` und 12.5.46 in `698ede41768b50d1699419f131824e25396fd233`; die Render-`VERSION` liegt somit mindestens zwei Releases zurück. Der exakte Render-Deployment-Commit und der Grund, warum Render nicht auf den aktuellen Main-Stand aktualisiert hat, sind noch über die Render-Deployment-Historie zu verifizieren.

### Hauptdomain `trade.erdgebunden.de`

Die Hauptdomain liefert über HTTP die Oberfläche mit Versionsangabe **12.4.2**. Das initiale HTML zeigt „Keine Zeitreihe“ und „Noch nicht trainiert“. Der Health-Endpunkt antwortet mit `ok: true`, Event-Service `quanttrend-events/11.3` und Katalog `11.3.0`.

**P0-Sicherheitsbefund:** Der öffentliche Aufruf `/relay.php?diagnostics=1` lieferte ohne zusätzliches Diagnose-Token ein JSON mit Server- und Providerdiagnosen. Sichtbar waren unter anderem PHP-Version und verfügbare Transportfunktionen. Der aktuelle Main-Stand 12.5.46 verlangt an diesem Endpunkt dagegen `QT_DIAGNOSTICS_TOKEN` mit mindestens 32 Zeichen und verifiziert den Header `X-QuantTrend-Diagnostics-Token`; ohne Token ist der Endpunkt deaktiviert. Die Hauptdomain führt damit nachweislich eine ältere und weniger restriktive Relay-Version aus.

Die öffentliche Diagnoseprobe meldete für die priorisierten ETFs Yahoo HTTP 200 mit fünf Bars im Diagnosefenster sowie Stooq HTTP 200 ohne parsebare Bars. Das ist nur ein begrenzter Diagnoseabruf und kein Nachweis über die Verfügbarkeit einer vollständigen Fünfjahreshistorie.

Der HTTPS-Abruf der Hauptdomain schlug in externen Prüfdiensten fehl. Ein zusätzlicher SSL-Labs-Test (API-Scan, Status `READY`) prüfte beide aufgelösten Adressen (IPv4 und IPv6) und meldete für beide `Failed to communicate with the secure server`; es wurden keine Zertifikatsketten und keine TLS-Protokolle erkannt. Der HTTP-Aufruf war dagegen abrufbar und blieb auf HTTP, ohne dass eine HTTPS-Weiterleitung gemeldet wurde. Damit ist ein funktionierender TLS-Zugang derzeit nicht nachgewiesen und HTTPS für diese Domain praktisch nicht nutzbar. Wenn Nutzer die Anwendung über HTTP öffnen, können HTML/JavaScript und alle nicht zusätzlich geschützten Browserdaten auf dem Transportweg manipuliert oder mitgelesen werden. Bis zur Bereitstellung eines gültigen TLS-Zertifikats darf die Hauptdomain nicht als sichere Produktionsbereitstellung verwendet werden.

## 4. Produkt- und Implementierungsbefunde

### 4.1 Fail-closed-Verhalten bei fehlenden Kursdaten

Die Engine erzeugt bei fehlender Kursreihe explizit `NO_PRICE_DATA`, `NO_SIGNAL` und `NICHT BESTIMMBAR`. Bei fehlender oder nicht zum Daten-Fingerprint passender Modellberechnung wird ebenfalls kein gültiges Signal ausgegeben.

Die ETF-Gesamtauswertung verlangt mindestens 500 Bars und berechnet abhängig von Horizont und Fold-Anzahl eine gegebenenfalls höhere Mindesthistorie. Eine zu kurze Historie wird nicht stillschweigend trainiert.

Fundstellen:

- `index.html:3731-3745` – Ergebnis- und Handelsfreigabeprüfung
- `index.html:3813` – Mindesthistorie und Fail-closed-Behandlung

**Einordnung:** Das beobachtete UI-Verhalten ist mit der dokumentierten Sicherheitslogik vereinbar. Es ist nicht automatisch ein Modellfehler. Der vorgelagerte Datenversorgungsfehler bleibt dennoch ein Produktproblem, wenn Nutzer in der öffentlichen Preview keine echte Datenreihe beziehen können.

### 4.2 Free-only Provider-Routing

Der aktuelle Code erzeugt für Alpha Vantage den kostenlosen Endpunkt `TIME_SERIES_DAILY` mit `outputsize=compact`. Twelve Data wird über das Börsensymbol und MIC-Code angesprochen. Die automatische Prioritätsroute überspringt Alpha Vantage Free, wenn 500 Bars benötigt werden.

Fundstellen:

- `index.html:2447-2455`
- `index.html:2469-2473`
- `index.html:2522-2524`

Die bestehende Quota-Reservierung wird in `fetchText()` vor dem Provider-Request aufgerufen. Twelve-Data-Credits werden anhand der Anzahl angefragter Symbole gezählt.

**Grenze:** Der lokale Zähler ist kein globaler Anbieterzähler. API-Key-Nutzung außerhalb dieses Browserprofils, auf anderen Geräten oder nach Löschen/Manipulation des lokalen Speichers kann nicht erfasst werden. Die Quota-Schutzfunktion ist damit eine konservative lokale Schutzschicht, aber keine technisch absolute Garantie gegen Überschreitung des Providerkontingents.

### 4.3 Dokumentationsdrift – bestätigter Befund

Die README-Kopfzeile beschreibt Version 12.5.46 als Free-only. Der aktuelle Abschnitt „Marktdatenversorgung und Mindesthistorie“ beschreibt dagegen weiterhin:

- Alpha-Vantage-Premium-Zugang mit `TIME_SERIES_DAILY_ADJUSTED`
- Twelve-Data-ISIN-Fallback mit freigeschaltetem Add-on
- Premium-/ISIN-Routing als aktuellen Betriebsweg

Das widerspricht dem tatsächlichen 12.5.46-Code und den Release-Angaben am Anfang der README.

Fundstelle: `README.md:113-115`.

Die Release-Notizen zu 12.5.44 dürfen als historische Release-Dokumentation erhalten bleiben. Der aktuelle Abschnitt zur Marktdatenversorgung wurde im Audit-Branch an den Free-only-Stand 12.5.46 angepasst. Die historische Release-Notiz 12.5.44 bleibt erhalten.

### 4.4 Veraltete Test-Fixture – bestätigter Befund

`tests/market-provider-routing.test.js:102-104` konstruiert für den inkrementellen Alpha-Vantage-Test noch eine URL mit `TIME_SERIES_DAILY_ADJUSTED` und `outputsize=full`. Der aktuelle produktive Route-Builder liefert hingegen `TIME_SERIES_DAILY` und `outputsize=compact`.

Die bestehende Test-Fixture prüft zwar, dass das inkrementelle Fenster auf `compact` gesetzt wird, stellt aber nicht sicher, dass der Funktionsparameter dem aktuellen Free-only-Endpunkt entspricht.

Zusätzlich enthält derselbe Test noch einen historischen Kommentar zur Premium-OHLC-Anpassung. Die Parser-Unterstützung für bereits importierte Adjusted-Daten ist davon getrennt zu betrachten und darf nicht versehentlich entfernt werden.

**Einordnung:** Kein Nachweis, dass die aktuelle UI einen Premium-Endpunkt aufruft. Die Test-Fixture wurde im Audit-Branch auf `TIME_SERIES_DAILY` umgestellt und prüft jetzt explizit den Free-Endpunkt. Die Parser-Kompatibilität für bereits importierte Adjusted-Daten bleibt erhalten.

## 5. Security- und Dependency-Status

### Vollständiger Secret-Scan – abgeschlossen

Der neue Workflow [Secret history scan](https://github.com/z3uss3l/tradar/actions/runs/52551475457) hat mit Gitleaks 8.30.1 sowohl die vollständige erreichbare Git-Historie (`gitleaks git --log-opts="--all"`) als auch den aktuellen Dateibestand (`gitleaks dir`) geprüft.

**Ergebnis: keine Leaks gefunden.** Das Release-Archiv wurde vor Ausführung per SHA-256 verifiziert. Es wurden keine unredigierten Reports oder Scan-Artefakte veröffentlicht.

Der erste Versuch mit dem offiziellen Gitleaks-Action-Wrapper hatte nur den PR-Commitbereich geprüft und wird nicht als Full-History-Nachweis gewertet. Der danach implementierte CLI-Lauf ist der maßgebliche Scan.

### Dependency-Audit – JavaScript abgeschlossen

PR #55 hat Playwright 1.66.1 mit Lockfile eingeführt. Auf Node 22 und Node 24 liefen `npm ci` und `npm audit --audit-level=high` erfolgreich; beide Läufe meldeten **0 Schwachstellen**. Python-Bridge: nur Standardbibliotheken; `tzdata` bleibt ein optionaler Windows-Bedarf. PHP: kein Composer-Abhängigkeitsbaum vorhanden.

### Bereits durch CI geprüfte Bereiche

Die CI hat die vorhandenen Security-Regressionstests für PHP-Relay, State-Sync und lokale Bridge ausgeführt. Die Python-Tests und PHP-Integrationsprüfungen waren erfolgreich. Der Docker-Image-Build war erfolgreich. Nach PR #55 sind außerdem `actions/checkout`, `actions/setup-node`, `shivammathur/setup-php`, `actions/configure-pages`, `actions/upload-pages-artifact` und `actions/deploy-pages` in den Repository-Workflows auf vollständige Commit-SHAs gepinnt.

### Noch nicht ausgeführte Prüfungen

- Vollständiger Gitleaks-Scan des aktuellen Dateibestands.
- Gitleaks-Scan der vollständigen Git-Historie.
- Vollständige Dependency-Audit-Berichte.
- Prüfung der produktiven Render-Environment-Konfiguration.
- Live-HTTP-/TLS-/Header-Prüfung der Preview.
- Dynamische Prüfung der PHP- und Bridge-Endpunkte in der tatsächlichen Hosting-Umgebung.

Die Git-Historie wurde in dieser Umgebung nicht geklont. Ein lokaler Clone-Versuch scheiterte an fehlender DNS-Auflösung der Ausführungsumgebung. Die GitHub-API lieferte dagegen den aktuellen Commit-Tree und die Workflow-Ergebnisse.

**Wichtig:** Es wird daher kein „0 Secrets“-Ergebnis behauptet. Die Security-Baseline ist noch nicht abgeschlossen.

### Reproduzierbarkeit und Supply Chain

- CI installiert Playwright ohne festgeschriebene Version.
- Docker verwendet das veränderliche Basis-Image-Tag `php:8.3-apache`.
- OS-Pakete werden beim Build ohne Snapshot-/Versionsbindung installiert.
- GitHub Actions werden überwiegend über Versions-Tags statt vollständige Commit-SHAs referenziert.

Das sind Reproduzierbarkeits- und Supply-Chain-Härtungspunkte. Sie sind nicht automatisch bereits ausgenutzte Sicherheitslücken.

## 6. Repository-Governance und externe Vertrauenssignale

Die Repository-Metadaten zeigen zum Prüfzeitpunkt:

- öffentliches Repository
- keine veröffentlichte Lizenz
- null offene Issues
- null Stars und Forks
- GitHub Discussions deaktiviert
- Repository-Erstellung am 26.11.2026

Das passt zur Einschätzung, dass derzeit nur begrenzte unabhängige Community-Validierung sichtbar ist. Aufgrund des jungen Repository-Alters ist das kein Beleg für schlechte Softwarequalität oder unseriöse Absichten.

Die behauptete Hacker-News-/Scam-/Honey-Pot-Verbindung konnte mit den verfügbaren Suchergebnissen nicht einem konkreten Beitrag und diesem Repository zugeordnet werden. Die Behauptung bleibt unbestätigt und darf nicht als Tatsache übernommen werden.

## 7. Vorläufige Priorisierung

| Priorität | Befund | Status |
|---|---|---|
| P0 | Hauptdomain auf aktuellen Stand bringen und öffentlich erreichbaren Diagnose-Endpunkt schließen | Bestätigt: Hauptdomain 12.4.2; Diagnose-JSON ohne Token abrufbar |
| P0 | HTTPS/TLS der Hauptdomain reparieren und HTTP als unsicheren Zugriff behandeln | SSL Labs: IPv4 und IPv6 ohne TLS-Protokoll/Zertifikatskette; HTTPS nicht nutzbar |
| P1 | Live-Preview und tatsächliche Render-Datenversorgung reproduzieren | Teilweise: `/VERSION` und Health geprüft; Provider-Netzwerkpfad offen |
| P1 | Render-Deployment auf `main` 12.5.46 aktualisieren und Deployment-Ursache ermitteln | Bestätigter Versionsrückstand; Render-Dashboard/Deployment-Commit offen |
| P1 | Standardmäßigen Browser-Datenpfad und Same-Origin-Relay prüfen | Konkrete Prüfhypothese |
| P1 | Vollständigen Secret-Scan inkl. Historie durchführen | Abgeschlossen: Gitleaks 8.30.1, keine Leaks im erreichbaren Verlauf oder Dateibestand |
| P1 | Lokales Quota-Ledger auf Parallelzugriffe und Wiederherstellung testen | Offen |
| P2 | README-Marktdatenabschnitt an Free-only 12.5.46 anpassen | In PR #53 korrigiert und gemergt; CI erfolgreich |
| P2 | Veraltete Alpha-Test-Fixture auf Free-only-Endpunkt umstellen | In PR #53 korrigiert und gemergt; Node-22/24- und PHP-8.1/8.3-CI erfolgreich |
| P2 | Playwright-Version und Browser-Testlaufzeit reproduzierbar pinnen | In PR #55 behoben: Playwright 1.66.1, Lockfile, `npm ci`, Audit 0 Findings |
| P2 | Docker-Basisimage und GitHub-Actions-Referenzen härten | GitHub-Actions-Referenzen gepinnt; Docker-Basisimage/OS-Pakete noch offen |
| P2 | `.gitignore` ergänzen und lokale Artefakt-/Secret-Pfade schützen | Repository-Hygiene |
| P2 | Lizenzentscheidung dokumentieren | Governance offen |
| P3 | Hacker-News-/Namensverwechslungsbehauptung weiter verifizieren | Unbestätigt |

## 8. Nächste Arbeitsschritte

1. Hauptdomain sofort auf einen aktuellen, token-geschützten Relay-Stand bringen; den öffentlich erreichbaren Diagnose-Endpunkt bis zur Aktualisierung deaktivieren.
2. HTTPS/TLS der Hauptdomain mit einem unabhängigen Handshake-Test prüfen; HTTP-Zugriff nicht als sichere Produktionsbereitstellung akzeptieren.
3. Render-Preview aus einer Umgebung mit normalem Internetzugang prüfen: HTTP-Status, Health-Endpoint, HTML-Version, Browserkonsole und Provider-Netzwerkantworten.
4. Same-Origin-Relay-Integration für gehostete PHP-Umgebungen gezielt testen. API-Key-Requests müssen weiterhin direkt und unter lokaler Quota-Reservierung laufen, sofern keine sichere serverseitige Secret-Verwaltung vorgesehen ist.
5. Vollständigen Gitleaks-Scan im vollständigen Clone durchführen und Findings redigiert dokumentieren.
6. Lokale Quota-Reservierung mit parallelen Tabs, Web-Locks-Verfügbarkeit, beschädigtem Ledger und gelöschtem Speicher testen.
7. Dokumentations- und Testdrift beheben, ohne historische Release-Notizen oder Parser-Kompatibilität zu entfernen.
8. Dependency-/Build-Reproduzierbarkeit härten.
9. Erst nach abgeschlossener Baseline die tieferen Security- und Architekturpatches beginnen.

## 9. Freigabestatus

**Phase 0: IN ARBEIT – Repository-Baseline, vollständiger Secret-Scan, JavaScript-Dependency-Audit und CI geprüft; Live-/Deployment-Audit noch offen.**

Der Ausgangs-Commit `698ede41768b50d1699419f131824e25396fd233` war CI-grün. Der PR #53 wurde mit erfolgreicher Node-22/24- und PHP-8.1/8.3-Prüfung gemergt. Der neue Main-Commit `da437bdc7bd40b4ada828a9bc6764736eb5947fe` hat die Pages-Veröffentlichung erfolgreich abgeschlossen; der Regression-Workflow war zum Zeitpunkt dieser Berichtsfassung noch in Arbeit. Das ist keine Produktionsfreigabe. Die Preview-Datenversorgung, die vollständige Secret-Historie, die Laufzeitkonfiguration und die Quota-Race-Eigenschaften müssen noch nachgewiesen werden.
