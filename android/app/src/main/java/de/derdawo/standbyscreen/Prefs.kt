package de.derdawo.standbyscreen

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/** Volle Stunde als „21:00“. */

/** Native Einstellungen der App (automatisch starten usw.). Die Uhr-Einstellungen stehen in [DisplaySettings]. */
class Prefs(context: Context) {
    private val sp = context.getSharedPreferences("standby_prefs", Context.MODE_PRIVATE)

    /** Automatischer Standby (Hintergrund-Überwachung) eingeschaltet. */
    var autoStandbyEnabled: Boolean
        get() = sp.getBoolean("auto_enabled", false)
        set(v) = sp.edit().putBoolean("auto_enabled", v).apply()

    /** Auch bei Kabel-Laden auslösen (Standard: ja, sonst nur kabellos/Induktion). */
    var allowWiredCharging: Boolean
        get() = sp.getBoolean("allow_wired", true)
        set(v) = sp.edit().putBoolean("allow_wired", v).apply()

    /** Auch flach liegend starten (#37), z. B. auf einem Ladepad. Standard: nur quer stehend. */
    var allowFlat: Boolean
        get() = sp.getBoolean("allow_flat", false)
        set(v) = sp.edit().putBoolean("allow_flat", v).apply()

    /** Nur in einem Zeitfenster automatisch starten (#37). Standard: immer. */
    var timeWindowEnabled: Boolean
        get() = sp.getBoolean("time_window", false)
        set(v) = sp.edit().putBoolean("time_window", v).apply()

    /** Beginn des Zeitfensters als volle Stunde (0–23), Standard 21 Uhr. */
    var windowStart: Int
        get() = sp.getInt("window_start", 21)
        set(v) = sp.edit().putInt("window_start", v).apply()

    /** Ende des Zeitfensters als volle Stunde (0–23), Standard 7 Uhr. */
    var windowEnd: Int
        get() = sp.getInt("window_end", 7)
        set(v) = sp.edit().putInt("window_end", v).apply()

    /**
     * Uhr-Stil (Platz in [DisplaySettings.FONTS]), mit dem jeder automatische Start beginnt,
     * oder [NO_FAVORITE]: die zuletzt gezeigte Uhr. Ob er noch eingeschaltet ist, prüft
     * [DisplaySettings.favoriteOrNone].
     */
    var favoriteStyle: Int
        get() = sp.getInt("favorite_style", NO_FAVORITE)
        set(v) = sp.edit().putInt("favorite_style", v).apply()

    /** Liegt die Stunde im Zeitfenster? Über Mitternacht (z. B. 21 bis 7) zählt mit. */
    fun inTimeWindow(hour: Int): Boolean {
        if (!timeWindowEnabled) return true
        val s = windowStart; val e = windowEnd
        return when {
            s == e -> true
            s < e -> hour in s until e
            else -> hour >= s || hour < e
        }
    }

    /** Wetter im Stil „Bento“ (früher „Kalender“) anzeigen (braucht den ungefähren Standort). */
    var weatherEnabled: Boolean
        get() = sp.getBoolean("weather_enabled", false)
        set(v) = sp.edit().putBoolean("weather_enabled", v).apply()

    /** Standort und Wetter im Stil „Himmel“ nutzen (braucht den ungefähren Standort), unabhängig von Bento. */
    var weatherStyleEnabled: Boolean
        get() = sp.getBoolean("weather_style_enabled", false)
        set(v) = sp.edit().putBoolean("weather_style_enabled", v).apply()

    /** Standort als Punkt auf der Weltkarte zeigen (braucht den ungefähren Standort, sonst Zeitzone). */
    var mapLocationEnabled: Boolean
        get() = sp.getBoolean("map_location_enabled", false)
        set(v) = sp.edit().putBoolean("map_location_enabled", v).apply()

