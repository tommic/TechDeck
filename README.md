# TechDeck · PHP und Docker

Drei Spalten für abonnierte Feeds, alle Meldungen und wichtige Treffer.
Mit Leseansicht, Feed-Vorschaubildern, globalen und feed-spezifischen Keywords,
Füllwortfilter und Wortanalyse. Das Frontend bleibt HTML, CSS und JavaScript;
PHP auf Apache liefert die App aus. Node ist nur für die Frontend-Tests
optional, nicht für den Betrieb.

## Start

1. Das Repository klonen und im Projektordner ein Terminal öffnen.
2. **.env.example** als **.env** speichern. **TECHDECK_USER** und ein
   zufälliges **TECHDECK_PASSWORD** mit mindestens 16 Zeichen setzen.
   **.env** nicht einchecken.
3. **docker compose up --build -d** ausführen.
4. **http://localhost:8080** öffnen und mit den Werten aus **.env** anmelden.

**docker compose ps** zeigt den Status. **docker compose down** stoppt die
App, behält aber das Volume. **docker compose down -v** löscht die gespeicherten
Daten. Ein Back-up lässt sich bei gestopptem Container vom Volume erstellen.

## Von mehreren Geräten verwenden

Der Port ist standardmäßig nur am Host erreichbar. Auf einem Server einen
HTTPS-Reverse-Proxy mit gültigem Zertifikat vor den Dienst setzen und den
Docker-Port nicht direkt öffentlich freigeben. Der Proxy muss die
Authorization-Anfrageheader an TechDeck weiterreichen. Die eingebaute
HTTP-Basic-Anmeldung **nie ohne TLS über das Internet** verwenden.
Dieses Paket stellt genau einen gemeinsamen Benutzer und Datenstand bereit;
es ist kein Mehrbenutzerdienst.

Alle Geräte öffnen dieselbe HTTPS-Adresse und melden sich mit denselben
Zugangsdaten an. Feeds, Keywords, Gewichtungen, die Schwelle und der Lesestand
liegen zentral im benannten Volume **techdeck-data**. Andere offene Browser
lesen Änderungen bei Rückkehr zum Tab oder spätestens beim nächsten
15-Sekunden-Abruf. Änderungen am selben Einstellungsfeld können sich bei
gleichzeitiger Bearbeitung überschreiben. Es gibt keinen Offline-Modus:
Wenn der Server nicht erreichbar ist, zeigt die App ungespeicherte Änderungen
an und versucht es erneut, solange der Tab offen bleibt.

Diese Version startet mit neuen Einstellungen. Wenn du bereits die PHP-Version aus der Übergabe verwendet hast, übernimm die Zugangsdaten in die neuen `TECHDECK_*`-Variablen und sichere die SQLite-Datei vor dem Umstieg. Um den vorhandenen Datenstand zu übernehmen, kopiere die gesicherte Datei bei gestopptem Container als `techdeck.sqlite3` in das neue Volume. Browserdaten aus der alten
Node- oder gehosteten Version werden nicht automatisch importiert. Eigene Feeds
werden aus dem Browser geladen und brauchen CORS. Die drei Startfeeds ruft
der Server aus einer festen Liste ab. Vorschauen erscheinen nur, wenn der Feed
geeignete Bilder liefert. Die Wortanalyse zählt den im Feed gelieferten Text,
nicht den Inhalt der externen Originalseite.

## Tests und Git

- **npm test** prüft Filter, Wortzählung und Zusammenführung getrennter
  Änderungen; keine npm-Abhängigkeiten.
- **php tests/state-test.php** prüft SQLite mit PHP und PDO_SQLITE.
- **docker compose up --build -d** und danach
  **docker compose ps** für einen vollständigen Lauf im Container.
- Für GitHub: Arbeitsbranch für die PHP-Umstellung erstellen, Tests ausführen,
  dann einen Pull Request gegen den Standardbranch öffnen. Zugangsdaten und
  SQLite-Dateien gehören nicht ins Repository.

Basis-Image: offizielles PHP-Image **php:8.4-apache**.
https://hub.docker.com/_/php/

Der vollständige Docker-Test kann mit **bash tests/docker-smoke.sh** unter
Linux, macOS oder WSL gestartet werden. Er baut eine isolierte Testinstanz,
prüft Anmeldung, den Ubuntu-Feed sowie SQLite-Daten nach Neuerstellung des
Containers und räumt danach nur seine eigenen temporären Daten auf. Auf
GitHub wird dieser Test bei Pull Requests ausgeführt; er veröffentlicht
weder ein Image noch eine Website.

Für die Weiterarbeit mit Codex diesen Projektordner öffnen. In **AGENTS.md**
stehen die wichtigsten Entscheidungen, der Testbefehl und der nächste Schritt.
