package de.derdawo.standbyscreen

import android.app.Activity
import android.graphics.Color
import android.os.Bundle
import android.text.SpannableString
import android.text.style.ForegroundColorSpan
import android.view.Gravity
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.ScrollView
import android.widget.TextView
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen

/**
 * Startscreen und Zentrale aller Einstellungen: "Standby öffnen", dann die Einstellungen als Liste.
 * Jeder Eintrag öffnet eine eigene Seite ([SettingsActivity]). Der Standby selbst hat kein Menü.
 */
class MainActivity : Activity() {

    private lateinit var prefs: Prefs
    private lateinit var clock: DisplaySettings
    private lateinit var ui: Ui
    private lateinit var content: LinearLayout

    // Teile, die der Update-Fortschritt aktualisiert, ohne alles neu aufzubauen
    private var updateBar: ProgressBar? = null
    private var updateText: TextView? = null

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
        Updater.onStateChanged = { build() }
        Updater.onProgress = {
            updateBar?.let { bar -> with(ui) { bar.setFraction(Updater.downloadFraction) } }
            updateText?.text = Updater.progressText()
        }
        Updater.checkAsync(this)
    }

    override fun onPause() {
        Updater.onStateChanged = null
        Updater.onProgress = null
        super.onPause()
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        build()
    }

    // ---- Aufbau ----

    private fun build() {
        content.removeAllViews()
        updateBar = null; updateText = null

        val auto = prefs.autoStandbyEnabled
        val missing = Permissions.missing(this)

        // Kopf
        content.addView(ui.text("Lumo", 28f, bold = true).apply { setPadding(ui.dp(8), 0, ui.dp(8), 0) })
        content.addView(ui.text("Dein Handy als Uhr auf dem Nachttisch.", 14f, Ui.TEXT_DIM).apply {
            setPadding(ui.dp(8), ui.dp(2), ui.dp(8), 0)
        })

        // Hauptaktion
        content.addView(ui.primaryButton("Standby öffnen") {
            startActivity(StandbyActivity.intent(this, automatic = false))
        }, ui.lp(top = 20).apply { height = ui.dp(52) })

        // Update nur zeigen, wenn eins bereitsteht, das der Nutzer anstoßen muss
        // (reine Web-Updates laufen still im Hintergrund)
        val phase = Updater.phase
        if (phase != Updater.Phase.IDLE) {
            // Update läuft: Fortschritt zeigen, Karte nicht mehr antippbar (außer Bestätigung erneut öffnen)
            content.addView(ui.card(highlight = Ui.ACCENT).apply {
                val title = when (phase) {
                    Updater.Phase.DOWNLOADING -> "Update wird heruntergeladen"
                    Updater.Phase.INSTALLING -> "Update wird installiert"
                    else -> "Bitte das Update bestätigen"
                }
                if (phase == Updater.Phase.CONFIRMING) {
                    addView(ui.row(title, Updater.progressText() + " Tippen, um den Dialog erneut zu öffnen.",
                        summaryColor = Ui.WARN) { Updater.reopenConfirmation(this@MainActivity) })
                } else {
                    val row = ui.row(title, Updater.progressText(), summaryColor = Ui.ACCENT_TEXT)
                    addView(row)
                    val bar = ui.progressBar(if (phase == Updater.Phase.DOWNLOADING) Updater.downloadFraction else null)
                    addView(bar, ui.lp().apply { leftMargin = ui.dp(16); rightMargin = ui.dp(16); bottomMargin = ui.dp(12) })
                    updateBar = bar
                    updateText = ui.summaryOf(row)
                }
            }, ui.lp(top = 12))
        } else if (Updater.nativeUpdateAvailable(this)) {
            content.addView(ui.card(highlight = Ui.ACCENT).apply {
                addView(ui.row(
                    "Update verfügbar",
                    Updater.latestVersion(this@MainActivity).let {
                        if (it.isEmpty()) "Tippen zum Aktualisieren." else "Version $it ist bereit. Tippen zum Aktualisieren."
                    },
                    summaryColor = Ui.ACCENT_TEXT
                ) {
                    Updater.updateNow(this@MainActivity)
                    // Sofort sperren und Fortschritt zeigen, nicht erst nach der ersten Rückmeldung
                    build()
                })
            }, ui.lp(top = 12))
        }

        // Uhr: alles, was die Standby-Anzeige betrifft, jeweils als eigene Seite
        content.addView(ui.groupTitle("Uhr"))
        content.addView(ui.card().apply {
            val styles = clock.styles
            val styleSummary = DisplaySettings.FONTS.filterIndexed { i, _ -> styles[i] }.filterNotNull().let { on ->
                if (on.size == DisplaySettings.FONTS.count { it != null }) "Alle ${on.size} Stile im Wechsel per Wischen"
                else on.joinToString(", ")
            }
            addView(ui.navRow(R.drawable.ic_style, "Uhr-Stile", styleSummary) {
                open(SettingsActivity.PAGE_STYLE)
            })
            val nPal = clock.activePaletteIds.size
            addView(ui.navRow(
                R.drawable.ic_palette, "Farben",
                (if (clock.colorChange) "Alle " + DisplaySettings.label(DisplaySettings.CHANGE_INTERVALS, clock.colorInterval)
                else "Kein Wechsel") + " · $nPal von ${DisplaySettings.PALETTES.size + clock.customPalettes.size} Paletten"
            ) { open(SettingsActivity.PAGE_COLORS) })
            addView(ui.navRow(
                R.drawable.ic_moon, "Abdunkeln",
                if (clock.dim) "Nach " + DisplaySettings.label(DisplaySettings.DIM_TIMEOUTS, clock.dimTimeout) else "Aus"
            ) { open(SettingsActivity.PAGE_DIM) })
        })

        // App: Automatisch starten, Updates, Was ist neu, Info
        content.addView(ui.groupTitle("App"))
        content.addView(ui.card().apply {
            addView(ui.navRow(
                R.drawable.ic_bolt, "Automatisch starten",
                if (!auto) "Aus"
                // Fehlende Berechtigungen nur als Hinweis; erteilt werden sie auf der Seite „Automatisch starten“
                else if (missing.isNotEmpty()) SpannableString(
                    "Einrichtung abschließen · " + (if (missing.size == 1) "Noch 1 Schritt" else "Noch ${missing.size} Schritte")
                ).apply { setSpan(ForegroundColorSpan(Ui.WARN), 0, length, 0) }
                else (if (prefs.allowWiredCharging) "Beim Laden" else "Beim kabellosen Laden") +
                    (if (prefs.allowFlat) ", quer oder flach" else " im Querformat") +
                    (if (prefs.timeWindowEnabled) " · ${hourLabel(prefs.windowStart)}–${hourLabel(prefs.windowEnd)} Uhr" else "")
            ) { open(SettingsActivity.PAGE_AUTOMATIC) })
            addView(ui.navRow(R.drawable.ic_download, "Updates", updateSummary()) { open(SettingsActivity.PAGE_UPDATES) })
            addView(ui.navRow(R.drawable.ic_news, "Was ist neu", "Release Notes aller Versionen") { open(SettingsActivity.PAGE_NOTES) })
            addView(ui.navRow(R.drawable.ic_info, "Info", "Credits, Diagnose") { open(SettingsActivity.PAGE_INFO) })
        })

        content.addView(ui.text("Version ${Updater.shownVersion(this)}", 12f, Ui.TEXT_DISABLED).apply {
            gravity = Gravity.CENTER
        }, ui.lp(top = 20))

    }

    private fun open(page: String) = startActivity(SettingsActivity.intent(this, page))

    private fun updateSummary(): String {
        if (Updater.updateAvailable(this)) return "Update verfügbar"
        if (Updater.lastCheck(this) == 0L) return "Version ${Updater.shownVersion(this)}"
        return "Auf dem neuesten Stand · Version ${Updater.shownVersion(this)}"
    }

}