    /**
     * Standort als Punkt auf der Erdkugel zeigen (braucht den ungefähren Standort, sonst Zeitzone).
     * Nie eingestellt: wie bei der Weltkarte.
     */
    var earthLocationEnabled: Boolean
        get() = sp.getBoolean("earth_location_enabled", mapLocationEnabled)
        set(v) = sp.edit().putBoolean("earth_location_enabled", v).apply()

    /**
     * Wetter im Stil „Orbit“ zeigen (braucht den ungefähren Standort).
     * Nie eingestellt: an, wenn schon Bento oder „Himmel“ das Wetter zeigen.
     */
    var orbitWeatherEnabled: Boolean
        get() = sp.getBoolean("orbit_weather_enabled", weatherEnabled || weatherStyleEnabled)
        set(v) = sp.edit().putBoolean("orbit_weather_enabled", v).apply()

    /**
     * Was Bento von Benachrichtigungen zeigt (#49): aus, nur Anzahl je App,
     * Absender ohne Text (Standard) oder mit Text. Siehe [NotificationListener].
     */
    var notificationMode: Int
        get() = sp.getInt("notification_mode", NotificationListener.MODE_SENDER)
        set(v) = sp.edit().putInt("notification_mode", v).apply()

    /** Samsung-Tipp auf dem Startscreen wurde mit "Erledigt" ausgeblendet. */
    var samsungTipDismissed: Boolean
        get() = sp.getBoolean("samsung_tip_dismissed", false)
        set(v) = sp.edit().putBoolean("samsung_tip_dismissed", v).apply()

    /** Benachrichtigungs-Abfrage kam schon einmal; lehnt man sie ab, führt der Knopf in die Einstellungen. */
    /** Uhrzeit-Format der Uhren und Widgets: [TIME_PHONE], [TIME_24] oder [TIME_12]. */
    var timeFormat: Int
        get() = sp.getInt("time_format", TIME_PHONE)
        set(v) = sp.edit().putInt("time_format", v).apply()

    var notificationAsked: Boolean
        get() = sp.getBoolean("notification_asked", false)
        set(v) = sp.edit().putBoolean("notification_asked", v).apply()

    companion object {
        /** Kein Favorit: automatisch mit der zuletzt gezeigten Uhr starten. */
        const val NO_FAVORITE = -1
        const val TIME_PHONE = 0
        const val TIME_24 = 24
        const val TIME_12 = 12
    }
}

/**
 * Einstellungen der Standby-Anzeige (Uhr-Stil, Farben, Rotation, Abdunkeln).
 *
 * Gespeichert als JSON im selben Format, das die Web-App früher in localStorage abgelegt hat.
 * Die Web-App liest es über die Brücke in [StandbyActivity] und schreibt ihren Stand zurück
 * (z. B. den per Wischen gewählten Uhr-Stil). Beim ersten Start übernimmt sie dabei die alten
 * localStorage-Werte, bearbeitet wird alles nur noch in der App.
 */
class DisplaySettings(private val context: Context) {
    private val sp = context.getSharedPreferences("standby_prefs", Context.MODE_PRIVATE)

    init { migrateBento() }

    /**
     * „Kalender“ (Platz 2) und „Galerie“ (Platz 5) sind zu Bento zusammengelegt: Ein Stand ohne
     * „bento“ stammt von davor. Wer zuletzt die Galerie genutzt hat (oder nur sie), startet mit
     * „Trio“, alle anderen mit „Duo“. Genauso in script.js (Settings).
     */
    private fun migrateBento() {
        if (sp.getString(KEY_JSON, null) == null || obj().optJSONObject("bento") != null) return
        edit {
            val active = optJSONArray("activeFonts")
            val galleryOn = active?.optInt(RETIRED_GALLERY_INDEX, 0) == 1
            val galleryLast = optInt("fontIndex", 0) == RETIRED_GALLERY_INDEX
            val gallery = galleryLast || (galleryOn && active?.optInt(BENTO_INDEX, 0) != 1)
            if (galleryOn) active?.put(BENTO_INDEX, 1)
            if (galleryLast) put("fontIndex", BENTO_INDEX)
            put("bento", JSONObject().put("layout", if (gallery) "trio" else "duo").put("boxes", JSONObject()))
        }
    }

