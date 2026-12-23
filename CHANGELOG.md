# Release Notes

Alle Versionen von Lumo (früher StandByScreen), die neueste zuerst.

Die Versionen vor 1.0.0 wurden nachträglich nummeriert, damals gab es noch keine
Versions-Tags. Die Build-Nummern sind die Nummern der automatischen Builds; jeder
Build auf `main` landet als Update in der App.

---

## Neu seit 1.0.0 (Vorschau auf 1.1.0)

*Seit 18. Dezember 2026 · ab Build 1.0.0-dev.38*

Das bisher größte Update: sieben neue Uhr-Stile, Homescreen-Widgets, ein neues
Icon und ein neuer Name.

### Neu
- **Die App heißt jetzt Lumo.** Name im Launcher, auf dem Startbildschirm, in
  Benachrichtigungen und Einstellungen. Updates laufen wie gewohnt weiter.
- **Neues App-Icon:** der Doppelpunkt der Uhr, als Adaptive Icon und ab
  Android 13 auch als Themed Icon in den Farben des Hintergrundbilds.
- **Uhr-Stil „Analog“:** eine analoge Uhr über den ganzen Bildschirm, als
  abgerundetes Rechteck mit Strichen bis zum Rand und ohne Ziffern. Die Striche
  laufen durch die Palettenfarben, die Zeiger gleiten beim Öffnen von 12 Uhr auf
  die aktuelle Zeit. Ersetzt den Stil „Kenia“.
- **Uhr-Stil „Kalender“:** große Uhr links, darüber Wetter und Akkustand, darunter
  das Datum, rechts der aktuelle Monat. Das Wetter kommt über den ungefähren
  Standort und lässt sich abschalten. Ersetzt den Stil „Six Caps“.
- **Uhr-Stil „Weltkarte“:** eine Punktkarte der Welt mit Tag-Nacht-Grenze nach
  dem echten Sonnenstand, auf Wunsch mit deinem ungefähren Standort. Funktioniert
  komplett offline. Ersetzt den Stil „Badeen“.
- **Uhr-Stil „Digital“:** zwei Balken laden sich am Bildschirmrand auf, außen die
  Stunde, innen die Minute, in der Mitte 7-Segment-Ziffern mit Sekunden, jede
  Ziffer in einer Palettenfarbe.
- **Uhr-Stil „Galerie“:** eine Diashow deiner Fotos mit Datum, Uhr und bis zu
  drei Benachrichtigungen daneben. Fotos werden über den System-Fotopicker
  ausgewählt, ohne Zugriff auf die ganze Galerie. Wie viel von Benachrichtigungen
  zu sehen ist, lässt sich einstellen; geheime Inhalte bleiben immer verborgen.
- **Homescreen-Widgets** für Verspielt, Analog und Digital, frei skalierbar von 1×1
  bis 6×6. Antippen öffnet den Standby mit genau dieser Uhr. Hintergrund-Deckkraft
  und Farbpalette lassen sich je Widget einstellen. Die Widget-Auswahl zeigt eine
  echte Vorschau.
- **Was ist neu:** alle Release Notes jetzt auch in der App, auf dem Startscreen
  unter „App“ und auf der Updates-Seite.
- **Update mit Fortschrittsanzeige:** beim App-Update siehst du, wie weit der
  Download ist (MB und Prozent), und der Knopf lässt sich währenddessen nicht
  doppelt antippen.
- **Musik bei Galerie, Kalender und Weltkarte:** Läuft Musik, zeigt die Galerie
  neben den Benachrichtigungen einen kleinen Player mit Cover, Titel und Knöpfen
  für Zurück, Pause und Weiter. Kalender und Weltkarte zeigen dezent, welcher
  Titel gerade läuft. Dafür reicht der Benachrichtigungszugriff.

- **Auch flach liegend starten:** Unter „Automatisch starten › Lage“ startet der
  Standby auf Wunsch auch, wenn das Handy flach mit dem Display nach oben liegt,
  zum Beispiel auf einem Ladepad. Standard bleibt „Nur quer stehend“.
