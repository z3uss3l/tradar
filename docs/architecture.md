# Architektur

## Laufzeitbereiche

### Browseranwendung

`index.html` enthält die UI, das produktive Modellensemble, die Risiko- und Entscheidungslogik sowie die browserseitige Persistenz. Trainingsarbeit wird in Web Workern ausgeführt. Die Anwendung ist ohne Build-Schritt auslieferbar.

### PHP-Endpunkte

- `events.php`: stateless Ereignisklassifikation mit Katalogvalidierung und Origin-Prüfung.
- `relay.php`: kontrollierter Same-Origin-Relay für freigegebene HTTPS-Ziele.
- `state-sync.php`: optionale private JSON-Persistenz mit Authentisierung, exklusivem Lock, CAS-Revisionen, atomarem Austausch und Integritätsprüfung.

Die Synchronisierung ist ohne Host-Konfiguration deaktiviert. Der private Datenspeicher muss ausserhalb des Webroots liegen und persistent sein.

### Lokale Bridge

`quanttrend_bridge.py` stellt optionale lokale Datenfunktionen bereit. Die Startskripte sind plattformspezifische Einstiegspunkte.

## Daten- und Entscheidungsgrenzen

1. Datenabdeckung und Datenqualität müssen vor dem Training geprüft werden.
2. Prognosewahrscheinlichkeiten sind von Risikovetos und Handelsfreigaben getrennt.
3. Backtests verwenden konservative Ausführungsannahmen und Kostenmodelle.
4. QuantTrend führt keine Orders aus.
5. Ein statistischer Vorteil in einem historischen Test ist kein Nachweis künftiger Rendite.

## Persistenz

Browser-State und optionale Server-Synchronisierung sind getrennte Ebenen. Serverwrites verwenden versionierte JSON-Envelopes und Compare-and-Swap. Ein SQLite-zu-JSON-Migrationspfad ist im aktuellen Repository nicht enthalten; falls frühere Deployments SQLite-Daten angelegt haben, muss deren Bestand vor einer Umstellung separat gesichert und migriert werden.

## Testgrenzen

Die CI deckt JavaScript-Regressionen, Browser-Persistenz, PHP-Syntax und Server-Persistenzintegration ab. Ein vollständiger Live-Datenlauf, ein unberührter prospektiver OOS-Test und eine produktive Hosting-Konfiguration sind dadurch nicht belegt.
