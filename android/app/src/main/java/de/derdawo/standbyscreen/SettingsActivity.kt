package de.derdawo.standbyscreen

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.text.format.DateUtils
import android.view.Gravity
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.CheckBox
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast

/**
 * Eine Einstellungsseite (Übersicht → Detailseite). Welche, sagt [EXTRA_PAGE].
 * Zurück geht über den Pfeil oben oder die normale System-Zurück-Geste.
 */
class SettingsActivity : Activity() {

    companion object {
        private const val EXTRA_PAGE = "page"
        const val PAGE_STYLE = "style"
        const val PAGE_COLORS = "colors"
        const val PAGE_ROTATION = "rotation"
        const val PAGE_DIM = "dim"
        const val PAGE_AUTOMATIC = "automatic"
        const val PAGE_UPDATES = "updates"
        const val PAGE_INFO = "info"
        const val PAGE_NOTES = "notes"
        private const val REQ_LOCATION = 23
        private const val REQ_MAP_LOCATION = 44
        private const val REQ_PHOTOS = 49

        fun intent(context: Context, page: String) =
            Intent(context, SettingsActivity::class.java).putExtra(EXTRA_PAGE, page)
    }

    private lateinit var prefs: Prefs
    private lateinit var clock: DisplaySettings
    private lateinit var ui: Ui
    private lateinit var root: LinearLayout
    private lateinit var content: LinearLayout
    private lateinit var page: String

