package de.derdawo.standbyscreen

import android.graphics.Color
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.sin

/**
 * Farbe in OKLCH: Helligkeit [l] (0–1), Sättigung [c] (0 bis etwa 0,3) und Farbton [h] in Grad.
 * Anders als bei HSV wirken Farben mit gleichem [l] auch gleich hell, deshalb bleiben gedrehte
 * Farbtöne ausgewogen.
 */
data class Lch(val l: Float, val c: Float, val h: Float) {

    /** Deckende sRGB-Farbe. Kann das Display sie nicht zeigen, sinkt nur die Sättigung. */
    fun toColor(): Int {
        var rgb = linear(c)
        if (!inGamut(rgb)) {
            var low = 0f
            var high = c
            repeat(14) {
                val mid = (low + high) / 2
                if (inGamut(linear(mid))) low = mid else high = mid
            }
            rgb = linear(low)
        }
        val (r, g, b) = rgb.map { v ->
            val x = v.coerceIn(0.0, 1.0)
            ((if (x <= .0031308) 12.92 * x else 1.055 * x.pow(1 / 2.4) - .055) * 255).roundToInt()
        }
        return Color.rgb(r, g, b)
    }

    private fun linear(chroma: Float): DoubleArray {
        val a = chroma * cos(Math.toRadians(h.toDouble()))
        val b = chroma * sin(Math.toRadians(h.toDouble()))
        val x = (l + .3963377774 * a + .2158037573 * b).pow(3)
        val y = (l - .1055613458 * a - .0638541728 * b).pow(3)
        val z = (l - .0894841775 * a - 1.291485548 * b).pow(3)
        return doubleArrayOf(
            4.0767416621 * x - 3.3077115913 * y + .2309699292 * z,
            -1.2684380046 * x + 2.6097574011 * y - .3413193965 * z,
            -.0041960863 * x - .7034186147 * y + 1.707614701 * z,
        )
    }

    private fun inGamut(rgb: DoubleArray) = rgb.all { it >= -.0005 && it <= 1.0005 }

    companion object {
        /** Dunklere Farben wären auf dem schwarzen Hintergrund schlecht zu lesen. */
        const val MIN_L = .58f
        const val MAX_L = .97f
        const val MAX_C = .3f
    }
}

/** Harmonie-Regel: je Farbe die Drehung auf dem Farbkreis, der Helligkeits-Versatz und der Anteil der Sättigung. */
class Harmony(val id: String, val label: Int, val summary: Int, val turn: IntArray, val light: FloatArray, val chroma: FloatArray)

/** Stimmung: Helligkeit und Sättigung, die für alle fünf Farben zusammen gelten. */
class Mood(val id: String, val label: Int, val l: Float, val c: Float)

/** Fertiger Vorschlag zum Loslegen; [harmony] und [mood] sind Plätze in den Listen von [PaletteRecipe]. */
class PaletteIdea(val label: Int, val hue: Float, val harmony: Int, val mood: Int)

/**
 * Woraus eine eigene Palette entsteht: Grundfarbe, Harmonie und Stimmung, dazu einzeln
 * geänderte Farben ([pins], bleiben fest) und die Reihenfolge ([order]).
 */
