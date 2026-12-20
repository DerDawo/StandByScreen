package de.derdawo.standbyscreen

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PathMeasure
import android.graphics.RectF
import android.graphics.Typeface
import java.util.Calendar
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.sin

/**
 * Zeichnet die Homescreen-Widgets (#30) als Bitmap, so wie im Entwurf „widget-mock“:
 * Nunito (Ziffern einzeln in den Palettenfarben, leicht gedreht), Analog C5 (Striche bis
 * an den Rand, Zifferblatt passt sich dem Format an) und Ladebalken C3 (Balken am Rand,
 * 7-Segment-Ziffern). Gezeichnet wird einmal pro Minute, siehe [WidgetClock].
 */
object WidgetDraw {

    /** Was ein Widget zeigen soll. [palette]: 5 Farben (mit Deckkraft wie im Standby). */
    class Look(
        val palette: IntArray,
        val white: Boolean,
        val rotations: FloatArray,
        val opacity: Int,
        /** Ab Android 12 zeichnet die Analoguhr ihre Zeiger selbst (mit Sekundenzeiger). */
        val analogHands: Boolean,
    )

    const val ANALOG_INDEX = 1
    private const val INK = 0xFFF4F4F6.toInt()
    private val WD = arrayOf("So", "Mo", "Di", "Mi", "Do", "Fr", "Sa")
    private val WDL = arrayOf("Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag")
    private val MON = arrayOf("Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember")

    @Volatile private var nunito: Typeface? = null

    private fun font(context: Context): Typeface {
        nunito?.let { return it }
        val tf = runCatching {
            Typeface.Builder(context.assets, "web/src/Nunito-VariableFont_wght.ttf")
                .setFontVariationSettings("'wght' 900").build()
        }.getOrNull() ?: Typeface.DEFAULT_BOLD
        nunito = tf
        return tf
    }

    /** Größe in Rasterfeldern, ungefähr (dient nur dazu, wann Datum usw. dazukommen). */
    fun cellsW(dp: Float) = ((dp + 16f) / 80f).roundToInt().coerceIn(1, 6)
    fun cellsH(dp: Float) = ((dp + 16f) / 100f).roundToInt().coerceIn(1, 6)

    fun render(context: Context, style: Int, w: Int, h: Int, density: Float, cw: Int, ch: Int, look: Look): Bitmap {
        val bmp = Bitmap.createBitmap(max(1, w), max(1, h), Bitmap.Config.ARGB_8888)
        val c = Canvas(bmp)
        val W = w.toFloat()
        val H = h.toFloat()
        val r = min(24f * density, min(W, H) / 2.6f)
        val clip = Path().apply { addRoundRect(RectF(0f, 0f, W, H), r, r, Path.Direction.CW) }
        c.clipPath(clip)
        if (look.opacity > 0) {
            c.drawColor(Color.argb((look.opacity * 255 / 100f).roundToInt(), 0, 0, 0))
        }
        val now = Calendar.getInstance()
        when (style) {
            DisplaySettings.LOADBAR_INDEX -> drawLoadbar(context, c, W, H, density, cw, ch, look, now)
            ANALOG_INDEX -> drawAnalog(c, W, H, density, cw, ch, look, now)
            else -> drawNunito(context, c, W, H, density, cw, ch, look, now)
        }
        return bmp
    }

    private fun pad(v: Int) = v.toString().padStart(2, '0')
    private fun dateShort(d: Calendar) =
        "${WD[d.get(Calendar.DAY_OF_WEEK) - 1]}., ${d.get(Calendar.DAY_OF_MONTH)}. ${MON[d.get(Calendar.MONTH)].take(3)}."
    private fun dateLong(d: Calendar) =
        "${WDL[d.get(Calendar.DAY_OF_WEEK) - 1]}, ${d.get(Calendar.DAY_OF_MONTH)}. ${MON[d.get(Calendar.MONTH)]}"

    /** Vier Ziffern HHMM, im 12/24-Stunden-Format des Geräts. */
    private fun timeDigits(context: Context, d: Calendar): String {
        val hour = if (android.text.format.DateFormat.is24HourFormat(context)) d.get(Calendar.HOUR_OF_DAY)
        else d.get(Calendar.HOUR).let { if (it == 0) 12 else it }
        return pad(hour) + pad(d.get(Calendar.MINUTE))
    }

    // ---------------- Nunito ----------------

