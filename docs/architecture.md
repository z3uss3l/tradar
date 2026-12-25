# Architektur

## Laufzeitbereiche

### Browseranwendung

`index.html` enthält die UI, das produktive Modellensemble, die Risiko- und Entscheidungslogik sowie die browserseitige Persistenz. Trainingsarbeit wird in Web Workern ausgeführt. Die Anwendung ist ohne Build-Schritt auslieferbar. Die Produktversion (`APP_VERSION`/`QT12.version`) ist von `RESULT_VERSION` getrennt: Letztere identifiziert die Kompatibilität der Modellresultate und bleibt deshalb bei 12.4.2, solange sich deren Ergebnisvertrag nicht ändert.

Historische OHLCV-Reihen liegen in einem eigenen IndexedDB-Object-Store (`marketData`), getrennt vom häufig gespeicherten Arbeitszustand. Der Arbeitszustand enthält nur Metadaten; beim Start werden Kursreihen lokal hydratisiert. Eine einmalige Migration übernimmt vorhandene `state.sets[*].bars`. Änderungen werden nur bei geändertem Fingerprint in den Marktdatenbestand geschrieben. Browser-Speicher bleibt geräte- und originbezogen; `navigator.storage.persist()` wird angefragt, ist aber keine geräteübergreifende Serverreplikation.

### PHP-Endpunkte

- `events.php`: stateless Ereignisklassifikation mit Katalogvalidierung und Origin-Prüfung.
- `relay.php`: kontrollierter Same-Origin-Relay für freigegebene HTTPS-Ziele. Identische URLs werden dedupliziert; Yahoo-429-Backoff wird hostübergreifend für `query1`/`query2` und alle Symbole geteilt, während unterschiedliche Symbolabrufe getrennte Fetch-Locks behalten.
- `state-sync.php`: optionale private JSON-Persistenz mit Authentisierung, exklusivem Lock, CAS-Revisionen, atomarem Austausch und Integritätsprüfung.

Die Synchronisierung ist ohne Host-Konfiguration deaktiviert. Der private Datenspeicher muss ausserhalb des Webroots liegen und persistent sein.

### Lokale Bridge

`quanttrend_bridge.py` stellt optionale lokale Datenfunktionen bereit. Der ausgehende Abruf akzeptiert ausschließlich HTTPS zu den fest definierten Yahoo-/Stooq-Hosts und folgt keinen HTTP-Redirects. Die Startskripte sind plattformspezifische Einstiegspunkte.

## Daten- und Entscheidungsgrenzen

1. Datenabdeckung und Datenqualität müssen vor dem Training geprüft werden.
2. Prognosewahrscheinlichkeiten sind von Risikovetos und Handelsfreigaben getrennt.
3. Backtests verwenden konservative Ausführungsannahmen und Kostenmodelle.
4. QuantTrend führt keine Orders aus.
5. Ein statistischer Vorteil in einem historischen Test ist kein Nachweis künftiger Rendite.

## Persistenz

Browser-State, lokaler Marktdatenbestand und optionale Server-Synchronisierung sind getrennte Ebenen. Der Browser-Arbeitszustand wird revisionsgesichert gespeichert; OHLCV-Daten liegen separat und werden nicht bei jedem UI-/Trainings-Save serialisiert. Der Datenbestand wird pro Asset nur bei geändertem Fingerprint aktualisiert. Der lokale Cache wird bei frischen Daten ohne Provider-Aufruf verwendet; bei Aktualisierung wird mit einem siebentägigen Überlappungsfenster ab dem letzten gespeicherten Datum nachgeladen und anhand des Datums zusammengeführt. Providerwechsel dürfen keine unvollständigen Reihen mit bestehender Historie vermischen. Browserdaten sind an Gerät und Origin gebunden. `navigator.storage.persist()` wird angefragt, die Browserentscheidung kann aber Best-Effort bleiben.

Die optionale PHP-Synchronisierung speichert weiterhin den vollständigen Arbeitszustand als versionierte JSON-Envelopes mit Compare-and-Swap. Sie ist kein geeigneter Primärspeicher für den Marktdatenbestand: das Payload-Limit liegt bei 32 MiB und das Hosting-Dateisystem kann ephemer sein. Ein serverseitiger, geräteübergreifender Marktdatenbestand benötigt einen nachweislich persistenten Datenspeicher und wird hier nicht vorgetäuscht.

## Testgrenzen

Die CI deckt JavaScript-Regressionen, Browser-Persistenz, PHP-Syntax und Server-Persistenzintegration ab. Research-Lab-Tests sichern den zentrierten Bootstrap-Nulltest und fail-closed Holdout-Grenzen; Tactical Opportunity-Scoring benötigt eine validierte Instrumentenidentität. Ein vollständiger Live-Datenlauf, ein unberührter prospektiver OOS-Test und eine produktive Hosting-Konfiguration sind dadurch nicht belegt.
