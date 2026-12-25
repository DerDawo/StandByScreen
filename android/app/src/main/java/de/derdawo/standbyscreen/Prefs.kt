package de.derdawo.standbyscreen

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/** Volle Stunde als „21:00“. */
fun hourLabel(hour: Int) = "%02d:00".format(hour)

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

    /** Wetter im Kalender anzeigen (braucht den ungefähren Standort). */
    var weatherEnabled: Boolean
        get() = sp.getBoolean("weather_enabled", false)
        set(v) = sp.edit().putBoolean("weather_enabled", v).apply()

    /** Standort und Wetter im Stil „Himmel“ nutzen (braucht den ungefähren Standort), unabhängig vom Kalender. */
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
     * Nie eingestellt: an, wenn schon Kalender oder „Himmel“ das Wetter zeigen.
     */
    var orbitWeatherEnabled: Boolean
        get() = sp.getBoolean("orbit_weather_enabled", weatherEnabled || weatherStyleEnabled)
        set(v) = sp.edit().putBoolean("orbit_weather_enabled", v).apply()

    /**
     * Was die Foto-Ansicht von Benachrichtigungen zeigt (#49): aus, nur Anzahl je App,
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
    var notificationAsked: Boolean
        get() = sp.getBoolean("notification_asked", false)
        set(v) = sp.edit().putBoolean("notification_asked", v).apply()
}

/**
 * Einstellungen der Standby-Anzeige (Uhr-Stil, Farben, Rotation, Abdunkeln).
 *
 * Gespeichert als JSON im selben Format, das die Web-App früher in localStorage abgelegt hat.
 * Die Web-App liest es über die Brücke in [StandbyActivity] und schreibt ihren Stand zurück
 * (z. B. den per Wischen gewählten Uhr-Stil). Beim ersten Start übernimmt sie dabei die alten
 * localStorage-Werte, bearbeitet wird alles nur noch in der App.
 */
class DisplaySettings(context: Context) {
    private val sp = context.getSharedPreferences("standby_prefs", Context.MODE_PRIVATE)

    private fun obj(): JSONObject =
        runCatching { JSONObject(sp.getString(KEY_JSON, null) ?: "{}") }.getOrElse { JSONObject() }

    /** Kompletter Stand als JSON, oder null, solange noch nichts gespeichert ist. */
    val json: String? get() = sp.getString(KEY_JSON, null)

    /** Zählt jede Änderung in der App hoch. Der Standby lädt neu, wenn sie sich geändert hat. */
    val version: Int get() = sp.getInt(KEY_VERSION, 0)