    private fun obj(): JSONObject =
        runCatching { JSONObject(sp.getString(KEY_JSON, null) ?: "{}") }.getOrElse { JSONObject() }

    /** Kompletter Stand als JSON, oder null, solange noch nichts gespeichert ist. */
    val json: String? get() = sp.getString(KEY_JSON, null)

    /** Zählt jede Änderung in der App hoch. Der Standby lädt neu, wenn sie sich geändert hat. */
    val version: Int get() = sp.getInt(KEY_VERSION, 0)

    /** Stand, den die Web-App meldet. Ändert [version] nicht, damit der Standby nicht neu lädt. */
    fun saveFromWeb(value: String) {
        val o = runCatching { JSONObject(value) }.getOrNull() ?: return
        // Eigene Paletten bearbeitet nur die App; ein älterer Stand der Web-App darf sie nicht überschreiben
        val own = obj()
        listOf(KEY_CUSTOM, KEY_CUSTOM_NEXT).forEach { k -> if (own.has(k)) o.put(k, own.get(k)) else o.remove(k) }
        sp.edit().putString(KEY_JSON, o.toString()).apply()
    }

    private fun edit(block: JSONObject.() -> Unit) {
        val o = obj()
        o.block()
        sp.edit().putString(KEY_JSON, o.toString()).putInt(KEY_VERSION, version + 1).apply()
    }

    var fontIndex: Int
        get() = obj().optInt("fontIndex", 0).coerceIn(0, FONTS.size - 1)
        set(v) = edit { put("fontIndex", v) }

    /**
     * Uhr-Stile, die im Standby per Wischen erscheinen (mindestens einer), je Eintrag in [FONTS].
     * Der freie Platz der früheren „Galerie“ ist immer aus.
     */
    var styles: List<Boolean>
        get() {
            val a = obj().optJSONArray("activeFonts")
            // Neue Uhr-Stile, die ein älterer Stand noch nicht kennt, sind eingeschaltet
            val list = List(FONTS.size) { i -> FONTS[i] != null && (a == null || a.length() > FONTS.size || i >= a.length() || a.optInt(i, 1) == 1) }
            return if (list.any { it }) list else FONTS.map { it != null }
        }
        set(v) = edit { put("activeFonts", JSONArray(v.map { if (it) 1 else 0 })) }

    /** [favorite], solange der Stil eingeschaltet ist, sonst [Prefs.NO_FAVORITE]. */
    fun favoriteOrNone(favorite: Int): Int =
        if (styles.getOrNull(favorite) == true) favorite else Prefs.NO_FAVORITE

    /** Zuletzt im Standby gezeigte Palette (schreibt die Web-App). */
    val paletteId: Int get() = obj().optInt("colorPaletteId", 0)

    var colorChange: Boolean
        get() = obj().optBoolean("randomColorChangeEnabled", true)
        set(v) = edit { put("randomColorChangeEnabled", v) }

    var colorInterval: Long
        get() = obj().optLong("colorIntervalTime", DEFAULT_INTERVAL)
        set(v) = edit { put("colorIntervalTime", v) }

    var rotation: Boolean
        get() = obj().optBoolean("randomRotationChangeEnabled", true)
        set(v) = edit { put("randomRotationChangeEnabled", v) }

    /** Rotationsmodus: false = jede Minute neu verdrehen, true = fließend hin und her. */
    var rotationGradual: Boolean
        get() = obj().optString("rotationMode") == "gradual"
        set(v) = edit { put("rotationMode", if (v) "gradual" else "once") }

    private fun orbit(key: String, options: List<Pair<String, Int>>): String {
        val v = obj().optJSONObject("orbit")?.optString(key)
        return options.firstOrNull { it.first == v }?.first ?: options.first().first
    }