- **Zeitplan:** Der Standby startet auf Wunsch nur zu bestimmten Zeiten von selbst,
  zum Beispiel von 21 bis 7 Uhr. Ein offener Standby bleibt nach dem Ende offen.
- **Uhr-Stil „Himmel“ (vorher „Wetter“):** der Himmel über dir, so wie er gerade
  wirklich aussieht. Tagsüber wandert die Sonne ihre echte Bahn, im Sommer hoch und
  lang, im Winter flach und kurz. Nachts stehen Sterne, Milchstraße und feine
  Sternbilder da, wo sie am Himmel zu sehen sind, das auffälligste mit Namen. Der
  Mond erscheint in seiner aktuellen Phase, wenn er über dem Horizont steht. Dazu
  passt das Wetter bei dir, in Bewegung: Wolken und Nebel ziehen, Regen und Schnee
  fallen, bei Gewitter blitzt es. Unten stehen Uhr, Datum, Musik, Wetter und
  Akkustand. Eine eigene Seite unter „Uhr-Stile“ hat einen Schalter für Standort und
  Wetter. Ohne Standort steht der Himmel ungefähr nach deiner Zeitzone.
- **Uhr-Stil „Erde“:** der Blick aus dem All auf die Erdkugel, mit leuchtend blauer
  Atmosphäre, Wolken und Sternen, die Uhrzeit steht oben rechts. Weit dahinter
  ziehen Sonne und Mond, dort, wo sie gerade wirklich stehen, der Mond in seiner
  echten Phase. Tag und Nacht liegen da, wo sie gerade wirklich sind, und auf der
  Nachtseite leuchten die Städte. Auf Wunsch dreht sich die Erde zu deinem
  ungefähren Standort und markiert ihn mit einem Punkt. Mit dem Finger kannst du sie
  samt Sternenhimmel frei drehen und mit zwei Fingern heran- und herauszoomen, nach
  ein paar Sekunden geht es von selbst zurück. Funktioniert komplett offline.
- **Rotationsmodus für „Verspielt“:** Die Ziffern können sich jetzt auch fließend
  drehen, ganz langsam über das gewählte Intervall. Dann beginnt die nächste Drehung.
  Wie bisher geht auch „Einmal pro Intervall“. Zu finden unter „Uhr-Stile › Verspielt“.

### Verbessert
- **Uhr-Stil „Verspielt“ (vorher „Nunito“):** Die Uhr mit den großen bunten Ziffern
  hat einen neuen Namen, auch als Widget. Aussehen und Einstellungen bleiben gleich.
- **Farbpaletten als Liste:** Die Farben in den Einstellungen sehen jetzt aus wie
  die Uhr-Stile, mit Häkchen, Name und einer kleinen Farbvorschau rechts, statt
  als Kacheln.
- **Weniger Akkuverbrauch im Standby:** Das Display läuft nur noch beim Öffnen,
  Wischen und Überblenden mit der höchsten Bildrate, sonst entscheidet das Handy
  selbst. Die analoge Uhr und die Ladebalken-Uhr zeichnen sich deutlich seltener
  neu, ohne dass es sichtbar ruckelt. Das Handy bleibt kühler und lädt auf dem
  Ladepad schneller.
- **Direkt in die Handy-Einstellungen:** Auf der Seite „Automatik“ führt jetzt jede
  Zeile per Tippen zur passenden Seite in den Systemeinstellungen, auch wenn sie
  schon erledigt ist. Neu ist eine Zeile für die App-Info von Lumo, und auf
  Samsung-Handys öffnet ein Tipp die Liste „Nie in Standby versetzte Apps“.
  Wer Benachrichtigungen abgelehnt hat, landet beim nächsten Tippen direkt in den
  Einstellungen statt bei einem Knopf, der nichts tut.
- **Einstellungsseiten im Stil des Hauptmenüs.** Alle Unterseiten sind jetzt in
  Themenblöcke mit Überschrift gegliedert, jede Zeile hat ein kleines Icon.
- **Aufgeräumtes Hauptmenü:** Die Statuskarte „Automatik aktiv“ und der Schalter
  „Standby automatisch starten“ sind aus dem Hauptmenü verschwunden. Beides findest
  du unter „Automatik“, und fehlt noch ein Einrichtungsschritt, steht das dort direkt
  im Menü.
