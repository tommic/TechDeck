# TechDeck · Übergabe an Codex

Diese Ausgabe ist die Hauptvariante: PHP 8.4 mit Apache in Docker Compose,
JavaScript ohne Frontend-Framework und gemeinsamer SQLite-Datenstand im
benannten Docker-Volume. Der frühere privat gehostete Prototyp ist getrennt.

## Was erhalten bleiben soll

- Links abonnierte Feeds, in der Mitte alle Meldungen, rechts relevante Treffer.
- Relevanz über gewichtete globale und Feed-spezifische Keywords, deutsche
  Füllwörter beim Markieren herausfiltern, optionale Wortanalyse in der Leseansicht.
- Einzelne Anmeldung, zentrale Feeds/Keywords/Lesestand; kein offener Port
  ohne HTTPS/Anmeldung. Nur die festen Startfeeds serverseitig abrufen.
- Der Reader soll auch für Themen außerhalb von IT-Sicherheit nutzbar bleiben.

## Als Nächstes

1. Einen Arbeitsbranch im Zielrepository anlegen und den aktuellen Stand als
   Pull Request einreichen, nicht direkt auf den Standardbranch schreiben.
2. nativ: npm test und php tests/state-test.php; im Container:
   bash tests/docker-smoke.sh. Der GitHub-Workflow führt den Docker-Test auf
   Pull Requests aus. Der Test verwendet nur eine isolierte Compose-Instanz,
   einen freien Port und kurzlebige Testdaten. Kein Deployment.
3. Nur erfolgreiche, tatsächlich ausgeführte Tests als bestanden melden.
   Zugangsdaten, .env, private SQLite-Dateien und Volumes nicht einchecken.
