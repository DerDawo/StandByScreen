# Lumo – native Android-App

Native Android-Hülle um die bestehende Web-App. Uhren (Verspielt, Analog, Kalender, Weltkarte, Ladebalken, Fotos, Himmel, Erde),
Farbpaletten, Ziffern-Rotation und Timeout-Abdunklung kommen 1:1 aus dem Repo-Root
(`index.html`, `script.js`, `components/`, `src/`) und werden beim Build in die APK gepackt.
Kein Hosting, keine PWA, läuft komplett offline.

Alle Einstellungen liegen gebündelt im Startscreen der App (Uhr: Uhr-Stil, Farben, Ziffern verdrehen,
Abdunkeln; App: Automatik, Updates, Info), jeweils auf einer eigenen Seite. Der Standby selbst
ist eine reine Anzeige: Wischen wechselt den Uhr-Stil, Antippen blendet kurz „Menü“ ein
(führt zurück in den Startscreen).

Neu und nativ ist die **Automatik**: Lädt das Handy (kabellos oder per Kabel, einstellbar), steht es im Querformat und ist es
gesperrt, öffnet sich der Standby automatisch über dem Sperrbildschirm (ohne Entsperren).
Wird das Laden beendet oder das Handy hochkant gedreht, schließt er sich wieder.

## App bekommen

Nutzer installieren Lumo aus Google Play:
https://play.google.com/store/apps/details?id=de.derdawo.lumo

Zum Testen: GitHub → **Actions** → „Android APK“ → letzter Lauf → Artefakt **StandByScreen-<Version>**,
oder lokal `cd android && ./gradlew assembleGithubDebug` (Android SDK nötig, z. B. über Android Studio).

## Updates

Die App lädt und installiert selbst nichts. Sie fragt Google Play über die In-App-Updates-Schnittstelle,
ob es eine neuere Version gibt (beim Öffnen, beim Auflegen aufs Ladepad und stündlich im Standby, höchstens
alle 30 Minuten). Falls ja, kommt je Version eine Benachrichtigung, dazu ein Hinweis im Startscreen und
unter **Updates**. Antippen öffnet den Play-Eintrag. Das klappt nur bei Installationen aus Google Play.
Auch Änderungen an der Web-App (Uhren, Farben) kommen erst mit der nächsten Play-Version an.

## Google Play

Aus demselben Code entstehen zwei Varianten (Product Flavors in `app/build.gradle.kts`):

* **play**: das App-Bundle (`.aab`) für Google Play, mit eigener App-ID `de.derdawo.lumo`
  (`de.derdawo.standbyscreen` ist bei Play schon vergeben). Es fehlen `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`
  (die App öffnet stattdessen die Akku-Liste der Systemeinstellungen) und `USE_EXACT_ALARM` (Widgets nutzen
  dort `SCHEDULE_EXACT_ALARM`, ohne die Erlaubnis ein 5-Sekunden-Fenster).
  Siehe `app/src/play/AndroidManifest.xml`.
* **github** (Standard): APK zum Testen und zugleich die letzte Version für alle, die Lumo von GitHub
  installiert haben. Sie aktualisiert sich nicht mehr, sondern weist auf Google Play hin.

Damit frühere GitHub-Installationen diese letzte Version noch bekommen, veröffentlicht die CI weiter das
Release „Neueste APK“ (`StandByScreen.apk`, `web.zip`, `update.json`). Ohne Anmeldung abrufbar ist es
nur, solange das Repo öffentlich ist. Danach kann der Kanal aus `android.yml` entfernt werden.

Die CI baut bei jedem Lauf beide: Artefakt **Lumo-Play-<Version>** enthält das AAB, bei
Versions-Tags hängt es zusätzlich am GitHub-Release. Signiert ist es mit dem Release-Schlüssel
aus den Secrets, der in der Play Console als **Upload-Schlüssel** dient (Play App Signing).
`versionCode` ist die GitHub-Run-Nummer und steigt damit von selbst.