    private var liveText: TextView? = null
    private val handler = Handler(Looper.getMainLooper())
    private val ticker = object : Runnable {
        override fun run() {
            updateLive()
            handler.postDelayed(this, 1000)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        prefs = Prefs(this)
        clock = DisplaySettings(this)
        ui = Ui(this)
        page = intent.getStringExtra(EXTRA_PAGE) ?: PAGE_INFO

        content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(0, 0, 0, ui.dp(32))
        }
        root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.BLACK)
            fitsSystemWindows = true
            addView(ui.pageHeader(title()) { finish() })
            addView(ScrollView(this@SettingsActivity).apply {
                isVerticalScrollBarEnabled = false
                addView(content)
            }, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
        }
        setContentView(root)
    }

    override fun onResume() {
        super.onResume()
        build()
        handler.post(ticker)
        if (page == PAGE_UPDATES || page == PAGE_INFO) Updater.onStateChanged = { build() }
        if (page == PAGE_UPDATES) Updater.onProgress = { updateProgress() }
    }

    override fun onPause() {
        handler.removeCallbacks(ticker)
        Updater.onStateChanged = null
        Updater.onProgress = null
        super.onPause()
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == REQ_LOCATION && !hasLocation()) {
            prefs.weatherEnabled = false
            Toast.makeText(this, "Ohne Standort kann der Kalender kein Wetter zeigen.", Toast.LENGTH_SHORT).show()
        }
        if (requestCode == REQ_MAP_LOCATION && !hasLocation()) {
            prefs.mapLocationEnabled = false
            Toast.makeText(this, "Ohne Standort markiert die Weltkarte deine Zeitzone.", Toast.LENGTH_SHORT).show()
        }
        build()
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        @Suppress("DEPRECATION")
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode != REQ_PHOTOS || resultCode != RESULT_OK) return
        val uris = PhotoStore.urisFrom(data)
        if (uris.isEmpty()) return
        PhotoStore.importPhotos(this, uris) { added ->
            if (isDestroyed) return@importPhotos
            val text = when {
                added == uris.size -> if (added == 1) "1 Foto hinzugefügt" else "$added Fotos hinzugefügt"
                added == 0 -> "Die Fotos konnten nicht übernommen werden."
                else -> "$added von ${uris.size} Fotos hinzugefügt"
            }
            Toast.makeText(this, text, Toast.LENGTH_SHORT).show()
            build()
        }
        build()
    }

    private fun title() = when (page) {
        PAGE_STYLE -> "Uhr-Stile"
        PAGE_COLORS -> "Farben"
        PAGE_ROTATION -> "Ziffern verdrehen"
        PAGE_DIM -> "Abdunkeln"
        PAGE_AUTOMATIC -> "Automatik"
        PAGE_UPDATES -> "Updates"
        PAGE_NOTES -> "Was ist neu"
        else -> "Info"
    }

    private fun build() {
        content.removeAllViews()
        liveText = null
        progressViews = null
        when (page) {
            PAGE_STYLE -> buildStyle()
            PAGE_COLORS -> buildColors()
            PAGE_ROTATION -> buildRotation()
            PAGE_DIM -> buildDim()
            PAGE_AUTOMATIC -> buildAutomatic()
            PAGE_UPDATES -> buildUpdates()
            PAGE_NOTES -> buildNotes()
            else -> buildInfo()
        }
    }

    private fun add(v: android.view.View, lp: LinearLayout.LayoutParams = ui.lp()) = content.addView(v, lp)

    // ---- Uhr ----

    private fun buildStyle() {
        add(ui.hint("Wähle, welche Uhr-Stile im Standby erscheinen. Zwischen den gewählten wechselst du per Wischen nach links oder rechts."))
        val active = clock.styles
        DisplaySettings.FONTS.forEachIndexed { i, name ->
            add(LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
                minimumHeight = ui.dp(64)
                setPadding(ui.dp(8), ui.dp(4), ui.dp(20), ui.dp(4))
                background = ui.rowRipple()
                isClickable = true
                isFocusable = true
                contentDescription = name + if (active[i]) ", aktiv" else ", aus"
                addView(CheckBox(this@SettingsActivity).apply {
                    isChecked = active[i]
                    isClickable = false
                    isFocusable = false
                    buttonTintList = android.content.res.ColorStateList(
                        arrayOf(intArrayOf(android.R.attr.state_checked), intArrayOf()),
                        intArrayOf(Ui.ACCENT_TEXT, Ui.TEXT_DIM)
                    )
                })
                addView(ui.text(name, 15f), LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply {
                    leftMargin = ui.dp(8)
                })
                val previewColor = if (active[i]) DisplaySettings.PALETTES[0].colors[3] else Ui.TEXT_DISABLED
                when {
                    i == 0 -> addView(
                        NunitoPreview(this@SettingsActivity, fontPreview(0), if (active[i]) null else Ui.TEXT_DISABLED),
                        LinearLayout.LayoutParams(ui.dp(84), ui.dp(44))
                    )
                    i == DisplaySettings.CALENDAR_INDEX || i == DisplaySettings.PHOTOS_INDEX ->
                        addView(previewWithTime(i == DisplaySettings.PHOTOS_INDEX, previewColor))
                    else -> addView(ImageView(this@SettingsActivity).apply {
                        setImageResource(
                            when (i) {
                                DisplaySettings.WORLDMAP_INDEX -> R.drawable.ic_worldmap_preview
                                DisplaySettings.LOADBAR_INDEX -> R.drawable.ic_loadbar_preview
                                else -> R.drawable.ic_analog_preview
                            }
                        )
                        imageTintList = android.content.res.ColorStateList.valueOf(previewColor)
                    }, LinearLayout.LayoutParams(ui.dp(56), ui.dp(28)))
                }
                setOnClickListener {
                    if (active[i] && active.count { it } == 1) {
                        Toast.makeText(this@SettingsActivity, "Mindestens ein Uhr-Stil muss aktiv sein.", Toast.LENGTH_SHORT).show()
                    } else {
                        clock.styles = active.toMutableList().also { it[i] = !it[i] }
                        build()
                    }
                }
            })
        }

        add(ui.category("Kalender"))
        add(ui.switchRow(
            "Wetter anzeigen",
            if (prefs.weatherEnabled && hasLocation()) "Ungefährer Standort · Daten von Open-Meteo"
            else "Braucht den ungefähren Standort",
            checked = prefs.weatherEnabled && hasLocation()
        ) { on ->
            prefs.weatherEnabled = on
            if (on && !hasLocation()) {
                requestPermissions(arrayOf(Manifest.permission.ACCESS_COARSE_LOCATION), REQ_LOCATION)
            } else build()
        })
        add(ui.hint("Zeigt im Kalender oben links Temperatur und Wetter. Der Akkustand oben rechts kommt direkt vom Gerät."))

        add(ui.category("Weltkarte"))
        add(ui.switchRow(
            "Standort zeigen",
            if (prefs.mapLocationEnabled && hasLocation()) "Ungefährer Standort · bleibt auf dem Gerät"
            else "Sonst wird deine Zeitzone markiert",
            checked = prefs.mapLocationEnabled && hasLocation()
        ) { on ->
            prefs.mapLocationEnabled = on
            if (on && !hasLocation()) {
                requestPermissions(arrayOf(Manifest.permission.ACCESS_COARSE_LOCATION), REQ_MAP_LOCATION)
            } else build()
        })
        add(ui.hint("Setzt auf der Weltkarte einen Punkt an deinen ungefähren Standort. Ohne Standort wird der Streifen deiner Zeitzone hervorgehoben."))

        buildPhotos()
    }

    /** Foto-Ansicht (#49): Fotos über den System-Fotopicker, Benachrichtigungen mit Datenschutz-Stufe. */
    private fun buildPhotos() {
        add(ui.category("Galerie"))
        val count = PhotoStore.count(this)
        add(ui.row(
            "Fotos hinzufügen",
            when {
                PhotoStore.importing -> "Wird übernommen …"
                count == 0 -> "Noch keine Fotos"
                count == 1 -> "1 Foto"
                else -> "$count Fotos"
            },
            enabled = !PhotoStore.importing,
            trailingIcon = R.drawable.ic_open
        ) {
            runCatching {
                @Suppress("DEPRECATION")
                startActivityForResult(PhotoStore.pickIntent(), REQ_PHOTOS)
            }.onFailure {
                Toast.makeText(this, "Keine Fotoauswahl gefunden.", Toast.LENGTH_SHORT).show()
            }
        })
        if (count > 0 && !PhotoStore.importing) {
            add(ui.row("Alle Fotos entfernen", "Löscht nur die Kopien in Lumo, nicht die Galerie") {
                android.app.AlertDialog.Builder(this)
                    .setTitle("Alle Fotos entfernen?")
                    .setMessage("Die Diashow ist danach leer. Deine Galerie bleibt unverändert.")
                    .setNegativeButton("Abbrechen", null)
                    .setPositiveButton("Entfernen") { _, _ -> PhotoStore.clear(this); build() }
                    .show()
            })
        }
        add(ui.hint("Die Galerie zeigt deine Fotos als Diashow, rechts daneben Uhrzeit und Benachrichtigungen. " +
            "Lumo sieht nur die Fotos, die du hier auswählst, und speichert sie verkleinert."))

        add(ui.category("Benachrichtigungen"))
        val mode = prefs.notificationMode
        add(ui.row("Anzeigen", NOTIFICATION_MODES.first { it.first == mode }.second) {
            ui.choose("Benachrichtigungen", NOTIFICATION_MODES, mode) {
                prefs.notificationMode = it
                build()
            }
        })
        if (mode != NotificationListener.MODE_OFF) {
            if (NotificationListener.hasAccess(this)) {
                add(ui.row("Benachrichtigungszugriff", "Erlaubt", summaryColor = Ui.OK, trailingIcon = R.drawable.ic_open) {
                    NotificationListener.openAccessSettings(this)
                })
            } else {
                add(ui.row("Benachrichtigungszugriff", "Fehlt · Tippen zum Erlauben", summaryColor = Ui.WARN, trailingIcon = R.drawable.ic_open) {
                    NotificationListener.openAccessSettings(this)
                })
            }
        }
        add(ui.hint("Stumme und laufende Benachrichtigungen wie Musik oder Downloads erscheinen nicht. " +
            "Blendet dein Sperrbildschirm Inhalte aus, zeigt Lumo im gesperrten Zustand nie den Text."))
    }

    private val NOTIFICATION_MODES = listOf(
        NotificationListener.MODE_SENDER to "Absender, ohne Text",
        NotificationListener.MODE_FULL to "Absender und Text",
        NotificationListener.MODE_COUNT to "Nur Anzahl je App",
        NotificationListener.MODE_OFF to "Aus",
    )

    private fun hasLocation() =
        checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED

    /**
     * Vorschau für Kalender und Galerie: die Uhrzeit als Text statt Balken, daneben die
     * Monatskarte (Kalender, rechts) bzw. das Foto (Galerie, links).
     */
    private fun previewWithTime(photos: Boolean, color: Int) = LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        val time = ui.text("12:43", 16f, color).apply {
            typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
        }
        val image = ImageView(this@SettingsActivity).apply {
            setImageResource(if (photos) R.drawable.ic_photos_preview else R.drawable.ic_calendar_preview)
            imageTintList = android.content.res.ColorStateList.valueOf(color)
        }
        val imageLp = LinearLayout.LayoutParams(ui.dp(if (photos) 35 else 25), ui.dp(28))
        if (photos) {
            addView(image, imageLp)
            addView(time, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { leftMargin = ui.dp(6) })
        } else {
            addView(time, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { rightMargin = ui.dp(6) })
            addView(image, imageLp)
        }
    }

    /** Die Schriften der Uhren liegen in den Web-Assets (src/). */
    private fun fontPreview(i: Int): Typeface? = runCatching {
        val path = "web/src/" + (DisplaySettings.FONT_FILES[i] ?: return null)
        if (i == 0) Typeface.Builder(assets, path).setFontVariationSettings("'wght' 800").build()
        else Typeface.createFromAsset(assets, path)
    }.getOrNull()

    private fun buildColors() {
        val on = clock.colorChange
        add(ui.switchRow("Farbwechsel", "Wechselt die Farbpalette automatisch", on) {
            clock.colorChange = it
            build()
        })
        add(ui.row("Intervall", DisplaySettings.label(DisplaySettings.CHANGE_INTERVALS, clock.colorInterval), enabled = on) {
            ui.choose("Farbwechsel alle", DisplaySettings.CHANGE_INTERVALS, clock.colorInterval) {
                clock.colorInterval = it
                build()
            }
        })
        add(ui.category("Farbpaletten"))
        add(ui.hint("Aktive Paletten wechseln sich ab. Antippen zum An- und Abwählen. Ist keine aktiv, bleibt die Uhr weiß."))

        val active = clock.palettes
        val gap = ui.dp(16)
        val grid = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(ui.dp(20) - gap / 2, ui.dp(4), ui.dp(20) - gap / 2, 0)
        }
        DisplaySettings.PALETTES.chunked(2).forEachIndexed { r, pair ->
            val line = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
            pair.forEachIndexed { c, palette ->
                val i = r * 2 + c
                line.addView(paletteTile(palette, active[i]) {
                    clock.palettes = active.toMutableList().also { it[i] = !it[i] }
                    build()
                }, LinearLayout.LayoutParams(0, ui.dp(56), 1f).apply {
                    leftMargin = gap / 2; rightMargin = gap / 2; bottomMargin = gap
                })
            }
            if (pair.size == 1) line.addView(FrameLayout(this), LinearLayout.LayoutParams(0, ui.dp(56), 1f).apply {
                leftMargin = gap / 2; rightMargin = gap / 2
            })
            grid.addView(line)
        }
        add(grid)
        add(ui.textButton("Auf Standard zurücksetzen") { clock.resetColors(); build() }, resetLp())
    }

    private fun paletteTile(p: DisplaySettings.Palette, on: Boolean, onClick: () -> Unit) = FrameLayout(this).apply {
        val radius = ui.dp(14).toFloat()
        foreground = ui.rowRipple()
        background = GradientDrawable(GradientDrawable.Orientation.LEFT_RIGHT, p.colors).apply {
            cornerRadius = radius
            if (on) setStroke(ui.dp(3), Ui.ACCENT_TEXT)
        }
        alpha = if (on) 1f else 0.4f
        clipToOutline = true
        isClickable = true
        isFocusable = true
        isSelected = on
        contentDescription = p.name + if (on) ", aktiv" else ", aus"
        setOnClickListener { onClick() }
        addView(TextView(this@SettingsActivity).apply {
            text = (if (on) "✓ " else "") + p.name
            setTextColor(Color.BLACK)
            textSize = 12f
            typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
            setPadding(ui.dp(8), ui.dp(2), ui.dp(8), ui.dp(2))
            background = ui.rounded(0xDDFFFFFF.toInt(), 8)
        }, FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM or Gravity.START
        ).apply { setMargins(ui.dp(8), 0, 0, ui.dp(8)) })
    }

    private fun buildRotation() {
        val on = clock.rotation
        add(ui.switchRow("Verdrehen", "Dreht die Ziffern leicht und spielerisch schräg", on) {
            clock.rotation = it
            build()
        })
        add(ui.row("Intervall", DisplaySettings.label(DisplaySettings.CHANGE_INTERVALS, clock.rotationInterval), enabled = on) {
            ui.choose("Neu verdrehen alle", DisplaySettings.CHANGE_INTERVALS, clock.rotationInterval) {
                clock.rotationInterval = it
                build()
            }
        })
        add(ui.hint("Gilt nur für den Uhr-Stil Nunito. Ist es aus, stehen die Ziffern gerade."))
        add(ui.textButton("Auf Standard zurücksetzen") { clock.resetRotation(); build() }, resetLp())
    }

    private fun buildDim() {
        val on = clock.dim
        add(ui.switchRow("Bildschirm abdunkeln", "Nach einer Weile ohne Berührung", on) {
            clock.dim = it
            build()
        })
        add(ui.row("Abdunkeln nach", DisplaySettings.label(DisplaySettings.DIM_TIMEOUTS, clock.dimTimeout), enabled = on) {
            ui.choose("Abdunkeln nach", DisplaySettings.DIM_TIMEOUTS, clock.dimTimeout) {
                clock.dimTimeout = it
                build()
            }
        })
        add(ui.hint("Antippen hellt die Uhr wieder auf."))
        add(ui.textButton("Auf Standard zurücksetzen") { clock.resetDim(); build() }, resetLp())
    }

    private fun resetLp() = ui.lp(top = 12, wrap = true).apply { leftMargin = ui.dp(8) }

    // ---- App ----

    private fun buildAutomatic() {
        val auto = prefs.autoStandbyEnabled
        add(ui.hint("Stell dein Handy quer in einen Ladeständer und sperre es. Nach ein, zwei Sekunden erscheint der " +
            "Standby. Nimmst du das Handy ab oder drehst es hochkant, schließt er sich wieder."))
        add(ui.switchRow("Standby automatisch starten", "Wenn das Handy quer steht, lädt und gesperrt ist", auto) { on ->
            prefs.autoStandbyEnabled = on
            if (on) StandbyMonitorService.start(this) else StandbyMonitorService.stop(this)
            build()
        })
        add(ui.category("Starten, wenn …"))
        add(ui.row("Ladeart", label(CHARGING_OPTIONS, prefs.allowWiredCharging), enabled = auto) {
            ui.choose("Starten beim Laden", CHARGING_OPTIONS, prefs.allowWiredCharging) {
                prefs.allowWiredCharging = it
                build()
            }
        })
        add(ui.hint("Gut zu wissen: Flach liegend startet der Standby nicht, das Handy muss quer stehen. " +
            "Entsperren allein schließt ihn nicht. Hast du ihn selbst geschlossen, erscheint er erst wieder, " +
            "wenn du das Handy einmal abnimmst oder hochkant drehst."))
        add(ui.category("Damit es zuverlässig klappt"))
        Permissions.all(this).forEach { p ->
            if (p.granted) add(ui.row(p.title, "Erledigt · ${p.desc}"))
            else add(ui.row(p.title, "Fehlt · ${p.desc} Tippen zum Erlauben.", summaryColor = Ui.WARN, trailingIcon = R.drawable.ic_open) {
                p.request()
            })
        }
        if (Permissions.isSamsung()) {
            add(ui.category("Samsung"))
            add(ui.row(
                "Nie in Standby versetzte Apps",
                "Einstellungen › Akku › Hintergrundnutzungslimits › \"Nie in Standby versetzte Apps\" › " +
                    "Lumo hinzufügen. Sonst kann One UI die Überwachung nach einiger Zeit stoppen."
            ))
        }
    }

    private val CHARGING_OPTIONS = listOf(true to "Kabellos und per Kabel", false to "Nur kabellos")

    private fun label(options: List<Pair<Boolean, String>>, value: Boolean) = options.first { it.first == value }.second

    /**
     * Für Nutzer nur „aktuell“ oder „Update verfügbar“ plus ein Knopf. Ob dahinter ein stilles
     * Web-Update oder eine neue APK steckt, entscheidet [Updater]; Technik steht unter Info › Diagnose.
     */
    private fun buildUpdates() {
        val last = Updater.lastCheck(this)
        val available = Updater.updateAvailable(this)
        val latest = Updater.latestVersion(this)
        val phase = Updater.phase
        val (title, summary, color) = when {
            phase == Updater.Phase.DOWNLOADING -> Triple(
                if (latest.isEmpty()) "Update wird heruntergeladen" else "Version $latest wird heruntergeladen",
                Updater.progressText(), Ui.ACCENT_TEXT
            )
            phase == Updater.Phase.INSTALLING -> Triple("Update wird installiert", Updater.progressText(), Ui.ACCENT_TEXT)
            phase == Updater.Phase.CONFIRMING -> Triple("Bitte das Update bestätigen", Updater.progressText(), Ui.WARN)
            Updater.busy -> Triple(
                if (available) "Wird aktualisiert …" else "Suche nach Updates …",
                "Einen Moment.", Ui.TEXT_DIM
            )
            available -> Triple(
                "Update verfügbar",
                if (latest.isEmpty()) "Eine neue Version ist bereit." else "Version $latest ist bereit.",
                Ui.ACCENT_TEXT
            )
            last == 0L -> Triple("Noch nicht geprüft", "Version ${Updater.shownVersion(this)}", Ui.TEXT_DIM)
            else -> Triple("Lumo ist auf dem neuesten Stand", "Version ${Updater.shownVersion(this)}", Ui.OK)
        }
        val statusRow = ui.row(title, summary, summaryColor = color)
        add(statusRow)
        if (phase == Updater.Phase.DOWNLOADING || phase == Updater.Phase.INSTALLING) {
            val bar = ui.progressBar(if (phase == Updater.Phase.DOWNLOADING) Updater.downloadFraction else null)
            add(bar, ui.lp(top = 4).apply { leftMargin = ui.dp(16); rightMargin = ui.dp(16) })
            // Laufender Download: nur Balken und Text auffrischen, nicht die ganze Seite
            val summaryView = (statusRow.getChildAt(0) as? LinearLayout)?.getChildAt(1) as? TextView
            progressViews = bar to summaryView
        }
        Updater.userMessage?.let { if (!Updater.busy) add(ui.hint(it)) }
        add(ui.row("Zuletzt geprüft", if (last == 0L) "Nie" else
            DateUtils.getRelativeTimeSpanString(last, System.currentTimeMillis(), DateUtils.MINUTE_IN_MILLIS)))
        val buttonLp = ui.lp(top = 16, wrap = true).apply { leftMargin = ui.dp(16) }
        when {
            phase == Updater.Phase.CONFIRMING ->
                add(ui.tonalButton("Bestätigung erneut öffnen") { Updater.reopenConfirmation(this) }, buttonLp)
            phase != Updater.Phase.IDLE ->
                add(ui.disabledButton(if (phase == Updater.Phase.DOWNLOADING) "Wird heruntergeladen …" else "Wird installiert …"), buttonLp)
            Updater.busy ->
                add(ui.disabledButton(if (available) "Wird aktualisiert …" else "Suche läuft …"), buttonLp)
            available -> add(ui.primaryButton("Jetzt aktualisieren") { Updater.updateNow(this); build() }, buttonLp)
            else -> add(ui.tonalButton("Nach Updates suchen") { Updater.checkAsync(this, force = true); build() }, buttonLp)
        }
        add(ui.hint(
            if (BuildConfig.PLAY_STORE) "Lumo spielt kleine Updates still im Hintergrund ein. Neue App-Versionen kommen über Google Play."
            else "Lumo sucht regelmäßig selbst nach Updates und spielt die meisten still im Hintergrund ein."
        ), ui.lp(top = 12))
        add(ui.row("Was ist neu", "Release Notes aller Versionen", trailingIcon = R.drawable.ic_chevron) {
            startActivity(intent(this, PAGE_NOTES))
        }, ui.lp(top = 8))
    }

    /** Release Notes aller Versionen aus CHANGELOG.md, die neueste oben, je Version eine Karte. */
    private fun buildNotes() {
        val releases = ReleaseNotes.read(this)?.let(ReleaseNotes::parse).orEmpty()
        if (releases.isEmpty()) {
            add(ui.hint("Die Release Notes konnten nicht geladen werden."), ui.lp(top = 8))
            return
        }
        add(ui.hint("Installiert: Version ${Updater.shownVersion(this)}"))
        releases.forEachIndexed { i, r ->
            val card = ui.card(highlight = if (i == 0) Ui.ACCENT else null).apply {
                setPadding(ui.dp(18), ui.dp(16), ui.dp(18), ui.dp(14))
                addView(ui.text(r.title, 18f, Ui.TEXT, bold = true))
                if (r.meta.isNotEmpty()) addView(ui.text(r.meta, 12f, Ui.TEXT_DIM), ui.lp(top = 4))
                if (r.intro.isNotEmpty()) addView(ui.text(r.intro, 14f, Ui.TEXT), ui.lp(top = 10))
                r.groups.forEach { g ->
                    if (g.title.isNotEmpty()) addView(ui.text(g.title, 13f, Ui.ACCENT_TEXT, bold = true), ui.lp(top = 14))
                    g.items.forEach { item -> addView(bullet(item), ui.lp(top = 6)) }
                }
            }
            add(card, ui.lp(top = if (i == 0) 8 else 12).apply { leftMargin = ui.dp(12); rightMargin = ui.dp(12) })
        }
    }

    private fun bullet(item: CharSequence) = LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        addView(ui.dot(Ui.ACCENT_TEXT), LinearLayout.LayoutParams(ui.dp(5), ui.dp(5)).apply {
            topMargin = ui.dp(8); rightMargin = ui.dp(12)
        })
        addView(ui.text(item, 14f, Ui.TEXT).apply { setLineSpacing(0f, 1.15f) },
            LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
    }

    /** Balken und Fortschrittstext des laufenden APK-Downloads, aktualisiert über [Updater.onProgress]. */
    private var progressViews: Pair<ProgressBar, TextView?>? = null

    private fun updateProgress() {
        val (bar, text) = progressViews ?: return
        if (Updater.phase != Updater.Phase.DOWNLOADING) return
        with(ui) { bar.setFraction(Updater.downloadFraction) }
        text?.text = Updater.progressText()
    }

    private fun buildInfo() {
        add(ui.category("Credits"))
        add(ui.row("Design-Inspiration", "Apple StandBy", trailingIcon = R.drawable.ic_open) {
            openUrl("https://support.apple.com/de-de/guide/iphone/iph878d77632/ios")
        })
        add(ui.row("Schriften", "Nunito · Google Fonts", trailingIcon = R.drawable.ic_open) {
            openUrl("https://fonts.google.com/")
        })
        add(ui.row("Wetterdaten", "Open-Meteo.com", trailingIcon = R.drawable.ic_open) {
            openUrl("https://open-meteo.com/")
        })
        add(ui.row("Kartendaten", "Natural Earth · gemeinfrei", trailingIcon = R.drawable.ic_open) {
            openUrl("https://www.naturalearthdata.com/")
        })
        add(ui.row("Autor", "DerDawo · GitHub", trailingIcon = R.drawable.ic_open) {
            openUrl("https://github.com/DerDawo/")
        })
        add(ui.category("Diagnose"))
        add(ui.text("Updates", 15f).apply { setPadding(ui.dp(16), ui.dp(8), ui.dp(16), 0) })
        add(ui.text(buildString {
            appendLine("Version:           ${Updater.shownVersion(this@SettingsActivity)}")
            appendLine("App-Build:         ${Updater.installedBuild(this@SettingsActivity)} (${Updater.installedVersion(this@SettingsActivity)})")
            appendLine("Web-App-Build:     ${Updater.shownWebBuild(this@SettingsActivity)}" +
                if (Updater.activeWebDir(this@SettingsActivity) != null) " (heruntergeladen)" else " (eingebaut)")
            appendLine("Neuester Build:    ${Updater.latestBuild(this@SettingsActivity).takeIf { it > 0 } ?: "–"}" +
                Updater.latestVersion(this@SettingsActivity).let { if (it.isEmpty()) "" else " ($it)" })
            appendLine("APK nötig:         ${if (Updater.nativeUpdateAvailable(this@SettingsActivity)) "ja" else "nein"}")
            append("Letzte Meldung:    ${Updater.lastDetail}")
        }, 13f, Ui.TEXT_DIM).apply {
            typeface = Typeface.MONOSPACE
            setPadding(ui.dp(16), ui.dp(4), ui.dp(16), 0)
        })
        if (Updater.activeWebDir(this) != null) {
            add(ui.textButton("Web-Update verwerfen") { Updater.resetWeb(this); build() },
                ui.lp(top = 4, wrap = true).apply { leftMargin = ui.dp(8) })
        }
        add(ui.text("Live-Status der Automatik", 15f).apply { setPadding(ui.dp(16), ui.dp(8), ui.dp(16), 0) })
        liveText = ui.text("", 13f, Ui.TEXT_DIM).apply {
            typeface = Typeface.MONOSPACE
            setPadding(ui.dp(16), ui.dp(4), ui.dp(16), 0)
        }
        add(liveText!!)
        updateLive()
    }

    private fun updateLive() {
        val t = liveText ?: return
        val s = StandbyStatus
        fun yn(b: Boolean) = if (b) "ja" else "nein"
        t.text = buildString {
            appendLine("Überwachung läuft: ${yn(s.serviceRunning)}")
            appendLine("Lädt:              ${yn(s.charging)}")
            appendLine("Kabellos:          ${yn(s.wireless)}")
            appendLine("Querformat:        ${yn(s.landscape)}")
            appendLine("Gesperrt:          ${yn(s.locked)}")
            appendLine("Sensor:            ${s.gravity}")
            append("Letztes Ereignis:  ${s.lastEvent}")
        }
    }

    private fun openUrl(url: String) {
        runCatching { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) }
    }
}