class PaletteRecipe(
    var hue: Float = IDEAS[0].hue,
    var harmony: Int = IDEAS[0].harmony,
    var mood: Int = IDEAS[0].mood,
    val pins: Array<Lch?> = arrayOfNulls(5),
    val order: IntArray = intArrayOf(0, 1, 2, 3, 4),
) {
    /** Farbe, wie sie die Regeln ergeben, ohne [pins] und [order]. */
    private fun auto(i: Int): Lch {
        val rule = HARMONIES[harmony]
        val m = MOODS[mood]
        return Lch((m.l + rule.light[i]).coerceIn(.6f, .96f), m.c * rule.chroma[i], (hue + rule.turn[i]).mod(360f))
    }

    /** Farbe an Platz [slot] (0 und 1 Stunde, 2 Doppelpunkt, 3 und 4 Minute). */
    fun at(slot: Int): Lch = order[slot].let { pins[it] ?: auto(it) }

    fun isPinned(slot: Int) = pins[order[slot]] != null
    fun pin(slot: Int, color: Lch?) { pins[order[slot]] = color }
    fun swap(a: Int, b: Int) { order[a] = order[b].also { order[b] = order[a] } }

    fun colors() = IntArray(5) { at(it).toColor() }

    /** Nur die Regeln, für die kleinen Vorschauen der Auswahl. */
    fun ruleColors(harmony: Int = this.harmony, mood: Int = this.mood) = PaletteRecipe(hue, harmony, mood).colors()

    fun apply(idea: PaletteIdea) {
        hue = idea.hue
        harmony = idea.harmony
        mood = idea.mood
        pins.fill(null)
        for (i in order.indices) order[i] = i
    }

    fun matches(idea: PaletteIdea) = harmony == idea.harmony && mood == idea.mood && abs(hue - idea.hue) < .5f && pins.all { it == null }

    fun toJson(): JSONObject = JSONObject()
        .put("hue", hue.toDouble())
        .put("harmony", HARMONIES[harmony].id)
        .put("mood", MOODS[mood].id)
        .put("order", JSONArray(order.toList()))
        .put("pins", JSONArray().apply {
            pins.forEach { p ->
                put(if (p == null) JSONObject.NULL else JSONArray(listOf(p.l.toDouble(), p.c.toDouble(), p.h.toDouble())))
            }
        })

    companion object {
        val HARMONIES = listOf(
            Harmony("mono", R.string.harmony_mono, R.string.harmony_mono_desc, intArrayOf(0, 0, 0, 0, 0),
                floatArrayOf(-.13f, -.07f, 0f, .06f, .12f), floatArrayOf(1f, 1f, 1f, .85f, .6f)),
            Harmony("neighbors", R.string.harmony_neighbors, R.string.harmony_neighbors_desc, intArrayOf(-44, -22, 0, 22, 44),
                floatArrayOf(-.04f, -.02f, 0f, .02f, .04f), floatArrayOf(1f, 1f, 1f, 1f, 1f)),
            Harmony("complement", R.string.harmony_complement, R.string.harmony_complement_desc, intArrayOf(0, 14, 0, 180, 194),
                floatArrayOf(-.02f, .03f, .1f, -.02f, .03f), floatArrayOf(1f, 1f, .35f, 1f, 1f)),
            Harmony("split", R.string.harmony_split, R.string.harmony_split_desc, intArrayOf(0, 14, 0, 150, 210),
                floatArrayOf(-.02f, .03f, .1f, 0f, 0f), floatArrayOf(1f, 1f, .35f, 1f, 1f)),
            Harmony("triad", R.string.harmony_triad, R.string.harmony_triad_desc, intArrayOf(0, 0, 120, 240, 240),
                floatArrayOf(-.03f, .05f, .02f, -.03f, .05f), floatArrayOf(1f, .8f, 1f, 1f, .8f)),
            Harmony("tetrad", R.string.harmony_tetrad, R.string.harmony_tetrad_desc, intArrayOf(0, 90, 0, 180, 270),
                floatArrayOf(0f, .02f, .1f, 0f, 0f), floatArrayOf(1f, 1f, .35f, 1f, 1f)),
        )
        val MOODS = listOf(
            Mood("pastel", R.string.mood_pastel, .86f, .08f), Mood("vivid", R.string.mood_vivid, .77f, .15f),
            Mood("neon", R.string.mood_neon, .77f, .3f), Mood("muted", R.string.mood_muted, .72f, .06f),
        )
        val IDEAS = listOf(
            PaletteIdea(R.string.idea_sunset, 45f, 1, 1), PaletteIdea(R.string.idea_ocean, 225f, 1, 0), PaletteIdea(R.string.idea_aurora, 165f, 3, 1),
            PaletteIdea(R.string.idea_candy, 350f, 4, 0), PaletteIdea(R.string.idea_campfire, 55f, 0, 2), PaletteIdea(R.string.idea_synthwave, 340f, 2, 2),
            PaletteIdea(R.string.idea_lavender, 300f, 0, 0), PaletteIdea(R.string.idea_sage, 140f, 1, 3), PaletteIdea(R.string.idea_confetti, 25f, 5, 1),
        )

        fun fromJson(o: JSONObject): PaletteRecipe {
            val order = o.optJSONArray("order")?.let { a -> IntArray(a.length()) { a.optInt(it, -1) } }
                ?.takeIf { it.sorted() == listOf(0, 1, 2, 3, 4) } ?: intArrayOf(0, 1, 2, 3, 4)
            val pins = o.optJSONArray("pins")
            return PaletteRecipe(
                o.optDouble("hue", 45.0).toFloat(),
                HARMONIES.indexOfFirst { it.id == o.optString("harmony") }.coerceAtLeast(0),
                MOODS.indexOfFirst { it.id == o.optString("mood") }.coerceAtLeast(0),
                Array(5) { i ->
                    pins?.optJSONArray(i)?.takeIf { it.length() == 3 }?.let { p ->
                        Lch(p.optDouble(0, .8).toFloat(), p.optDouble(1, .1).toFloat(), p.optDouble(2, 0.0).toFloat())
                    }
                },
                order,
            )
        }
    }
}

/**
 * Gespeicherte eigene Palette. [colors] steht fertig im gespeicherten Stand: Die Web-App liest nur
 * das, und spätere Änderungen an den Regeln färben alte Paletten nicht um. [id] 0 = noch nicht gespeichert.
 */
data class CustomPalette(
    val id: Int, val name: String, val active: Boolean, val recipe: PaletteRecipe,
    val colors: IntArray = recipe.colors(),
) {
    fun toJson(): JSONObject = JSONObject()
        .put("id", id)
        .put("name", name)
        .put("active", if (active) 1 else 0)
        .put("colors", JSONArray(colors.map { "#%06x".format(it and 0xFFFFFF) }))
        .put("recipe", recipe.toJson())

    companion object {
        const val MAX_NAME = 40

        fun fromJson(o: JSONObject): CustomPalette? = runCatching {
            val c = o.getJSONArray("colors")
            require(c.length() == 5)
            CustomPalette(o.getInt("id"), o.optString("name"), o.optInt("active", 1) == 1,
                PaletteRecipe.fromJson(o.optJSONObject("recipe") ?: JSONObject()),
                IntArray(5) { Color.parseColor(c.getString(it)) })
        }.getOrNull()
    }
}
