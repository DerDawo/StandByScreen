package de.derdawo.standbyscreen

import android.annotation.SuppressLint
import android.app.Activity
import android.app.KeyguardManager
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
import android.os.SystemClock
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
        /** So lange nach dem Öffnen flüssig: Laden der Seite plus Hochlaufen der Uhr. */
        private const val OPEN_BOOST_MS = 4_000L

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
            current?.get()?.let { it.runOnUiThread { it.closeBySystem() } }
        }
    }

    private lateinit var webView: WebView
    private var closedBySystem = false
    /** Menü angetippt, das Handy wird gerade entsperrt: Standby so lange offen halten. */
    private var unlockingForMenu = false
    /** Während des Entsperrens sollte der Standby enden (z. B. vom Lader genommen). */
    private var closeAfterUnlock = false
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
        // Nicht bei Neuaufbau (z. B. Konfigurationswechsel): da kann schon gewischt worden sein
        if (startedAutomatically && savedInstanceState == null) applyFavoriteStyle()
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
        // Einstellungen und Menü-Button der Web-App (siehe Bridge)
        webView.addJavascriptInterface(Bridge(), "StandbyNative")
        setContentView(webView)
        // Hochlaufen nach dem Öffnen flüssig, auch bevor die Web-App selbst nachfragt
        boostFrameRate(OPEN_BOOST_MS)
        loadWeb()

        // Neue Web-Dateien sofort anzeigen, auch wenn der Standby gerade offen ist
        Updater.onWebUpdated = { if (!isDestroyed) loadWeb() }
        // Neue oder weggewischte Benachrichtigungen sofort in Bento zeigen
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
        /**
         * Die Web-App braucht für [ms] Millisekunden eine flüssige Animation (Hochlaufen,
         * Wischen, Überblenden). Nur dann wird die höchste Bildrate angefordert (#74).
         */
        @JavascriptInterface
        fun boostFrameRate(ms: Int) {
            runOnUiThread { if (!isDestroyed) boostFrameRate(ms.toLong().coerceIn(0, 10_000)) }
        }

        @JavascriptInterface
        fun getSettings(): String = clock.json ?: ""

        @JavascriptInterface
        fun saveSettings(json: String) = clock.saveFromWeb(json)

        /** Sprache, Uhrzeit-Format, Wochenbeginn und Temperatur-Einheit, siehe [Lang.json]. */
        @JavascriptInterface
        fun getLocale(): String = Lang.json(this@StandbyActivity)

        /** Automatisch gestartet (beim Laden), nicht vom Nutzer geöffnet. */
        @JavascriptInterface
        fun startedAutomatically(): Boolean = this@StandbyActivity.startedAutomaticallyNow

        /** Akkustand für Bento und Himmel: {"level":82,"charging":true} */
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
         * Ungefährer Standort fürs Wetter in Bento als "lat,lon", leer wenn das Wetter in der
         * App aus ist, die Berechtigung fehlt oder noch kein Standort bekannt ist.
         */
        @JavascriptInterface
        fun getLocation(): String = WeatherLocation.get(this@StandbyActivity)

        /** Wie [getLocation], aber für den Stil „Himmel“ mit eigenem Schalter. */
        @JavascriptInterface
        fun getWeatherLocation(): String = WeatherLocation.forWeatherStyle(this@StandbyActivity)

        /** Wie [getLocation], aber für den Stil „Orbit“ mit eigenem Schalter. */
        @JavascriptInterface
        fun getOrbitLocation(): String = WeatherLocation.forOrbit(this@StandbyActivity)

        /**
         * Ungefährer Standort für die Weltkarte als "lat,lon" (eine Nachkommastelle, ~10 km),
         * leer wenn er in der App aus ist oder die Berechtigung fehlt; dann zeigt die Karte die Zeitzone.
         */
        @JavascriptInterface
        fun getMapLocation(): String = WeatherLocation.forMap(this@StandbyActivity)

        /** Wie [getMapLocation], aber für den Stil „Erde“ mit eigenem Schalter. */
        @JavascriptInterface
        fun getEarthLocation(): String = WeatherLocation.forEarth(this@StandbyActivity)

        /** Fotos für Bento als JSON-Liste von Adressen unter /photos/ (#49). */
        @JavascriptInterface
        fun getPhotos(): String = PhotoStore.json(this@StandbyActivity)

        /** Benachrichtigungen für Bento, schon nach der Einstellung aufbereitet (#49). */
        @JavascriptInterface
        fun getNotifications(): String = NotificationListener.json(this@StandbyActivity)

        /** Laufende Musik für Bento, Weltkarte, Himmel, Erde und Orbit (#63), siehe [MediaPlayback.json]. */
        @JavascriptInterface
        fun getMedia(): String = MediaPlayback.json(this@StandbyActivity)

        /** Knöpfe des Musikplayers in Bento und Orbit: "toggle", "next" oder "prev". */
        @JavascriptInterface
        fun mediaAction(what: String) = MediaPlayback.action(this@StandbyActivity, what)

        /** Menü-Button: zurück ins Hauptmenü der App. */
        @JavascriptInterface
        fun openMenu() {
            runOnUiThread { if (!isFinishing) this@StandbyActivity.openMenu() }
        }
    }

    /** Musik beobachten und Änderungen sofort an die Web-App melden (#63). */
    private fun startMedia() {
        MediaPlayback.start(this) {
            if (!isDestroyed) webView.evaluateJavascript("window.onMediaChanged && window.onMediaChanged()", null)
        }
    }

    /**
     * Ins Hauptmenü. Über dem Sperrbildschirm muss dafür erst entsperrt werden;
     * bricht der Nutzer das ab, bleibt der Standby offen.
     */
    private fun openMenu() {
        if (unlockingForMenu) return
        val keyguard = getSystemService(KeyguardManager::class.java)
        if (!keyguard.isKeyguardLocked) {
            showMenu()
            return
        }
        unlockingForMenu = true
        keyguard.requestDismissKeyguard(this, object : KeyguardManager.KeyguardDismissCallback() {
            override fun onDismissSucceeded() {
                unlockingForMenu = false
                showMenu()
            }

            override fun onDismissCancelled() = unlockFailed()
            override fun onDismissError() = unlockFailed()
        })
    }

    private fun unlockFailed() {
        unlockingForMenu = false
        if (closeAfterUnlock) closeBySystem()
    }

    private fun showMenu() {
        // Ist die App schon offen, zum bestehenden Hauptmenü zurück statt ein zweites zu öffnen
        startActivity(
            Intent(this, MainActivity::class.java).addFlags(
                Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
            )
        )
        closeByUser()
    }

    /** Laden beendet oder Handy hochkant gedreht. */
    private fun closeBySystem() {
        if (unlockingForMenu) {
            closeAfterUnlock = true
            return
        }
        closedBySystem = true
        finish()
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
        if (DisplaySettings.FONTS.getOrNull(style) == null) return
        intent.removeExtra(WidgetClock.EXTRA_STYLE)
        if (!clock.styles[style]) clock.styles = clock.styles.toMutableList().also { it[style] = true }
        if (clock.fontIndex != style) clock.fontIndex = style
    }

    /**
     * Automatischer Start: mit der Favoritenuhr beginnen, falls eine festgelegt ist. Nur in onCreate,
     * nicht in onNewIntent: Ab Android 15 kommt der automatische Start doppelt an, und der zweite
     * dürfte eine inzwischen per Wischen gewählte Uhr nicht zurücksetzen.
     */
    private fun applyFavoriteStyle() {
        val favorite = clock.favoriteOrNone(Prefs(this).favoriteStyle)
        if (favorite != Prefs.NO_FAVORITE && clock.fontIndex != favorite) clock.fontIndex = favorite
    }

    override fun onResume() {
        super.onResume()
        hideSystemBars()
        boostFrameRate(OPEN_BOOST_MS)
        loadWeb()
        // Zugriff evtl. gerade erst erlaubt: Musik dann ab jetzt beobachten
        startMedia()
        // Ist die Seite schon geladen (Standby erneut geöffnet), Menü-Button wieder zeigen
        webView.evaluateJavascript("window.onStandbyShown && window.onStandbyShown()", null)
    }

    private var fastFramesUntil = 0L
    private val endBoost = Runnable { setFastFrames(false) }

    /**
     * Fordert für [ms] Millisekunden die höchste Bildwiederholrate des Displays an (z. B. 120 Hz).
     * Sonst schalten adaptive Displays bei wenig Bewegung bis auf wenige Hz herunter und eine
     * gerade startende Animation ruckelt beim Hochschalten. Danach entscheidet wieder das System:
     * dauerhaft 120 Hz kosten viel Strom und Wärme, und warme Handys laden kabellos langsamer (#74).
     */
    private fun boostFrameRate(ms: Long) {
        val until = SystemClock.uptimeMillis() + ms
        if (until <= fastFramesUntil) return
        fastFramesUntil = until
        setFastFrames(true)
        handler.removeCallbacks(endBoost)
        handler.postAtTime(endBoost, until)
    }

    private fun setFastFrames(fast: Boolean) {
        if (!fast) fastFramesUntil = 0L
        runCatching {
            val attrs = window.attributes
            var modeId = 0
            var rate = 0f
            if (fast) {
                val disp = (if (Build.VERSION.SDK_INT >= 30) display
                    else @Suppress("DEPRECATION") windowManager.defaultDisplay)
                if (disp != null) {
                    val current = disp.mode
                    val best = disp.supportedModes
                        .filter { it.physicalWidth == current.physicalWidth && it.physicalHeight == current.physicalHeight }
                        .maxByOrNull { it.refreshRate }
                    if (best != null) { modeId = best.modeId; rate = best.refreshRate }
                }
            }
            if (attrs.preferredDisplayModeId != modeId || attrs.preferredRefreshRate != rate) {
                attrs.preferredDisplayModeId = modeId
                attrs.preferredRefreshRate = rate
                window.attributes = attrs
            }
        }
        if (Build.VERSION.SDK_INT >= 35 && ::webView.isInitialized) {
            webView.requestedFrameRate =
                if (fast) View.REQUESTED_FRAME_RATE_CATEGORY_HIGH else View.REQUESTED_FRAME_RATE_CATEGORY_DEFAULT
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
        if (!isFinishing && !isChangingConfigurations && !unlockingForMenu &&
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
