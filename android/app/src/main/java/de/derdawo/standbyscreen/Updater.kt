package de.derdawo.standbyscreen

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.content.pm.PackageInfoCompat
import java.io.File
import kotlin.concurrent.thread

/**
 * Hinweis auf neue Versionen. Die App lädt und installiert selbst nichts: [UpdateSource] fragt
 * Google Play, ob es eine neuere Version gibt, dann kommt eine Benachrichtigung, und Antippen
 * öffnet den Play-Eintrag von Lumo.
 *
 * Die frühere APK von GitHub (Flavor `github`) hat eine andere App-ID und lässt sich nicht über
 * Play aktualisieren. Sie weist stattdessen einmalig per Benachrichtigung und dauerhaft im
 * Startscreen auf den Umzug hin ([moved]).
 */
object Updater {

    private const val TAG = "Updater"
    private const val STORE_URL = "https://play.google.com/store/apps/details?id=de.derdawo.lumo"
    private const val CHANNEL_UPDATES = "updates"
    private const val NOTIF_UPDATE = 3
    private const val MIN_CHECK_INTERVAL_MS = 30 * 60 * 1000L

    const val MOVED_TITLE = "Lumo gibt es jetzt bei Google Play"
    const val MOVED_TEXT = "Diese Version bekommt keine Updates mehr. Installiere Lumo aus Google Play, " +
        "richte es dort neu ein und deinstalliere danach diese App."

    /** Diese Installation stammt nicht aus Google Play und bekommt keine Updates mehr. */
    val moved: Boolean get() = !BuildConfig.PLAY_STORE

    /** Wird auf dem Main-Thread aufgerufen, wenn sich der Update-Status geändert hat. */
    var onStateChanged: (() -> Unit)? = null

    /** Läuft gerade eine Prüfung? */
    var busy = false
        private set
    /** Verständliche Meldung zur letzten Prüfung für die Update-Seite (`null` = nichts Besonderes). */
    var userMessage: String? = null
        private set
    /** Technische Meldung für die Diagnose. */
    var lastDetail: String = "–"
        private set

    private fun sp(context: Context) =
        context.applicationContext.getSharedPreferences("play_updates", Context.MODE_PRIVATE)

    /** Build-Nummer der installierten App (= Run-Nummer der CI, lokal 1). */
    fun installedBuild(context: Context): Int = runCatching {
        PackageInfoCompat.getLongVersionCode(
            context.packageManager.getPackageInfo(context.packageName, 0)
        ).toInt()
    }.getOrDefault(0)

    /** Version (x.y.z) der installierten App. */
    fun installedVersion(context: Context): String = runCatching {
        context.packageManager.getPackageInfo(context.packageName, 0).versionName
    }.getOrNull() ?: "?"

    /** Build-Nummer der neuen Version bei Google Play laut letzter Prüfung (0 = keine). */
    fun latestBuild(context: Context): Int = sp(context).getInt("latest_build", 0)
    fun lastCheck(context: Context): Long = sp(context).getLong("last_check", 0)

    /** Liegt bei Google Play eine neuere Version als die installierte? */
    fun updateAvailable(context: Context): Boolean = latestBuild(context) > installedBuild(context)

    private fun storeIntent() = Intent(Intent.ACTION_VIEW, Uri.parse(STORE_URL))

    /** Öffnet Lumo in Google Play (ohne Play-App im Browser). */
    fun openStore(context: Context) {
        runCatching { context.startActivity(storeIntent()) }
    }

    /**
     * Sucht im Hintergrund nach einer neuen Version, höchstens alle 30 Minuten (außer [force]).
     * Nur auf dem Main-Thread aufrufen.
     */
    fun checkAsync(context: Context, force: Boolean = false) {
        val app = context.applicationContext
        removeOldDownloads(app)
        if (moved) {
            notifyMoved(app)
            return
        }
        // Betrag: Eine zurückgestellte Uhr soll die Prüfung nicht lange blockieren
        if (busy || (!force && Math.abs(System.currentTimeMillis() - lastCheck(app)) < MIN_CHECK_INTERVAL_MS)) return
        busy = true
        userMessage = null
        onStateChanged?.invoke()
        UpdateSource.check(app) { result ->
            busy = false
            result.onSuccess { build ->
                sp(app).edit()
                    .putLong("last_check", System.currentTimeMillis())
                    .putInt("latest_build", build)
                    .apply()
                lastDetail = if (build > 0) "Google Play bietet Build $build an" else "Google Play meldet keine neuere Version"
                if (updateAvailable(app)) notifyUpdate(app, build)
                else app.getSystemService(NotificationManager::class.java).cancel(NOTIF_UPDATE)
            }.onFailure {
                Log.w(TAG, "Update-Prüfung fehlgeschlagen", it)
                userMessage = "Google Play antwortet gerade nicht. Lumo versucht es später noch einmal."
                lastDetail = "Prüfung fehlgeschlagen: ${it.javaClass.simpleName} ${it.message ?: ""}".trim()
            }
            onStateChanged?.invoke()
        }
    }

    /** Reste der früheren Updates von GitHub (heruntergeladene Web-App und ihr Status) löschen. */
    private fun removeOldDownloads(context: Context) {
        val web = File(context.filesDir, "web")
        if (!web.exists()) return
        context.deleteSharedPreferences("updater")
        thread { web.deleteRecursively() }
    }

    /** Je neuer Version nur einmal melden. */
    private fun notifyUpdate(context: Context, build: Int) {
        if (sp(context).getInt("notified_build", 0) >= build) return
        sp(context).edit().putInt("notified_build", build).apply()
        notify(context, "Neue Version verfügbar", "Tippen, um Lumo in Google Play zu aktualisieren.")
    }

    private fun notifyMoved(context: Context) {
        if (sp(context).getBoolean("moved_notified", false)) return
        sp(context).edit().putBoolean("moved_notified", true).apply()
        notify(context, MOVED_TITLE, MOVED_TEXT)
    }

    private fun notify(context: Context, title: String, text: String) {
        val nm = context.getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(
            NotificationChannel(CHANNEL_UPDATES, "Updates", NotificationManager.IMPORTANCE_DEFAULT).apply {
                description = "Meldet, wenn es eine neue Version von Lumo gibt."
            }
        )
        val open = PendingIntent.getActivity(
            context, 0, storeIntent(), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        nm.notify(
            NOTIF_UPDATE,
            NotificationCompat.Builder(context, CHANNEL_UPDATES)
                .setSmallIcon(android.R.drawable.stat_sys_download_done)
                .setContentTitle(title)
                .setContentText(text)
                .setStyle(NotificationCompat.BigTextStyle().bigText(text))
                .setContentIntent(open)
                .setAutoCancel(true)
                .build()
        )
    }
}
