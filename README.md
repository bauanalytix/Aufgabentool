# Mein Tag App

Diese Fassung ist eine installierbare Web-App (PWA) für Handy und Laptop. Die bisherigen HTML-Dateien wurden nicht verändert.

Online-Adresse: https://mein-tag-daniela.web.app

Im GitHub-Repository liegen die veröffentlichten App-Dateien direkt im Hauptordner. Dadurch ist `index.html` zugleich der aktuelle Quellstand und die GitHub-Pages-Startdatei. Firebase Hosting verwendet beim Veröffentlichen ebenfalls diesen Hauptordner; Verwaltungsdateien werden über `firebase.json` ausgeschlossen.

## Tageswechsel

Ab Mitternacht (Europe/Berlin) archiviert die App erledigte Aufgaben und Tagesnotizen unter ihrem bisherigen Datum. Offene einmalige Aufgaben behalten ihre Kennung und stehen nach dem Wechsel in der aktuellen Tagesliste. Das gilt auch nach mehreren Tagen ohne App-Start. Offene wiederkehrende Aufgaben verfallen. Der Wechsel läuft beim Start, beim Zurückkehren in die App und während die App geöffnet ist. Bereits erledigte und archivierte Aufgaben werden über ihre Kennung abgeglichen. Bei älteren Archiveinträgen ohne Kennung erfolgt der erste Abgleich über Text und Anzahl.

Ohne Verbindung speichert die App weiterhin lokal pro Browserprofil und Webadresse. Die frühere Firebase-Ereignissynchronisation bleibt abgeschaltet. Optional lässt sich jetzt der Aufgabenbestand mit Fluse verbinden (siehe unten). Beim Wechsel zwischen GitHub Pages und Firebase Hosting bleiben lokale Daten an ihre bisherige Webadresse gebunden.

## Fluse-Verbindung (10.12.2026)

Unter „Mit Fluse verbinden“ zuerst mit Google anmelden, dann „Mit Fluse verbinden“ drücken. Das Verbindungsfenster mit demselben ChatGPT-Konto wie Fluse öffnen. Nach der ChatGPT-Anmeldung gegebenenfalls den Verbindungsbutton erneut drücken. Auf dem Handy die bisher verwendete Adresse `https://mein-tag-daniela.web.app` beibehalten; dort liegt der lokale Bestand. Jedes zu synchronisierende Gerät muss mit demselben Google-Konto verbunden werden. GitHub Pages kann lokal weitergenutzt werden; die Kopplung mit Fluse akzeptiert ausschließlich die bestehende Firebase-App-Adresse.

Der private ChatGPT-Plugin „Mein Tag – Fluse-Verbindung“ bietet drei Werkzeuge: Verbindungsstatus prüfen, Aufgaben mit Erledigungsstatus lesen und Aufgaben vorschlagen. Ein Vorschlag erzeugt **keine Tagesaufgabe**. Erst der ausdrückliche Klick „Übernehmen“ in der App erzeugt sie. „Verwerfen“ legt keine Aufgabe an. Wiederholte Vorschläge mit derselben Vorgangskennung und wiederholtes Übernehmen erzeugen keine zweite Aufgabe. Fluse kann Aufgaben weder direkt anlegen noch abhaken oder löschen.

Synchronisiert werden ausschließlich Aufgabenfelder und identifizierbare Archivaufgaben, keine Tagesnotizen, Ideen, Fluse-Gedanken, Farbstimmungen oder Definitionen wiederkehrender Aufgaben. Historische Archiveinträge ohne Aufgabenkennung bleiben lokal erhalten. Beim Erstverbinden wird der Gerätestand einmal unter `mein-tag-fluse-sicherung-<uid>` im Browser gesichert. Neue lokale Kennungen werden ergänzt; bereits vorhandene Cloud-Kennungen beim Erstimport nicht überschrieben. Unterschiedliche Kennungen werden auch bei gleichem Text als unterschiedliche Aufgaben behandelt.

Die neue Synchronisation arbeitet getrennt von den alten `events` unter `meinTagV2/<uid>/fluseTasks`, `fluseSuggestions` und `fluseReceipts`. Jede lokale Änderung liegt vor der Übertragung dauerhaft in einer eigenen Ausgangsoperation im Browser. Transaktionen ändern nur tatsächlich bearbeitete Felder; Quittungen verhindern das erneute Anwenden alter Operationen. Bei gleichzeitiger Bearbeitung desselben Feldes gilt die zuletzt erfolgreich übertragene Änderung; Löschmarkierungen schützen vor dem Wiederbeleben durch alte Offline-Änderungen. Abhaken und Tageswechsel werden gesondert abgeglichen. Der erste Import ersetzt keinen vorhandenen Cloud-Datensatz. Offene Serienaufgaben vergangener Tage verfallen; einmalige offene Aufgaben werden nach Europe/Berlin bis heute übernommen. Solange ein Gerät offline ist, kann Fluse dessen unübertragene Änderungen nicht sehen.

