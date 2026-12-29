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
        Updater.renameChannel(this)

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
            updateText?.text = Updater.progressText(this)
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
        content.addView(ui.text(getString(R.string.app_tagline), 14f, Ui.TEXT_DIM).apply {
            setPadding(ui.dp(8), ui.dp(2), ui.dp(8), 0)
        })

        // Hauptaktion
        content.addView(ui.primaryButton(getString(R.string.open_standby)) {
            startActivity(StandbyActivity.intent(this, automatic = false))
        }, ui.lp(top = 20).apply { height = ui.dp(52) })

        // Update nur zeigen, wenn eins bereitsteht, das der Nutzer anstoßen muss
        // (reine Web-Updates laufen still im Hintergrund)
        val phase = Updater.phase
        if (phase != Updater.Phase.IDLE) {
            // Update läuft: Fortschritt zeigen, Karte nicht mehr antippbar (außer Bestätigung erneut öffnen)
            content.addView(ui.card(highlight = Ui.ACCENT).apply {
                val title = when (phase) {
                    Updater.Phase.DOWNLOADING -> getString(R.string.update_downloading)
                    Updater.Phase.INSTALLING -> getString(R.string.update_installing)
                    else -> getString(R.string.update_confirm)
                }
                if (phase == Updater.Phase.CONFIRMING) {
                    addView(ui.row(title, getString(R.string.update_reopen_dialog, Updater.progressText(this@MainActivity)),
                        summaryColor = Ui.WARN) { Updater.reopenConfirmation(this@MainActivity) })
                } else {
                    val row = ui.row(title, Updater.progressText(this@MainActivity), summaryColor = Ui.ACCENT_TEXT)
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
                    getString(R.string.update_available),
                    Updater.latestVersion(this@MainActivity).let {
                        if (it.isEmpty()) getString(R.string.update_tap) else getString(R.string.update_ready_tap, it)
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
        content.addView(ui.groupTitle(getString(R.string.group_clock)))
        content.addView(ui.card().apply {
            val styles = clock.styles
            val styleSummary = DisplaySettings.FONTS.filterIndexed { i, _ -> styles[i] }.filterNotNull().let { on ->
                if (on.size == DisplaySettings.FONTS.count { it != null }) getString(R.string.all_styles, on.size)
                else on.joinToString(", ") { getString(it) }
            }
            addView(ui.navRow(R.drawable.ic_style, getString(R.string.clock_styles), styleSummary) {
                open(SettingsActivity.PAGE_STYLE)
            })
            val nPal = clock.activePaletteIds.size
            val allPal = DisplaySettings.PALETTES.size + clock.customPalettes.size
            addView(ui.navRow(
                R.drawable.ic_palette, getString(R.string.colors),
                (if (clock.colorChange) DisplaySettings.every(this@MainActivity, clock.colorInterval)
                else getString(R.string.no_change)) + " · " + resources.getQuantityString(R.plurals.palettes_of, allPal, nPal, allPal)
            ) { open(SettingsActivity.PAGE_COLORS) })
            addView(ui.navRow(
                R.drawable.ic_moon, getString(R.string.dim),
                if (clock.dim) DisplaySettings.after(this@MainActivity, clock.dimTimeout) else getString(R.string.off)
            ) { open(SettingsActivity.PAGE_DIM) })
            val formats = listOf(Prefs.TIME_PHONE to getString(R.string.time_format_phone),
                Prefs.TIME_24 to getString(R.string.time_format_24), Prefs.TIME_12 to getString(R.string.time_format_12))
            addView(ui.navRow(R.drawable.ic_timer, getString(R.string.time_format), formats.first { it.first == prefs.timeFormat }.second) {
                ui.choose(getString(R.string.time_format), formats, prefs.timeFormat, getString(R.string.time_format_note)) {
                    prefs.timeFormat = it
                    WidgetClock.updateAll(this@MainActivity, advance = false)
                }
            })
        })

        // App: Automatisch starten, Updates, Was ist neu, Info
        content.addView(ui.groupTitle(getString(R.string.group_app)))
        content.addView(ui.card().apply {
            addView(ui.navRow(
                R.drawable.ic_bolt, getString(R.string.start_automatically),
                if (!auto) getString(R.string.off)
                // Fehlende Berechtigungen nur als Hinweis; erteilt werden sie auf der Seite „Automatisch starten“
                else if (missing.isNotEmpty()) SpannableString(
                    resources.getQuantityString(R.plurals.setup_steps_left, missing.size, missing.size)
                ).apply { setSpan(ForegroundColorSpan(Ui.WARN), 0, length, 0) }
                else getString(
                    if (prefs.allowWiredCharging) (if (prefs.allowFlat) R.string.summary_charging_flat else R.string.summary_charging_landscape)
                    else if (prefs.allowFlat) R.string.summary_wireless_flat else R.string.summary_wireless_landscape
                ) + (if (prefs.timeWindowEnabled)
                    " · ${Lang.hour(this@MainActivity, prefs.windowStart)}–${Lang.clockTime(this@MainActivity, prefs.windowEnd)}" else "")
            ) { open(SettingsActivity.PAGE_AUTOMATIC) })
            addView(ui.navRow(R.drawable.ic_download, getString(R.string.updates), updateSummary()) { open(SettingsActivity.PAGE_UPDATES) })
            addView(ui.navRow(R.drawable.ic_news, getString(R.string.whats_new), getString(R.string.release_notes_all)) { open(SettingsActivity.PAGE_NOTES) })
            addView(ui.navRow(R.drawable.ic_info, getString(R.string.info), getString(R.string.info_summary)) { open(SettingsActivity.PAGE_INFO) })
        })

        content.addView(ui.text(getString(R.string.version, Updater.shownVersion(this)), 12f, Ui.TEXT_DISABLED).apply {
            gravity = Gravity.CENTER
        }, ui.lp(top = 20))

    }

    private fun open(page: String) = startActivity(SettingsActivity.intent(this, page))

    private fun updateSummary(): String {
        if (Updater.updateAvailable(this)) return getString(R.string.update_available)
        if (Updater.lastCheck(this) == 0L) return getString(R.string.version, Updater.shownVersion(this))
        return getString(R.string.up_to_date_version, Updater.shownVersion(this))
    }

}
