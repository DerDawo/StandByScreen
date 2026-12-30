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
        const val PAGE_ORBIT_INFO = "orbit_info"
        const val PAGE_SWARM = "swarm"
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
            Toast.makeText(this, getString(R.string.no_location_bento), Toast.LENGTH_SHORT).show()
        }
        if (requestCode == REQ_WEATHER_LOCATION && !hasLocation()) {
            prefs.weatherStyleEnabled = false
            Toast.makeText(this, getString(R.string.no_location_sky), Toast.LENGTH_SHORT).show()
        }
        if (requestCode == REQ_MAP_LOCATION && !hasLocation()) {
            prefs.mapLocationEnabled = false
            Toast.makeText(this, getString(R.string.no_location_worldmap), Toast.LENGTH_SHORT).show()
        }
        if (requestCode == REQ_EARTH_LOCATION && !hasLocation()) {
            prefs.earthLocationEnabled = false
            Toast.makeText(this, getString(R.string.no_location_earth), Toast.LENGTH_SHORT).show()
        }
        if (requestCode == REQ_ORBIT_LOCATION && !hasLocation()) {
            prefs.orbitWeatherEnabled = false
            Toast.makeText(this, getString(R.string.no_location_orbit), Toast.LENGTH_SHORT).show()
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
                added == uris.size -> resources.getQuantityString(R.plurals.photos_added, added, added)
                added == 0 -> getString(R.string.photos_failed)
                else -> getString(R.string.photos_added_some, added, uris.size)
            }
            Toast.makeText(this, text, Toast.LENGTH_SHORT).show()
            build()
        }
        build()
    }

    private fun title() = when (page) {
        PAGE_STYLE -> getString(R.string.clock_styles)
        PAGE_ROTATION -> getString(R.string.style_playful)
        PAGE_BENTO -> getString(R.string.style_bento)
        PAGE_WEATHER -> getString(R.string.style_sky)
        PAGE_WORLDMAP -> getString(R.string.style_worldmap)
        PAGE_EARTH -> getString(R.string.style_bodies)
        PAGE_ORBIT -> getString(R.string.style_orbit)
        PAGE_SWARM -> getString(R.string.style_swarm)
        PAGE_EARTH_FOCUS, PAGE_ORBIT_FOCUS -> getString(R.string.in_focus)
        PAGE_ORBIT_INFO -> getString(R.string.planet_info)
        PAGE_COLORS -> getString(R.string.colors)
        PAGE_DIM -> getString(R.string.dim)
        PAGE_AUTOMATIC -> getString(R.string.start_automatically)
        PAGE_UPDATES -> getString(R.string.updates)
        PAGE_NOTES -> getString(R.string.whats_new)
        else -> getString(R.string.info)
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
            PAGE_SWARM -> buildSwarm()
            PAGE_ORBIT_FOCUS -> buildOrbitFocus()
            PAGE_ORBIT_INFO -> buildOrbitInfo()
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
        setPaddingRelative(ui.dp(8), ui.dp(4), ui.dp(if (onEdit == null) 20 else 4), ui.dp(4))
        background = ui.rowRipple()
        isClickable = true
        isFocusable = true
        contentDescription = if (on) getString(R.string.a11y_active, name) else if (single) name else getString(R.string.a11y_inactive, name)
        if (single) addView(ui.radio(on)) else addView(ui.checkBox(on))
        val faded = single && !on
        addView(ui.text(name, 15f, if (single && on) Ui.ACCENT_TEXT else if (faded) Ui.TEXT_DIM else Ui.TEXT, bold = single && on).apply { if (faded) alpha = .7f },
            LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply { marginStart = ui.dp(8) })
        addView(preview, LinearLayout.LayoutParams(ui.dp(PREVIEW_W), ui.dp(PREVIEW_H)))
        if (onEdit != null) addView(ImageView(this@SettingsActivity).apply {
            setImageResource(R.drawable.ic_edit)
            imageTintList = android.content.res.ColorStateList.valueOf(Ui.TEXT_DIM)
            scaleType = ImageView.ScaleType.CENTER
            contentDescription = getString(R.string.a11y_edit, name)
            background = RippleDrawable(android.content.res.ColorStateList.valueOf(0x22FFFFFF), null, null)
            isClickable = true
            isFocusable = true
            setOnClickListener { onEdit() }
        }, LinearLayout.LayoutParams(ui.dp(48), ui.dp(48)))
        setOnClickListener { onClick() }
    }

    private fun buildStyle() {
        val active = clock.styles
        group(getString(R.string.styles_in_standby)) { DisplaySettings.FONTS.forEachIndexed { i, name ->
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
                        DisplaySettings.SWARM_INDEX -> R.drawable.ic_swarm_preview
                        else -> R.drawable.ic_analog_preview
                    }
                )
                scaleType = ImageView.ScaleType.FIT_CENTER
                imageTintList = android.content.res.ColorStateList.valueOf(previewColor)
            }
            addView(previewRow(getString(name), active[i], preview) {
                if (active[i] && active.count { it } == 1) {
                    Toast.makeText(this@SettingsActivity, getString(R.string.one_style_needed), Toast.LENGTH_SHORT).show()
                } else {
                    clock.styles = active.toMutableList().also { it[i] = !it[i] }
                    build()
                }
            })
        } }
        note(getString(R.string.styles_note))

        // Einstellungen je Stil als Unterseiten, damit alle Zeilen gleich hoch bleiben.
        group(getString(R.string.style_settings)) {
            addView(ui.navRow(R.drawable.ic_rotate, getString(R.string.style_playful),
                if (clock.rotation) (if (clock.rotationGradual) getString(R.string.digits_swing) else getString(R.string.digits_minute))
                else getString(R.string.digits_straight)) { open(PAGE_ROTATION) })
            addView(ui.navRow(R.drawable.ic_bento, getString(R.string.style_bento),
                getString(clock.bentoLayout.name) + " · " + clock.bentoLayout.boxes.size.let { resources.getQuantityString(R.plurals.boxes, it, it) }) { open(PAGE_BENTO) })
            addView(ui.navRow(R.drawable.ic_location, getString(R.string.style_worldmap),
                if (mapLocationOn()) getString(R.string.with_location) else getString(R.string.timezone_marked)) { open(PAGE_WORLDMAP) })
            addView(ui.navRow(R.drawable.ic_moon, getString(R.string.style_sky),
                if (weatherStyleOn()) getString(R.string.with_location_weather) else getString(R.string.without_location)) { open(PAGE_WEATHER) })
            addView(ui.navRow(R.drawable.ic_globe, getString(R.string.style_bodies),
                orbitLabel(DisplaySettings.PLANET_FOCUS, clock.planetFocus) + when {
                    clock.planetFocus != "earth" -> ""
                    earthLocationOn() -> " · " + getString(R.string.with_location)
                    else -> " · " + getString(R.string.without_location)
                }) { open(PAGE_EARTH) })
            addView(ui.navRow(R.drawable.ic_orbit, getString(R.string.style_orbit),
                orbitLabel(DisplaySettings.ORBIT_VIEWS, clock.orbitView) + " · " + getString(if (orbitWeatherOn()) R.string.with_weather else R.string.without_weather)) { open(PAGE_ORBIT) })
            addView(ui.navRow(R.drawable.ic_swarm, getString(R.string.style_swarm),
                orbitLabel(DisplaySettings.SWARM_KINDS, clock.swarmKind) + " · " + orbitLabel(DisplaySettings.swarmLights(clock.swarmKind), clock.swarmLight)) { open(PAGE_SWARM) })
        }
    }

    private fun open(target: String) = startActivity(SettingsActivity.intent(this, target))

    private fun weatherOn() = prefs.weatherEnabled && hasLocation()
    private fun weatherStyleOn() = prefs.weatherStyleEnabled && hasLocation()
    private fun mapLocationOn() = prefs.mapLocationEnabled && hasLocation()
    private fun orbitWeatherOn() = prefs.orbitWeatherEnabled && hasLocation()
    private fun orbitLabel(options: List<Pair<String, Int>>, value: String) = getString(options.first { it.first == value }.second)
    private fun texts(options: List<Pair<String, Int>>) = options.map { (key, text) -> key to getString(text) }
    private fun earthLocationOn() = prefs.earthLocationEnabled && hasLocation()

    private fun photoCountLabel(count: Int) = when {
        PhotoStore.importing -> getString(R.string.photos_importing)
        count == 0 -> getString(R.string.photos_none)
        else -> resources.getQuantityString(R.plurals.photos, count, count)
    }

    private val ROTATION_MODES get() = listOf(false to getString(R.string.every_minute), true to getString(R.string.smooth))
    private val ON_OFF get() = listOf(true to getString(R.string.on), false to getString(R.string.off))
    private fun onOff(on: Boolean) = if (on) getString(R.string.on) else getString(R.string.off)

    /** Bento: Layout, dazu was Fotos, Benachrichtigungen und Wetter brauchen. Die Inhalte wählt man im Standby. */
    private fun buildBento() {
        group(getString(R.string.layout)) { DisplaySettings.BENTO_LAYOUTS.forEach { layout ->
            val on = layout.id == clock.bentoLayout.id
            val preview = BentoPreview(this@SettingsActivity, layout,
                if (on) DisplaySettings.PALETTES[0].colors[3] else Ui.TEXT_DISABLED)
            addView(previewRow(getString(layout.name), on, preview, single = true) {
                if (!on) {
                    clock.bentoLayout = layout
                    build()
                }
            })
        } }
        note(getString(R.string.bento_note))
        if (clock.bentoCustomized) {
            add(ui.textButton(getString(R.string.bento_reset, getString(clock.bentoLayout.name))) { clock.resetBentoBoxes(); build() }, resetLp())
        }
        buildPhotos()
        buildNotifications()
        group(getString(R.string.weather)) { addView(ui.row(getString(R.string.show_weather), onOff(weatherOn()), iconRes = R.drawable.ic_cloud, trailingIcon = R.drawable.ic_chevron) {
            ui.choose(getString(R.string.show_weather), ON_OFF, weatherOn()) { on ->
                prefs.weatherEnabled = on
                pendingLocationRequest = if (on && !hasLocation()) REQ_LOCATION else null
                build()
            }
        }) }
        note(getString(R.string.weather_note))
    }

    /** Stil „Himmel“: eigener Schalter für Standort und Wetter, unabhängig von Bento. */
    private fun buildWeather() {
        group(getString(R.string.location)) { addView(ui.row(getString(R.string.location_weather), onOff(weatherStyleOn()), iconRes = R.drawable.ic_cloud, trailingIcon = R.drawable.ic_chevron) {
            ui.choose(getString(R.string.location_weather), ON_OFF, weatherStyleOn()) { on ->
                prefs.weatherStyleEnabled = on
                pendingLocationRequest = if (on && !hasLocation()) REQ_WEATHER_LOCATION else null
                build()
            }
        }) }
        note(getString(R.string.sky_note))
    }

    /** Weltkarte: eigener Standort als Punkt, als Auswahl An/Aus. */
    private fun buildWorldmap() {
        group(getString(R.string.location)) { addView(ui.row(getString(R.string.show_location), onOff(mapLocationOn()), iconRes = R.drawable.ic_location, trailingIcon = R.drawable.ic_chevron) {
            ui.choose(getString(R.string.show_location), ON_OFF, mapLocationOn()) { on ->
                prefs.mapLocationEnabled = on
                pendingLocationRequest = if (on && !hasLocation()) REQ_MAP_LOCATION else null
                build()
            }
        }) }
        note(getString(R.string.worldmap_note))
    }

    /** Himmelskörper: welcher zu sehen ist. Die Erde zeigt auf Wunsch den eigenen Standort, unabhängig von der Weltkarte, die anderen bewegen sich. */
    private fun buildEarth() {
        fun choice(title: String, icon: Int, options: List<Pair<String, Int>>, current: String, description: String? = null, onPick: (String) -> Unit) =
            ui.row(title, orbitLabel(options, current), iconRes = icon, trailingIcon = R.drawable.ic_chevron) {
                ui.choose(title, texts(options), current, description) { onPick(it); build() }
            }
        val earth = clock.planetFocus == "earth"
        val rotating = clock.planetFocus == "rotate"
        group(getString(R.string.view)) {
            val focus = orbitLabel(DisplaySettings.PLANET_FOCUS, clock.planetFocus)
            addView(ui.navRow(R.drawable.ic_globe, getString(R.string.in_focus),
                if (rotating) "$focus · ${orbitLabel(DisplaySettings.ORBIT_EVERY, clock.planetEvery)}" else focus) { open(PAGE_EARTH_FOCUS) })
            if (rotating) addView(choice(getString(R.string.change), R.drawable.ic_rotate, DisplaySettings.ORBIT_EVERY, clock.planetEvery,
                getString(R.string.bodies_change_note)) { clock.planetEvery = it })
            if (!earth) addView(choice(getString(R.string.motion), R.drawable.ic_timer, DisplaySettings.PLANET_MOTION, clock.planetMotion,
                getString(R.string.motion_note)) { clock.planetMotion = it })
        }
        note(getString(if (earth) R.string.bodies_note_earth else R.string.bodies_note_other))
        if (!earth && !rotating) return
        group(getString(R.string.location)) { addView(ui.row(getString(R.string.show_location), onOff(earthLocationOn()), iconRes = R.drawable.ic_location, trailingIcon = R.drawable.ic_chevron) {
            ui.choose(getString(R.string.show_location), ON_OFF, earthLocationOn()) { on ->
                prefs.earthLocationEnabled = on
                pendingLocationRequest = if (on && !hasLocation()) REQ_EARTH_LOCATION else null
                build()
            }
        }) }
        note(getString(R.string.earth_location_note))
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
        note(getString(R.string.bodies_rotate_note))
        group(getString(R.string.fixed_body)) { images.forEach { (key, image) -> addView(bodyRow(key, image)) } }
    }

    /** Orbit: Aussehen des Sonnensystems und eigener Schalter fürs Wetter. */
    private fun buildOrbit() {
        fun choice(title: String, icon: Int, options: List<Pair<String, Int>>, current: String, onPick: (String) -> Unit) =
            ui.row(title, orbitLabel(options, current), iconRes = icon, trailingIcon = R.drawable.ic_chevron) {
                ui.choose(title, texts(options), current) { onPick(it); build() }
            }
        group(getString(R.string.camera)) {
            val focus = orbitLabel(DisplaySettings.ORBIT_FOCUS, clock.orbitFocus)
            addView(ui.navRow(R.drawable.ic_location, getString(R.string.in_focus),
                if (clock.orbitFocus == "rotate") "$focus · ${orbitLabel(DisplaySettings.ORBIT_EVERY, clock.orbitEvery)}" else focus) { open(PAGE_ORBIT_FOCUS) })
            addView(choice(getString(R.string.view_angle), R.drawable.ic_eye, DisplaySettings.ORBIT_VIEWS, clock.orbitView) { clock.orbitView = it })
        }
        group(getString(R.string.appearance)) {
            addView(choice(getString(R.string.trail), R.drawable.ic_orbit, DisplaySettings.ORBIT_TAILS, clock.orbitTail) { clock.orbitTail = it })
            if (clock.orbitTail != "none") addView(choice(getString(R.string.trail_color), R.drawable.ic_palette, DisplaySettings.ORBIT_COLORS, clock.orbitColors) { clock.orbitColors = it })
            addView(choice(getString(R.string.space_flight), R.drawable.ic_timer, DisplaySettings.ORBIT_SPEEDS, clock.orbitSpeed) { clock.orbitSpeed = it })
            addView(ui.row(getString(R.string.planet_names), onOff(clock.orbitNames), iconRes = R.drawable.ic_text, trailingIcon = R.drawable.ic_chevron) {
                ui.choose(getString(R.string.planet_names), ON_OFF, clock.orbitNames) { clock.orbitNames = it; build() }
            })
            val shown = DisplaySettings.ORBIT_INFO.filter { it.first in clock.orbitInfo }.joinToString(" · ") { getString(it.second) }
            addView(ui.navRow(R.drawable.ic_info, getString(R.string.planet_info), shown.ifEmpty { getString(R.string.off) }) { open(PAGE_ORBIT_INFO) })
        }
        if (clock.orbitSpeed == "realistic") note(getString(R.string.orbit_realistic_note))
        note(getString(R.string.orbit_note))
        group(getString(R.string.weather)) { addView(ui.row(getString(R.string.show_weather), onOff(orbitWeatherOn()), iconRes = R.drawable.ic_cloud, trailingIcon = R.drawable.ic_chevron) {
            ui.choose(getString(R.string.show_weather), ON_OFF, orbitWeatherOn()) { on ->
                prefs.orbitWeatherEnabled = on
                pendingLocationRequest = if (on && !hasLocation()) REQ_ORBIT_LOCATION else null
                build()
            }
        }) }
        note(getString(R.string.orbit_weather_note))
        add(ui.textButton(getString(R.string.appearance_reset)) { clock.resetOrbit(); build() }, resetLp())
    }

    /** Schwarm: welche Tiere zu sehen sind und in welchem Licht. */
    private fun buildSwarm() {
        group(getString(R.string.swarm_kind)) {
            DisplaySettings.SWARM_KINDS.forEach { (key, label) ->
                addView(ui.choiceRow(getString(label), ui.radio(key == clock.swarmKind)) { clock.swarmKind = key; build() })
            }
        }
        val lights = DisplaySettings.swarmLights(clock.swarmKind)
        group(getString(R.string.appearance)) {
            addView(ui.row(getString(R.string.light), orbitLabel(lights, clock.swarmLight), iconRes = R.drawable.ic_lightbulb, trailingIcon = R.drawable.ic_chevron) {
                ui.choose(getString(R.string.light), texts(lights), clock.swarmLight) { clock.swarmLight = it; build() }
            })
        }
        note(getString(if (clock.swarmKind == "fireflies") R.string.swarm_note_fireflies else R.string.swarm_note))
    }

    /** Orbit › Infos zum Planeten: was beim Antippen eines Planeten erscheint. */
    private fun buildOrbitInfo() {
        group(null) {
            DisplaySettings.ORBIT_INFO.forEach { (key, label) ->
                val name = getString(label)
                val box = ui.checkBox(key in clock.orbitInfo)
                lateinit var row: View
                fun describe() { row.contentDescription = getString(if (box.isChecked) R.string.a11y_active else R.string.a11y_inactive, name) }
                row = ui.choiceRow(name, box) {
                    box.isChecked = !box.isChecked
                    clock.orbitInfo = if (box.isChecked) clock.orbitInfo + key else clock.orbitInfo - key
                    describe()
                }
                describe()
                addView(row)
            }
        }
        note(getString(R.string.planet_info_note))
    }

    /** Orbit › Im Fokus: Ziel der Kamera. „Wechsel“ ist nur bei „Rotierend“ zu sehen. */
    private fun buildOrbitFocus() {
        /** Zeilen mit Auswahlpunkt; Listen mit derselben [radios]-Sammlung schließen sich gegenseitig aus. */
        fun LinearLayout.choices(options: List<Pair<String, Int>>, current: String, radios: MutableMap<String, android.widget.RadioButton>, onPick: (String) -> Unit) =
            options.forEach { (key, label) ->
                val radio = ui.radio(key == current)
                radios[key] = radio
                addView(ui.choiceRow(getString(label), radio) {
                    radios.forEach { (k, r) -> r.isChecked = k == key }
                    onPick(key)
                })
            }
        val every = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            visibility = if (clock.orbitFocus == "rotate") View.VISIBLE else View.GONE
            addView(ui.groupTitle(getString(R.string.change)))
            addView(ui.card().apply {
                choices(DisplaySettings.ORBIT_EVERY, clock.orbitEvery, mutableMapOf()) { clock.orbitEvery = it }
            }, ui.lp())
            addView(ui.note(getString(R.string.orbit_change_note)))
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
        group(getString(R.string.fixed_planet)) { choices(planets, clock.orbitFocus, focusRadios, pickFocus) }
    }

    /** Fotos für die Diashow in Bento (#49), über den System-Fotopicker. */
    private fun buildPhotos() {
        val count = PhotoStore.count(this)
        group(getString(R.string.photos_title)) {
        addView(ui.row(
            getString(R.string.photos_add),
            photoCountLabel(count),
            enabled = !PhotoStore.importing,
            trailingIcon = R.drawable.ic_open,
            iconRes = R.drawable.ic_add_photo
        ) {
            runCatching {
                @Suppress("DEPRECATION")
                startActivityForResult(PhotoStore.pickIntent(), REQ_PHOTOS)
            }.onFailure {
                Toast.makeText(this@SettingsActivity, getString(R.string.photos_no_picker), Toast.LENGTH_SHORT).show()
            }
        })
        if (count > 0 && !PhotoStore.importing) {
            addView(ui.row(getString(R.string.photos_remove), getString(R.string.photos_remove_summary), iconRes = R.drawable.ic_trash) {
                android.app.AlertDialog.Builder(this@SettingsActivity)
                    .setTitle(getString(R.string.photos_remove_title))
                    .setMessage(getString(R.string.photos_remove_text))
                    .setNegativeButton(getString(R.string.cancel), null)
                    .setPositiveButton(getString(R.string.remove)) { _, _ -> PhotoStore.clear(this@SettingsActivity); build() }
                    .show()
            })
        }
        }
        note(getString(R.string.photos_note))
    }

    /** Benachrichtigungen in Bento (#49) mit Datenschutz-Stufe. */
    private fun buildNotifications() {
        val mode = prefs.notificationMode
        group(getString(R.string.notifications)) {
        addView(ui.row(getString(R.string.show), NOTIFICATION_MODES.first { it.first == mode }.second, iconRes = R.drawable.ic_bell,
            trailingIcon = R.drawable.ic_chevron) {
            ui.choose(getString(R.string.notifications), NOTIFICATION_MODES, mode) {
                prefs.notificationMode = it
                build()
            }
        })
        if (mode != NotificationListener.MODE_OFF) {
            if (NotificationListener.hasAccess(this@SettingsActivity)) {
                addView(ui.row(getString(R.string.notification_access), getString(R.string.allowed), summaryColor = Ui.OK, trailingIcon = R.drawable.ic_open,
                    iconRes = R.drawable.ic_shield) {
                    NotificationListener.openAccessSettings(this@SettingsActivity)
                })
            } else {
                addView(ui.row(getString(R.string.notification_access), getString(R.string.missing_tap), summaryColor = Ui.WARN, trailingIcon = R.drawable.ic_open,
                    iconRes = R.drawable.ic_warning, iconColor = Ui.WARN) {
                    NotificationListener.openAccessSettings(this@SettingsActivity)
                })
            }
        }
        }
        note(getString(R.string.notifications_note))
    }

    private val NOTIFICATION_MODES get() = listOf(
        NotificationListener.MODE_SENDER to getString(R.string.notes_sender),
        NotificationListener.MODE_FULL to getString(R.string.notes_full),
        NotificationListener.MODE_COUNT to getString(R.string.notes_count),
        NotificationListener.MODE_OFF to getString(R.string.off),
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
        group(getString(R.string.change)) {
            addView(ui.switchRow(getString(R.string.color_change), getString(R.string.color_change_summary), on, iconRes = R.drawable.ic_palette) {
                clock.colorChange = it
                build()
            })
            addView(ui.row(getString(R.string.interval), DisplaySettings.duration(this@SettingsActivity, clock.colorInterval), enabled = on,
                iconRes = R.drawable.ic_timer, trailingIcon = R.drawable.ic_chevron) {
                ui.choose(getString(R.string.color_change_every), DisplaySettings.durations(this@SettingsActivity, DisplaySettings.CHANGE_INTERVALS), clock.colorInterval) {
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
        group(getString(R.string.own_palettes)) {
            own.forEach { p ->
                addView(previewRow(p.name, p.active, strip(p.colors, p.active),
                    onEdit = { startActivity(PaletteActivity.intent(this@SettingsActivity, p.id)) }) {
                    clock.setCustomPaletteActive(p.id, !p.active)
                    build()
                })
            }
            val full = own.size >= DisplaySettings.MAX_CUSTOM_PALETTES
            addView(ui.row(getString(R.string.new_palette),
                if (full) getString(R.string.palettes_max, DisplaySettings.MAX_CUSTOM_PALETTES) else getString(R.string.new_palette_summary),
                enabled = !full, iconRes = R.drawable.ic_palette, trailingIcon = R.drawable.ic_chevron) {
                startActivity(PaletteActivity.intent(this@SettingsActivity))
            })
        }

        val active = clock.palettes
        group(getString(R.string.builtin_palettes)) { DisplaySettings.PALETTES.forEachIndexed { i, palette ->
            addView(previewRow(getString(palette.name), active[i], strip(palette.colors, active[i])) {
                clock.palettes = active.toMutableList().also { it[i] = !it[i] }
                build()
            })
        } }
        note(getString(R.string.palettes_note))
        add(ui.textButton(getString(R.string.reset_default)) { clock.resetColors(); build() }, resetLp())
    }

    private fun buildRotation() {
        val on = clock.rotation
        group(getString(R.string.tilt_digits)) {
            addView(ui.row(getString(R.string.tilt), onOff(on), iconRes = R.drawable.ic_rotate, trailingIcon = R.drawable.ic_chevron) {
                ui.choose(getString(R.string.tilt_digits), ON_OFF, on) {
                    clock.rotation = it
                    build()
                }
            })
            addView(ui.row(getString(R.string.rotation_mode), ROTATION_MODES.first { it.first == clock.rotationGradual }.second, enabled = on,
                iconRes = R.drawable.ic_style, trailingIcon = R.drawable.ic_chevron) {
                ui.choose(getString(R.string.rotation_mode), ROTATION_MODES, clock.rotationGradual,
                    getString(R.string.rotation_mode_note)) {
                    clock.rotationGradual = it
                    build()
                }
            })
        }
        note(getString(R.string.rotation_note))
    }

    private fun buildDim() {
        val on = clock.dim
        group(getString(R.string.screen)) {
            addView(ui.switchRow(getString(R.string.dim_screen), getString(R.string.dim_summary), on, iconRes = R.drawable.ic_moon) {
                clock.dim = it
                build()
            })
            addView(ui.row(getString(R.string.dim_after), DisplaySettings.duration(this@SettingsActivity, clock.dimTimeout), enabled = on,
                iconRes = R.drawable.ic_timer, trailingIcon = R.drawable.ic_chevron) {
                ui.choose(getString(R.string.dim_after), DisplaySettings.durations(this@SettingsActivity, DisplaySettings.DIM_TIMEOUTS), clock.dimTimeout) {
                    clock.dimTimeout = it
                    build()
                }
            })
        }
        note(getString(R.string.dim_note))
        add(ui.textButton(getString(R.string.reset_default)) { clock.resetDim(); build() }, resetLp())
    }

    private fun resetLp() = ui.lp(top = 12, wrap = true)

    // ---- App ----

    private fun buildAutomatic() {
        val auto = prefs.autoStandbyEnabled
        add(ui.note(getString(R.string.automatic_intro)), ui.lp(top = 4))
        group(null) {
            addView(ui.switchRow(getString(R.string.automatic_switch), getString(if (prefs.allowFlat) R.string.automatic_when_flat else R.string.automatic_when_landscape), auto,
                iconRes = R.drawable.ic_bolt) { on ->
                prefs.autoStandbyEnabled = on
                if (on) StandbyMonitorService.start(this@SettingsActivity) else StandbyMonitorService.stop(this@SettingsActivity)
                build()
            })
        }
        group(getString(R.string.which_clock)) {
            val styles = clock.styles
            val options = listOf(Prefs.NO_FAVORITE to getString(R.string.last_shown)) +
                DisplaySettings.FONTS.mapIndexedNotNull { i, name -> if (name != null && styles[i]) i to getString(name) else null }
            val favorite = clock.favoriteOrNone(prefs.favoriteStyle)
            addView(ui.row(getString(R.string.favorite_clock), options.first { it.first == favorite }.second, enabled = auto,
                iconRes = R.drawable.ic_style, trailingIcon = R.drawable.ic_chevron) {
                ui.choose(getString(R.string.favorite_clock), options, favorite,
                    getString(R.string.favorite_note)) {
                    prefs.favoriteStyle = it
                    build()
                }
            })
        }
        group(getString(R.string.when_to_start)) {
            addView(ui.row(getString(R.string.when_charging), label(CHARGING_OPTIONS, prefs.allowWiredCharging), enabled = auto,
                iconRes = R.drawable.ic_plug, trailingIcon = R.drawable.ic_chevron) {
                ui.choose(getString(R.string.when_charging), CHARGING_OPTIONS, prefs.allowWiredCharging) {
                    prefs.allowWiredCharging = it
                    build()
                }
            })
            addView(ui.row(getString(R.string.position), label(POSITION_OPTIONS, prefs.allowFlat), enabled = auto,
                iconRes = R.drawable.ic_phone, trailingIcon = R.drawable.ic_chevron) {
                ui.choose(getString(R.string.position), POSITION_OPTIONS, prefs.allowFlat,
                    getString(R.string.position_note)) {
                    prefs.allowFlat = it
                    build()
                }
            })
            addView(ui.row(getString(R.string.schedule), if (prefs.timeWindowEnabled) windowLabel() else getString(R.string.always), enabled = auto,
                iconRes = R.drawable.ic_moon, trailingIcon = R.drawable.ic_chevron) {
                ui.choose(getString(R.string.schedule), SCHEDULE_OPTIONS, prefs.timeWindowEnabled,
                    getString(R.string.schedule_note)) {
                    prefs.timeWindowEnabled = it
                    build()
                }
            })
            if (prefs.timeWindowEnabled) {
                addView(ui.row(getString(R.string.from), Lang.clockTime(this@SettingsActivity, prefs.windowStart), enabled = auto,
                    iconRes = R.drawable.ic_timer, trailingIcon = R.drawable.ic_chevron) {
                    ui.choose(getString(R.string.from), HOUR_OPTIONS, prefs.windowStart) { prefs.windowStart = it; build() }
                })
                addView(ui.row(getString(R.string.until), Lang.clockTime(this@SettingsActivity, prefs.windowEnd), enabled = auto,
                    iconRes = R.drawable.ic_timer, trailingIcon = R.drawable.ic_chevron) {
                    ui.choose(getString(R.string.until), HOUR_OPTIONS, prefs.windowEnd) { prefs.windowEnd = it; build() }
                })
            }
        }
        note(getString(R.string.automatic_note))
        group(getString(R.string.reliable)) {
            Permissions.all(this@SettingsActivity).forEach { p ->
                if (p.granted) addView(ui.row(p.title, getString(R.string.perm_done, p.desc), trailingIcon = R.drawable.ic_open,
                    iconRes = R.drawable.ic_check_circle, iconColor = Ui.OK) { p.open() })
                else addView(ui.row(p.title, getString(R.string.perm_missing, p.desc), summaryColor = Ui.WARN,
                    trailingIcon = R.drawable.ic_open, iconRes = R.drawable.ic_warning, iconColor = Ui.WARN) {
                    p.request()
                })
            }
            addView(ui.row(getString(R.string.app_info), getString(R.string.app_info_summary),
                trailingIcon = R.drawable.ic_open, iconRes = R.drawable.ic_info) {
                Permissions.openAppDetails(this@SettingsActivity)
            })
        }
        note(getString(R.string.permissions_note))
        if (Permissions.isSamsung()) {
            group("Samsung") {
                addView(ui.row(
                    getString(R.string.samsung_apps),
                    getString(R.string.samsung_apps_summary),
                    trailingIcon = R.drawable.ic_open,
                    iconRes = R.drawable.ic_phone
                ) {
                    if (!Permissions.openSamsungNeverSleeping(this@SettingsActivity))
                        Toast.makeText(this@SettingsActivity,
                            getString(R.string.samsung_apps_path),
                            Toast.LENGTH_LONG).show()
                })
            }
        }
    }

    private val CHARGING_OPTIONS get() = listOf(true to getString(R.string.charging_any), false to getString(R.string.charging_wireless))
    private val POSITION_OPTIONS get() = listOf(false to getString(R.string.position_landscape), true to getString(R.string.position_flat))
    private val SCHEDULE_OPTIONS get() = listOf(false to getString(R.string.always), true to getString(R.string.schedule_times))
    private val HOUR_OPTIONS get() = (0..23).map { it to Lang.clockTime(this, it) }

    private fun windowLabel() = getString(R.string.time_window, Lang.hour(this, prefs.windowStart), Lang.clockTime(this, prefs.windowEnd))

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
                if (latest.isEmpty()) getString(R.string.update_downloading) else getString(R.string.update_downloading_version, latest),
                Updater.progressText(this), Ui.ACCENT_TEXT
            )
            phase == Updater.Phase.INSTALLING -> Triple(getString(R.string.update_installing), Updater.progressText(this), Ui.ACCENT_TEXT)
            phase == Updater.Phase.CONFIRMING -> Triple(getString(R.string.update_confirm), Updater.progressText(this), Ui.WARN)
            Updater.busy -> Triple(
                if (available) getString(R.string.updating) else getString(R.string.update_searching),
                getString(R.string.one_moment), Ui.TEXT_DIM
            )
            available -> Triple(
                getString(R.string.update_available),
                if (latest.isEmpty()) getString(R.string.update_ready) else getString(R.string.update_ready_version, latest),
                Ui.ACCENT_TEXT
            )
            last == 0L -> Triple(getString(R.string.update_not_checked), getString(R.string.version, Updater.shownVersion(this)), Ui.TEXT_DIM)
            else -> Triple(getString(R.string.up_to_date), getString(R.string.version, Updater.shownVersion(this)), Ui.OK)
        }
        val statusIcon = when {
            phase == Updater.Phase.CONFIRMING -> R.drawable.ic_warning
            phase != Updater.Phase.IDLE || Updater.busy || available || last == 0L -> R.drawable.ic_download
            else -> R.drawable.ic_check_circle
        }
        group(getString(R.string.status)) {
            val statusRow = ui.row(title, summary, summaryColor = color, iconRes = statusIcon, iconColor = color)
            addView(statusRow)
            if (phase == Updater.Phase.DOWNLOADING || phase == Updater.Phase.INSTALLING) {
                val bar = ui.progressBar(if (phase == Updater.Phase.DOWNLOADING) Updater.downloadFraction else null)
                addView(bar, ui.lp().apply { marginStart = ui.dp(16); marginEnd = ui.dp(16); bottomMargin = ui.dp(12) })
                // Laufender Download: nur Balken und Text auffrischen, nicht die ganze Seite
                progressViews = bar to ui.summaryOf(statusRow)
            }
            addView(ui.row(getString(R.string.last_checked), if (last == 0L) getString(R.string.never) else
                DateUtils.getRelativeTimeSpanString(last, System.currentTimeMillis(), DateUtils.MINUTE_IN_MILLIS),
                iconRes = R.drawable.ic_history))
        }
        Updater.userMessage?.let { if (!Updater.busy) note(it) }
        val buttonLp = ui.lp(top = 16, wrap = true)
        when {
            phase == Updater.Phase.CONFIRMING ->
                add(ui.tonalButton(getString(R.string.reopen_confirmation)) { Updater.reopenConfirmation(this) }, buttonLp)
            phase != Updater.Phase.IDLE ->
                add(ui.disabledButton(if (phase == Updater.Phase.DOWNLOADING) getString(R.string.downloading) else getString(R.string.installing)), buttonLp)
            Updater.busy ->
                add(ui.disabledButton(if (available) getString(R.string.updating) else getString(R.string.searching)), buttonLp)
            available -> add(ui.primaryButton(getString(R.string.update_now)) { Updater.updateNow(this); build() }, buttonLp)
            else -> add(ui.tonalButton(getString(R.string.update_check)) { Updater.checkAsync(this, force = true); build() }, buttonLp)
        }
        add(ui.note(
            if (BuildConfig.PLAY_STORE) getString(R.string.updates_note_play)
            else getString(R.string.updates_note)
        ), ui.lp(top = 8))
        group(getString(R.string.versions)) {
            addView(ui.navRow(R.drawable.ic_news, getString(R.string.whats_new), getString(R.string.release_notes_all)) {
                startActivity(intent(this@SettingsActivity, PAGE_NOTES))
            })
        }
    }

    /** Release Notes aller Versionen aus CHANGELOG.md, die neueste oben, je Version eine Karte. */
    private fun buildNotes() {
        val releases = ReleaseNotes.all(this)
        if (releases.isEmpty()) {
            add(ui.note(getString(R.string.notes_failed)), ui.lp(top = 8))
            return
        }
        add(ui.note(getString(R.string.installed_version, Updater.shownVersion(this))), ui.lp(top = 4))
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
            topMargin = ui.dp(8); marginEnd = ui.dp(12)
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
        text?.text = Updater.progressText(this)
    }

    private fun buildInfo() {
        group(getString(R.string.credits)) {
            fun link(icon: Int, title: String, summary: String, url: String) =
                addView(ui.row(title, summary, trailingIcon = R.drawable.ic_open, iconRes = icon) { openUrl(url) })
            link(R.drawable.ic_lightbulb, getString(R.string.inspiration), "Apple StandBy",
                "https://support.apple.com/de-de/guide/iphone/iph878d77632/ios")
            link(R.drawable.ic_text, getString(R.string.fonts), "Nunito · Google Fonts", "https://fonts.google.com/")
            link(R.drawable.ic_cloud, getString(R.string.weather_data), "Open-Meteo.com", "https://open-meteo.com/")
            link(R.drawable.ic_globe, getString(R.string.map_data), getString(R.string.map_data_source), "https://www.naturalearthdata.com/")
            link(R.drawable.ic_moon, getString(R.string.star_map), "d3-celestial © Olaf Frohn (BSD) · NASA", "https://github.com/ofrohn/d3-celestial")
            link(R.drawable.ic_orbit, getString(R.string.planet_images), getString(R.string.planet_images_source), "https://www.solarsystemscope.com/textures/")
            link(R.drawable.ic_swarm, getString(R.string.tree_models), "ez-tree © Daniel Greenheck (MIT)", "https://github.com/dgreenheck/ez-tree")
            link(R.drawable.ic_person, getString(R.string.author), "DerDawo · GitHub", "https://github.com/DerDawo/")
        }
        group(getString(R.string.language)) {
            // Ab Android 13 lässt sich im System eine eigene Sprache für Lumo einstellen
            val perApp = android.os.Build.VERSION.SDK_INT >= 33
            addView(ui.row(getString(R.string.language), getString(R.string.language_name), iconRes = R.drawable.ic_text,
                trailingIcon = if (perApp) R.drawable.ic_open else null, onClick = if (!perApp) null else ({
                    Permissions.openSettings(this@SettingsActivity, android.provider.Settings.ACTION_APP_LOCALE_SETTINGS)
                })))
        }
        val diag = group(getString(R.string.diagnostics)) {}
        fun diagTitle(icon: Int, title: String) = diag.addView(LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(ui.dp(16), ui.dp(14), ui.dp(16), 0)
            addView(ImageView(this@SettingsActivity).apply {
                setImageResource(icon)
                imageTintList = android.content.res.ColorStateList.valueOf(Ui.TEXT_DIM)
            }, LinearLayout.LayoutParams(ui.dp(22), ui.dp(22)).apply { marginEnd = ui.dp(16) })
            addView(ui.text(title, 15f))
        })
        diagTitle(R.drawable.ic_download, getString(R.string.updates))
        diag.addView(ui.text(table(
            R.string.diag_version to Updater.shownVersion(this),
            R.string.diag_app_build to "${Updater.installedBuild(this)} (${Updater.installedVersion(this)})",
            R.string.diag_web_build to "${Updater.shownWebBuild(this)} (" +
                getString(if (Updater.activeWebDir(this) != null) R.string.diag_downloaded else R.string.diag_builtin) + ")",
            R.string.diag_latest to "${Updater.latestBuild(this).takeIf { it > 0 } ?: "–"}" +
                Updater.latestVersion(this).let { if (it.isEmpty()) "" else " ($it)" },
            R.string.diag_apk_needed to yesNo(Updater.nativeUpdateAvailable(this)),
            R.string.diag_last_message to Updater.lastDetail,
        ), 13f, Ui.TEXT_DIM).apply {
            typeface = Typeface.MONOSPACE
            setPadding(ui.dp(16), ui.dp(8), ui.dp(16), ui.dp(4))
        })
        if (Updater.activeWebDir(this) != null) {
            diag.addView(ui.textButton(getString(R.string.web_reset)) { Updater.resetWeb(this); build() },
                ui.lp(wrap = true).apply { marginStart = ui.dp(4) })
        }
        diagTitle(R.drawable.ic_bolt, getString(R.string.live_status))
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
        t.text = table(
            R.string.diag_running to yesNo(s.serviceRunning),
            R.string.diag_charging to yesNo(s.charging),
            R.string.diag_wireless to yesNo(s.wireless),
            R.string.diag_landscape to yesNo(s.landscape),
            R.string.diag_flat to yesNo(s.flat),
            R.string.diag_in_schedule to yesNo(s.inWindow),
            R.string.diag_locked to yesNo(s.locked),
            R.string.diag_sensor to s.gravity,
            R.string.diag_last_event to s.lastEvent,
        )
    }

    private fun yesNo(b: Boolean) = getString(if (b) R.string.yes else R.string.no)

    /** Zeilen „Name:   Wert“ für Festbreitenschrift, die Werte stehen untereinander. */
    private fun table(vararg rows: Pair<Int, String>): String {
        val names = rows.map { getString(it.first) + ":" }
        val width = names.maxOf { it.length } + 1
        return rows.indices.joinToString("\n") { names[it].padEnd(width) + rows[it].second }
    }

    private fun openUrl(url: String) {
        runCatching { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) }
    }
}
