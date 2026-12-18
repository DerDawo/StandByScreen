package de.derdawo.standbyscreen

import android.app.Activity
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.text.format.DateUtils
import android.view.Gravity
import android.view.View
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen

/**
 * Startscreen und Zentrale aller Einstellungen: "Standby öffnen", Status der Automatik,
 * fehlende Berechtigungen (nur wenn etwas fehlt), dann die Einstellungen als Liste.
 * Jeder Eintrag öffnet eine eigene Seite ([SettingsActivity]). Der Standby selbst hat kein Menü.
 */
class MainActivity : Activity() {

    private lateinit var prefs: Prefs
    private lateinit var clock: DisplaySettings
    private lateinit var ui: Ui
    private lateinit var content: LinearLayout

    // Teile, die der Ticker jede Sekunde aktualisiert, ohne alles neu aufzubauen
    private var statusDot: View? = null
    private var statusTitle: TextView? = null
    private var statusDesc: TextView? = null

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
        clock = DisplaySettings(this)
        ui = Ui(this)
        StandbyMonitorService.ensureChannels(this)

        content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(ui.dp(16), ui.dp(24), ui.dp(16), ui.dp(28))
        }
        setContentView(ScrollView(this).apply {
            setBackgroundColor(Color.BLACK)
            fitsSystemWindows = true
            isVerticalScrollBarEnabled = false
            addView(content)
        })
        build()
    }

    override fun onResume() {
        super.onResume()
        // Berechtigungen und Einstellungen können sich geändert haben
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
        statusDot = null; statusTitle = null; statusDesc = null

        val auto = prefs.autoStandbyEnabled
        val missing = Permissions.missing(this)

        // Kopf
        content.addView(ui.text("StandBy", 28f, bold = true).apply { setPadding(ui.dp(8), 0, ui.dp(8), 0) })
        content.addView(ui.text("Dein Handy als Uhr auf dem Nachttisch.", 14f, Ui.TEXT_DIM).apply {
            setPadding(ui.dp(8), ui.dp(2), ui.dp(8), 0)
        })

        // Hauptaktion
        content.addView(ui.primaryButton("Standby öffnen") {
            startActivity(StandbyActivity.intent(this, automatic = false))
        }, ui.lp(top = 20).apply { height = ui.dp(52) })

        // Status der Automatik mit Hauptschalter
        content.addView(ui.card().apply {
            val head = LinearLayout(this@MainActivity).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
                setPadding(ui.dp(16), ui.dp(14), ui.dp(16), 0)
            }
            statusDot = ui.dot(Ui.TEXT_DIM)
            head.addView(statusDot, LinearLayout.LayoutParams(ui.dp(8), ui.dp(8)).apply { rightMargin = ui.dp(10) })
            statusTitle = ui.text("", 16f, bold = true)
            head.addView(statusTitle)
            addView(head)
            statusDesc = ui.text("", 13f, Ui.TEXT_DIM).apply { setPadding(ui.dp(16), ui.dp(4), ui.dp(16), ui.dp(8)) }
            addView(statusDesc)
            addView(ui.divider(), ui.lp().apply { height = 1; leftMargin = ui.dp(16); rightMargin = ui.dp(16) })
            addView(ui.switchRow("Automatischer Standby", checked = auto) { on ->
                prefs.autoStandbyEnabled = on
                if (on) StandbyMonitorService.start(this@MainActivity) else StandbyMonitorService.stop(this@MainActivity)
                build()
            })
        }, ui.lp(top = 12))

        // Fehlende Berechtigungen: nur, wenn die Automatik an ist und wirklich etwas fehlt
        if (auto && missing.isNotEmpty()) {
            content.addView(ui.card(highlight = Ui.WARN).apply {
                val n = missing.size
                addView(ui.text(if (n == 1) "Noch 1 Schritt" else "Noch $n Schritte", 15f, Ui.WARN, bold = true).apply {
                    setPadding(ui.dp(16), ui.dp(14), ui.dp(16), 0)
                })
                addView(ui.text("Damit der Standby zuverlässig von selbst erscheint:", 13f, Ui.TEXT_DIM).apply {
                    setPadding(ui.dp(16), ui.dp(2), ui.dp(16), ui.dp(4))
                })
                missing.forEach { p ->
                    addView(ui.row(p.title, "${p.desc} Tippen zum Erlauben.", trailingIcon = R.drawable.ic_open) { p.request() })
                }
            }, ui.lp(top = 12))
        }

        // App-Update nur zeigen, wenn eins bereitsteht
        if (Updater.nativeUpdateAvailable(this)) {
            content.addView(ui.card(highlight = Ui.ACCENT).apply {
                addView(ui.row(
                    "App-Update verfügbar",
                    "Build ${Updater.latestBuild(this@MainActivity)} ist bereit. Tippen zum Installieren.",
                    summaryColor = Ui.ACCENT_TEXT
                ) { Permissions.installNativeUpdate(this@MainActivity) })
            }, ui.lp(top = 12))
        }

        // Uhr: alles, was die Standby-Anzeige betrifft, jeweils als eigene Seite
        content.addView(ui.groupTitle("Uhr"))
        content.addView(ui.card().apply {
            val styles = clock.styles
            val styleSummary = if (styles.all { it }) "Alle ${styles.size} Stile im Wechsel per Wischen"
                else DisplaySettings.FONTS.filterIndexed { i, _ -> styles[i] }.joinToString(", ")
            addView(ui.navRow(R.drawable.ic_style, "Uhr-Stile", styleSummary) {
                open(SettingsActivity.PAGE_STYLE)
            })
            val nPal = clock.palettes.count { it }
            addView(ui.navRow(
                R.drawable.ic_palette, "Farben",
                (if (clock.colorChange) "Alle " + DisplaySettings.label(DisplaySettings.CHANGE_INTERVALS, clock.colorInterval)
                else "Kein Wechsel") + " · $nPal von ${DisplaySettings.PALETTES.size} Paletten"
            ) { open(SettingsActivity.PAGE_COLORS) })
            addView(ui.navRow(
                R.drawable.ic_rotate, "Rotation",
                if (clock.rotation) "Alle " + DisplaySettings.label(DisplaySettings.CHANGE_INTERVALS, clock.rotationInterval) else "Aus"
            ) { open(SettingsActivity.PAGE_ROTATION) })
            addView(ui.navRow(
                R.drawable.ic_moon, "Abdunkeln",
                if (clock.dim) "Nach " + DisplaySettings.label(DisplaySettings.DIM_TIMEOUTS, clock.dimTimeout) else "Aus"
            ) { open(SettingsActivity.PAGE_DIM) })
        })

        // App: Automatik, Updates, Info
        content.addView(ui.groupTitle("App"))
        content.addView(ui.card().apply {
            addView(ui.navRow(
                R.drawable.ic_bolt, "Automatik",
                if (!auto) "Aus"
                else (if (prefs.onlyWhenLocked) "Nur gesperrt" else "Auch entsperrt") + " · " +
                    (if (prefs.allowWiredCharging) "jedes Laden" else "nur kabellos")
            ) { open(SettingsActivity.PAGE_AUTOMATIC) })
            addView(ui.navRow(R.drawable.ic_download, "Updates", updateSummary()) { open(SettingsActivity.PAGE_UPDATES) })
            addView(ui.navRow(R.drawable.ic_info, "Info", "Version, Credits, Diagnose") { open(SettingsActivity.PAGE_INFO) })
        })

        content.addView(ui.text("Version ${Updater.installedBuild(this)}", 12f, Ui.TEXT_DISABLED).apply {
            gravity = Gravity.CENTER
        }, ui.lp(top = 20))

        updateStatus()
    }

    private fun open(page: String) = startActivity(SettingsActivity.intent(this, page))

    private fun updateSummary(): String {
        if (Updater.nativeUpdateAvailable(this)) return "App-Update verfügbar"
        val last = Updater.lastCheck(this)
        return if (last == 0L) "Noch nicht geprüft"
        else "Zuletzt geprüft " + DateUtils.getRelativeTimeSpanString(last, System.currentTimeMillis(), DateUtils.MINUTE_IN_MILLIS)
    }

    // ---- Status ----

    private fun updateStatus() {
        val s = StandbyStatus
        val auto = prefs.autoStandbyEnabled
        val missing = Permissions.missing(this).size
        val chargingOk = if (prefs.allowWiredCharging) s.charging else s.charging && s.wireless

        val (color, title, desc) = when {
            !auto -> Triple(Ui.TEXT_DIM, "Automatik ist aus",
                "Schalte sie ein, damit der Standby beim Laden im Querformat von selbst erscheint.")
            missing > 0 -> Triple(Ui.WARN, "Einrichtung unvollständig",
                "Es fehlt noch etwas, siehe unten. Bis dahin klappt der automatische Start evtl. nicht.")
            !s.serviceRunning -> Triple(Ui.WARN, "Überwachung startet …", "Einen Moment.")
            else -> {
                val todo = buildList {
                    if (!chargingOk) add(if (prefs.allowWiredCharging) "lädst" else "kabellos lädst")
                    if (!s.landscape) add("quer stellst")
                    if (prefs.onlyWhenLocked && !s.locked) add("sperrst")
                }
                Triple(Ui.OK, "Automatik aktiv",
                    if (todo.isEmpty()) "Alles bereit, der Standby erscheint gleich."
                    else "Der Standby erscheint, sobald du das Handy ${joinGerman(todo)}.")
            }
        }
        (statusDot?.background as? GradientDrawable)?.setColor(color)
        statusTitle?.text = title
        statusDesc?.text = desc
    }

    /** "a", "a und b", "a, b und c" */
    private fun joinGerman(parts: List<String>) =
        if (parts.size == 1) parts[0] else parts.dropLast(1).joinToString(", ") + " und " + parts.last()
}
