package de.derdawo.standbyscreen

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.content.pm.PackageInfoCompat
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import java.util.zip.ZipInputStream

/**
 * Updates ohne manuelles APK-Installieren.
 *
 * Bei jedem Push auf `main` veröffentlicht die GitHub Action im Release "Neueste APK":
 *  - `update.json`  { build, version, commit, nativeTree }
 *  - `web.zip`      die Web-App (index.html, script.js, components/ …)
 *  - `StandByScreen.apk`
 *
 * **Web-Update:** Ist `build` neuer als das, was die App gerade zeigt, wird `web.zip` still
 * heruntergeladen und nach `files/web/<build>/` entpackt. [StandbyActivity] lädt die Web-App
 * dann von dort statt aus den APK-Assets (und lädt einen offenen Standby sofort neu).
 *
 * **App-Update:** Hat sich der native Teil (`android/`) geändert, erkennbar an `nativeTree`,
 * reicht ein Web-Update nicht. Dann bietet die App die neue APK an und installiert sie über
 * den [PackageInstaller] nach einer Bestätigung durch den Nutzer.
 *
 * **Für den Nutzer** gibt es nur ein Konzept: „aktuell“ oder „Update verfügbar“ plus
 * [updateNow]. Web-Updates laufen still, ob dahinter Web-Update oder APK steckt, entscheidet
 * die App. Angezeigt wird nur die Version (x.y.z aus dem Git-Tag, siehe android.yml); die
 * Build-Nummern (`versionCode` = GitHub-Run-Nummer) bleiben intern und stehen in der Diagnose.
 */
object Updater {

    private const val TAG = "Updater"
    private const val BASE = "https://github.com/DerDawo/StandByScreen/releases/latest/download/"
    private const val CHANNEL_UPDATES = "updates"
    private const val NOTIF_UPDATE = 3
    private const val MIN_CHECK_INTERVAL_MS = 10 * 60 * 1000L

    private val executor = Executors.newSingleThreadExecutor()
    private val main = Handler(Looper.getMainLooper())
    private val checking = AtomicBoolean(false)
    private val installing = AtomicBoolean(false)

    /** Wird auf dem Main-Thread aufgerufen, sobald neue Web-Dateien bereitliegen. */
    @Volatile var onWebUpdated: (() -> Unit)? = null
    /** Wird auf dem Main-Thread aufgerufen, wenn sich der Update-Status geändert hat. */
    @Volatile var onStateChanged: (() -> Unit)? = null

    /** Verständliche Meldung zur letzten Aktion für die Update-Seite (`null` = nichts Besonderes). */
    @Volatile var userMessage: String? = null
        private set
    /** Technische Meldung für die Diagnose. */
    @Volatile var lastDetail: String = "–"
        private set

    /** Läuft gerade eine Prüfung oder Installation? */
    val busy: Boolean get() = checking.get() || installing.get()

    private fun report(user: String?, detail: String) {
        userMessage = user
        lastDetail = detail
        main.post { onStateChanged?.invoke() }
    }

    private fun sp(context: Context) =
        context.applicationContext.getSharedPreferences("updater", Context.MODE_PRIVATE)

    /** Build-Nummer der installierten APK (= GitHub-Run-Nummer, lokal 1). */
    fun installedBuild(context: Context): Int = runCatching {
        PackageInfoCompat.getLongVersionCode(
            context.packageManager.getPackageInfo(context.packageName, 0)
        ).toInt()
    }.getOrDefault(0)

    /** Version (x.y.z) der installierten APK. */
    fun installedVersion(context: Context): String = runCatching {
        context.packageManager.getPackageInfo(context.packageName, 0).versionName
    }.getOrNull() ?: "?"

    /**
     * Version des ganzen Pakets, die der Nutzer sieht: die der heruntergeladenen Web-App, falls
     * aktiv (ältere Web-Updates ohne Versionsangabe zählen als installierte Version). Steht ein
     * App-Update aus, gilt noch die installierte Version, denn erst damit ist alles auf Stand.
     */
    fun shownVersion(context: Context): String {
        val installed = installedVersion(context)
        if (activeWebDir(context) == null || nativeUpdateAvailable(context)) return installed
        return sp(context).getString("web_version", null)?.takeIf { it.isNotEmpty() } ?: installed
    }

    /** Neueste veröffentlichte Version laut `update.json` (leer = unbekannt). */
    fun latestVersion(context: Context): String = sp(context).getString("latest_version", "") ?: ""

    /** Build-Nummer der heruntergeladenen Web-App (0 = keine). */
    fun webBuild(context: Context): Int = sp(context).getInt("web_build", 0)

    /** Build, den der Standby gerade anzeigt: heruntergeladene Web-App oder APK-Assets. */
    fun shownWebBuild(context: Context): Int = if (activeWebDir(context) != null) webBuild(context) else installedBuild(context)

    private fun webRoot(context: Context) = File(context.filesDir, "web")