- **Ziffern verdrehen** steht jetzt auf der Seite Uhr-Stile statt als eigener
  Punkt im Hauptmenü.
- Schönere Vorschaubilder in der Uhr-Auswahl, die wie die echten Uhren aussehen.
- Die Vorschaubilder der Uhr-Stile sind jetzt alle gleich groß, im selben
  Strich gezeichnet und stehen sauber untereinander in einer Spalte.
- **Uhr-Stile aufgeräumt:** Die Einstellungen für Verspielt, Kalender, Weltkarte und
  Galerie stecken jetzt in eigenen Unterseiten. Dort wählst du An oder Aus aus
  einer Liste und bekommst mehr Erklärung, die Hauptseite bleibt übersichtlich.
- **Eigene Auswahlseiten statt Pop-ups und Schalter:** Ob Intervall, An/Aus oder
  Benachrichtigungen, jede Auswahl öffnet jetzt eine eigene Seite im Stil der App
  mit einer Liste zum Antippen und einer kurzen Erklärung darunter. Sie gleitet
  herein wie jede andere Unterseite, die Wahl gilt sofort, und die Seite bleibt
  offen, bis du selbst zurückgehst.
- Auf Tablets sind die Uhren nicht mehr breiter als der Bildschirm, und Wischen
  landet immer genau auf der nächsten Uhr.
- **Digital-Widget:** Die Uhrzeit steht in einer Zeile, in schmalen 1×1- bis
  1×6-Widgets die Stunden über den Minuten, und hat dieselben Proportionen wie
  die Uhr in der App. Ab 4×2 wird sie nicht mehr größer, statt
  in großen Widgets bis an den Rand zu reichen. Der innere Balken fällt weg,
  weil ein Widget keine Sekunden zeigen kann. Das 1×1 zeigt nur die Uhrzeit,
  ohne Balken und Striche.
- **Verspielt-Widget:** sieht jetzt aus wie die Uhr in der App, mit eng
  überlappenden, leicht durchscheinenden Ziffern und weichem Schatten, auch in
  der gestapelten Ansicht. Ab 4×2 wird die Schrift nicht mehr größer, und schmale
  hohe Widgets zeigen einen Doppelpunkt statt eines Punkts.
- Verspielt- und Digital-Widget blenden zum Minutenwechsel sanft über, sodass neue
  Farben und Drehungen nicht mehr hart umspringen.
- Lumo ist bereit für Google Play und auf dem Stand von Android 16. Die
  Zurück-Geste schließt den Standby auch dort wie gewohnt.

- Die Einstellung „Automatik“ heißt jetzt „Automatisch starten“, mit den Punkten
  „Beim Laden“, „Lage“ und „Zeitplan“, wie man es von anderen Handys kennt.
- **„Menü“ statt „Schließen“:** Der Knopf oben links im Standby bringt dich jetzt
  immer ins Hauptmenü von Lumo, statt die App zu schließen. Ist das Handy gesperrt,
  entsperrst du es vorher kurz.

### Behoben
- **Himmel-Stil ohne Wetter:** Kam die neue Uhr per Update an, bevor das App-Update
  installiert war, blieb das Wetter weg. Bis dahin gilt jetzt der Wetter-Schalter
  des Kalenders.
- Die App aus GitHub trägt wieder ihre frühere Signatur. Wer zwischendurch die Version
  mit neuer Signatur installiert hatte, muss die App einmal neu installieren.
- Der automatische Start beim kabellosen Laden im Querformat klappt jetzt
  zuverlässig, auch unter Android 15 und wenn das Handy erst verzögert sperrt.
- Ein in den Hintergrund geschickter Standby gilt nicht mehr dauerhaft als offen.

---

## 1.0.0

*18. Dezember 2026 · Builds 1.0.0-dev.11 bis 1.0.0-dev.35*

Die erste richtige Version: Die App aktualisiert sich selbst, hat einen neuen
Startscreen und alle Einstellungen an einem Ort.

### Neu
- **Updates direkt in der App.** Kleine Änderungen kommen still im Hintergrund,
  größere App-Updates installierst du mit einem Fingertipp.
