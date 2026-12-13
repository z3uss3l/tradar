# GitHub Pages deployment

## Zweck

GitHub Actions veröffentlicht die im Repository gepflegte `index.html` automatisch als statische QuantTrend-Instanz. Jeder Push nach `main` startet einen neuen Build und eine Veröffentlichung. Zusätzlich kann der Workflow manuell über **Actions → Deploy QuantTrend to GitHub Pages → Run workflow** gestartet werden.

Nach erfolgreicher Aktivierung ist die Standardadresse:

`https://z3uss3l.github.io/tradar/`

Die GitHub-Dateiansicht `github.com/z3uss3l/tradar/blob/main/index.html` zeigt Quelltext; sie ist keine Laufzeitumgebung. Die GitHub-Pages-Adresse führt die HTML-Anwendung aus.

## Einmalige Repository-Einstellung

In **Settings → Pages → Build and deployment → Source** muss **GitHub Actions** ausgewählt sein. Das kann nicht durch einen Commit in diesem Repository ersetzt werden; es ist eine Repository-Einstellung.

## Technische Grenze: statische Ausführung

GitHub Pages liefert statische Dateien aus und führt kein PHP aus. Deshalb werden PHP-Dateien bewusst nicht in das Pages-Artefakt kopiert. Die aktuelle QuantTrend-Anwendung referenziert:

- `events.php` – serverseitige Event-Klassifikation
- `relay.php` – gleich-originiger HTTP-Relay
- `state-sync.php` – serverseitige Zustands-Synchronisierung

Diese Funktionen sind auf GitHub Pages nicht verfügbar. Der veröffentlichte Build zeigt deshalb einen sichtbaren Hinweis. Browserlokale Berechnungen und IndexedDB bleiben clientseitig; das ist keine vollständige Ersatzinstanz für den IONOS-PHP-Betrieb.

## IONOS-Domain

Die Veröffentlichung erzeugt eine getrennte GitHub-Pages-Adresse. Sie ändert weder DNS noch die Subdomain `trade.erdgebunden.de`. Ein Wechsel der bestehenden Domain auf GitHub Pages erfordert Zugriff auf die IONOS-DNS-Verwaltung und die zusätzliche Custom-Domain-Konfiguration in GitHub Pages.

## Sicherheit und Daten

Es werden ausschließlich `index.html` und die generierte statische Laufzeitdatei veröffentlicht. PHP-Quellen, Konfigurationsdateien, Backups, CSV-Exporte und sonstige Repository-Dateien werden nicht in das Pages-Artefakt aufgenommen.
