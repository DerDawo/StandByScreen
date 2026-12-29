package de.derdawo.standbyscreen

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.RippleDrawable
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.text.format.DateUtils
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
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
        /** Fläche jeder Stil-Vorschau in dp, für alle Stile gleich. */
        private const val PREVIEW_W = 64
        private const val PREVIEW_H = 32
        private const val EXTRA_PAGE = "page"
        const val PAGE_STYLE = "style"
        const val PAGE_COLORS = "colors"
        const val PAGE_ROTATION = "rotation"
        const val PAGE_BENTO = "bento"
        const val PAGE_WEATHER = "weather"
        const val PAGE_WORLDMAP = "worldmap"
        const val PAGE_EARTH = "earth"
        const val PAGE_EARTH_FOCUS = "earth_focus"
        const val PAGE_ORBIT = "orbit"
        const val PAGE_ORBIT_FOCUS = "orbit_focus"
        const val PAGE_DIM = "dim"
        const val PAGE_AUTOMATIC = "automatic"
        const val PAGE_UPDATES = "updates"
        const val PAGE_INFO = "info"
        const val PAGE_NOTES = "notes"
        private const val REQ_LOCATION = 23
        private const val REQ_MAP_LOCATION = 44
        private const val REQ_WEATHER_LOCATION = 81
        private const val REQ_EARTH_LOCATION = 85
        private const val REQ_ORBIT_LOCATION = 86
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
    /** Standort-Abfrage, die nach der Rückkehr von der Auswahlseite gestellt wird. */
    private var pendingLocationRequest: Int? = null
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
            setPadding(ui.dp(16), 0, ui.dp(16), ui.dp(32))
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
        // Standort erst fragen, wenn die Auswahlseite geschlossen ist und diese Seite wieder vorn steht.
        pendingLocationRequest?.let {
            pendingLocationRequest = null
            requestPermissions(arrayOf(Manifest.permission.ACCESS_COARSE_LOCATION), it)
        }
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
            Toast.makeText(this, "Ohne Standort kann Bento kein Wetter zeigen.", Toast.LENGTH_SHORT).show()
        }
        if (requestCode == REQ_WEATHER_LOCATION && !hasLocation()) {
            prefs.weatherStyleEnabled = false
            Toast.makeText(this, "Ohne Standort zeigt der Stil „Himmel“ kein Wetter und die Sterne nur ungefähr.", Toast.LENGTH_SHORT).show()
        }
        if (requestCode == REQ_MAP_LOCATION && !hasLocation()) {
            prefs.mapLocationEnabled = false
            Toast.makeText(this, "Ohne Standort markiert die Weltkarte deine Zeitzone.", Toast.LENGTH_SHORT).show()
        }
        if (requestCode == REQ_EARTH_LOCATION && !hasLocation()) {
            prefs.earthLocationEnabled = false
            Toast.makeText(this, "Ohne Standort zeigt die Erde deine Zeitzone.", Toast.LENGTH_SHORT).show()
        }
        if (requestCode == REQ_ORBIT_LOCATION && !hasLocation()) {
            prefs.orbitWeatherEnabled = false
            Toast.makeText(this, "Ohne Standort kann „Orbit“ kein Wetter zeigen.", Toast.LENGTH_SHORT).show()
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
        PAGE_ROTATION -> "Verspielt"
        PAGE_BENTO -> "Bento"
        PAGE_WEATHER -> "Himmel"
        PAGE_WORLDMAP -> "Weltkarte"
        PAGE_EARTH -> "Himmelskörper"
        PAGE_ORBIT -> "Orbit"
        PAGE_EARTH_FOCUS, PAGE_ORBIT_FOCUS -> "Im Fokus"
        PAGE_COLORS -> "Farben"
        PAGE_DIM -> "Abdunkeln"
        PAGE_AUTOMATIC -> "Automatisch starten"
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
            PAGE_ROTATION -> buildRotation()
            PAGE_BENTO -> buildBento()
            PAGE_WEATHER -> buildWeather()
            PAGE_WORLDMAP -> buildWorldmap()
            PAGE_EARTH -> buildEarth()
            PAGE_EARTH_FOCUS -> buildEarthFocus()
            PAGE_ORBIT -> buildOrbit()
            PAGE_ORBIT_FOCUS -> buildOrbitFocus()
            PAGE_COLORS -> buildColors()
            PAGE_DIM -> buildDim()
            PAGE_AUTOMATIC -> buildAutomatic()
            PAGE_UPDATES -> buildUpdates()
            PAGE_NOTES -> buildNotes()
            else -> buildInfo()
        }
    }

    private fun add(v: android.view.View, lp: LinearLayout.LayoutParams = ui.lp()) = content.addView(v, lp)

    /** Themenblock wie im Hauptmenü: Überschrift, darunter eine Karte mit den Zeilen. */
    private fun group(title: String?, fill: LinearLayout.() -> Unit): LinearLayout {
        if (title != null) add(ui.groupTitle(title))
        val card = ui.card().apply(fill)
        add(card, if (title == null) ui.lp(top = 12) else ui.lp())
        return card
    }

    private fun note(text: String) = add(ui.note(text))

    // ---- Uhr ----

    /**
     * Zeile einer Auswahl mit Vorschau (Uhr-Stile, Farbpaletten, Bento-Layouts): Häkchen, Name und
     * rechts eine Vorschau in immer derselben Fläche, damit alle Listen gleich aussehen. Kann nur
     * eins gewählt sein ([single]), steht statt des Häkchens ein Auswahlpunkt davor, der gewählte Name ist hervorgehoben
     * und die übrigen sind ausgegraut (ihre Vorschau blendet der Aufrufer ab). Mit [onEdit] steht ganz rechts ein Stift
     * zum Bearbeiten.
     */
    private fun previewRow(name: String, on: Boolean, preview: View, single: Boolean = false, onEdit: (() -> Unit)? = null, onClick: () -> Unit) = LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        minimumHeight = ui.dp(64)
        setPadding(ui.dp(8), ui.dp(4), ui.dp(if (onEdit == null) 20 else 4), ui.dp(4))
        background = ui.rowRipple()
        isClickable = true
        isFocusable = true
        contentDescription = name + if (on) ", aktiv" else if (single) "" else ", aus"
        if (single) addView(ui.radio(on)) else addView(CheckBox(this@SettingsActivity).apply {
            isChecked = on
            isClickable = false
            isFocusable = false
            buttonTintList = android.content.res.ColorStateList(
                arrayOf(intArrayOf(android.R.attr.state_checked), intArrayOf()),
                intArrayOf(Ui.ACCENT_TEXT, Ui.TEXT_DIM)
            )
        })
        val faded = single && !on
        addView(ui.text(name, 15f, if (single && on) Ui.ACCENT_TEXT else if (faded) Ui.TEXT_DIM else Ui.TEXT, bold = single && on).apply { if (faded) alpha = .7f },
            LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply { leftMargin = ui.dp(8) })
        addView(preview, LinearLayout.LayoutParams(ui.dp(PREVIEW_W), ui.dp(PREVIEW_H)))
        if (onEdit != null) addView(ImageView(this@SettingsActivity).apply {
            setImageResource(R.drawable.ic_edit)
            imageTintList = android.content.res.ColorStateList.valueOf(Ui.TEXT_DIM)
            scaleType = ImageView.ScaleType.CENTER
            contentDescription = "$name bearbeiten"
            background = RippleDrawable(android.content.res.ColorStateList.valueOf(0x22FFFFFF), null, null)
            isClickable = true
            isFocusable = true
            setOnClickListener { onEdit() }
        }, LinearLayout.LayoutParams(ui.dp(48), ui.dp(48)))
        setOnClickListener { onClick() }
    }

    private fun buildStyle() {
        val active = clock.styles
        group("Stile im Standby") { DisplaySettings.FONTS.forEachIndexed { i, name ->
            if (name == null) return@forEachIndexed
            val previewColor = if (active[i]) DisplaySettings.PALETTES[0].colors[3] else Ui.TEXT_DISABLED
            val preview = if (i == 0) NunitoPreview(this@SettingsActivity, fontPreview(0), if (active[i]) null else Ui.TEXT_DISABLED)
            else ImageView(this@SettingsActivity).apply {
                setImageResource(
                    when (i) {
                        DisplaySettings.BENTO_INDEX -> R.drawable.ic_bento_preview
                        DisplaySettings.WORLDMAP_INDEX -> R.drawable.ic_worldmap_preview
                        DisplaySettings.LOADBAR_INDEX -> R.drawable.ic_loadbar_preview
                        DisplaySettings.WEATHER_INDEX -> R.drawable.ic_weather_preview
                        DisplaySettings.EARTH_INDEX -> R.drawable.ic_earth_preview
                        DisplaySettings.ORBIT_INDEX -> R.drawable.ic_orbit_preview
                        else -> R.drawable.ic_analog_preview
                    }
                )
                scaleType = ImageView.ScaleType.FIT_CENTER
                imageTintList = android.content.res.ColorStateList.valueOf(previewColor)
            }
            addView(previewRow(name, active[i], preview) {
                if (active[i] && active.count { it } == 1) {
                    Toast.makeText(this@SettingsActivity, "Mindestens ein Uhr-Stil muss aktiv sein.", Toast.LENGTH_SHORT).show()
                } else {
                    clock.styles = active.toMutableList().also { it[i] = !it[i] }
                    build()
                }
            })
        } }
        note("Zwischen den gewählten Stilen wechselst du im Standby per Wischen nach links oder rechts.")

        // Einstellungen je Stil als Unterseiten, damit alle Zeilen gleich hoch bleiben.
        group("Einstellungen je Stil") {
            addView(ui.navRow(R.drawable.ic_rotate, "Verspielt",
                if (clock.rotation) (if (clock.rotationGradual) "Ziffern pendeln fließend" else "Ziffern drehen sich jede Minute")
                else "Ziffern gerade") { open(PAGE_ROTATION) })
            addView(ui.navRow(R.drawable.ic_bento, "Bento",
                "${clock.bentoLayout.name} · ${clock.bentoLayout.boxes.size} Boxen") { open(PAGE_BENTO) })
            addView(ui.navRow(R.drawable.ic_location, "Weltkarte",
                if (mapLocationOn()) "Mit Standort" else "Zeitzone markiert") { open(PAGE_WORLDMAP) })
            addView(ui.navRow(R.drawable.ic_moon, "Himmel",
                if (weatherStyleOn()) "Mit Standort und Wetter" else "Ohne Standort") { open(PAGE_WEATHER) })
            addView(ui.navRow(R.drawable.ic_globe, "Himmelskörper",
                orbitLabel(DisplaySettings.PLANET_FOCUS, clock.planetFocus) + when {
                    clock.planetFocus != "earth" -> ""
                    earthLocationOn() -> " · mit Standort"
                    else -> " · ohne Standort"
                }) { open(PAGE_EARTH) })
            addView(ui.navRow(R.drawable.ic_orbit, "Orbit",
                orbitLabel(DisplaySettings.ORBIT_VIEWS, clock.orbitView) + if (orbitWeatherOn()) " · mit Wetter" else " · ohne Wetter") { open(PAGE_ORBIT) })
        }
    }

    private fun open(target: String) = startActivity(SettingsActivity.intent(this, target))

    private fun weatherOn() = prefs.weatherEnabled && hasLocation()
    private fun weatherStyleOn() = prefs.weatherStyleEnabled && hasLocation()
    private fun mapLocationOn() = prefs.mapLocationEnabled && hasLocation()
    private fun orbitWeatherOn() = prefs.orbitWeatherEnabled && hasLocation()
    private fun orbitLabel(options: List<Pair<String, String>>, value: String) = options.first { it.first == value }.second
    private fun earthLocationOn() = prefs.earthLocationEnabled && hasLocation()

    private fun photoCountLabel(count: Int) = when {
        PhotoStore.importing -> "Wird übernommen …"
        count == 0 -> "Noch keine Fotos"
        count == 1 -> "1 Foto"
        else -> "$count Fotos"
    }

    private val ROTATION_MODES = listOf(false to "Jede Minute", true to "Fließend")
    private val ON_OFF = listOf(true to "An", false to "Aus")
    private fun onOff(on: Boolean) = if (on) "An" else "Aus"

    /** Bento: Layout, dazu was Fotos, Benachrichtigungen und Wetter brauchen. Die Inhalte wählt man im Standby. */
    private fun buildBento() {
        group("Layout") { DisplaySettings.BENTO_LAYOUTS.forEach { layout ->
            val on = layout.id == clock.bentoLayout.id
            val preview = BentoPreview(this@SettingsActivity, layout,
                if (on) DisplaySettings.PALETTES[0].colors[3] else Ui.TEXT_DISABLED)
            addView(previewRow(layout.name, on, preview, single = true) {
                if (!on) {
                    clock.bentoLayout = layout
                    build()
                }
            })
        } }
        note("Im Standby wischst du auf einer Box nach oben oder unten, um ihren Inhalt zu wechseln: Uhr, Kalender, Fotos, " +
            "Wetter, Musik, Benachrichtigungen oder Akku. Jedes Layout merkt sich seine Boxen.")
        if (clock.bentoCustomized) {
            add(ui.textButton("Boxen von „${clock.bentoLayout.name}“ zurücksetzen") { clock.resetBentoBoxes(); build() }, resetLp())
        }
        buildPhotos()
        buildNotifications()
        group("Wetter") { addView(ui.row("Wetter anzeigen", onOff(weatherOn()), iconRes = R.drawable.ic_cloud, trailingIcon = R.drawable.ic_chevron) {
            ui.choose("Wetter anzeigen", ON_OFF, weatherOn()) { on ->
                prefs.weatherEnabled = on
                pendingLocationRequest = if (on && !hasLocation()) REQ_LOCATION else null
                build()
            }
        }) }
        note("Für das Wetter braucht Lumo deinen ungefähren Standort, die Wetterdaten kommen von Open-Meteo.")
    }

    /** Stil „Himmel“: eigener Schalter für Standort und Wetter, unabhängig von Bento. */
    private fun buildWeather() {
        group("Standort") { addView(ui.row("Standort und Wetter", onOff(weatherStyleOn()), iconRes = R.drawable.ic_cloud, trailingIcon = R.drawable.ic_chevron) {
            ui.choose("Standort und Wetter", ON_OFF, weatherStyleOn()) { on ->
                prefs.weatherStyleEnabled = on
                pendingLocationRequest = if (on && !hasLocation()) REQ_WEATHER_LOCATION else null
                build()
            }
        }) }
        note("Zeigt Sonne, Mond, Sternbilder und Wolken so, wie sie gerade über dir stehen, und unten das Wetter für heute. " +
            "Dafür braucht Lumo deinen ungefähren Standort, die Wetterdaten kommen von Open-Meteo. " +
            "Ist es aus, steht der Himmel nur ungefähr nach deiner Zeitzone und ohne Wetter.")
    }

    /** Weltkarte: eigener Standort als Punkt, als Auswahl An/Aus. */
    private fun buildWorldmap() {
        group("Standort") { addView(ui.row("Standort zeigen", onOff(mapLocationOn()), iconRes = R.drawable.ic_location, trailingIcon = R.drawable.ic_chevron) {
            ui.choose("Standort zeigen", ON_OFF, mapLocationOn()) { on ->
                prefs.mapLocationEnabled = on
                pendingLocationRequest = if (on && !hasLocation()) REQ_MAP_LOCATION else null
                build()
            }
        }) }
        note("Setzt auf der Weltkarte einen Punkt an deinen ungefähren Standort. Der Standort bleibt auf dem Gerät. " +
            "Ist es aus, wird stattdessen der Streifen deiner Zeitzone hervorgehoben.")
    }

    /** Himmelskörper: welcher zu sehen ist. Die Erde zeigt auf Wunsch den eigenen Standort, unabhängig von der Weltkarte, die anderen bewegen sich. */
    private fun buildEarth() {
        fun choice(title: String, icon: Int, options: List<Pair<String, String>>, current: String, description: String? = null, onPick: (String) -> Unit) =
            ui.row(title, orbitLabel(options, current), iconRes = icon, trailingIcon = R.drawable.ic_chevron) {
                ui.choose(title, options, current, description) { onPick(it); build() }
            }
        val earth = clock.planetFocus == "earth"
        val rotating = clock.planetFocus == "rotate"
        group("Ansicht") {
            val focus = orbitLabel(DisplaySettings.PLANET_FOCUS, clock.planetFocus)
            addView(ui.navRow(R.drawable.ic_globe, "Im Fokus",
                if (rotating) "$focus · ${orbitLabel(DisplaySettings.ORBIT_EVERY, clock.planetEvery)}" else focus) { open(PAGE_EARTH_FOCUS) })
            if (rotating) addView(choice("Wechsel", R.drawable.ic_rotate, DisplaySettings.ORBIT_EVERY, clock.planetEvery,
                "Von der Sonne bis Pluto und wieder von vorn.") { clock.planetEvery = it })
            if (!earth) addView(choice("Bewegung", R.drawable.ic_timer, DisplaySettings.PLANET_MOTION, clock.planetMotion,
                "Bewegung braucht mehr Strom. Ohne Bewegung steht das Bild still.") { clock.planetMotion = it })
        }
        note("Im Standby drehst du den Himmelskörper mit dem Finger und zoomst mit zwei Fingern. Nach ein paar Sekunden geht es von selbst zurück. " +
            if (earth) "Zum Wechseln der Uhr wischst du neben der Erde." else "Zum Wechseln der Uhr wischst du am linken oder rechten Rand.")
        if (!earth && !rotating) return
        group("Standort") { addView(ui.row("Standort zeigen", onOff(earthLocationOn()), iconRes = R.drawable.ic_location, trailingIcon = R.drawable.ic_chevron) {
            ui.choose("Standort zeigen", ON_OFF, earthLocationOn()) { on ->
                prefs.earthLocationEnabled = on
                pendingLocationRequest = if (on && !hasLocation()) REQ_EARTH_LOCATION else null
                build()
            }
        }) }
        note("Dreht die Erde zu deinem ungefähren Standort und markiert ihn mit einem Punkt. Der Standort bleibt auf dem Gerät. " +
            "Ist es aus, zeigt die Erde die Seite mit deiner Zeitzone.")
    }

    /** Himmelskörper › Im Fokus: Liste mit Bildern, in der Reihenfolge von der Sonne nach außen. */
    private fun buildEarthFocus() {
        val images = listOf("sun" to R.drawable.body_sun, "mercury" to R.drawable.body_mercury, "venus" to R.drawable.body_venus,
            "earth" to R.drawable.body_earth, "moon" to R.drawable.body_moon, "mars" to R.drawable.body_mars, "jupiter" to R.drawable.body_jupiter,
            "saturn" to R.drawable.body_saturn, "uranus" to R.drawable.body_uranus, "neptune" to R.drawable.body_neptune, "pluto" to R.drawable.body_pluto)
        fun bodyRow(key: String, image: Int) = previewRow(orbitLabel(DisplaySettings.PLANET_FOCUS, key), key == clock.planetFocus,
            ImageView(this).apply {
                setImageResource(image)
                scaleType = ImageView.ScaleType.CENTER_CROP
                background = ui.rounded(0xFF000000.toInt(), 8)
                clipToOutline = true
                if (key != clock.planetFocus) alpha = .45f
            }, single = true) {
            clock.planetFocus = key
            build()
        }
        group(null) { addView(bodyRow("rotate", R.drawable.body_rotate)) }
        note("Zeigt reihum alle Himmelskörper. Wie oft gewechselt wird, stellst du eine Seite zurück ein.")
        group("Fester Himmelskörper") { images.forEach { (key, image) -> addView(bodyRow(key, image)) } }
    }

    /** Orbit: Aussehen des Sonnensystems und eigener Schalter fürs Wetter. */
    private fun buildOrbit() {
        fun choice(title: String, icon: Int, options: List<Pair<String, String>>, current: String, onPick: (String) -> Unit) =
            ui.row(title, orbitLabel(options, current), iconRes = icon, trailingIcon = R.drawable.ic_chevron) {
                ui.choose(title, options, current) { onPick(it); build() }
            }
        group("Kamera") {
            val focus = orbitLabel(DisplaySettings.ORBIT_FOCUS, clock.orbitFocus)
            addView(ui.navRow(R.drawable.ic_location, "Im Fokus",
                if (clock.orbitFocus == "rotate") "$focus · ${orbitLabel(DisplaySettings.ORBIT_EVERY, clock.orbitEvery)}" else focus) { open(PAGE_ORBIT_FOCUS) })
            addView(choice("Blickwinkel", R.drawable.ic_eye, DisplaySettings.ORBIT_VIEWS, clock.orbitView) { clock.orbitView = it })
        }
        group("Aussehen") {
            addView(choice("Schweif", R.drawable.ic_orbit, DisplaySettings.ORBIT_TAILS, clock.orbitTail) { clock.orbitTail = it })
            if (clock.orbitTail != "none") addView(choice("Schweiffarbe", R.drawable.ic_palette, DisplaySettings.ORBIT_COLORS, clock.orbitColors) { clock.orbitColors = it })
            addView(choice("Flug durchs All", R.drawable.ic_timer, DisplaySettings.ORBIT_SPEEDS, clock.orbitSpeed) { clock.orbitSpeed = it })
            addView(ui.row("Planetennamen", onOff(clock.orbitNames), iconRes = R.drawable.ic_text, trailingIcon = R.drawable.ic_chevron) {
                ui.choose("Planetennamen", ON_OFF, clock.orbitNames) { clock.orbitNames = it; build() }
            })
        }
        note("Im Standby drehst du das Sonnensystem in der Mitte mit dem Finger und zoomst mit zwei Fingern. " +
            "Tippst du einen Planeten an, fliegst du hin. Nach einer Weile geht es zurück zu dem, was du unter „Im Fokus“ gewählt hast. Zum Wechseln der Uhr wischst du am linken oder rechten Rand.")
        group("Wetter") { addView(ui.row("Wetter anzeigen", onOff(orbitWeatherOn()), iconRes = R.drawable.ic_cloud, trailingIcon = R.drawable.ic_chevron) {
            ui.choose("Wetter anzeigen", ON_OFF, orbitWeatherOn()) { on ->
                prefs.orbitWeatherEnabled = on
                pendingLocationRequest = if (on && !hasLocation()) REQ_ORBIT_LOCATION else null
                build()
            }
        }) }
        note("Zeigt oben links Temperatur und Wetter. Dafür braucht Lumo deinen ungefähren Standort, " +
            "die Wetterdaten kommen von Open-Meteo.")
        add(ui.textButton("Aussehen auf Standard zurücksetzen") { clock.resetOrbit(); build() }, resetLp())
    }

    /** Orbit › Im Fokus: Ziel der Kamera. „Wechsel“ ist nur bei „Rotierend“ zu sehen. */
    private fun buildOrbitFocus() {
        /** Zeilen mit Auswahlpunkt; Listen mit derselben [radios]-Sammlung schließen sich gegenseitig aus. */
        fun LinearLayout.choices(options: List<Pair<String, String>>, current: String, radios: MutableMap<String, android.widget.RadioButton>, onPick: (String) -> Unit) =
            options.forEach { (key, label) ->
                val radio = ui.radio(key == current)
                radios[key] = radio
                addView(ui.choiceRow(label, radio) {
                    radios.forEach { (k, r) -> r.isChecked = k == key }
                    onPick(key)
                })
            }
        val every = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            visibility = if (clock.orbitFocus == "rotate") View.VISIBLE else View.GONE
            addView(ui.groupTitle("Wechsel"))
            addView(ui.card().apply {
                choices(DisplaySettings.ORBIT_EVERY, clock.orbitEvery, mutableMapOf()) { clock.orbitEvery = it }
            }, ui.lp())
            addView(ui.note("Los geht es beim ganzen Sonnensystem, dann von Merkur bis Pluto und wieder von vorn."))
        }
        val focusRadios = mutableMapOf<String, android.widget.RadioButton>()
        val pickFocus = { key: String ->
            clock.orbitFocus = key
            android.transition.TransitionManager.beginDelayedTransition(content)
            every.visibility = if (key == "rotate") View.VISIBLE else View.GONE
        }
        val (modes, planets) = DisplaySettings.ORBIT_FOCUS.partition { it.first == "system" || it.first == "rotate" }
        group(null) { choices(modes, clock.orbitFocus, focusRadios, pickFocus) }
        add(every)
        group("Fester Planet") { choices(planets, clock.orbitFocus, focusRadios, pickFocus) }
    }

    /** Fotos für die Diashow in Bento (#49), über den System-Fotopicker. */
    private fun buildPhotos() {
        val count = PhotoStore.count(this)
        group("Fotos") {
        addView(ui.row(
            "Fotos hinzufügen",
            photoCountLabel(count),
            enabled = !PhotoStore.importing,
            trailingIcon = R.drawable.ic_open,
            iconRes = R.drawable.ic_add_photo
        ) {
            runCatching {
                @Suppress("DEPRECATION")
                startActivityForResult(PhotoStore.pickIntent(), REQ_PHOTOS)
            }.onFailure {
                Toast.makeText(this@SettingsActivity, "Keine Fotoauswahl gefunden.", Toast.LENGTH_SHORT).show()
            }
        })
        if (count > 0 && !PhotoStore.importing) {
            addView(ui.row("Alle Fotos entfernen", "Löscht nur die Kopien in Lumo, nicht die Galerie", iconRes = R.drawable.ic_trash) {
                android.app.AlertDialog.Builder(this@SettingsActivity)
                    .setTitle("Alle Fotos entfernen?")
                    .setMessage("Die Diashow ist danach leer. Deine Galerie bleibt unverändert.")
                    .setNegativeButton("Abbrechen", null)
                    .setPositiveButton("Entfernen") { _, _ -> PhotoStore.clear(this@SettingsActivity); build() }
                    .show()
            })
        }
        }
        note("Eine Foto-Box zeigt deine Fotos als Diashow. " +
            "Lumo sieht nur die Fotos, die du hier auswählst, und speichert sie verkleinert.")
    }

    /** Benachrichtigungen in Bento (#49) mit Datenschutz-Stufe. */
    private fun buildNotifications() {
        val mode = prefs.notificationMode
        group("Benachrichtigungen") {
        addView(ui.row("Anzeigen", NOTIFICATION_MODES.first { it.first == mode }.second, iconRes = R.drawable.ic_bell,
            trailingIcon = R.drawable.ic_chevron) {
            ui.choose("Benachrichtigungen", NOTIFICATION_MODES, mode) {
                prefs.notificationMode = it
                build()
            }
        })
        if (mode != NotificationListener.MODE_OFF) {
            if (NotificationListener.hasAccess(this@SettingsActivity)) {
                addView(ui.row("Benachrichtigungszugriff", "Erlaubt", summaryColor = Ui.OK, trailingIcon = R.drawable.ic_open,
                    iconRes = R.drawable.ic_shield) {
                    NotificationListener.openAccessSettings(this@SettingsActivity)
                })
            } else {
                addView(ui.row("Benachrichtigungszugriff", "Fehlt · Tippen zum Erlauben", summaryColor = Ui.WARN, trailingIcon = R.drawable.ic_open,
                    iconRes = R.drawable.ic_warning, iconColor = Ui.WARN) {
                    NotificationListener.openAccessSettings(this@SettingsActivity)
                })
            }
        }
        }
        note("Stumme und laufende Benachrichtigungen wie Musik oder Downloads erscheinen nicht. " +
            "Blendet dein Sperrbildschirm Inhalte aus, zeigt Lumo im gesperrten Zustand nie den Text.")
    }

    private val NOTIFICATION_MODES = listOf(
        NotificationListener.MODE_SENDER to "Absender, ohne Text",
        NotificationListener.MODE_FULL to "Absender und Text",
        NotificationListener.MODE_COUNT to "Nur Anzahl je App",
        NotificationListener.MODE_OFF to "Aus",
    )

    private fun hasLocation() =
        checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED

    /** Die Schriften der Uhren liegen in den Web-Assets (src/). */
    private fun fontPreview(i: Int): Typeface? = runCatching {
        val path = "web/src/" + (DisplaySettings.FONT_FILES[i] ?: return null)
        if (i == 0) Typeface.Builder(assets, path).setFontVariationSettings("'wght' 800").build()
        else Typeface.createFromAsset(assets, path)
    }.getOrNull()

    private fun buildColors() {
        val on = clock.colorChange
        group("Wechsel") {
            addView(ui.switchRow("Farbwechsel", "Wechselt die Farbpalette automatisch", on, iconRes = R.drawable.ic_palette) {
                clock.colorChange = it
                build()
            })
            addView(ui.row("Intervall", DisplaySettings.label(DisplaySettings.CHANGE_INTERVALS, clock.colorInterval), enabled = on,
                iconRes = R.drawable.ic_timer, trailingIcon = R.drawable.ic_chevron) {
                ui.choose("Farbwechsel alle", DisplaySettings.CHANGE_INTERVALS, clock.colorInterval) {
                    clock.colorInterval = it
                    build()
                }
            })
        }

        fun strip(colors: IntArray, on: Boolean) = PaletteStrip(this).apply {
            this.colors = colors
            alpha = if (on) 1f else 0.35f
        }
        val own = clock.customPalettes
        group("Eigene Paletten") {
            own.forEach { p ->
                addView(previewRow(p.name, p.active, strip(p.colors, p.active),
                    onEdit = { startActivity(PaletteActivity.intent(this@SettingsActivity, p.id)) }) {
                    clock.setCustomPaletteActive(p.id, !p.active)
                    build()
                })
            }
            val full = own.size >= DisplaySettings.MAX_CUSTOM_PALETTES
            addView(ui.row("Neue Palette",
                if (full) "Höchstens ${DisplaySettings.MAX_CUSTOM_PALETTES} eigene Paletten" else "Mit Farbkreis und Harmonien zusammenstellen",
                enabled = !full, iconRes = R.drawable.ic_palette, trailingIcon = R.drawable.ic_chevron) {
                startActivity(PaletteActivity.intent(this@SettingsActivity))
            })
        }

        val active = clock.palettes
        group("Mitgelieferte Paletten") { DisplaySettings.PALETTES.forEachIndexed { i, palette ->
            addView(previewRow(palette.name, active[i], strip(palette.colors, active[i])) {
                clock.palettes = active.toMutableList().also { it[i] = !it[i] }
                build()
            })
        } }
        note("Aktive Paletten wechseln sich ab. Antippen zum An- und Abwählen. Ist keine aktiv, bleibt die Uhr weiß.")
        add(ui.textButton("Auf Standard zurücksetzen") { clock.resetColors(); build() }, resetLp())
    }

    private fun buildRotation() {
        val on = clock.rotation
        group("Ziffern verdrehen") {
            addView(ui.row("Verdrehen", onOff(on), iconRes = R.drawable.ic_rotate, trailingIcon = R.drawable.ic_chevron) {
                ui.choose("Ziffern verdrehen", ON_OFF, on) {
                    clock.rotation = it
                    build()
                }
            })
            addView(ui.row("Rotationsmodus", ROTATION_MODES.first { it.first == clock.rotationGradual }.second, enabled = on,
                iconRes = R.drawable.ic_style, trailingIcon = R.drawable.ic_chevron) {
                ui.choose("Rotationsmodus", ROTATION_MODES, clock.rotationGradual,
                    "Jede Minute: Mit jedem Minutenwechsel kippen die Ziffern in eine neue Lage. " +
                        "Fließend: Sie pendeln ständig sanft hin und her.") {
                    clock.rotationGradual = it
                    build()
                }
            })
        }
        note("Dreht die Ziffern der verspielten Uhr leicht und spielerisch schräg, jede Minute neu oder " +
            "fließend hin und her. Antippen der Uhr verdreht sie sofort neu. Ist es aus, stehen die Ziffern gerade. " +
            "Widgets drehen sich immer nur zum Minutenwechsel.")
    }

    private fun buildDim() {
        val on = clock.dim
        group("Bildschirm") {
            addView(ui.switchRow("Bildschirm abdunkeln", "Nach einer Weile ohne Berührung", on, iconRes = R.drawable.ic_moon) {
                clock.dim = it
                build()
            })
            addView(ui.row("Abdunkeln nach", DisplaySettings.label(DisplaySettings.DIM_TIMEOUTS, clock.dimTimeout), enabled = on,
                iconRes = R.drawable.ic_timer, trailingIcon = R.drawable.ic_chevron) {
                ui.choose("Abdunkeln nach", DisplaySettings.DIM_TIMEOUTS, clock.dimTimeout) {
                    clock.dimTimeout = it
                    build()
                }
            })
        }
        note("Antippen hellt die Uhr wieder auf.")
        add(ui.textButton("Auf Standard zurücksetzen") { clock.resetDim(); build() }, resetLp())
    }

    private fun resetLp() = ui.lp(top = 12, wrap = true)

    // ---- App ----

    private fun buildAutomatic() {
        val auto = prefs.autoStandbyEnabled
        add(ui.note("Stell dein Handy quer in einen Ladeständer und sperre es. Nach ein, zwei Sekunden erscheint der " +
            "Standby. Nimmst du das Handy ab oder drehst es hochkant, schließt er sich wieder."), ui.lp(top = 4))
        group(null) {
            addView(ui.switchRow("Standby automatisch starten", "Wenn das Handy lädt, gesperrt ist und " +
                (if (prefs.allowFlat) "quer steht oder flach liegt" else "quer steht"), auto,
                iconRes = R.drawable.ic_bolt) { on ->
                prefs.autoStandbyEnabled = on
                if (on) StandbyMonitorService.start(this@SettingsActivity) else StandbyMonitorService.stop(this@SettingsActivity)
                build()
            })
        }
        group("Welche Uhr") {
            val styles = clock.styles
            val options = listOf(Prefs.NO_FAVORITE to "Zuletzt gezeigte") +
                DisplaySettings.FONTS.mapIndexedNotNull { i, name -> if (name != null && styles[i]) i to name else null }
            val favorite = clock.favoriteOrNone(prefs.favoriteStyle)
            addView(ui.row("Favoritenuhr", options.first { it.first == favorite }.second, enabled = auto,
                iconRes = R.drawable.ic_style, trailingIcon = R.drawable.ic_chevron) {
                ui.choose("Favoritenuhr", options, favorite,
                    "Mit dieser Uhr beginnt jeder automatische Start. Wischen kannst du danach trotzdem. " +
                        "Zur Wahl stehen die Stile, die unter „Uhr-Stile“ eingeschaltet sind.") {
                    prefs.favoriteStyle = it
                    build()
                }
            })
        }
        group("Wann starten") {
            addView(ui.row("Beim Laden", label(CHARGING_OPTIONS, prefs.allowWiredCharging), enabled = auto,
                iconRes = R.drawable.ic_plug, trailingIcon = R.drawable.ic_chevron) {
                ui.choose("Beim Laden", CHARGING_OPTIONS, prefs.allowWiredCharging) {
                    prefs.allowWiredCharging = it
                    build()
                }
            })
            addView(ui.row("Lage", label(POSITION_OPTIONS, prefs.allowFlat), enabled = auto,
                iconRes = R.drawable.ic_phone, trailingIcon = R.drawable.ic_chevron) {
                ui.choose("Lage", POSITION_OPTIONS, prefs.allowFlat,
                    "Flach heißt: mit dem Display nach oben, zum Beispiel auf einem Ladepad. " +
                        "Liegt das Handy mit dem Display nach unten, startet der Standby nicht.") {
                    prefs.allowFlat = it
                    build()
                }
            })
            addView(ui.row("Zeitplan", if (prefs.timeWindowEnabled) windowLabel() else "Immer", enabled = auto,
                iconRes = R.drawable.ic_moon, trailingIcon = R.drawable.ic_chevron) {
                ui.choose("Zeitplan", SCHEDULE_OPTIONS, prefs.timeWindowEnabled,
                    "Außerhalb des Zeitplans startet der Standby nicht von selbst. " +
                        "Ist er schon offen, bleibt er offen, bis du das Handy abnimmst.") {
                    prefs.timeWindowEnabled = it
                    build()
                }
            })
            if (prefs.timeWindowEnabled) {
                addView(ui.row("Von", hourLabel(prefs.windowStart) + " Uhr", enabled = auto,
                    iconRes = R.drawable.ic_timer, trailingIcon = R.drawable.ic_chevron) {
                    ui.choose("Von", HOUR_OPTIONS, prefs.windowStart) { prefs.windowStart = it; build() }
                })
                addView(ui.row("Bis", hourLabel(prefs.windowEnd) + " Uhr", enabled = auto,
                    iconRes = R.drawable.ic_timer, trailingIcon = R.drawable.ic_chevron) {
                    ui.choose("Bis", HOUR_OPTIONS, prefs.windowEnd) { prefs.windowEnd = it; build() }
                })
            }
        }
        note("Gut zu wissen: Entsperren allein schließt den Standby nicht. Hast du ihn selbst geschlossen, " +
            "erscheint er erst wieder, wenn du das Handy einmal abnimmst oder hochkant drehst.")
        group("Damit es zuverlässig klappt") {
            Permissions.all(this@SettingsActivity).forEach { p ->
                if (p.granted) addView(ui.row(p.title, "Erledigt · ${p.desc}", trailingIcon = R.drawable.ic_open,
                    iconRes = R.drawable.ic_check_circle, iconColor = Ui.OK) { p.open() })
                else addView(ui.row(p.title, "Fehlt · ${p.desc} Tippen zum Erlauben.", summaryColor = Ui.WARN,
                    trailingIcon = R.drawable.ic_open, iconRes = R.drawable.ic_warning, iconColor = Ui.WARN) {
                    p.request()
                })
            }
            addView(ui.row("App-Info im System", "Alle Berechtigungen, Akku und Benachrichtigungen von Lumo",
                trailingIcon = R.drawable.ic_open, iconRes = R.drawable.ic_info) {
                Permissions.openAppDetails(this@SettingsActivity)
            })
        }
        note("Tippe auf eine Zeile, um die passende Seite in den Handy-Einstellungen zu öffnen.")
        if (Permissions.isSamsung()) {
            group("Samsung") {
                addView(ui.row(
                    "Nie in Standby versetzte Apps",
                    "Lumo dort hinzufügen, sonst kann One UI die Überwachung nach einiger Zeit stoppen. " +
                        "Zu finden unter Einstellungen › Akku › Hintergrundnutzungslimits.",
                    trailingIcon = R.drawable.ic_open,
                    iconRes = R.drawable.ic_phone
                ) {
                    if (!Permissions.openSamsungNeverSleeping(this@SettingsActivity))
                        Toast.makeText(this@SettingsActivity,
                            "Weiter unter Akku › Hintergrundnutzungslimits › Nie in Standby versetzte Apps",
                            Toast.LENGTH_LONG).show()
                })
            }
        }
    }

    private val CHARGING_OPTIONS = listOf(true to "Kabellos und per Kabel", false to "Nur kabellos")
    private val POSITION_OPTIONS = listOf(false to "Nur quer stehend", true to "Quer stehend oder flach liegend")
    private val SCHEDULE_OPTIONS = listOf(false to "Immer", true to "Nur zu bestimmten Zeiten")
    private val HOUR_OPTIONS = (0..23).map { it to hourLabel(it) + " Uhr" }

    private fun windowLabel() = "${hourLabel(prefs.windowStart)} bis ${hourLabel(prefs.windowEnd)} Uhr"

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
        val statusIcon = when {
            phase == Updater.Phase.CONFIRMING -> R.drawable.ic_warning
            phase != Updater.Phase.IDLE || Updater.busy || available || last == 0L -> R.drawable.ic_download
            else -> R.drawable.ic_check_circle
        }
        group("Status") {
            val statusRow = ui.row(title, summary, summaryColor = color, iconRes = statusIcon, iconColor = color)
            addView(statusRow)
            if (phase == Updater.Phase.DOWNLOADING || phase == Updater.Phase.INSTALLING) {
                val bar = ui.progressBar(if (phase == Updater.Phase.DOWNLOADING) Updater.downloadFraction else null)
                addView(bar, ui.lp().apply { leftMargin = ui.dp(16); rightMargin = ui.dp(16); bottomMargin = ui.dp(12) })
                // Laufender Download: nur Balken und Text auffrischen, nicht die ganze Seite
                progressViews = bar to ui.summaryOf(statusRow)
            }
            addView(ui.row("Zuletzt geprüft", if (last == 0L) "Nie" else
                DateUtils.getRelativeTimeSpanString(last, System.currentTimeMillis(), DateUtils.MINUTE_IN_MILLIS),
                iconRes = R.drawable.ic_history))
        }
        Updater.userMessage?.let { if (!Updater.busy) note(it) }
        val buttonLp = ui.lp(top = 16, wrap = true)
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
        add(ui.note(
            if (BuildConfig.PLAY_STORE) "Lumo spielt kleine Updates still im Hintergrund ein. Neue App-Versionen kommen über Google Play."
            else "Lumo sucht regelmäßig selbst nach Updates und spielt die meisten still im Hintergrund ein."
        ), ui.lp(top = 8))
        group("Versionen") {
            addView(ui.navRow(R.drawable.ic_news, "Was ist neu", "Release Notes aller Versionen") {
                startActivity(intent(this@SettingsActivity, PAGE_NOTES))
            })
        }
    }

    /** Release Notes aller Versionen aus CHANGELOG.md, die neueste oben, je Version eine Karte. */
    private fun buildNotes() {
        val releases = ReleaseNotes.read(this)?.let(ReleaseNotes::parse).orEmpty()
        if (releases.isEmpty()) {
            add(ui.note("Die Release Notes konnten nicht geladen werden."), ui.lp(top = 8))
            return
        }
        add(ui.note("Installiert: Version ${Updater.shownVersion(this)}"), ui.lp(top = 4))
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
            add(card, ui.lp(top = if (i == 0) 8 else 12))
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
        group("Credits") {
            fun link(icon: Int, title: String, summary: String, url: String) =
                addView(ui.row(title, summary, trailingIcon = R.drawable.ic_open, iconRes = icon) { openUrl(url) })
            link(R.drawable.ic_lightbulb, "Design-Inspiration", "Apple StandBy",
                "https://support.apple.com/de-de/guide/iphone/iph878d77632/ios")
            link(R.drawable.ic_text, "Schriften", "Nunito · Google Fonts", "https://fonts.google.com/")
            link(R.drawable.ic_cloud, "Wetterdaten", "Open-Meteo.com", "https://open-meteo.com/")
            link(R.drawable.ic_globe, "Kartendaten", "Natural Earth · gemeinfrei", "https://www.naturalearthdata.com/")
            link(R.drawable.ic_moon, "Sternkarte und Mondfoto", "d3-celestial © Olaf Frohn (BSD) · NASA", "https://github.com/ofrohn/d3-celestial")
            link(R.drawable.ic_orbit, "Planetenbilder", "Solar System Scope (CC BY 4.0, angepasst) · NASA · USGS", "https://www.solarsystemscope.com/textures/")
            link(R.drawable.ic_person, "Autor", "DerDawo · GitHub", "https://github.com/DerDawo/")
        }
        val diag = group("Diagnose") {}
        fun diagTitle(icon: Int, title: String) = diag.addView(LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(ui.dp(16), ui.dp(14), ui.dp(16), 0)
            addView(ImageView(this@SettingsActivity).apply {
                setImageResource(icon)
                imageTintList = android.content.res.ColorStateList.valueOf(Ui.TEXT_DIM)
            }, LinearLayout.LayoutParams(ui.dp(22), ui.dp(22)).apply { rightMargin = ui.dp(16) })
            addView(ui.text(title, 15f))
        })
        diagTitle(R.drawable.ic_download, "Updates")
        diag.addView(ui.text(buildString {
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
            setPadding(ui.dp(16), ui.dp(8), ui.dp(16), ui.dp(4))
        })
        if (Updater.activeWebDir(this) != null) {
            diag.addView(ui.textButton("Web-Update verwerfen") { Updater.resetWeb(this); build() },
                ui.lp(wrap = true).apply { leftMargin = ui.dp(4) })
        }
        diagTitle(R.drawable.ic_bolt, "Live-Status: automatisch starten")
        liveText = ui.text("", 13f, Ui.TEXT_DIM).apply {
            typeface = Typeface.MONOSPACE
            setPadding(ui.dp(16), ui.dp(8), ui.dp(16), ui.dp(16))
        }
        diag.addView(liveText!!)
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
            appendLine("Flach liegend:     ${yn(s.flat)}")
            appendLine("Im Zeitplan:       ${yn(s.inWindow)}")
            appendLine("Gesperrt:          ${yn(s.locked)}")
            appendLine("Sensor:            ${s.gravity}")
            append("Letztes Ereignis:  ${s.lastEvent}")
        }
    }

    private fun openUrl(url: String) {
        runCatching { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) }
    }
}