    /**
     * Ordner der heruntergeladenen Web-App, falls sie neuer ist als die in der APK
     * eingebaute. Sonst `null` (dann gelten die APK-Assets).
     */
    fun activeWebDir(context: Context): File? {
        val build = webBuild(context)
        if (build <= installedBuild(context)) return null
        val dir = File(webRoot(context), build.toString())
        return if (File(dir, "index.html").isFile) dir else null
    }

    /** Heruntergeladene Web-App verwerfen, zurück zur Version aus der APK. */
    fun resetWeb(context: Context) {
        sp(context).edit().putInt("web_build", 0).remove("web_version").apply()
        executor.execute { webRoot(context).deleteRecursively() }
        userMessage = null
        lastDetail = "Web-App auf die eingebaute Version zurückgesetzt"
        main.post { onWebUpdated?.invoke(); onStateChanged?.invoke() }
    }

    fun latestBuild(context: Context): Int = sp(context).getInt("latest_build", 0)
    fun lastCheck(context: Context): Long = sp(context).getLong("last_check", 0)

    /** Neue APK mit geändertem nativen Teil verfügbar? */
    fun nativeUpdateAvailable(context: Context): Boolean {
        val s = sp(context)
        val latest = s.getInt("latest_build", 0)
        val tree = s.getString("latest_native_tree", "") ?: ""
        if (latest <= installedBuild(context)) return false
        // Lokale Builds kennen ihren Stand nicht -> jede neuere CI-APK anbieten
        return BuildConfig.NATIVE_TREE.isEmpty() || tree != BuildConfig.NATIVE_TREE
    }

    /** Gibt es irgendetwas Neueres, als gerade läuft (Web oder APK)? */
    fun updateAvailable(context: Context): Boolean =
        nativeUpdateAvailable(context) || latestBuild(context) > shownWebBuild(context)

    /**
     * „Jetzt aktualisieren“: braucht es eine neue APK, wird sie installiert, sonst wird die
     * Web-App sofort neu geladen (falls das stille Update im Hintergrund nicht geklappt hat).
     */
    fun updateNow(activity: android.app.Activity) {
        if (nativeUpdateAvailable(activity)) Permissions.installNativeUpdate(activity)
        else checkAsync(activity, force = true)
    }

    /**
     * Fragt `update.json` ab und lädt bei Bedarf die neue Web-App. Läuft im Hintergrund,
     * höchstens alle 10 Minuten (außer [force]).
     */
    fun checkAsync(context: Context, force: Boolean = false) {
        val app = context.applicationContext
        if (!force && System.currentTimeMillis() - lastCheck(app) < MIN_CHECK_INTERVAL_MS) return
        if (!checking.compareAndSet(false, true)) return
        report(null, "Suche nach Updates …")
        executor.execute {
            try {
                runCheck(app)
            } catch (e: Exception) {
                Log.w(TAG, "Update-Prüfung fehlgeschlagen", e)
                userMessage = "Gerade keine Verbindung. StandBy versucht es später noch einmal."
                lastDetail = "Prüfung fehlgeschlagen: ${e.javaClass.simpleName} ${e.message ?: ""}".trim()
            } finally {
                checking.set(false)
                main.post { onStateChanged?.invoke() }
            }
        }
    }

    private fun runCheck(context: Context) {
        val json = JSONObject(String(download(BASE + "update.json"), Charsets.UTF_8))
        val build = json.getInt("build")
        val version = json.optString("version", "")
        val nativeTree = json.optString("nativeTree", "")
        sp(context).edit()
            .putLong("last_check", System.currentTimeMillis())
            .putInt("latest_build", build)
            .putString("latest_version", version)
            .putString("latest_native_tree", nativeTree)
            .apply()

        val installed = installedBuild(context)
        val current = maxOf(installed, webBuild(context))
        if (build > current) {
            try {
                installWeb(context, build)
            } catch (e: Exception) {
                // Nächster Versuch nicht erst in 10 Minuten blockieren
                sp(context).edit().putLong("last_check", 0).apply()
                throw e
            }
            lastDetail = "Web-App auf Build $build aktualisiert"
            // Still im Hintergrund; nur melden, wenn damit wirklich alles auf Stand ist
            userMessage = if (nativeUpdateAvailable(context) || version.isEmpty()) null
                else "Aktualisiert auf Version $version"
            main.post { onWebUpdated?.invoke() }
        } else {
            lastDetail = "Web-App ist aktuell (Build $current)"
            userMessage = null
        }
        cleanupOldWebDirs(context)

        if (nativeUpdateAvailable(context)) notifyNativeUpdate(context, build, version)
    }

    private fun installWeb(context: Context, build: Int) {
        val root = webRoot(context).apply { mkdirs() }
        val tmp = File(root, "tmp-$build").apply { deleteRecursively(); mkdirs() }
        val zip = File(context.cacheDir, "web.zip")
        zip.writeBytes(download(BASE + "web.zip"))
        unzip(zip, tmp)
        zip.delete()
        check(File(tmp, "index.html").isFile) { "web.zip enthält keine index.html" }
        // Während GitHub die Release-Dateien austauscht, kann kurz noch das alte ZIP kommen
        val zipInfo = runCatching { JSONObject(File(tmp, "update.json").readText()) }.getOrNull()
        val zipBuild = zipInfo?.optInt("build", -1) ?: -1
        if (zipBuild != build) {
            tmp.deleteRecursively()
            throw java.io.IOException("web.zip passt nicht zu Build $build (enthält $zipBuild)")
        }
        val target = File(root, build.toString())
        target.deleteRecursively()
        check(tmp.renameTo(target)) { "Konnte Web-Ordner nicht verschieben" }
        sp(context).edit()
            .putInt("web_build", build)
            .putString("web_version", zipInfo?.optString("version", "") ?: "")
            .commit()
    }

