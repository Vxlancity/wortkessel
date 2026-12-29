# WORTKESSEL

Das schnelle 10-Sekunden-Buchstabenspiel für 2–8 Spieler an einem Gerät. Eine einzelne, eigenständige Web-Seite ohne Backend, ohne Anmeldung und ohne Abhängigkeiten. Alles auf Deutsch, ab 8 Jahren.

## Öffnen oder starten

- **Lokal per Doppelklick:** `index.html` im Browser öffnen. Fertig.
- **Lokaler Server (optional):**
  ```bash
  python3 -m http.server 8000
  ```
  Danach <http://localhost:8000> öffnen.
- **GitHub Pages:** Im Repository unter *Settings → Pages* als Source den Branch mit diesen Dateien und den Ordner `/ (root)` wählen. Es ist kein Build-Schritt nötig.

Es werden keine externen Schriften, Bibliotheken, Bilder oder Dienste geladen.

## So wird gespielt

1. Auf dem Startbildschirm 2–8 Namen eintragen (2 sind voreingestellt), Rundenzahl wählen (3, 5, 7 oder 10) und „Spiel starten“ drücken.
2. Oben erscheint eine Kategorie. Wer dran ist, nennt laut ein passendes Wort und drückt dessen Anfangsbuchstaben auf dem Rad.
3. Der Buchstabe ist gesperrt, der 10-Sekunden-Timer startet neu und der nächste aktive Spieler ist dran. In den letzten 3 Sekunden tickt es.
4. Läuft die Zeit ab, scheidet der aktive Spieler für diese Runde aus. Wer als letzte Person übrig bleibt, holt die Kategoriekarte (= 1 Punkt). In der nächsten Runde sind alle wieder dabei.
5. Sind alle 20 Buchstaben verbraucht, gibt es eine Zusatzkategorie: Das Rad wird zurückgesetzt, der Timer startet bei 10, niemand scheidet aus und der Punkt für die Runde bleibt offen.
6. Nach der gewählten Rundenzahl gewinnt, wer die meisten Karten hat. Bei Gleichstand teilen sich die Besten den Sieg.

**Buchstabenrad:** A B C D E F G H I J K L M N O P R S T U (20 Buchstaben).
**Kategorien:** 165 deutsche Kategorien, Zufallsauswahl ohne Wiederholung innerhalb einer Partie.

### Steuerung

- **Maus/Touch:** Buchstaben antippen, Kessel in der Mitte antippen für Pause.
- **Tastatur:** Buchstaben tippen, `Leertaste` für Pause/Weiter, `Enter` für den Hauptknopf in Dialogen (z. B. „Nächste Kategorie“), `Esc` für Schließen/Pause.
- **Ton:** Alle Geräusche werden zur Laufzeit per Web Audio erzeugt. Der Ton-Schalter oben rechts schaltet stumm.

## Dateien

| Datei | Inhalt |
| --- | --- |
| `index.html` | Einzige Seite mit Start-, Spiel- und Dialogstruktur |
| `styles.css` | Design, Animationen, responsive Ansichten |
| `game.js` | Spiellogik, Timer, Tastatur, Web-Audio-Sounds, Konfetti |
| `categories.js` | Kategorienpool (165 Einträge) |

## Bewusste Entscheidungen

- Der Fortschritt lebt nur im Speicher. Ein Neuladen setzt die Partie zurück; es gibt kein `localStorage`.
- Die Kategorie-Runden sind unabhängig: Ausgeschiedene Spieler kehren in der nächsten Runde zurück. Nach der eingestellten Rundenzahl ist Schluss.
- Die Zusatzkategorie bei verbrauchten Buchstaben läuft mit einer Antwort pro Zug. Die Original-Regel mit zwei Antworten pro Zug ist nicht eingebaut.
- Bei Gleichstand am Spielende gibt es einen gemeinsamen Sieg statt einer Verlängerung.
- Die Bewegung von Rad, Konfetti und Effekten wird bei `prefers-reduced-motion` reduziert bzw. übersprungen.

## Getestet

Geprüft im Browser (Chromium) auf Desktop (1440 × 900) und Handy (390 × 844):

- Komplette Runde mit 2 Spielern: Buchstaben setzen, Timer zurücksetzen, Pause, Zeitablauf, Ausscheiden, Rundensieg, Rangliste, „Nächste Kategorie“.
- Komplette Partie über 3 Runden inklusive Siegerbildschirm, „Nochmal spielen“ und Rückkehr zur Aufstellung.
- 3-Spieler-Partie mit zwei Ausscheidungen pro Runde, Overtime (alle 20 Buchstaben), Gleichstand am Spielende.
- 8 Spieler auf dem Handy: horizontale Spielerleiste, aktiver Spieler wird automatisch in die Mitte gescrollt, Punkte sichtbar.
- Startbildschirm: Hinzufügen bis 8, Entfernen bis 2, Validierung leerer/doppelter Namen, Rundenzahl.
- Tastatur: Buchstaben, Leertaste (Pause), Enter (weiter/starten), Esc, Fokusfalle in Dialogen.
- Sound: Web-Audio-Oszillatoren für Tick, Buchstabe, Ablauf und Sieg ausgelöst; Stummschaltung unterdrückt neue Töne.
- Konsole, fehlgeschlagene Anfragen und Seitenfehler: leer. Kein horizontales Überlaufen bei 360, 390, 768, 1024 und 1440 px.

## Offen / nicht geprüft

- Echte Geräte-Tests (iOS Safari, Android Chrome, Firefox) und tatsächliches Anhören der Töne stehen aus; geprüft wurde nur Chromium im Browser-Test.
- Ein Test per direktem `file://`-Aufruf wurde nicht separat ausgeführt; die Seite nutzt ausschließlich klassische Skripte und relative Pfade ohne `fetch` oder Module.
- Das Spiel ist ein eigenständiger Entwurf und kein offizielles Produkt. Es speichert nichts dauerhaft und hat keine Online-Mehrspieler-Funktion.