    private fun setOrbit(key: String, value: Any) = edit {
        put("orbit", (optJSONObject("orbit") ?: JSONObject()).put(key, value))
    }

    /** Stil „Orbit“: Blickwinkel, Schweiflänge, Tempo und Schweiffarbe als Schlüssel, siehe [ORBIT_VIEWS] usw. */
    var orbitView: String
        get() = orbit("view", ORBIT_VIEWS)
        set(v) = setOrbit("view", v)

    /** Was im Fokus steht: das ganze System, ein Planet oder „rotate“ (reihum, im Takt von [orbitEvery]). */
    var orbitFocus: String
        get() = orbit("focus", ORBIT_FOCUS)
        set(v) = setOrbit("focus", v)

    /** Minuten je Halt beim Rotieren. */
    var orbitEvery: String
        get() = orbit("every", ORBIT_EVERY)
        set(v) = setOrbit("every", v)

    var orbitTail: String
        get() = orbit("tail", ORBIT_TAILS)
        set(v) = setOrbit("tail", v)

    var orbitSpeed: String
        get() = orbit("speed", ORBIT_SPEEDS)
        set(v) = setOrbit("speed", v)

    var orbitColors: String
        get() = orbit("colors", ORBIT_COLORS)
        set(v) = setOrbit("colors", v)

    var orbitNames: Boolean
        get() = obj().optJSONObject("orbit")?.optBoolean("names", false) ?: false
        set(v) = setOrbit("names", v)

    /** Was beim Planeten steht, beliebig viele Schlüssel aus [ORBIT_INFO]. Der Name liegt für sich in „infoName“. */
    var orbitInfo: Set<String>
        get() {
            val named = obj().optJSONObject("orbit")?.optBoolean("infoName", true) ?: true
            return if (named) orbitFacts() + "name" else orbitFacts()
        }
        set(v) {
            setOrbit("info", JSONArray(ORBIT_INFO.map { it.first }.filter { it in v && it != "name" }))
            setOrbit("infoName", "name" in v)
        }

    private fun orbitFacts(): Set<String> {
        val o = obj().optJSONObject("orbit")
        val list = o?.optJSONArray("info")
        if (list != null) return (0 until list.length()).map { list.optString(it) }.toSet()
        // Build 307 kannte nur drei feste Stufen
        return when (o?.optString("info")) {
            "name" -> emptySet()
            "all" -> setOf("year", "day", "speed")
            else -> setOf("year")
        }
    }

    fun resetOrbit() = edit { remove("orbit") }

    /** Stil „Schwarm“: welcher Schwarm zu sehen ist, siehe [SWARM_KINDS]. */
    var swarmKind: String
        get() = swarm("kind", SWARM_KINDS)
        set(v) = setSwarm("kind", v)

    /** Licht: nach der Uhrzeit oder fest, siehe [swarmLights]. Was der Schwarm nicht kennt, zählt als „auto“. */
    var swarmLight: String
        get() = swarm("light", swarmLights(swarmKind))
        set(v) = setSwarm("light", v)

    private fun swarm(key: String, options: List<Pair<String, Int>>): String {
        val v = obj().optJSONObject("swarm")?.optString(key)
        return options.firstOrNull { it.first == v }?.first ?: options[0].first
    }

    private fun setSwarm(key: String, value: String) = edit {
        put("swarm", (optJSONObject("swarm") ?: JSONObject()).put(key, value))
    }

    private fun planet(key: String, options: List<Pair<String, Int>>): String {
        val v = obj().optJSONObject("planet")?.optString(key)
        return options.firstOrNull { it.first == v }?.first ?: options.first().first
    }

    private fun setPlanet(key: String, value: String) = edit {
        put("planet", (optJSONObject("planet") ?: JSONObject()).put(key, value))
    }

    /** Stil „Himmelskörper“: welcher zu sehen ist oder „rotate“ (reihum, im Takt von [planetEvery]), siehe [PLANET_FOCUS]. */
    var planetFocus: String
        get() = planet("focus", PLANET_FOCUS)
        set(v) = setPlanet("focus", v)

