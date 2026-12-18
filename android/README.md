# StandByScreen – native Android-App

Native Android-Hülle um die bestehende Web-App. Uhren (Nunito, Kenia, SixCaps, Badeen),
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

* GitHub → **Actions** → „Android APK“ → letzter Lauf → Artefakt **StandByScreen-apk** herunterladen
  (ZIP entpacken, `.apk` aufs Handy, installieren, „Unbekannte Apps installieren“ erlauben).
* Oder ein Tag `v1.0.0` pushen: dann hängt die APK zusätzlich an einem GitHub-Release.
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
* Unter **Updates** siehst du App- und Web-Build, kannst manuell suchen oder ein Web-Update
  verwerfen, falls mal etwas kaputt ist.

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
