package de.derdawo.standbyscreen

import android.annotation.SuppressLint
import android.app.Activity
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.graphics.Color
import android.net.Uri
import android.os.BatteryManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.view.View
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.webkit.WebViewAssetLoader
import java.lang.ref.WeakReference
import org.json.JSONObject

/**
 * Zeigt die bestehende Web-App (Uhren, Farbpaletten …) an – aus den APK-Assets oder,
 * falls neuer, aus dem per [Updater] heruntergeladenen Stand von GitHub –
 * im Vollbild, im Querformat und über dem Sperrbildschirm, ohne dass entsperrt werden muss.
 */
class StandbyActivity : Activity() {

    companion object {
        private const val EXTRA_AUTOMATIC = "automatic"
        private const val START_URL = "https://appassets.androidplatform.net/assets/web/index.html"
        /** Solange der Standby offen ist, stündlich nach Web-Updates schauen. */
        private const val CHECK_INTERVAL_MS = 60 * 60 * 1000L

        @Volatile var isShowing = false
            private set
        @Volatile var startedAutomatically = false
            private set
        private var current: WeakReference<StandbyActivity>? = null

        fun intent(context: Context, automatic: Boolean) =
            Intent(context, StandbyActivity::class.java)
                .putExtra(EXTRA_AUTOMATIC, automatic)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_NO_USER_ACTION)