    /** Minuten je Halt beim Rotieren, Auswahl wie bei Orbit. */
    var planetEvery: String
        get() = planet("every", ORBIT_EVERY)
        set(v) = setPlanet("every", v)

    /** Wann sich die Szene bewegt (die Erde steht immer), siehe [PLANET_MOTION]. */
    var planetMotion: String
        get() = planet("motion", PLANET_MOTION)
        set(v) = setPlanet("motion", v)

    /** Stil „Bento“: gewähltes Layout, siehe [BENTO_LAYOUTS]. Die Inhalte der Boxen wählt man im Standby per Wischen. */
    var bentoLayout: BentoLayout
        get() {
            val id = obj().optJSONObject("bento")?.optString("layout")
            return BENTO_LAYOUTS.firstOrNull { it.id == id } ?: BENTO_LAYOUTS.first()
        }
        set(v) = edit { put("bento", (optJSONObject("bento") ?: JSONObject()).put("layout", v.id)) }

    /** Wurden im gewählten Layout schon Inhalte per Wischen geändert? */
    val bentoCustomized: Boolean
        get() = obj().optJSONObject("bento")?.optJSONObject("boxes")?.has(bentoLayout.id) == true

    /** Boxen des gewählten Layouts wieder mit den Inhalten vom Anfang füllen. */
    fun resetBentoBoxes() {
        val id = bentoLayout.id
        edit { optJSONObject("bento")?.optJSONObject("boxes")?.remove(id) }
    }

    var dim: Boolean
        get() = obj().optBoolean("timeoutDarkenEnabled", true)
        set(v) = edit { put("timeoutDarkenEnabled", v) }

    var dimTimeout: Long
        get() = obj().optLong("timeoutDuration", DEFAULT_DIM)
        set(v) = edit { put("timeoutDuration", v) }

    /** Aktive Farbpaletten, eine Angabe je Eintrag in [PALETTES]. */
    var palettes: List<Boolean>
        get() {
            val a = obj().optJSONArray("activeColorPalettes")
            return List(PALETTES.size) { i -> a == null || a.length() != PALETTES.size || a.optInt(i, 1) == 1 }
        }
        set(v) = edit { put("activeColorPalettes", JSONArray(v.map { if (it) 1 else 0 })) }

    /** Eigene Paletten, in der Reihenfolge, in der sie angelegt wurden. */
    val customPalettes: List<CustomPalette>
        get() {
            val a = obj().optJSONArray(KEY_CUSTOM) ?: return emptyList()
            return (0 until a.length()).mapNotNull { i -> a.optJSONObject(i)?.let { CustomPalette.fromJson(it) } }
                .map { if (it.name.isBlank()) it.copy(name = context.getString(R.string.my_palette)) else it }
        }

    private fun JSONObject.putCustom(list: List<CustomPalette>) = put(KEY_CUSTOM, JSONArray(list.map { it.toJson() }))

    /**
     * Legt eine eigene Palette an ([CustomPalette.id] = 0) oder ersetzt sie. Sie ist danach die
     * aktuelle, damit sie auch ohne Farbwechsel gleich im Standby erscheint.
     */
    fun saveCustomPalette(p: CustomPalette) {
        val list = customPalettes
        edit {
            // Kennungen werden nie neu vergeben, damit ein Widget nicht plötzlich eine andere Palette zeigt
            val id = if (p.id != 0) p.id else optInt(KEY_CUSTOM_NEXT, FIRST_CUSTOM_ID).also { put(KEY_CUSTOM_NEXT, it + 1) }
            val saved = p.copy(id = id)
            putCustom(if (list.any { it.id == id }) list.map { if (it.id == id) saved else it } else list + saved)
            if (p.active) put("colorPaletteId", id)
        }
    }

