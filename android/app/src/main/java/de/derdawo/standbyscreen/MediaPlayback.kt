package de.derdawo.standbyscreen

import android.content.ComponentName
import android.content.Context
import android.graphics.Bitmap
import android.media.MediaMetadata
import android.media.session.MediaController
import android.media.session.MediaSession
import android.media.session.MediaSessionManager
import android.media.session.PlaybackState
import android.os.Handler
import android.os.Looper
import android.util.Base64
import java.io.ByteArrayOutputStream
import org.json.JSONObject

/**
 * Laufende Musik für die Uhren (#63): Titel, Interpret, Cover und Steuerung. Android gibt die
 * Mediensitzungen nur an Apps mit Benachrichtigungszugriff heraus; den hat die App schon für die
 * Foto-Ansicht, eine neue Berechtigung braucht es also nicht. Nur aktiv, solange der Standby offen ist.
 */
object MediaPlayback {

    private const val ART_SIZE = 192

    private val handler = Handler(Looper.getMainLooper())
    private var manager: MediaSessionManager? = null
    private var listenerComponent: ComponentName? = null
    private var onChanged: (() -> Unit)? = null
    private val watched = HashMap<MediaSession.Token, MediaController>()
    private val notify = Runnable { onChanged?.invoke() }

    @Volatile private var artKey: String? = null
    @Volatile private var artData: String = ""

    private val sessionsListener = MediaSessionManager.OnActiveSessionsChangedListener { list ->
        watch(list.orEmpty())
        changed()
    }

    private val controllerCallback = object : MediaController.Callback() {
        override fun onPlaybackStateChanged(state: PlaybackState?) = changed()
        override fun onMetadataChanged(metadata: MediaMetadata?) = changed()
        override fun onSessionDestroyed() = changed()
    }

    /** Beginnt zu beobachten (Hauptthread). Ohne Zugriff passiert nichts; [start] darf wiederholt werden. */
    fun start(context: Context, onChange: () -> Unit) {
        onChanged = onChange
        if (manager != null || !NotificationListener.hasAccess(context)) return
        val m = context.getSystemService(MediaSessionManager::class.java) ?: return
        val component = ComponentName(context, NotificationListener::class.java)
        runCatching {
            m.addOnActiveSessionsChangedListener(sessionsListener, component, handler)
            manager = m
            listenerComponent = component
            watch(m.getActiveSessions(component))
        }
    }

    fun stop() {
        handler.removeCallbacks(notify)
        runCatching { manager?.removeOnActiveSessionsChangedListener(sessionsListener) }
        watched.values.forEach { runCatching { it.unregisterCallback(controllerCallback) } }
        watched.clear()
        manager = null
        listenerComponent = null
        onChanged = null
    }

    private fun watch(list: List<MediaController>) {
        val tokens = list.map { it.sessionToken }.toSet()
        watched.keys.filter { it !in tokens }.forEach { t ->
            watched.remove(t)?.let { runCatching { it.unregisterCallback(controllerCallback) } }
        }
        list.filter { it.sessionToken !in watched }.forEach { c ->
            runCatching { c.registerCallback(controllerCallback, handler) }
            watched[c.sessionToken] = c
        }
    }

    /** Mehrere Änderungen kurz hintereinander (Titelwechsel, Cover, Status) nur einmal melden. */
    private fun changed() {
        handler.removeCallbacks(notify)
        handler.postDelayed(notify, 250)
    }

    /**
     * Die Sitzung, die gezeigt wird: die erste, die gerade spielt, sonst die erste pausierte mit Titel
     * (damit man nach Pause wieder starten kann). Gestoppte und leere Sitzungen zählen nicht.
     */
    private fun current(context: Context): MediaController? {
        val m = manager ?: context.getSystemService(MediaSessionManager::class.java) ?: return null
        val component = listenerComponent ?: ComponentName(context, NotificationListener::class.java)
        val list = runCatching { m.getActiveSessions(component) }.getOrNull().orEmpty()
            .filter { c -> !c.metadata?.getString(MediaMetadata.METADATA_KEY_TITLE).isNullOrBlank() }
        return list.firstOrNull { it.playbackState?.state in PLAYING_STATES }
            ?: list.firstOrNull { it.playbackState?.state == PlaybackState.STATE_PAUSED }
    }