    /** Stand, den die Web-App meldet. Ändert [version] nicht, damit der Standby nicht neu lädt. */
    fun saveFromWeb(value: String) {
        val o = runCatching { JSONObject(value) }.getOrNull() ?: return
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

    /** Uhr-Stile, die im Standby per Wischen erscheinen (mindestens einer), je Eintrag in [FONTS]. */
    var styles: List<Boolean>
        get() {
            val a = obj().optJSONArray("activeFonts")
            // Neue Uhr-Stile, die ein älterer Stand noch nicht kennt, sind eingeschaltet
            val list = List(FONTS.size) { i -> a == null || a.length() > FONTS.size || i >= a.length() || a.optInt(i, 1) == 1 }
            return if (list.any { it }) list else List(FONTS.size) { true }
        }
        set(v) = edit { put("activeFonts", JSONArray(v.map { if (it) 1 else 0 })) }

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

    private fun orbit(key: String, options: List<Pair<String, String>>): String {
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

    /** Was in der Mitte steht: das ganze System oder ein Planet. */
    var orbitFocus: String
        get() = orbit("focus", ORBIT_FOCUS)
        set(v) = setOrbit("focus", v)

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

    fun resetOrbit() = edit { remove("orbit") }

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

    fun resetColors() = edit {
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

    class Palette(val name: String, val colors: IntArray)

    companion object {
        private const val KEY_JSON = "display_json"
        private const val KEY_VERSION = "display_version"
        private const val DEFAULT_INTERVAL = 60_000L
        private const val DEFAULT_DIM = 900_000L

        /**
         * Uhr-Stile in der Reihenfolge der Slides in index.html, mit Schriftdatei unter src/
         * (null = eigene Vorschau-Grafik statt Schrift). Die analoge Uhr hat den Platz von Kenia
         * übernommen, der Kalender den von Six Caps und die Weltkarte den von Badeen, damit
         * gespeicherte Auswahl und zuletzt gewählter Stil gültig bleiben. Die Ladebalken-Uhr
         * kam als fünfter Stil dazu, die Foto-Ansicht als sechster, der Himmel (früher „Wetter“) als siebter, die Erde als achter,
         * „Orbit“ als neunter.
         */
        val FONTS = listOf("Verspielt", "Analog", "Kalender", "Weltkarte", "Digital", "Galerie", "Himmel", "Erde", "Orbit")
        val FONT_FILES = listOf(
            "Nunito-VariableFont_wght.ttf", null, null, null, null, null, null, null, null
        )
        const val CALENDAR_INDEX = 2
        const val WORLDMAP_INDEX = 3
        const val LOADBAR_INDEX = 4
        const val PHOTOS_INDEX = 5
        const val WEATHER_INDEX = 6
        const val EARTH_INDEX = 7
        const val ORBIT_INDEX = 8

        /** Auswahl für den Stil „Orbit“, Schlüssel wie in src/solar/solar.js. Der erste Eintrag ist der Standard. */
        val ORBIT_VIEWS = listOf("tilted" to "Schräg", "side" to "Seitlich", "front" to "Von vorn", "behind" to "Hinterher")
        val ORBIT_FOCUS = listOf("system" to "Ganzes Sonnensystem", "mercury" to "Merkur", "venus" to "Venus", "earth" to "Erde",
            "mars" to "Mars", "jupiter" to "Jupiter", "saturn" to "Saturn", "uranus" to "Uranus", "neptune" to "Neptun", "pluto" to "Pluto")
        val ORBIT_TAILS = listOf("short" to "Kurz", "medium" to "Mittel", "long" to "Lang", "none" to "Aus")
        val ORBIT_SPEEDS = listOf("fast" to "Schnell", "medium" to "Mittel", "slow" to "Langsam")
        val ORBIT_COLORS = listOf("planets" to "Planeten", "clock" to "Uhrfarben")

        /** Gleiche Reihenfolge und Farben wie in script.js. */
        val PALETTES = listOf(
            Palette("Orange", colors(0xcc5803, 0xe2711d, 0xff9505, 0xffb627, 0xffc971)),
            Palette("Lila", colors(0xffd6ff, 0xe7c6ff, 0xc8b6ff, 0xb8c0ff, 0xbbd0ff)),
            Palette("Koralle", colors(0xf08080, 0xf4978e, 0xf8ad9d, 0xfbc4ab, 0xffdab9)),
            Palette("Grün", colors(0xd8f3dc, 0xb7e4c7, 0x95d5b2, 0x74c69d, 0x52b788)),
            Palette("Blau", colors(0xd7e3fc, 0xccdbfd, 0xc1d3fe, 0xb6ccfe, 0xabc4ff)),
            Palette("Pink", colors(0xff0a54, 0xff477e, 0xff5c8a, 0xff7096, 0xff85a1)),
            Palette("Gelb", colors(0xffee70, 0xffec5c, 0xffe747, 0xffe433, 0xffdd1f)),
        )

        val CHANGE_INTERVALS = listOf(
            5_000L to "5 Sekunden", 30_000L to "30 Sekunden", 60_000L to "1 Minute",
            300_000L to "5 Minuten", 600_000L to "10 Minuten", 900_000L to "15 Minuten",
            1_200_000L to "20 Minuten", 1_800_000L to "30 Minuten", 3_600_000L to "60 Minuten",
        )

        val DIM_TIMEOUTS = listOf(
            5_000L to "5 Sekunden", 10_000L to "10 Sekunden", 30_000L to "30 Sekunden",
            60_000L to "1 Minute", 120_000L to "2 Minuten", 300_000L to "5 Minuten",
            600_000L to "10 Minuten", 900_000L to "15 Minuten",
        )

        fun label(options: List<Pair<Long, String>>, value: Long) =
            options.firstOrNull { it.first == value }?.second ?: "${value / 1000} Sekunden"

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
