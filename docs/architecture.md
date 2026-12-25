# Architektur

## Laufzeitbereiche

### Browseranwendung

`index.html` enthält die UI, das produktive Modellensemble, die Risiko- und Entscheidungslogik sowie die browserseitige Persistenz. Trainingsarbeit wird in Web Workern ausgeführt. Die Anwendung ist ohne Build-Schritt auslieferbar.

Historische OHLCV-Reihen liegen in einem eigenen IndexedDB-Object-Store (`marketData`), getrennt vom häufig gespeicherten Arbeitszustand. Der Arbeitszustand enthält nur Metadaten; beim Start werden Kursreihen lokal hydratisiert. Eine einmalige Migration übernimmt vorhandene `state.sets[*].bars`. Änderungen werden nur bei geändertem Fingerprint in den Marktdatenbestand geschrieben. Beim Start werden Struktur, Bar-Anzahl, Datumsgrenzen und Fingerprint des gespeicherten Marktdatenrecords erneut geprüft; fehlende oder inkonsistente Datensätze werden nicht stillschweigend hydratisiert. Browser-Speicher bleibt geräte- und originbezogen; `navigator.storage.persist()` wird angefragt, ist aber keine geräteübergreifende Serverreplikation.

### PHP-Endpunkte

- `events.php`: stateless Ereignisklassifikation mit Katalogvalidierung und Origin-Prüfung.
- `relay.php`: kontrollierter Same-Origin-Relay für freigegebene HTTPS-Ziele.
- `state-sync.php`: optionale private JSON-Persistenz mit Authentisierung, exklusivem Lock, CAS-Revisionen, atomarem Austausch und Integritätsprüfung.

Die Synchronisierung ist ohne Host-Konfiguration deaktiviert. Der private Datenspeicher muss ausserhalb des Webroots liegen und persistent sein. Bei TLS-Terminierung am Hosting-Proxy werden `X-Forwarded-Proto` und `X-Forwarded-Port` zur Same-Origin-Prüfung verwendet; der Proxy muss diese Header überschreiben und vertrauenswürdig setzen.

### Lokale Bridge

`quanttrend_bridge.py` stellt optionale lokale Datenfunktionen bereit. Die Startskripte sind plattformspezifische Einstiegspunkte. Provider-URLs sind auf feste HTTPS-Hosts begrenzt; HTTP-Redirects werden nicht verfolgt und doppelte Tagesbars abgewiesen. Der PHP-Relay validiert Yahoo-Symbole nach URL-Decodierung und begrenzt die Abfrageparameter der Marktprovider.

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

Die CI deckt JavaScript-Regressionen, Browser-Persistenz, PHP-Syntax und Server-Persistenzintegration ab. Ein vollständiger Live-Datenlauf, ein unberührter prospektiver OOS-Test und eine produktive Hosting-Konfiguration sind dadurch nicht belegt.