    fun deleteCustomPalette(id: Int) {
        val list = customPalettes
        edit { putCustom(list.filter { it.id != id }) }
    }

    fun setCustomPaletteActive(id: Int, on: Boolean) {
        val list = customPalettes
        edit { putCustom(list.map { if (it.id == id) it.copy(active = on) else it }) }
    }

    /** Farben zu einer Kennung: Platz in [PALETTES] oder [CustomPalette.id]; null, wenn es sie nicht (mehr) gibt. */
    fun paletteColors(id: Int): IntArray? =
        PALETTES.getOrNull(id)?.colors ?: customPalettes.firstOrNull { it.id == id }?.colors

    /** Kennungen aller aktiven Paletten, mitgelieferte und eigene. */
    val activePaletteIds: List<Int>
        get() {
            val builtIn = palettes
            return builtIn.indices.filter { builtIn[it] } + customPalettes.filter { it.active }.map { it.id }
        }

    /** Eigene Paletten bleiben dabei erhalten und werden wie alle anderen eingeschaltet. */
    fun resetColors() = edit {
        putCustom(customPalettes.map { it.copy(active = true) })
        put("randomColorChangeEnabled", true)
        put("colorIntervalTime", DEFAULT_INTERVAL)
        put("activeColorPalettes", JSONArray(PALETTES.map { 1 }))
    }

    fun resetRotation() = edit {
        put("randomRotationChangeEnabled", true)
        put("rotationMode", "once")
    }

    fun resetDim() = edit {
        put("timeoutDarkenEnabled", true)
        put("timeoutDuration", DEFAULT_DIM)
    }

    /** Box auf 4 × 2 Feldern: Spalte und Zeile ab 0, Breite und Höhe in Feldern. */
    class BentoBox(val col: Int, val row: Int, val w: Int, val h: Int)
    class BentoLayout(val id: String, val name: Int, val boxes: List<BentoBox>)

    class Palette(val name: Int, val colors: IntArray)

