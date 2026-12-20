package de.derdawo.standbyscreen

import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Typeface
import android.view.View

/**
 * Vorschau der Nunito-Uhr in den Uhr-Stilen: wie im Standby überlagern sich die Ziffern
 * (negative Ränder in ClockNunito.css), jede leicht gedreht und in ihrer Palettenfarbe,
 * mit dunklem Schatten, damit die Kanten der überlagerten Ziffern sichtbar bleiben.
 * [tint] färbt alles einheitlich (für einen abgewählten Stil).
 */
class NunitoPreview(context: Context, typeface: Typeface?, private val tint: Int?) : View(context) {

    private val chars = arrayOf("2", "1", ":", "4", "7")
    private val rotations = floatArrayOf(-7f, 6f, -4f, 8f, -6f)
    /** Vorschub je Zeichen in em: Ziffern 0,6em und Doppelpunkt 0,272em abzüglich der Überlappung. */
    private val advance = floatArrayOf(.4f, .4f, .1f, .4f, .4f)

    private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        this.typeface = typeface ?: Typeface.DEFAULT_BOLD
        textAlign = Paint.Align.CENTER
    }

    override fun onDraw(canvas: Canvas) {
        val fs = height * .95f
        paint.textSize = fs
        val d = resources.displayMetrics.density
        paint.setShadowLayer(3f * d, .6f * d, .6f * d, 0xCC000000.toInt())
        val colors = DisplaySettings.PALETTES[0].colors
        val total = advance.sum() * fs
        var x = (width - total) / 2
        // Ziffern sitzen mittig: Grundlinie so, dass die Ziffernhöhe (ca. 0,7em) zentriert ist.
        val baseline = height / 2f + fs * .35f
        for (i in chars.indices) {
            val cx = x + advance[i] * fs / 2
            paint.color = tint ?: colors[i]
            canvas.save()
            canvas.rotate(rotations[i], cx, height / 2f)
            canvas.drawText(chars[i], cx, baseline - if (i == 2) fs * .04f else 0f, paint)
            canvas.restore()
            x += advance[i] * fs
        }
    }
}