Lokal: `./gradlew bundlePlayRelease` (AAB) bzw. `./gradlew assembleGithubDebug`.

Datenschutzerklärung für den Store-Eintrag: [`docs/datenschutz.md`](../docs/datenschutz.md).

## Versionsnummern

Sichtbar ist nur eine Version nach [SemVer](https://semver.org/lang/de/), z. B. **Version 1.2.0**.
Sie kommt aus Git-Tags:

* Commit mit Tag `v1.2.0` (oder `1.2.0`) → Version `1.2.0` (plus GitHub-Release „Version 1.2.0“ mit der APK).
* Jeder andere Push auf `main` → Vorschau `1.2.0-dev.<Run-Nummer>` (letzter Tag + Zusatz).
* Noch kein Tag vorhanden → `1.0.0-dev.<Run-Nummer>`.

Neue Version setzen: auf dem aktuellen `main` taggen und pushen, z. B.

```sh
git checkout main && git pull
git tag v1.1.0
git push origin v1.1.0
```

(oder auf GitHub unter **Releases › Draft a new release** einen neuen Tag `v1.1.0` auf `main` anlegen).
Hochzählen: **Major** (2.0.0) für große Umbauten, **Minor** (1.1.0) für neue Features,
**Patch** (1.0.1) für Bugfixes und kleine Anpassungen.

Intern läuft `versionCode` weiter als GitHub-Run-Nummer (Android verlangt, dass sie bei jedem
Update steigt); Google Play erkennt Updates daran, angezeigt wird sie nur in der Diagnose.

## Einrichtung auf dem Samsung

1. App öffnen, **Standby automatisch starten** einschalten.
2. Unter **Berechtigungen** alles auf ✓ bringen:
   * Benachrichtigungen
   * **Über anderen Apps anzeigen** (wichtigster Punkt: erlaubt das Starten aus dem Hintergrund)
   * Vollbild-Benachrichtigungen (Android 14+, Ersatzweg)
   * Akku-Optimierung aus
3. One UI: *Einstellungen › Akku › Hintergrundnutzungslimits › Nie in Standby versetzte Apps*
   → Lumo hinzufügen.
4. Handy aufs Induktions-Pad im Querformat stellen und sperren. Im Bereich **Live-Status**
   der App siehst du, ob Laden/Kabellos/Querformat erkannt werden.

Den Standby schließt du mit der Zurück-Geste. Danach öffnet er sich erst wieder,
wenn du das Handy vom Lader nimmst oder einmal hochkant drehst.

### Optional: Samsung „Modi und Routinen“

Die App braucht Routinen nicht, kann aber zusätzlich so ausgelöst werden:
Routine *Wenn: Ladestatus = Kabelloses Laden* → *Dann: App öffnen* → „StandBy“
(die Standby-Activity ist dafür exportiert). Die eingebaute Automatik ist zuverlässiger,
weil Routinen keine Lage-Erkennung (Querformat) als Bedingung haben.

## Aufbau

| Datei | Aufgabe |
|---|---|
| `StandbyActivity.kt` | WebView mit der Web-App aus den Assets, Vollbild, Querformat, `showWhenLocked` + `turnScreenOn` |
| `StandbyMonitorService.kt` | Vordergrund-Dienst: Ladetyp (kabellos), Sperrstatus, startet/beendet den Standby |
| `OrientationDetector.kt` | Querformat über den Lagesensor (Display-Rotation ist bei gesperrtem Handy nicht nutzbar) |
| `MainActivity.kt` | Einrichtung, Berechtigungen, Live-Status |
| `BootReceiver.kt` | Startet die Überwachung nach Neustart/Update neu |
| `Updater.kt` | Meldet neue Versionen und öffnet Google Play |
| `UpdateSource.kt` | Je Variante: `play` fragt Google Play, `github` kennt nur den Umzugshinweis |