- **Splash-Screen** mit dem App-Icon beim Start, ohne künstliche Wartezeit.
- **Neuer Startscreen** mit großem Knopf „Standby öffnen“, einer Status-Karte für
  die Automatik und Hinweisen nur dann, wenn wirklich etwas fehlt.
- **Alle Einstellungen im Startscreen**, sortiert nach „Uhr“ (Uhr-Stil, Farben,
  Ziffern verdrehen, Abdunkeln) und „App“ (Automatik, Updates, Info).
- **Mehrere Uhr-Stile gleichzeitig wählen:** im Standby wischst du nur durch die
  Stile, die du ausgewählt hast.
- **Automatik einstellbar:** wähle, ob der Standby beim Laden per Kabel, kabellos
  oder bei beidem startet. Ein kurzer Text erklärt, wie es funktioniert.
- **Versionsnummern** wie 1.0.0 statt Build-Nummern.

### Verbessert
- Die App ist jetzt mit einem eigenen Schlüssel signiert, Play Protect warnt
  nicht mehr vor der Installation.
- Der Standby startet immer nur bei gesperrtem Handy.
- Beim manuellen Öffnen ist der Schließen-Knopf sofort zu sehen und blendet
  sich danach aus; beim automatischen Start nachts bleibt er weg.
- Die Ziffern laufen beim Öffnen flüssig hoch, ohne Ruckeln, und die App nutzt
  die höchste Bildwiederholrate des Displays.
- Einstellungen ohne Doppelungen und in Alltagssprache.

---

## 0.5.0 – Erste Android-App

*26. bis 30. November 2026 · Builds 1 bis 8*

Aus der Web-App wird eine native Android-App.

### Neu
- **Android-App** zum Installieren als APK.
- **Automatischer Standby:** liegt das Handy beim kabellosen Laden im
  Querformat, startet die Uhr von selbst.
- **Fester Download-Link** für die jeweils neueste Version.

### Behoben
- Das Menü rutscht nicht mehr unter die Knöpfe und lässt sich auf kleinen
  Bildschirmen scrollen, auch mit Kamera-Aussparung.
- Alle Menü-Einstellungen funktionieren, auch „Ziffern geraderücken“ und die
  Zurücksetzen-Knöpfe, und wirken sofort.
- Einstellungen und die gewählte Uhr bleiben nach dem Schließen erhalten.

---

## 0.4.0 – Neue Uhren

*26. bis 27. Juni 2025 · Web-Version*

### Neu
- Drei neue Uhr-Stile mit eigenen Schriften: **Badeen**, **Kenia** und
  **Six Caps**, zum Durchwischen neben der Nunito-Uhr.
- Kurzer Hinweis beim Wechsel der Schrift.
- Farbpaletten gelten für alle Uhren.

---

## 0.3.0 – Einstellungen

*12. bis 24. Juni 2025 · Web-Version*

### Neu
- **Menü mit Einstellungen:** Farbpalette wählen, Ziffern verdrehen mit
  einstellbarem Intervall, alles zurücksetzen.
- **Abdunkeln nach Zeit:** der Bildschirm wird nach einer Weile dunkler.
- Eigene Schalter und Auswahlfelder im Design der App.

### Verbessert
- Einstellungen zentral gespeichert und Code grundlegend aufgeräumt.

---

## 0.2.0 – Neues Design

*12. bis 15. Mai 2025 · Web-Version*

### Neu
- **Komplett neues Design** rund um die verspielte Nunito-Uhr mit Animationen
  und neuer Schrift.
- Neues Icon.

### Verbessert
- Kalender übersichtlicher.
- Ungenutzte Uhren und Bibliotheken entfernt.

---

## 0.1.0 – Die erste Version

*27. Dezember 2024 bis 1. Januar 2025 · Web-Version*

Der Anfang: eine Standby-Uhr im Browser.

### Neu
- Mehrere Uhren (modern, klassisch, verspielt), zwischen denen man **wischt**.
- Bedienung per Touch.
- Farbpaletten für die Ziffern.
- Wetter-Symbole.
- Kalender-Ansicht.