    companion object {
        private const val KEY_JSON = "display_json"
        private const val KEY_VERSION = "display_version"
        private const val KEY_CUSTOM = "customPalettes"
        private const val KEY_CUSTOM_NEXT = "customPaletteNext"
        /** Weit über den Plätzen in [PALETTES] und [WidgetPrefs.PALETTE_WHITE]. */
        private const val FIRST_CUSTOM_ID = 100
        const val MAX_CUSTOM_PALETTES = 20
        private const val DEFAULT_INTERVAL = 60_000L
        private const val DEFAULT_DIM = 900_000L

        /**
         * Uhr-Stile in der Reihenfolge der Slides in index.html, mit Schriftdatei unter src/
         * (null = eigene Vorschau-Grafik statt Schrift). Die analoge Uhr hat den Platz von Kenia
         * übernommen, Bento den des Kalenders (davor Six Caps) und die Weltkarte den von Badeen, damit
         * gespeicherte Auswahl und zuletzt gewählter Stil gültig bleiben. Die Ladebalken-Uhr
         * kam als fünfter Stil dazu, die „Galerie“ als sechster (steckt jetzt in Bento, ihr Platz bleibt als null frei), der Himmel (früher „Wetter“) als siebter, „Himmelskörper“ (früher „Erde“) als achter,
         * „Orbit“ als neunter, „Schwarm“ als zehnter.
         */
        val FONTS: List<Int?> = listOf(R.string.style_playful, R.string.style_analog, R.string.style_bento, R.string.style_worldmap, R.string.style_digital, null, R.string.style_sky, R.string.style_bodies, R.string.style_orbit, R.string.style_swarm)
        val FONT_FILES = listOf(
            "Nunito-VariableFont_wght.ttf", null, null, null, null, null, null, null, null, null
        )
        const val BENTO_INDEX = 2
        const val WORLDMAP_INDEX = 3
        const val LOADBAR_INDEX = 4
        private const val RETIRED_GALLERY_INDEX = 5
        const val WEATHER_INDEX = 6
        const val EARTH_INDEX = 7
        const val ORBIT_INDEX = 8
        const val SWARM_INDEX = 9

        /** Layouts für den Stil „Bento“, dieselben wie BENTO_LAYOUTS in script.js. Der erste Eintrag ist der Standard. */
        val BENTO_LAYOUTS = listOf(
            BentoLayout("duo", R.string.layout_duo, listOf(BentoBox(0, 0, 2, 2), BentoBox(2, 0, 2, 2))),
            BentoLayout("trio", R.string.layout_trio, listOf(BentoBox(0, 0, 2, 2), BentoBox(2, 0, 2, 1), BentoBox(2, 1, 2, 1))),
            BentoLayout("panorama", R.string.layout_panorama, listOf(BentoBox(0, 0, 3, 2), BentoBox(3, 0, 1, 1), BentoBox(3, 1, 1, 1))),
            BentoLayout("klassik", R.string.layout_classic, listOf(BentoBox(0, 0, 2, 2), BentoBox(2, 0, 2, 1), BentoBox(2, 1, 1, 1), BentoBox(3, 1, 1, 1))),
            BentoLayout("quartett", R.string.layout_quartet, listOf(BentoBox(0, 0, 2, 1), BentoBox(2, 0, 2, 1), BentoBox(0, 1, 2, 1), BentoBox(2, 1, 2, 1))),
            BentoLayout("mitte", R.string.layout_center, listOf(BentoBox(0, 0, 1, 1), BentoBox(0, 1, 1, 1), BentoBox(1, 0, 2, 2), BentoBox(3, 0, 1, 1), BentoBox(3, 1, 1, 1))),
        )

        /** Auswahl für den Stil „Orbit“, Schlüssel wie in src/solar/solar.js. Der erste Eintrag ist der Standard. */
        val ORBIT_VIEWS = listOf("tilted" to R.string.view_tilted, "side" to R.string.view_side, "front" to R.string.view_front, "behind" to R.string.view_behind)
        val ORBIT_FOCUS = listOf("system" to R.string.whole_system, "rotate" to R.string.rotating, "mercury" to R.string.mercury, "venus" to R.string.venus, "earth" to R.string.earth,
            "mars" to R.string.mars, "jupiter" to R.string.jupiter, "saturn" to R.string.saturn, "uranus" to R.string.uranus, "neptune" to R.string.neptune, "pluto" to R.string.pluto)
        val ORBIT_EVERY = listOf("1" to R.string.every_minute, "5" to R.string.every_5_minutes, "15" to R.string.every_15_minutes)
        val ORBIT_TAILS = listOf("short" to R.string.trail_short, "medium" to R.string.trail_medium, "long" to R.string.trail_long, "none" to R.string.off)
        val ORBIT_SPEEDS = listOf("fast" to R.string.speed_fast, "medium" to R.string.speed_medium, "slow" to R.string.speed_slow, "realistic" to R.string.speed_realistic)
        val ORBIT_INFO = listOf("name" to R.string.info_name, "year" to R.string.info_year, "day" to R.string.info_day, "speed" to R.string.info_speed)
        val ORBIT_COLORS = listOf("planets" to R.string.trail_planets, "clock" to R.string.trail_clock)

        /** Auswahl für den Stil „Himmelskörper“, Schlüssel wie in src/solar/portrait.js. Der erste Eintrag ist der Standard. */
        val PLANET_FOCUS = listOf("earth" to R.string.earth, "rotate" to R.string.rotating, "sun" to R.string.sun, "mercury" to R.string.mercury, "venus" to R.string.venus,
            "moon" to R.string.moon, "mars" to R.string.mars, "jupiter" to R.string.jupiter, "saturn" to R.string.saturn, "uranus" to R.string.uranus, "neptune" to R.string.neptune, "pluto" to R.string.pluto)
        val PLANET_MOTION = listOf("charging" to R.string.motion_charging, "always" to R.string.always, "off" to R.string.off)

        /** Auswahl für den Stil „Schwarm“, Schlüssel wie in src/swarm/. Der erste Eintrag ist der Standard. */
        val SWARM_KINDS = listOf("birds" to R.string.swarm_birds, "fish" to R.string.swarm_fish, "fireflies" to R.string.swarm_fireflies)
        /** Leuchtkäfer sieht man nur, wenn es dunkel wird. */
        fun swarmLights(kind: String) = listOf("auto" to R.string.light_auto) +
            if (kind == "fireflies") listOf("evening" to R.string.light_evening, "dusk" to R.string.light_dusk, "night" to R.string.light_night)
            else listOf("morning" to R.string.light_morning, "noon" to R.string.light_noon, "evening" to R.string.light_evening, "night" to R.string.light_night)

        /** Gleiche Reihenfolge und Farben wie in script.js. */
        val PALETTES = listOf(
            Palette(R.string.palette_orange, colors(0xcc5803, 0xe2711d, 0xff9505, 0xffb627, 0xffc971)),
            Palette(R.string.palette_purple, colors(0xffd6ff, 0xe7c6ff, 0xc8b6ff, 0xb8c0ff, 0xbbd0ff)),
            Palette(R.string.palette_coral, colors(0xf08080, 0xf4978e, 0xf8ad9d, 0xfbc4ab, 0xffdab9)),
            Palette(R.string.palette_green, colors(0xd8f3dc, 0xb7e4c7, 0x95d5b2, 0x74c69d, 0x52b788)),
            Palette(R.string.palette_blue, colors(0xd7e3fc, 0xccdbfd, 0xc1d3fe, 0xb6ccfe, 0xabc4ff)),
            Palette(R.string.palette_pink, colors(0xff0a54, 0xff477e, 0xff5c8a, 0xff7096, 0xff85a1)),
            Palette(R.string.palette_yellow, colors(0xffee70, 0xffec5c, 0xffe747, 0xffe433, 0xffdd1f)),
        )

        val CHANGE_INTERVALS = listOf(5_000L, 30_000L, 60_000L, 300_000L, 600_000L, 900_000L, 1_200_000L, 1_800_000L, 3_600_000L)
        val DIM_TIMEOUTS = listOf(5_000L, 10_000L, 30_000L, 60_000L, 120_000L, 300_000L, 600_000L, 900_000L)

        /** „5 Sekunden“, „10 Minuten“ */
        fun duration(context: Context, ms: Long) = quantity(context, ms, R.plurals.seconds, R.plurals.minutes)
        /** „Alle 10 Minuten“ */
        fun every(context: Context, ms: Long) = quantity(context, ms, R.plurals.every_seconds, R.plurals.every_minutes)
        /** „Nach 10 Minuten“ */
        fun after(context: Context, ms: Long) = quantity(context, ms, R.plurals.after_seconds, R.plurals.after_minutes)
        /** Auswahl aus [CHANGE_INTERVALS] oder [DIM_TIMEOUTS] mit Beschriftung. */
        fun durations(context: Context, options: List<Long>) = options.map { it to duration(context, it) }

        private fun quantity(context: Context, ms: Long, seconds: Int, minutes: Int): String {
            val whole = ms % 60_000L == 0L
            val n = (if (whole) ms / 60_000L else ms / 1000).toInt()
            return context.resources.getQuantityString(if (whole) minutes else seconds, n, n)
        }

        private fun colors(vararg rgb: Int) = IntArray(rgb.size) { (0xFF shl 24) or rgb[it] }
    }
}

/** Live-Status für die Diagnose-Anzeige in der Einrichtungs-Seite. */
object StandbyStatus {
    @Volatile var serviceRunning = false
    @Volatile var charging = false
    @Volatile var wireless = false
    @Volatile var landscape = false
    @Volatile var flat = false
    @Volatile var inWindow = true
    @Volatile var locked = false
    @Volatile var gravity = "–"
    @Volatile var lastEvent = "–"
}
