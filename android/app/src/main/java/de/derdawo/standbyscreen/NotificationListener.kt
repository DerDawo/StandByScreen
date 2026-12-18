package de.derdawo.standbyscreen

import android.app.KeyguardManager
import android.app.Notification
import android.app.NotificationManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.drawable.Drawable
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import android.util.Base64
import androidx.core.app.NotificationManagerCompat
import java.io.ByteArrayOutputStream
import org.json.JSONArray
import org.json.JSONObject

/**
 * Liest die Benachrichtigungen für die Foto-Ansicht (#49). Android verlangt dafür einmalig den
 * Benachrichtigungszugriff in den Systemeinstellungen. Weitergegeben wird nur, was die Ansicht
 * zeigen soll: Stumme und laufende Benachrichtigungen (Musik, Downloads …) fallen weg, und je nach
 * Einstellung bleibt der Text auf dem Gerät ([Prefs.notificationMode]). Ist auf dem Sperrbildschirm
 * „Inhalte ausblenden“ eingestellt oder ist eine Benachrichtigung als privat markiert, zeigt die
 * Ansicht im gesperrten Zustand nie den Text; geheime Benachrichtigungen erscheinen dann gar nicht.
 */
class NotificationListener : NotificationListenerService() {

    companion object {
        const val MODE_OFF = 0
        const val MODE_COUNT = 1
        const val MODE_SENDER = 2
        const val MODE_FULL = 3
        private const val MAX_ITEMS = 8

        @Volatile private var instance: NotificationListener? = null
        /** Der offene Standby setzt das, um bei Änderungen sofort neu zu zeichnen. */
        @Volatile var onChanged: (() -> Unit)? = null
        private val icons = HashMap<String, String>()
        private val handler = Handler(Looper.getMainLooper())
        private val notify = Runnable { onChanged?.invoke() }

        fun hasAccess(context: Context) =
            NotificationManagerCompat.getEnabledListenerPackages(context).contains(context.packageName)

        /** Öffnet die Systemseite, auf der man den Zugriff erlaubt (wenn möglich direkt für diese App). */
        fun openAccessSettings(context: Context) {
            val detail = if (Build.VERSION.SDK_INT >= 30) Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS)
                .putExtra(
                    Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME,
                    ComponentName(context, NotificationListener::class.java).flattenToString()
                ) else null
            val list = Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)
            runCatching { context.startActivity(detail ?: list) }
                .onFailure { runCatching { context.startActivity(list) } }
        }

        /**
         * Für die Web-App: {"access":true,"items":[{"title","text","app","when","icon"}]}.
         * "items" ist schon nach der Einstellung aufbereitet, neueste zuerst.
         */
        fun json(context: Context): String {
            val mode = Prefs(context).notificationMode
            val out = JSONObject().put("mode", mode)
            if (mode == MODE_OFF) return out.put("access", true).put("items", JSONArray()).toString()
            if (!hasAccess(context)) return out.put("access", false).put("items", JSONArray()).toString()
            val items = runCatching { instance?.items(mode) }.getOrNull() ?: JSONArray()
            return out.put("access", true).put("items", items).toString()
        }
    }

    override fun onListenerConnected() {
        instance = this
        changed()
    }

    override fun onListenerDisconnected() {
        if (instance === this) instance = null
        changed()
    }

    override fun onDestroy() {
        if (instance === this) instance = null
        super.onDestroy()
    }

    override fun onNotificationPosted(sbn: StatusBarNotification) = changed()
    override fun onNotificationRemoved(sbn: StatusBarNotification) = changed()
    override fun onNotificationRankingUpdate(rankingMap: RankingMap) = changed()

    /** Mehrere Änderungen kurz hintereinander nur einmal melden. */
    private fun changed() {
        handler.removeCallbacks(notify)
        handler.postDelayed(notify, 300)
    }

    private fun items(mode: Int): JSONArray {
        val sbns = activeNotifications ?: return JSONArray()
        val ranking = currentRanking
        val locked = getSystemService(KeyguardManager::class.java)?.isKeyguardLocked == true
        val hideSensitive = locked && lockscreenHidesContent()
        val shown = sbns
            .filter { show(it, ranking) }
            .filter { !(locked && it.notification.visibility == Notification.VISIBILITY_SECRET) }
            .sortedByDescending { it.postTime }

        val arr = JSONArray()
        if (mode == MODE_COUNT) {
            shown.groupBy { it.packageName }.entries
                .sortedByDescending { e -> e.value.maxOf { it.postTime } }
                .take(MAX_ITEMS)
                .forEach { (pkg, list) ->
                    val first = list.first()
                    arr.put(JSONObject()
                        .put("title", appName(first))
                        .put("text", if (list.size == 1) "1 Benachrichtigung" else "${list.size} Benachrichtigungen")
                        .put("when", first.postTime)
                        .put("icon", icon(first, pkg)))
                }
            return arr
        }
        shown.take(MAX_ITEMS).forEach { sbn ->
            val n = sbn.notification
            val app = appName(sbn)
            val title = n.extras.getCharSequence(Notification.EXTRA_TITLE)?.toString()?.trim().orEmpty()
            val body = n.extras.getCharSequence(Notification.EXTRA_TEXT)?.toString()?.trim().orEmpty()
            val private = hideSensitive && n.visibility != Notification.VISIBILITY_PUBLIC
            val o = JSONObject().put("when", sbn.postTime).put("icon", icon(sbn, sbn.packageName))
            if (mode == MODE_FULL && !private) {
                o.put("title", title.ifEmpty { app }).put("text", if (title.isEmpty()) "" else body)
            } else if (private) {
                // Sperrbildschirm blendet Inhalte aus: wie Android nur die App nennen
                o.put("title", app).put("text", "Neue Benachrichtigung")
            } else {
                o.put("title", title.ifEmpty { app }).put("text", if (title.isEmpty()) "" else app)
            }
            arr.put(o)
        }
        return arr
    }

    /** Nur das, was auch laut auf dem Sperrbildschirm erscheinen würde. */
    private fun show(sbn: StatusBarNotification, ranking: RankingMap?): Boolean {
        val n = sbn.notification
        if (sbn.packageName == packageName) return false
        if (sbn.isOngoing || !sbn.isClearable) return false
        if (n.flags and Notification.FLAG_GROUP_SUMMARY != 0) return false
        if (n.category == Notification.CATEGORY_TRANSPORT || n.category == Notification.CATEGORY_PROGRESS ||
            n.category == Notification.CATEGORY_SERVICE) return false
        if (ranking != null) {
            val r = Ranking()
            if (ranking.getRanking(sbn.key, r)) {
                if (r.importance in 1 until NotificationManager.IMPORTANCE_DEFAULT) return false // stumm
                if (Build.VERSION.SDK_INT >= 28 && r.isSuspended) return false
            }
        }
        val title = n.extras.getCharSequence(Notification.EXTRA_TITLE)
        val text = n.extras.getCharSequence(Notification.EXTRA_TEXT)
        return !title.isNullOrBlank() || !text.isNullOrBlank()
    }

    /** Android-Einstellung „Sensible Inhalte auf dem Sperrbildschirm ausblenden“, falls lesbar. */
    private fun lockscreenHidesContent(): Boolean = runCatching {
        Settings.Secure.getInt(contentResolver, "lock_screen_allow_private_notifications", 1) == 0
    }.getOrDefault(false)

    private fun appInfo(sbn: StatusBarNotification): ApplicationInfo? {
        @Suppress("DEPRECATION")
        val fromExtras = sbn.notification.extras.getParcelable<ApplicationInfo>("android.appInfo")
        return fromExtras ?: runCatching { packageManager.getApplicationInfo(sbn.packageName, 0) }.getOrNull()
    }

    private fun appName(sbn: StatusBarNotification): String =
        appInfo(sbn)?.let { runCatching { packageManager.getApplicationLabel(it).toString() }.getOrNull() } ?: sbn.packageName

    /** App-Symbol als kleines PNG (data:-URL), je App einmal erzeugt. */
    private fun icon(sbn: StatusBarNotification, pkg: String): String = synchronized(icons) {
        icons.getOrPut(pkg) {
            runCatching {
                val d: Drawable = appInfo(sbn)?.let { packageManager.getApplicationIcon(it) }
                    ?: packageManager.getApplicationIcon(pkg)
                val size = 96
                val bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
                d.setBounds(0, 0, size, size)
                d.draw(Canvas(bmp))
                val bytes = ByteArrayOutputStream().also { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }.toByteArray()
                bmp.recycle()
                "data:image/png;base64," + Base64.encodeToString(bytes, Base64.NO_WRAP)
            }.getOrDefault("")
        }
    }
}
