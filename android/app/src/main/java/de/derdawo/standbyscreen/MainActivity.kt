package de.derdawo.standbyscreen

import android.Manifest
import android.app.Activity
import android.app.NotificationManager
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.provider.Settings
import android.text.format.DateUtils
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.Switch
import android.widget.TextView
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen

/**
 * Startscreen: Hauptaktion "Standby öffnen", Status der Automatik, fehlende Berechtigungen
 * (nur wenn etwas fehlt), Optionen. Updates und technische Diagnose liegen in aufklappbaren
 * Bereichen weiter unten.
 */
class MainActivity : Activity() {

    private lateinit var prefs: Prefs
    private lateinit var content: LinearLayout

    // Teile, die der Ticker jede Sekunde aktualisiert, ohne alles neu aufzubauen
    private var statusDot: View? = null
    private var statusTitle: TextView? = null
    private var statusDesc: TextView? = null
    private var diagnoseText: TextView? = null
    private var updateText: TextView? = null

    // Aufgeklappte Bereiche bleiben beim Neuaufbau offen
    private var updatesExpanded = false
    private var diagnoseExpanded = false

    private val handler = Handler(Looper.getMainLooper())
    private val ticker = object : Runnable {
        override fun run() {
            updateStatus()
            handler.postDelayed(this, 1000)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        // Splash-Screen (Android 12+ System-API, davor Nachbau aus androidx). Er verschwindet,
        // sobald der erste Frame gezeichnet ist, es gibt keine künstliche Wartezeit.
        installSplashScreen()
        super.onCreate(savedInstanceState)
        prefs = Prefs(this)
        StandbyMonitorService.ensureChannels(this)

        updatesExpanded = savedInstanceState?.getBoolean(KEY_UPDATES) ?: false
        diagnoseExpanded = savedInstanceState?.getBoolean(KEY_DIAGNOSE) ?: false

        content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(28), dp(20), dp(32))
        }
        setContentView(ScrollView(this).apply {
            setBackgroundColor(Color.BLACK)
            fitsSystemWindows = true
            isVerticalScrollBarEnabled = false
            addView(content)
        })
        build()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        outState.putBoolean(KEY_UPDATES, updatesExpanded)
        outState.putBoolean(KEY_DIAGNOSE, diagnoseExpanded)
    }

    override fun onResume() {
        super.onResume()
        // Berechtigungen können sich in den Systemeinstellungen geändert haben
        build()
        if (prefs.autoStandbyEnabled && !StandbyStatus.serviceRunning) StandbyMonitorService.start(this)
        handler.post(ticker)
        Updater.onStateChanged = { build() }
        Updater.checkAsync(this)
    }

    override fun onPause() {
        handler.removeCallbacks(ticker)
        Updater.onStateChanged = null
        super.onPause()
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        build()
    }

    // ---- Aufbau ----

    private fun build() {
        content.removeAllViews()
        statusDot = null; statusTitle = null; statusDesc = null; diagnoseText = null; updateText = null

        val auto = prefs.autoStandbyEnabled
        val missing = permissions().filter { !it.granted }

        // Kopf
        content.addView(text("StandBy", 34f, bold = true))
        content.addView(text("Dein Handy als Uhr auf dem Nachttisch.", 15f, GREY_TEXT, top = 4))

        // Hauptaktion
        content.addView(primaryButton("Standby öffnen") {
            startActivity(StandbyActivity.intent(this, automatic = false))
        }, lp(top = 28).apply { height = dp(60) })

        // Status der Automatik mit Hauptschalter
        content.addView(card().apply {
            val head = LinearLayout(this@MainActivity).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
            }
            statusDot = View(this@MainActivity).apply { background = circle(GREY_TEXT) }
            head.addView(statusDot, LinearLayout.LayoutParams(dp(10), dp(10)).apply { rightMargin = dp(10) })
            statusTitle = text("", 18f, bold = true)
            head.addView(statusTitle)
            addView(head)
            statusDesc = text("", 14f, GREY_TEXT, top = 6)
            addView(statusDesc)
            addView(divider(), lp(top = 14).apply { height = dp(1) })
            addView(switch("Automatischer Standby", auto) { on ->
                prefs.autoStandbyEnabled = on
                if (on) StandbyMonitorService.start(this@MainActivity) else StandbyMonitorService.stop(this@MainActivity)
                build()
            }, lp(top = 4))
        }, lp(top = 16))

        // Fehlende Berechtigungen: nur, wenn die Automatik an ist und wirklich etwas fehlt
        if (auto && missing.isNotEmpty()) {
            content.addView(card(highlight = WARN).apply {
                val n = missing.size
                addView(text(if (n == 1) "Noch 1 Schritt" else "Noch $n Schritte", 17f, WARN, bold = true))
                addView(text("Damit der Standby zuverlässig von selbst erscheint, braucht die App noch:", 14f, GREY_TEXT, top = 4))
                missing.forEach { p ->
                    addView(actionRow(p.title, p.desc, "Erlauben", p.request), lp(top = 12))
                }
            }, lp(top = 16))
        }

        // Samsung-Tipp: nur auf Samsung-Geräten, nur mit Automatik, bis er weggeklickt wird
        if (auto && isSamsung() && !prefs.samsungTipDismissed) {
            content.addView(card().apply {
                addView(text("Tipp für Samsung", 16f, bold = true))
                addView(text(
                    "Einstellungen › Akku › Hintergrundnutzungslimits › \"Nie in Standby versetzte Apps\" › " +
                        "StandByScreen hinzufügen. Sonst kann One UI die Überwachung nach einiger Zeit stoppen.",
                    14f, GREY_TEXT, top = 6
                ))
                addView(secondaryButton("Erledigt") {
                    prefs.samsungTipDismissed = true
                    build()
                }, lp(top = 12, wrap = true))
            }, lp(top = 16))
        }

        // App-Update nur zeigen, wenn eins bereitsteht
        if (Updater.nativeUpdateAvailable(this)) {
            content.addView(card(highlight = ACCENT).apply {
                addView(actionRow(
                    "App-Update verfügbar",
                    "Build ${Updater.latestBuild(this@MainActivity)} ist bereit.",
                    "Installieren"
                ) { installNativeUpdate() })
            }, lp(top = 16))
        }

        // Optionen der Automatik
        sectionTitle("Optionen")
        content.addView(card().apply {
            addView(switch("Nur wenn gesperrt", prefs.onlyWhenLocked, enabled = auto) { prefs.onlyWhenLocked = it })
            addView(divider(), lp().apply { height = dp(1) })
            addView(switch("Auch beim Laden per Kabel", prefs.allowWiredCharging, enabled = auto) {
                prefs.allowWiredCharging = it
            })
        })

        // Weiteres: aufklappbar, damit die Hauptansicht ruhig bleibt
        sectionTitle("Weiteres")
        content.addView(card(padV = 4).apply {
            addView(expander("Updates", updatesExpanded) { updatesExpanded = !updatesExpanded; build() })
            if (updatesExpanded) addView(updatesBody())
            addView(divider(), lp().apply { height = dp(1) })
            addView(expander("Diagnose", diagnoseExpanded) { diagnoseExpanded = !diagnoseExpanded; build() })
            if (diagnoseExpanded) addView(diagnoseBody())
        })

        content.addView(text("Version ${Updater.installedBuild(this)}", 12f, GREY_DIM, top = 20).apply {
            gravity = Gravity.CENTER
        })

        updateStatus()
    }

    private fun updatesBody() = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(0, 0, 0, dp(14))
        addView(text(
            "Änderungen an der Uhr kommen automatisch, ohne neue APK. Nur Änderungen am App-Teil brauchen ein App-Update.",
            14f, GREY_TEXT
        ))
        updateText = mono(top = 10)
        addView(updateText)
        addView(secondaryButton("Jetzt nach Updates suchen") {
            Updater.checkAsync(this@MainActivity, force = true)
        }, lp(top = 12, wrap = true))
        if (Updater.activeWebDir(this@MainActivity) != null) {
            addView(secondaryButton("Web-Update verwerfen") { Updater.resetWeb(this@MainActivity) }, lp(top = 8, wrap = true))
        }
        updateUpdateText()
    }

    private fun diagnoseBody() = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(0, 0, 0, dp(14))
        addView(text("Berechtigungen", 14f, bold = true))
        permissions().forEach { p ->
            addView(text((if (p.granted) "✓  " else "✗  ") + p.title, 14f, if (p.granted) GREY_TEXT else ERROR, top = 4).apply {
                if (!p.granted) setOnClickListener { p.request() }
            })
        }
        addView(text("Live-Status", 14f, bold = true, top = 14))
        diagnoseText = mono(top = 4)
        addView(diagnoseText)
    }

    // ---- Status ----

    private fun updateStatus() {
        val s = StandbyStatus
        val auto = prefs.autoStandbyEnabled
        val missing = permissions().count { !it.granted }
        val chargingOk = if (prefs.allowWiredCharging) s.charging else s.charging && s.wireless

        val (color, title, desc) = when {
            !auto -> Triple(GREY_TEXT, "Automatik ist aus",
                "Schalte sie ein, damit der Standby beim Laden im Querformat von selbst erscheint.")
            missing > 0 -> Triple(WARN, "Einrichtung unvollständig",
                "Es fehlt noch etwas, siehe unten. Bis dahin klappt der automatische Start evtl. nicht.")
            !s.serviceRunning -> Triple(WARN, "Überwachung startet …", "Einen Moment.")
            else -> {
                val todo = buildList {
                    if (!chargingOk) add(if (prefs.allowWiredCharging) "lädst" else "kabellos lädst")
                    if (!s.landscape) add("quer stellst")
                    if (prefs.onlyWhenLocked && !s.locked) add("sperrst")
                }
                Triple(OK, "Automatik aktiv",
                    if (todo.isEmpty()) "Alles bereit, der Standby erscheint gleich."
                    else "Der Standby erscheint, sobald du das Handy ${joinGerman(todo)}.")
            }
        }
        (statusDot?.background as? GradientDrawable)?.setColor(color)
        statusTitle?.text = title
        statusDesc?.text = desc

        diagnoseText?.let {
            fun yn(b: Boolean) = if (b) "ja" else "nein"
            it.text = buildString {
                appendLine("Überwachung läuft: ${yn(s.serviceRunning)}")
                appendLine("Lädt:              ${yn(s.charging)}")
                appendLine("Kabellos:          ${yn(s.wireless)}")
                appendLine("Querformat:        ${yn(s.landscape)}")
                appendLine("Gesperrt:          ${yn(s.locked)}")
                appendLine("Sensor:            ${s.gravity}")
                append("Letztes Ereignis:  ${s.lastEvent}")
            }
        }
    }

    /** "a", "a und b", "a, b und c" */
    private fun joinGerman(parts: List<String>) =
        if (parts.size == 1) parts[0] else parts.dropLast(1).joinToString(", ") + " und " + parts.last()

    private fun updateUpdateText() {
        val t = updateText ?: return
        val last = Updater.lastCheck(this)
        t.text = buildString {
            appendLine("App-Build:        ${Updater.installedBuild(this@MainActivity)}")
            appendLine("Web-App-Build:    ${Updater.shownWebBuild(this@MainActivity)}")
            appendLine("Neuester Build:   ${Updater.latestBuild(this@MainActivity).takeIf { it > 0 } ?: "–"}")
            appendLine("Zuletzt geprüft:  " + if (last == 0L) "nie" else
                DateUtils.getRelativeTimeSpanString(last, System.currentTimeMillis(), DateUtils.MINUTE_IN_MILLIS))
            append("Status:           ${Updater.lastMessage}")
        }
    }

    // ---- Berechtigungen ----

    private class Permission(val title: String, val desc: String, val granted: Boolean, val request: () -> Unit)

    private fun permissions(): List<Permission> = buildList {
        val nm = getSystemService(NotificationManager::class.java)
        val pm = getSystemService(PowerManager::class.java)
        if (Build.VERSION.SDK_INT >= 33) {
            add(Permission(
                "Benachrichtigungen",
                "Für die Überwachung im Hintergrund.",
                checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
            ) { requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1) })
        }
        add(Permission(
            "Über anderen Apps anzeigen",
            "Damit der Standby aus dem Hintergrund starten darf.",
            Settings.canDrawOverlays(this@MainActivity)
        ) { openSettings(Settings.ACTION_MANAGE_OVERLAY_PERMISSION) })
        if (Build.VERSION.SDK_INT >= 34) {
            add(Permission(
                "Vollbild-Benachrichtigungen",
                "Ersatzweg, um im Sperrbildschirm zu starten.",
                nm.canUseFullScreenIntent()
            ) { openSettings(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT) })
        }
        add(Permission(
            "Akku-Optimierung aus",
            "Damit das System die Überwachung nicht beendet.",
            pm.isIgnoringBatteryOptimizations(packageName)
        ) {
            @Suppress("BatteryLife")
            openSettings(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS)
        })
    }

    private fun openSettings(action: String) {
        startActivity(Intent(action, Uri.parse("package:$packageName")))
    }

    private fun installNativeUpdate() {
        // Android verlangt einmalig die Erlaubnis "Unbekannte Apps installieren" für diese App
        if (!packageManager.canRequestPackageInstalls()) {
            openSettings(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES)
            return
        }
        Updater.installNativeUpdate(this)
    }

    private fun isSamsung() = Build.MANUFACTURER.equals("samsung", ignoreCase = true)

    // ---- kleine UI-Helfer ----

    private fun sectionTitle(title: String) {
        content.addView(text(title.uppercase(), 12f, GREY_DIM, bold = true, top = 28).apply {
            letterSpacing = 0.08f
            setPadding(dp(4), 0, 0, dp(8))
        })
    }

    private fun card(highlight: Int? = null, padV: Int = 16) = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(18), dp(padV), dp(18), dp(padV))
        background = rounded(CARD, 20f).apply { if (highlight != null) setStroke(dp(1), highlight) }
    }

    private fun primaryButton(label: String, onClick: () -> Unit) = TextView(this).apply {
        text = label
        gravity = Gravity.CENTER
        setTextColor(Color.BLACK)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 18f)
        setTypeface(typeface, Typeface.BOLD)
        background = RippleDrawable(ColorStateList.valueOf(0x33000000), rounded(ACCENT, 30f), null)
        isClickable = true
        isFocusable = true
        setOnClickListener { onClick() }
    }

    private fun secondaryButton(label: String, onClick: () -> Unit) = TextView(this).apply {
        text = label
        gravity = Gravity.CENTER
        setTextColor(ACCENT)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
        setTypeface(typeface, Typeface.BOLD)
        setPadding(dp(18), dp(10), dp(18), dp(10))
        background = RippleDrawable(ColorStateList.valueOf(0x33FFFFFF), rounded(BUTTON, 22f), null)
        isClickable = true
        isFocusable = true
        setOnClickListener { onClick() }
    }

    private fun actionRow(title: String, desc: String, action: String, onClick: () -> Unit) = LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        val texts = LinearLayout(this@MainActivity).apply { orientation = LinearLayout.VERTICAL }
        texts.addView(text(title, 16f))
        texts.addView(text(desc, 13f, GREY_TEXT, top = 2))
        addView(texts, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply { rightMargin = dp(12) })
        addView(secondaryButton(action, onClick))
    }

    private fun expander(title: String, expanded: Boolean, onToggle: () -> Unit) = LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        setPadding(0, dp(14), 0, dp(14))
        isClickable = true
        isFocusable = true
        setOnClickListener { onToggle() }
        addView(text(title, 16f), LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
        addView(text(if (expanded) "⌃" else "⌄", 18f, GREY_TEXT))
    }

    private fun switch(label: String, checked: Boolean, enabled: Boolean = true, onChange: (Boolean) -> Unit) =
        Switch(this).apply {
            text = label
            setTextColor(if (enabled) Color.WHITE else GREY_DIM)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
            isChecked = checked
            isEnabled = enabled
            minHeight = dp(48)
            setPadding(0, dp(8), 0, dp(8))
            val states = arrayOf(intArrayOf(android.R.attr.state_checked), intArrayOf())
            thumbTintList = ColorStateList(states, intArrayOf(ACCENT, Color.rgb(190, 190, 190)))
            trackTintList = ColorStateList(states, intArrayOf(Color.argb(110, 71, 158, 117), Color.rgb(70, 70, 70)))
            setOnCheckedChangeListener { _, on -> onChange(on) }
        }

    private fun divider() = View(this).apply { setBackgroundColor(DIVIDER) }

    private fun mono(top: Int) = text("", 13f, GREY_TEXT, top = top).apply { typeface = Typeface.MONOSPACE }

    private fun text(s: String, sp: Float, color: Int = Color.WHITE, bold: Boolean = false, top: Int = 0) =
        TextView(this).apply {
            text = s
            setTextColor(color)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, sp)
            if (bold) setTypeface(typeface, Typeface.BOLD)
            if (top > 0) layoutParams = lp(top = top)
        }

    private fun rounded(color: Int, radiusDp: Float) = GradientDrawable().apply {
        setColor(color)
        cornerRadius = radiusDp * resources.displayMetrics.density
    }

    private fun circle(color: Int) = GradientDrawable().apply {
        shape = GradientDrawable.OVAL
        setColor(color)
    }

    private fun lp(top: Int = 0, wrap: Boolean = false) = LinearLayout.LayoutParams(
        if (wrap) LinearLayout.LayoutParams.WRAP_CONTENT else LinearLayout.LayoutParams.MATCH_PARENT,
        LinearLayout.LayoutParams.WRAP_CONTENT
    ).apply { topMargin = dp(top) }

    private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()

    companion object {
        private const val KEY_UPDATES = "updates_expanded"
        private const val KEY_DIAGNOSE = "diagnose_expanded"

        // Grün aus dem App-Icon
        private val ACCENT = Color.rgb(71, 158, 117)
        private val OK = ACCENT
        private val WARN = Color.rgb(240, 180, 80)
        private val ERROR = Color.rgb(255, 120, 120)
        private val CARD = Color.rgb(22, 22, 24)
        private val BUTTON = Color.rgb(40, 40, 44)
        private val DIVIDER = Color.rgb(38, 38, 42)
        private val GREY_TEXT = Color.rgb(160, 160, 166)
        private val GREY_DIM = Color.rgb(110, 110, 116)
    }
}