    private fun cleanupOldWebDirs(context: Context) {
        val keep = activeWebDir(context)?.name
        webRoot(context).listFiles()?.forEach { if (it.name != keep) it.deleteRecursively() }
    }

    private fun unzip(zip: File, into: File) {
        val base = into.canonicalPath + File.separator
        ZipInputStream(zip.inputStream().buffered()).use { zis ->
            while (true) {
                val entry = zis.nextEntry ?: break
                val out = File(into, entry.name)
                // Schutz vor "../"-Pfaden im Archiv
                require(out.canonicalPath.startsWith(base)) { "Ungültiger Pfad im Archiv: ${entry.name}" }
                if (entry.isDirectory) {
                    out.mkdirs()
                } else {
                    out.parentFile?.mkdirs()
                    out.outputStream().use { zis.copyTo(it) }
                }
            }
        }
    }

    private fun download(url: String): ByteArray {
        var current = URL(url)
        repeat(5) {
            val conn = (current.openConnection() as HttpURLConnection).apply {
                connectTimeout = 15_000
                readTimeout = 60_000
                useCaches = false
                instanceFollowRedirects = true
                setRequestProperty("Cache-Control", "no-cache")
            }
            try {
                val code = conn.responseCode
                if (code in 300..399) {
                    current = URL(current, conn.getHeaderField("Location"))
                    return@repeat
                }
                if (code != 200) throw java.io.IOException("HTTP $code für $current")
                return conn.inputStream.use { it.readBytes() }
            } finally {
                conn.disconnect()
            }
        }
        throw java.io.IOException("Zu viele Weiterleitungen für $url")
    }

    // ---- App-Update (neue APK) ----

    private fun notifyNativeUpdate(context: Context, build: Int, version: String) {
        val s = sp(context)
        if (s.getInt("notified_build", 0) >= build) return
        s.edit().putInt("notified_build", build).apply()
        val nm = context.getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(
            NotificationChannel(CHANNEL_UPDATES, "Updates", NotificationManager.IMPORTANCE_DEFAULT).apply {
                description = "Meldet, wenn ein Update für StandBy bereitsteht."
            }
        )
        val open = PendingIntent.getActivity(
            context, 0, Intent(context, MainActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        nm.notify(
            NOTIF_UPDATE,
            NotificationCompat.Builder(context, CHANNEL_UPDATES)
                .setSmallIcon(android.R.drawable.stat_sys_download_done)
                .setContentTitle("Update verfügbar")
                .setContentText(
                    if (version.isEmpty()) "Tippen, um StandBy zu aktualisieren."
                    else "Tippen, um auf Version $version zu aktualisieren."
                )
                .setContentIntent(open)
                .setAutoCancel(true)
                .build()
        )
    }

    /**
     * Lädt die neueste APK herunter und übergibt sie dem System-Installer. Android zeigt dann
     * einen Bestätigungsdialog ("Aktualisieren"). Die App muss "Unbekannte Apps installieren"
     * erlaubt haben (siehe [MainActivity]).
     */
    fun installNativeUpdate(context: Context) {
        val app = context.applicationContext
        if (!installing.compareAndSet(false, true)) return
        report(null, "Lade APK herunter …")
        executor.execute {
            try {
                val apk = download(BASE + "StandByScreen.apk")
                val installer = app.packageManager.packageInstaller
                val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply {
                    setAppPackageName(app.packageName)
                    if (Build.VERSION.SDK_INT >= 31) {
                        setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
                    }
                }
                val id = installer.createSession(params)
                installer.openSession(id).use { session ->
                    session.openWrite("StandByScreen.apk", 0, apk.size.toLong()).use { it.write(apk) }
                    val flags = PendingIntent.FLAG_UPDATE_CURRENT or
                        (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
                    val result = PendingIntent.getBroadcast(
                        app, id, Intent(app, InstallResultReceiver::class.java), flags
                    )
                    session.commit(result.intentSender)
                }
                lastDetail = "APK an den Installer übergeben"
            } catch (e: Exception) {
                Log.w(TAG, "App-Update fehlgeschlagen", e)
                userMessage = "Update hat nicht geklappt. Bitte später noch einmal versuchen."
                lastDetail = "APK-Installation fehlgeschlagen: ${e.javaClass.simpleName} ${e.message ?: ""}".trim()
            } finally {
                installing.set(false)
                main.post { onStateChanged?.invoke() }
            }
        }
    }

    internal fun reportInstallResult(user: String?, detail: String) = report(user, detail)
}