„Verbindung verwalten“ öffnet den privaten Verbindungsdienst. Dort „Verbindung trennen“ entzieht Fluse den Zugriff, ohne Aufgaben zu löschen. Die Aufgaben-Synchronisation zwischen angemeldeten Geräten bleibt dabei erhalten. Der Dienst speichert den ausdrücklich übermittelten Firebase-Anmeldeschlüssel verschlüsselt und an den angemeldeten ChatGPT-Nutzer gebunden. Er verwendet dessen Firebase-Nutzerrechte; es wird kein Firebase-Administratorschlüssel verwendet. Die vorhandenen Firestore-Regeln bleiben unverändert.

Die App-Dateien `fluse-core.js` und `fluse-sync.js` gehören zum Hosting-Release. Nach Änderungen nur Hosting veröffentlichen, nicht Datenbank oder Auth neu initialisieren. Der zusätzliche Verbindungsdienst hat ein eigenes, privates Sites-Repository (`Mein-Tag-Verbindung`); dessen Quellcode, Migration und Veröffentlichung sind dort dokumentiert. Zur Prüfung wurden die fünf bestehenden Tageswechseltests und 16 zusätzliche Integrations-/Logiktests mit simulierten Firebase-Transaktionen ausgeführt. Die persönlichen Konten und der reale Handy-/Fluse-Ablauf müssen beim erstmaligen Verbinden zusätzlich geprüft werden.

Automatische Tests: `node --test .tests/tageswechsel.test.cjs`.

GitHub Pages veröffentlicht Änderungen auf `main` automatisch. Für die installierbare App unter `mein-tag-daniela.web.app` den getesteten Stand aus dem Hauptordner mit `firebase deploy --only hosting --project rueckrufliste-1caf7` veröffentlichen. Firestore-Regeln sind davon ausgenommen. Die installierte App anschließend online neu öffnen.

Korrektur der Nummernvergabe nach Einführung der Fluse-Verbindung: Unveränderte Synchronisationsstände bauen die Aufgabenliste nicht mehr neu auf. Während die Nummernauswahl den Fokus hat, werden eingehende Änderungen zurückgestellt und nach Verlassen der Auswahl abgeglichen. Die lokale Wahl bleibt im dauerhaften Ausgang erhalten. Vier zusätzliche Regressionstests prüfen unveränderte Abgleiche, Änderungen während der Auswahl, Nummernwahl mit anschließendem Sortieren und das Leeren einer Nummer.

## Frühere Firebase-Synchronisation

Die folgenden Hinweise beschreiben die frühere Cloud-Einrichtung.

Die alte Fassung schrieb den gesamten Inhalt in ein einziges Firebase-Dokument. Diese Fassung speichert jede Änderung als unveränderlichen Eintrag unter:

`meinTagV2/<Google-Nutzer-ID>/events`

Damit bleiben Änderungen beider Geräte erhalten. Aufgaben, Notizen, Archive und Einstellungen werden getrennt rekonstruiert. Bearbeiten zwei Geräte ausnahmsweise denselben Eintrag gleichzeitig, bleibt bei Aufgaben eine sichtbare Konfliktkopie erhalten; bei Notizen werden beide Textfassungen zusammengeführt.

## Fluse-Gedanken

Ein Klick oder Fingertipp auf das Fluse-Bild öffnet eine ruhige, separate Schreibseite. Der frei eingegebene Text wird automatisch als besondere lokale Notiz gespeichert. Diese Schreibseite ist von der neuen Fluse-Verbindung getrennt; ihr Text wird darüber nicht übertragen. Die Seite ist bewusst nur über das Fluse-Bild erreichbar und nicht durch eine PIN geschützt.

## Firebase-Einrichtung (am 17.08.2026 ausgeführt)

1. Die Google-Anmeldung ist im Firebase-Projekt `rueckrufliste-1caf7` aktiviert.
2. Die vorbereiteten Firestore-Regeln sind veröffentlicht. Sie lassen die vorhandenen Sammlungen `Rückrufe` und `aufgabentool` unverändert weiterlaufen und schützen `meinTagV2` durch die Google-Nutzer-ID.
3. Die eigene Hosting-Site `mein-tag-daniela` verhindert, dass eine andere Anwendung im Projekt überschrieben wird.
4. Die App ist über Firebase Hosting bereitgestellt. Die App-Domain und der OAuth-Rücksprung sind bei Firebase und Google autorisiert.

## Sichere erste Datenübernahme

- Zuerst mit demselben Google-Konto anmelden, das auf Handy und Laptop verwendet wird.
- Ist der neue Firebase-Bereich leer, entweder „Bisherige Firebase-Daten übernehmen“ oder „Diesen Gerätestand übernehmen“ wählen.
- Die App verweigert die Initialübernahme, sobald im neuen Bereich bereits Daten vorhanden sind.
- Auf dem zweiten Gerät „Firebase-Daten verwenden“ wählen. Vorher speichert die App dort automatisch eine lokale Rückfallsicherung.

## Installation im lokalen Betriebsmodus

Die Adresse `https://mein-tag-daniela.web.app` öffnen und anschließend:

- Windows-Laptop (Edge oder Chrome): Im Browsermenü „Apps“ beziehungsweise „Mein Tag installieren“ auswählen.
- Android: Im Browsermenü „App installieren“ oder „Zum Startbildschirm hinzufügen“ auswählen.
- iPhone/iPad (Safari): Teilen-Symbol öffnen und „Zum Home-Bildschirm“ auswählen.

Die installierte App verwendet den lokalen Bestand des jeweiligen Geräts.
