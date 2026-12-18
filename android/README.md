# StandByScreen – native Android-App

Native Android-Hülle um die bestehende Web-App. Uhren (Nunito, Analog, Kalender, Weltkarte, Ladebalken, Fotos),
Farbpaletten, Ziffern-Rotation und Timeout-Abdunklung kommen 1:1 aus dem Repo-Root
(`index.html`, `script.js`, `components/`, `src/`) und werden beim Build in die APK gepackt.
Kein Hosting, keine PWA, läuft komplett offline.

Alle Einstellungen liegen gebündelt im Startscreen der App (Uhr: Uhr-Stil, Farben, Ziffern verdrehen,
Abdunkeln; App: Automatik, Updates, Info), jeweils auf einer eigenen Seite. Der Standby selbst
ist eine reine Anzeige: Wischen wechselt den Uhr-Stil, Antippen blendet kurz „Schließen“ ein.

Neu und nativ ist die **Automatik**: Lädt das Handy (kabellos oder per Kabel, einstellbar), steht es im Querformat und ist es
gesperrt, öffnet sich der Standby automatisch über dem Sperrbildschirm (ohne Entsperren).
Wird das Laden beendet oder das Handy hochkant gedreht, schließt er sich wieder.

## APK bekommen

**Direkter Download der neuesten Version:**
https://github.com/DerDawo/StandByScreen/releases/latest/download/StandByScreen.apk
(wird bei jedem Push auf `main` automatisch neu gebaut und ersetzt).

* GitHub → **Actions** → „Android APK“ → letzter Lauf → Artefakt **StandByScreen-<Version>** herunterladen
  (ZIP entpacken, `.apk` aufs Handy, installieren, „Unbekannte Apps installieren“ erlauben).
* Oder ein Versions-Tag pushen (siehe unten): dann hängt die APK zusätzlich an einem GitHub-Release.
* Lokal: `cd android && ./gradlew assembleDebug` (Android SDK nötig, z. B. über Android Studio).

Alle Builds sind mit demselben (öffentlichen) Debug-Schlüssel `app/debug.keystore` signiert,
damit neue APKs als Update über die alte installiert werden können.

## Updates ohne neue APK

Die App aktualisiert sich nach einem Push auf `main` weitgehend selbst:

* **Web-App (Uhren, Farben, `script.js` …):** Die Action legt `web.zip` und `update.json`
  ins Release „Neueste APK“. Die App prüft beim Öffnen, beim Auflegen aufs Ladepad und stündlich
  während der Standby läuft, lädt neue Web-Dateien still herunter und zeigt sie sofort an.
  Ohne Internet läuft die zuletzt geladene bzw. die in der APK eingebaute Version.
* **Nativer Teil (`android/`):** Geht nur per neuer APK. Die App erkennt das selbst (Benachrichtigung
  und Knopf „App-Update installieren“ unter **Updates**) und installiert sie nach einer Bestätigung.
  Beim ersten Mal fragt Android nach „Unbekannte Apps installieren“ für StandBy.
* In der App gibt es dafür nur ein Konzept: **Updates** zeigt „auf dem neuesten Stand“ oder
  „Update verfügbar“ mit dem Knopf **Jetzt aktualisieren**. Ob dahinter Web-Update oder APK steckt,
  entscheidet die App. Technische Details (App-Build, Web-Build, „Web-Update verwerfen“) stehen
  unter **Info › Diagnose**.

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
Update steigt); Updates werden darüber erkannt, angezeigt wird sie nur in der Diagnose.

## Einrichtung auf dem Samsung

1. App öffnen, **Standby automatisch starten** einschalten.
2. Unter **Berechtigungen** alles auf ✓ bringen:
   * Benachrichtigungen
   * **Über anderen Apps anzeigen** (wichtigster Punkt: erlaubt das Starten aus dem Hintergrund)
   * Vollbild-Benachrichtigungen (Android 14+, Ersatzweg)
   * Akku-Optimierung aus
3. One UI: *Einstellungen › Akku › Hintergrundnutzungslimits › Nie in Standby versetzte Apps*
   → StandByScreen hinzufügen.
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
| `Updater.kt` | Prüft `update.json`, lädt `web.zip` (Web-Update) bzw. die neue APK (App-Update) |
| `InstallResultReceiver.kt` | Rückmeldung des System-Installers beim App-Update |