        fun finishCurrent() {
            current?.get()?.let { it.runOnUiThread { it.closedBySystem = true; it.finish() } }
        }
    }

    private lateinit var webView: WebView
    private var closedBySystem = false
    /** Diese Öffnung kam automatisch (beim Laden), nicht vom Nutzer. */
    @Volatile private var startedAutomaticallyNow = false
    private var assetLoader: WebViewAssetLoader? = null
    private var loadedWebBuild = -1
    private var loadedSettingsVersion = -1
    private lateinit var clock: DisplaySettings
    private val handler = Handler(Looper.getMainLooper())
    private val periodicCheck = object : Runnable {
        override fun run() {
            Updater.checkAsync(this@StandbyActivity)
            handler.postDelayed(this, CHECK_INTERVAL_MS)
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        current = WeakReference(this)
        clock = DisplaySettings(this)
        isShowing = true // gilt bis onDestroy, damit Bildschirm-aus per Taste nicht sofort neu startet
        startedAutomatically = intent.getBooleanExtra(EXTRA_AUTOMATIC, false)
        if (Build.VERSION.SDK_INT >= 33) {
            // Ab Android 16 (targetSdk 36) ruft das System onBackPressed nicht mehr auf
            onBackInvokedDispatcher.registerOnBackInvokedCallback(
                android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT
            ) { closeByUser() }
        }
        startedAutomaticallyNow = startedAutomatically
        applyWidgetStyle(intent)

        if (Build.VERSION.SDK_INT >= 27) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
        } else {
            @Suppress("DEPRECATION")
            window.addFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
                    WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
            )
        }
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        hideSystemBars()
        requestHighestRefreshRate()

        getSystemService(NotificationManager::class.java)
            .cancel(StandbyMonitorService.NOTIF_LAUNCH)

        webView = WebView(this).apply {
            setBackgroundColor(Color.BLACK)
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.allowFileAccess = false
            settings.mediaPlaybackRequiresUserGesture = false
            isVerticalScrollBarEnabled = false
            isHorizontalScrollBarEnabled = false
            overScrollMode = WebView.OVER_SCROLL_NEVER
            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
                    assetLoader?.shouldInterceptRequest(request.url)

                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                    val url = request.url
                    if (url.host == "appassets.androidplatform.net") return false
                    // Externe Links (Credits) im Browser öffnen
                    runCatching { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url.toString()))) }
                    return true
                }
            }
        }
        // target="_blank"-Links ebenfalls extern öffnen
        webView.settings.setSupportMultipleWindows(false)
        // Einstellungen und Schließen-Button der Web-App (siehe Bridge)
        webView.addJavascriptInterface(Bridge(), "StandbyNative")
        if (Build.VERSION.SDK_INT >= 35) {
            // Android 15+: der WebView ausdrücklich hohe Bildrate wünschen
            webView.requestedFrameRate = View.REQUESTED_FRAME_RATE_CATEGORY_HIGH
        }
        setContentView(webView)
        loadWeb()

        // Neue Web-Dateien sofort anzeigen, auch wenn der Standby gerade offen ist
        Updater.onWebUpdated = { if (!isDestroyed) loadWeb() }
        // Neue oder weggewischte Benachrichtigungen sofort in der Foto-Ansicht zeigen
        NotificationListener.onChanged = {
            if (!isDestroyed) webView.evaluateJavascript("window.onNotificationsChanged && window.onNotificationsChanged()", null)
        }
        Updater.checkAsync(this)
        startMedia()
        handler.postDelayed(periodicCheck, CHECK_INTERVAL_MS)
    }

    /**
     * Brücke für die Web-App. Die Einstellungen der Anzeige werden in der App bearbeitet
     * ([DisplaySettings]), die Web-App liest sie hier und meldet ihren Stand zurück
     * (z. B. den per Wischen gewählten Uhr-Stil). Läuft auf einem WebView-Thread.
     */
    private inner class Bridge {
        @JavascriptInterface
        fun getSettings(): String = clock.json ?: ""

        @JavascriptInterface
        fun saveSettings(json: String) = clock.saveFromWeb(json)

        /** Automatisch gestartet (beim Laden), nicht vom Nutzer geöffnet. */
        @JavascriptInterface
        fun startedAutomatically(): Boolean = this@StandbyActivity.startedAutomaticallyNow

        /** Akkustand für den Kalender: {"level":82,"charging":true} */
        @JavascriptInterface
        fun getBattery(): String {
            val i = registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED)) ?: return ""
            val level = i.getIntExtra(BatteryManager.EXTRA_LEVEL, -1)
            val scale = i.getIntExtra(BatteryManager.EXTRA_SCALE, -1)
            if (level < 0 || scale <= 0) return ""
            val status = i.getIntExtra(BatteryManager.EXTRA_STATUS, -1)
            val charging = status == BatteryManager.BATTERY_STATUS_CHARGING || status == BatteryManager.BATTERY_STATUS_FULL
            return JSONObject().put("level", level * 100 / scale).put("charging", charging).toString()
        }

        /**
         * Ungefährer Standort fürs Wetter im Kalender als "lat,lon", leer wenn das Wetter in der
         * App aus ist, die Berechtigung fehlt oder noch kein Standort bekannt ist.
         */
        @JavascriptInterface
        fun getLocation(): String = WeatherLocation.get(this@StandbyActivity)

        /**
         * Ungefährer Standort für die Weltkarte als "lat,lon" (eine Nachkommastelle, ~10 km),
         * leer wenn er in der App aus ist oder die Berechtigung fehlt; dann zeigt die Karte die Zeitzone.
         */
        @JavascriptInterface
        fun getMapLocation(): String = WeatherLocation.forMap(this@StandbyActivity)

        /** Fotos für die Foto-Ansicht als JSON-Liste von Adressen unter /photos/ (#49). */
        @JavascriptInterface
        fun getPhotos(): String = PhotoStore.json(this@StandbyActivity)

        /** Benachrichtigungen für die Foto-Ansicht, schon nach der Einstellung aufbereitet (#49). */
        @JavascriptInterface
        fun getNotifications(): String = NotificationListener.json(this@StandbyActivity)

        /** Laufende Musik für Galerie, Kalender und Weltkarte (#63), siehe [MediaPlayback.json]. */
        @JavascriptInterface
        fun getMedia(): String = MediaPlayback.json(this@StandbyActivity)

        /** Knöpfe des Musikplayers in der Galerie: "toggle", "next" oder "prev". */
        @JavascriptInterface
        fun mediaAction(what: String) = MediaPlayback.action(this@StandbyActivity, what)

        /** Schließen-Button: wie die Zurück-Geste. */
        @JavascriptInterface
        fun close() {
            runOnUiThread { if (!isFinishing) closeByUser() }
        }
    }

    /** Musik beobachten und Änderungen sofort an die Web-App melden (#63). */
    private fun startMedia() {
        MediaPlayback.start(this) {
            if (!isDestroyed) webView.evaluateJavascript("window.onMediaChanged && window.onMediaChanged()", null)
        }
    }

    private fun closeByUser() {
        // Nutzer schließt den Standby bewusst -> nicht sofort wieder öffnen
        StandbyMonitorService.suppressedUntilReset = true
        finish()
    }

    /**
     * Lädt die Web-App: die per [Updater] heruntergeladene Version, falls neuer,
     * sonst die in die APK eingebaute. Lädt nur neu, wenn sich der Stand oder die
     * Einstellungen in der App geändert haben.
     */
    private fun loadWeb() {
        val build = Updater.shownWebBuild(this)
        val settingsVersion = clock.version
        if (assetLoader != null && build == loadedWebBuild && settingsVersion == loadedSettingsVersion) return
        loadedSettingsVersion = settingsVersion
        val builder = WebViewAssetLoader.Builder()
        Updater.activeWebDir(this)?.let {
            builder.addPathHandler("/assets/web/", WebViewAssetLoader.InternalStoragePathHandler(this, it))
        }
        builder.addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
        builder.addPathHandler(PhotoStore.URL_PATH, WebViewAssetLoader.InternalStoragePathHandler(this, PhotoStore.dir(this)))
        assetLoader = builder.build()
        loadedWebBuild = build
        webView.loadUrl(START_URL)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        startedAutomaticallyNow = intent.getBooleanExtra(EXTRA_AUTOMATIC, false)
        if (startedAutomaticallyNow) startedAutomatically = true
        applyWidgetStyle(intent)
        getSystemService(NotificationManager::class.java).cancel(StandbyMonitorService.NOTIF_LAUNCH)
    }

    /** Aus einem Widget geöffnet (#30): mit dessen Uhr starten. Lädt in onResume neu. */
    private fun applyWidgetStyle(intent: Intent) {
        val style = intent.getIntExtra(WidgetClock.EXTRA_STYLE, -1)
        if (style !in DisplaySettings.FONTS.indices) return
        intent.removeExtra(WidgetClock.EXTRA_STYLE)
        if (!clock.styles[style]) clock.styles = clock.styles.toMutableList().also { it[style] = true }
        if (clock.fontIndex != style) clock.fontIndex = style
    }

    override fun onResume() {
        super.onResume()
        hideSystemBars()
        requestHighestRefreshRate()
        loadWeb()
        // Zugriff evtl. gerade erst erlaubt: Musik dann ab jetzt beobachten
        startMedia()
        // Ist die Seite schon geladen (Standby erneut geöffnet), Schließen-Button wieder zeigen
        webView.evaluateJavascript("window.onStandbyShown && window.onStandbyShown()", null)
    }

    /**
     * Fordert die höchste Bildwiederholrate des Displays fest an (z. B. 120 Hz), solange
     * der Standby offen ist. Sonst schalten adaptive Displays bei wenig Bewegung bis auf
     * wenige Hz herunter und das Hochlaufen der Ziffern ruckelt beim Hochschalten.
     */
    private fun requestHighestRefreshRate() {
        runCatching {
            val disp = (if (Build.VERSION.SDK_INT >= 30) display
                else @Suppress("DEPRECATION") windowManager.defaultDisplay) ?: return
            val current = disp.mode
            val best = disp.supportedModes
                .filter { it.physicalWidth == current.physicalWidth && it.physicalHeight == current.physicalHeight }
                .maxByOrNull { it.refreshRate } ?: return
            val attrs = window.attributes
            if (attrs.preferredDisplayModeId == best.modeId) return
            attrs.preferredDisplayModeId = best.modeId
            attrs.preferredRefreshRate = best.refreshRate
            window.attributes = attrs
        }
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) hideSystemBars()
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        // Nutzer schließt den Standby bewusst -> nicht sofort wieder öffnen
        StandbyMonitorService.suppressedUntilReset = true
        @Suppress("DEPRECATION")
        super.onBackPressed()
    }

    override fun onStop() {
        super.onStop()
        // In den Hintergrund geschickt (Home, App-Wechsel), während der Bildschirm an ist:
        // schließen, sonst gilt der Standby weiter als offen und startet nie wieder von selbst.
        // Bildschirm aus per Taste lässt ihn offen (dann ist das Display nicht mehr interaktiv).
        if (!isFinishing && !isChangingConfigurations &&
            getSystemService(PowerManager::class.java).isInteractive
        ) {
            closeByUser()
        }
    }

    override fun onDestroy() {
        if (!closedBySystem && isFinishing) StandbyMonitorService.suppressedUntilReset = true
        isShowing = false
        if (current?.get() === this) current = null
        handler.removeCallbacksAndMessages(null)
        Updater.onWebUpdated = null
        NotificationListener.onChanged = null
        MediaPlayback.stop()
        webView.destroy()
        super.onDestroy()
    }

    private fun hideSystemBars() {
        WindowCompat.setDecorFitsSystemWindows(window, false)
        WindowInsetsControllerCompat(window, window.decorView).apply {
            hide(WindowInsetsCompat.Type.systemBars())
            systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        }
    }
}