    private fun drawNunito(context: Context, c: Canvas, W: Float, H: Float, d: Float, cw: Int, ch: Int, look: Look, now: Calendar) {
        val str = timeDigits(context, now)
        val tf = font(context)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { typeface = tf; textAlign = Paint.Align.CENTER }
        val datePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            typeface = Typeface.create(tf, Typeface.NORMAL)
            textAlign = Paint.Align.CENTER
            color = 0x99FFFFFF.toInt()
        }
        val chars = arrayOf(str[0].toString(), str[1].toString(), ":", str[2].toString(), str[3].toString())

        fun put(s: String, x: Float, y: Float, fs: Float, i: Int) {
            paint.textSize = fs
            paint.color = look.palette[i]
            c.save()
            c.rotate(look.rotations[i], x, y - fs * .36f)
            c.drawText(s, x, y, paint)
            c.restore()
        }

        fun row(cx: Float, cy: Float, fs: Float) {
            val adv = floatArrayOf(.56f, .56f, .3f, .56f, .56f)
            var x = cx - adv.sum() * fs / 2
            for (i in 0 until 5) {
                put(chars[i], x + adv[i] * fs / 2, cy + fs * .36f - if (i == 2) fs * .04f else 0f, fs, i)
                x += adv[i] * fs
            }
        }

        fun stack(cx: Float, cy: Float, fs: Float) {
            val lh = fs * .84f
            intArrayOf(0, 1, 3, 4).forEachIndexed { k, i ->
                val x = cx + (if (k % 2 == 1) 1 else -1) * fs * .29f
                val y = cy + (if (k < 2) -1 else 1) * lh / 2 + fs * .36f
                put(chars[i], x, y, fs, i)
            }
        }

        fun date(s: String, x: Float, y: Float, fs: Float, align: Paint.Align = Paint.Align.CENTER) {
            datePaint.textSize = fs
            datePaint.textAlign = align
            c.drawText(s, x, y, datePaint)
        }