    private val PLAYING_STATES = setOf(
        PlaybackState.STATE_PLAYING, PlaybackState.STATE_BUFFERING, PlaybackState.STATE_CONNECTING,
        PlaybackState.STATE_FAST_FORWARDING, PlaybackState.STATE_REWINDING,
        PlaybackState.STATE_SKIPPING_TO_NEXT, PlaybackState.STATE_SKIPPING_TO_PREVIOUS,
    )

    /**
     * Für die Web-App: {"access":true,"active":true,"playing":true,"title","artist","app","art",
     * "canPrev","canNext"}. "active" ist false, wenn nichts läuft oder pausiert ist.
     */
    fun json(context: Context): String {
        val out = JSONObject()
        if (!NotificationListener.hasAccess(context)) return out.put("access", false).put("active", false).toString()
        out.put("access", true)
        val c = runCatching { current(context) }.getOrNull() ?: return out.put("active", false).toString()
        val meta = c.metadata
        val state = c.playbackState
        val title = meta?.getString(MediaMetadata.METADATA_KEY_TITLE)?.trim().orEmpty()
        val artist = (meta?.getString(MediaMetadata.METADATA_KEY_ARTIST)
            ?: meta?.getString(MediaMetadata.METADATA_KEY_ALBUM_ARTIST)
            ?: meta?.getString(MediaMetadata.METADATA_KEY_DISPLAY_SUBTITLE))?.trim().orEmpty()
        val actions = state?.actions ?: 0L
        return out
            .put("active", true)
            .put("playing", state?.state in PLAYING_STATES)
            .put("title", title)
            .put("artist", artist)
            .put("app", appName(context, c.packageName))
            .put("art", art(c.packageName, title, artist, meta))
            .put("canPrev", actions and PlaybackState.ACTION_SKIP_TO_PREVIOUS != 0L)
            .put("canNext", actions and PlaybackState.ACTION_SKIP_TO_NEXT != 0L)
            .toString()
    }

    /** Knöpfe im Player: "toggle", "next" oder "prev". */
    fun action(context: Context, what: String) {
        handler.post {
            val c = runCatching { current(context) }.getOrNull() ?: return@post
            val t = c.transportControls
            runCatching {
                when (what) {
                    "toggle" -> if (c.playbackState?.state in PLAYING_STATES) t.pause() else t.play()
                    "next" -> t.skipToNext()
                    "prev" -> t.skipToPrevious()
                }
            }
            changed()
        }
    }

    private fun appName(context: Context, pkg: String): String = runCatching {
        val pm = context.packageManager
        pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)).toString()
    }.getOrDefault("")

    /** Cover verkleinert als JPEG (data:-URL), nur bei neuem Titel neu erzeugt. */
    private fun art(pkg: String, title: String, artist: String, meta: MediaMetadata?): String {
        val bmp = meta?.getBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART)
            ?: meta?.getBitmap(MediaMetadata.METADATA_KEY_ART)
            ?: meta?.getBitmap(MediaMetadata.METADATA_KEY_DISPLAY_ICON)
        val key = "$pkg|$title|$artist|${bmp?.generationId}"
        synchronized(this) {
            if (key == artKey) return artData
            artData = runCatching {
                if (bmp == null || bmp.isRecycled || bmp.width <= 0 || bmp.height <= 0) return@runCatching ""
                // Hardware-Bitmaps lassen sich nicht direkt skalieren
                val src = if (bmp.config == Bitmap.Config.HARDWARE) bmp.copy(Bitmap.Config.ARGB_8888, false) else bmp
                val scale = ART_SIZE.toFloat() / maxOf(src.width, src.height)
                val small = if (scale < 1f) Bitmap.createScaledBitmap(
                    src, maxOf(1, (src.width * scale).toInt()), maxOf(1, (src.height * scale).toInt()), true
                ) else src
                val bytes = ByteArrayOutputStream().also { small.compress(Bitmap.CompressFormat.JPEG, 85, it) }.toByteArray()
                if (small !== bmp && small !== src) small.recycle()
                if (src !== bmp) src.recycle()
                "data:image/jpeg;base64," + Base64.encodeToString(bytes, Base64.NO_WRAP)
            }.getOrDefault("")
            artKey = key
            return artData
        }
    }
}