        val ar = W / H
        // Schmal und hoch (1×3 bis 1×6): jede Ziffer eine Zeile (Entwurf 1C)
        if (cw == 1 && ch >= 3) {
            val fs = min(W * .9f / .6f, H * .92f / (4 * .82f + .75f))
            val lh = fs * .82f
            for (i in 0 until 5) put(if (i == 2) "·" else chars[i], W / 2, H / 2 + (i - 2) * lh + fs * .36f, fs, i)
            return
        }
        if (ar >= 1.45f) {
            val withDate = (ch >= 2 && cw >= 3) || (ch == 1 && cw >= 5)
            if (withDate && ch >= 2) {
                val fs = min(W * .86f / 2.54f, H * .62f / .72f)
                row(W / 2, H * .43f, fs)
                date(if (cw >= 4 && ch >= 3) dateLong(now) else dateShort(now), W / 2, H * .43f + fs * .36f + max(16f * d, fs * .3f), max(12f * d, fs * .17f))
            } else if (withDate) {
                val fs = min(W * .58f / 2.54f, H * .8f / .72f)
                row(W * .34f, H / 2, fs)
                date(dateShort(now), W * .66f, H / 2 + fs * .1f, max(12f * d, fs * .26f), Paint.Align.LEFT)
            } else {
                row(W / 2, H / 2, min(W * .88f / 2.54f, H * .8f / .72f))
            }
        } else {
            val withDate = (cw >= 2 && ch >= 3) || (cw >= 3 && ch >= 2)
            val avH = if (withDate) H * .78f else H
            val fs = min(W * .86f / 1.14f, avH * .88f / 1.56f)
            val cy = if (withDate) H * .43f else H / 2
            stack(W / 2, cy, fs)
            if (withDate) date(if (cw >= 3) dateLong(now) else dateShort(now), W / 2, cy + fs * 1.15f, max(12f * d, min(fs * .17f, W / 13f)))
        }
    }

    // ---------------- Analog C5 ----------------

    private fun drawAnalog(c: Canvas, W: Float, H: Float, d: Float, cw: Int, ch: Int, look: Look, now: Calendar) {
        val p = look.palette
        val s = min(W, H)
        val u = s / 900f
        val k = (330f * d / s).coerceIn(1f, 2.4f) // kleine Widgets: Striche und Zeiger kräftiger
        val cx = W / 2
        val cy = H / 2
        val small = cw == 1 && ch == 1
        val maj = 120f / 900f * s * min(1.5f, k)
        val mnr = 44f / 900f * s * min(1.5f, k)
        // Sehr lange Formate: das Zifferblatt nicht endlos strecken
        val fa = min(W, 1.8f * H) / 2
        val fb = min(H, 1.8f * W) / 2
        fun reach(dx: Float, dy: Float, ins: Float): Float {
            val a = fa - ins
            val b = fb - ins
            return 1f / ((abs(dx) / a).toDouble().pow(4.0) + (abs(dy) / b).toDouble().pow(4.0)).pow(0.25).toFloat()
        }
        fun edge(dx: Float, dy: Float) = min(
            if (abs(dx) > 1e-6f) (W / 2 + 4 * d) / abs(dx) else 1e9f,
            if (abs(dy) > 1e-6f) (H / 2 + 4 * d) / abs(dy) else 1e9f,
        )
        val line = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeCap = Paint.Cap.ROUND }
        for (i in 0 until 60) {
            val major = i % 5 == 0
            if (!major && small) continue // im 1×1 nur die Fünf-Minuten-Striche
            val a = i / 60.0 * 2 * PI
            val dx = sin(a).toFloat()
            val dy = -cos(a).toFloat()
            val r1 = edge(dx, dy)
            val r2 = reach(dx, dy, if (major) maj else mnr)
            line.color = when {
                look.white -> if (major) 0xFFD8D8DC.toInt() else 0xFF55555B.toInt()
                major -> p[i / 12]
                else -> withAlpha(p[i / 12], .45f)
            }
            line.strokeWidth = (if (major) 9f else 3.5f) * u * k
            c.drawLine(cx + dx * r1, cy + dy * r1, cx + dx * r2, cy + dy * r2, line)
        }
        if (look.analogHands) return // Zeiger kommen von Android (AnalogClock), siehe WidgetClock

        val hr = ((now.get(Calendar.HOUR) + now.get(Calendar.MINUTE) / 60f) / 12f)
        val mn = now.get(Calendar.MINUTE) / 60f
        fun hand(turn: Float, len: Float, width: Float) {
            val a = turn * 2 * PI
            line.color = INK
            line.strokeWidth = width
            c.drawLine(cx, cy, cx + sin(a).toFloat() * len, cy - cos(a).toFloat() * len, line)
        }
        val ha = hr * 2 * PI
        val ma = mn * 2 * PI
        val hl = min(215f * u * min(1.25f, k), .5f * reach(sin(ha).toFloat(), -cos(ha).toFloat(), maj))
        hand(hr, hl, 26f * u * k)
        hand(mn, .76f * reach(sin(ma).toFloat(), -cos(ma).toFloat(), maj), 20f * u * k)
        c.drawCircle(cx, cy, 20f * u * k, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = INK })
    }

    // ---------------- Ladebalken C3 ----------------

    private val SEG = mapOf(
        '0' to "abcdef", '1' to "bc", '2' to "abged", '3' to "abgcd", '4' to "fgbc",
        '5' to "afgcd", '6' to "afgedc", '7' to "abc", '8' to "abcdefg", '9' to "abcdfg",
    )

    /** 7-Segment-Ziffer links oben bei (x, y), leicht schräg wie ein Wecker. */
    private fun seg7(c: Canvas, x: Float, y: Float, w: Float, h: Float, t: Float, digit: Char, col: Int) {
        val g = t * .18f
        val hh = h / 2
        fun poly(vararg pts: Float) = Path().apply {
            moveTo(pts[0], pts[1])
            var i = 2
            while (i < pts.size) { lineTo(pts[i], pts[i + 1]); i += 2 }
            close()
        }
        fun hs(px: Float, py: Float, len: Float) = poly(
            px + g, py, px + t / 2 + g, py - t / 2, px + len - t / 2 - g, py - t / 2,
            px + len - g, py, px + len - t / 2 - g, py + t / 2, px + t / 2 + g, py + t / 2,
        )
        fun vs(px: Float, py: Float, len: Float) = poly(
            px, py + g, px + t / 2, py + t / 2 + g, px + t / 2, py + len - t / 2 - g,
            px, py + len - g, px - t / 2, py + len - t / 2 - g, px - t / 2, py + t / 2 + g,
        )
        val parts = mapOf(
            'a' to hs(0f, 0f, w), 'b' to vs(w, 0f, hh), 'c' to vs(w, hh, hh), 'd' to hs(0f, h, w),
            'e' to vs(0f, hh, hh), 'f' to vs(0f, 0f, hh), 'g' to hs(0f, hh, w),
        )
        val on = SEG[digit] ?: ""
        val sk = .08f
        val m = Matrix().apply {
            setValues(floatArrayOf(1f, -sk, x + sk * h / 2, 0f, 1f, y, 0f, 0f, 1f))
        }
        val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        for ((key, path) in parts) {
            path.transform(m)
            paint.color = if (key in on) col else 0x0DFFFFFF
            c.drawPath(path, paint)
        }
    }

    /** Abgerundetes Rechteck, ab oben Mitte im Uhrzeigersinn (dort beginnen die Balken). */
    private fun frame(W: Float, H: Float, ins: Float, R: Float): Path {
        val x0 = ins
        val y0 = ins
        val x1 = W - ins
        val y1 = H - ins
        val r = max(2f, min(R - ins, min((x1 - x0) / 2, (y1 - y0) / 2)))
        return Path().apply {
            moveTo(W / 2, y0)
            lineTo(x1 - r, y0)
            arcTo(RectF(x1 - 2 * r, y0, x1, y0 + 2 * r), -90f, 90f)
            lineTo(x1, y1 - r)
            arcTo(RectF(x1 - 2 * r, y1 - 2 * r, x1, y1), 0f, 90f)
            lineTo(x0 + r, y1)
            arcTo(RectF(x0, y1 - 2 * r, x0 + 2 * r, y1), 90f, 90f)
            lineTo(x0, y0 + r)
            arcTo(RectF(x0, y0, x0 + 2 * r, y0 + 2 * r), 180f, 90f)
            close()
        }
    }

    private fun drawLoadbar(context: Context, c: Canvas, W: Float, H: Float, d: Float, cw: Int, ch: Int, look: Look, now: Calendar) {
        val p = look.palette
        val s = min(W, H)
        val k = (300f * d / s).coerceIn(1f, 2.2f)
        val u = s / 900f * k
        val R = min(24f * d, min(W, H) / 2.6f)
        val oi = max(5f * d, 30f * u)
        val ii = oi + max(5f * d, 32f * u)
        val outer = frame(W, H, oi, R + 2)
        val inner = frame(W, H, ii, R + 2)
        val hf = (now.get(Calendar.MINUTE) + now.get(Calendar.SECOND) / 60f) / 60f
        // Innen im Standby die Sekunden; ein Widget zeichnet nur minütlich, darum hier die Stunden
        val inF = ((now.get(Calendar.HOUR) + now.get(Calendar.MINUTE) / 60f) / 12f)

        val stroke = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE }
        stroke.color = 0x14FFFFFF; stroke.strokeWidth = 18f * u
        c.drawPath(outer, stroke)
        stroke.color = 0x10FFFFFF; stroke.strokeWidth = 7f * u
        c.drawPath(inner, stroke)

        // Äußerer Balken im Verlauf p0 -> p1 -> p2, in 60 Stücken
        val om = PathMeasure(outer, false)
        val oL = om.length
        stroke.strokeWidth = 18f * u
        stroke.strokeCap = Paint.Cap.BUTT
        val n = 60
        for (i in 0 until n) {
            val f = i / n.toFloat()
            if (f >= hf) break
            val col = if (f < .49f) mix(p[0], p[1], f / .49f) else mix(p[1], p[2], min(1f, (f - .49f) / .49f))
            stroke.color = col or (0xFF shl 24) // deckend, sonst Nähte zwischen den Stücken
            val seg = Path()
            om.getSegment(f * oL, min(hf, f + 1f / n + .002f) * oL, seg, true)
            c.drawPath(seg, stroke)
        }

        // Striche am inneren Rahmen
        val im = PathMeasure(inner, false)
        val iL = im.length
        val pos = FloatArray(2)
        val tan = FloatArray(2)
        val tick = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeCap = Paint.Cap.ROUND }
        for (i in 0 until 60) {
            val major = i % 5 == 0
            if (!major && s < 150f * d) continue // kleine Widgets: nur die Fünf-Minuten-Striche
            im.getPosTan(i / 60f * iL, pos, tan)
            val nx = -tan[1]
            val ny = tan[0]
            val d1 = 18f * u * .7f
            val d2 = (if (major) 52f else 34f) * u * .8f
            tick.color = if (major) 0xFFD8D8DC.toInt() else 0xFF55555B.toInt()
            tick.strokeWidth = (if (major) 7f else 3f) * u * .8f
            c.drawLine(pos[0] + nx * d1, pos[1] + ny * d1, pos[0] + nx * d2, pos[1] + ny * d2, tick)
        }

        // Im 1×1 ist kein Platz für Ziffern: nur Balken und Striche
        if (cw == 1 && ch == 1) {
            drawInnerBar(c, im, iL, inF, stroke, p, u)
            return
        }

        // Ziffern: breit in einer Zeile, sonst gestapelt, 1×n jede Ziffer eine Zeile.
        // Größe wie in der App: Ziffernhöhe ein knappes Drittel der kurzen Seite
        // (290 von 900), damit sie bei großen Widgets nicht bis an den Rand reichen.
        val app = s * APP_DIGIT / 290f
        val str = timeDigits(context, now)
        val cols = intArrayOf(p[0], p[1], p[3], p[4])
        val dot = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = p[2] }
        val m = ii + 56f * u * .8f + 4f * d
        val aw = W - 2 * m
        val ah = H - 2 * m
        when {
            cw == 1 && ch >= 3 -> {
                val sc = min(aw / 175f, ah / (4 * 330f + 120f))
                val dw = 145 * sc; val dh = 290 * sc; val tt = 28 * sc; val vg = 40 * sc
                var y = H / 2 - (4 * dh + 3 * vg + 80 * sc) / 2
                for (i in 0 until 4) {
                    seg7(c, W / 2 - dw / 2 + tt / 2, y, dw, dh, tt, str[i], cols[i])
                    y += dh + vg
                    if (i == 1) { c.drawCircle(W / 2, y + 20 * sc, tt * .6f, dot); y += 80 * sc }
                }
            }
            aw / ah >= 1.3f -> {
                val sc = minOf(aw / 790f, ah / 300f, app)
                val dw = 145 * sc; val dh = 290 * sc; val tt = 28 * sc; val gp = 44 * sc; val colw = 58 * sc
                var x = W / 2 - (4 * dw + 3 * gp + colw) / 2 + tt / 2
                val y = H / 2 - dh / 2
                for (i in 0 until 4) {
                    seg7(c, x, y, dw, dh, tt, str[i], cols[i])
                    x += dw + gp
                    if (i == 1) {
                        for (f in floatArrayOf(.3f, .7f)) c.drawCircle(x + colw / 2 - gp / 2 - 6 * sc, y + dh * f, tt * .55f, dot)
                        x += colw
                    }
                }
            }
            else -> {
                val sc = minOf(aw / 360f, ah / 650f, app)
                val dw = 145 * sc; val dh = 290 * sc; val tt = max(1.6f, 28 * sc); val gp = 44 * sc; val vg = 60 * sc
                val x0 = W / 2 - (2 * dw + gp) / 2 + tt / 2
                val y0 = H / 2 - (2 * dh + vg) / 2
                for (i in 0 until 4) seg7(c, x0 + (i % 2) * (dw + gp), y0 + (if (i > 1) dh + vg else 0f), dw, dh, tt, str[i], cols[i])
            }
        }

        drawInnerBar(c, im, iL, inF, stroke, p, u)
    }

    /** Ziffernhöhe in der App im Verhältnis zur kurzen Bildschirmseite. */
    private const val APP_DIGIT = 290f / 900f

    /** Innerer Balken über den Strichen. */
    private fun drawInnerBar(c: Canvas, im: PathMeasure, iL: Float, inF: Float, stroke: Paint, p: IntArray, u: Float) {
        if (inF <= .002f) return
        stroke.color = p[4]
        stroke.strokeWidth = 7f * u
        stroke.strokeCap = Paint.Cap.ROUND
        val seg = Path()
        im.getSegment(0f, inF * iL, seg, true)
        c.drawPath(seg, stroke)
    }

    // ---------------- Farben ----------------

    private fun withAlpha(c: Int, f: Float) = Color.argb((Color.alpha(c) * f).roundToInt(), Color.red(c), Color.green(c), Color.blue(c))

    private fun mix(a: Int, b: Int, t: Float): Int {
        fun ch(x: Int, y: Int) = (x + (y - x) * t).roundToInt()
        return Color.argb(
            ch(Color.alpha(a), Color.alpha(b)), ch(Color.red(a), Color.red(b)),
            ch(Color.green(a), Color.green(b)), ch(Color.blue(a), Color.blue(b)),
        )
    }

    /** Palette wie im Standby mit Deckkraft 0xdd; „Weiß“ (keine Palette) überall #ffffffdd. */
    fun paletteColors(index: Int): IntArray =
        if (index !in DisplaySettings.PALETTES.indices) IntArray(5) { 0xDDFFFFFF.toInt() }
        else IntArray(5) { (DisplaySettings.PALETTES[index].colors[it] and 0xFFFFFF) or (0xDD shl 24) }
}
