package de.derdawo.standbyscreen

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.view.View

/** Bento-Layout als kleiner Bildschirm (20:9) für die Auswahl in den Einstellungen. */
class BentoPreview(context: Context, private val layout: DisplaySettings.BentoLayout, private val tint: Int) : View(context) {

    private val paint = Paint(Paint.ANTI_ALIAS_FLAG)

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val w = MeasureSpec.getSize(widthMeasureSpec)
        setMeasuredDimension(w, w * 9 / 20)
    }

    override fun onDraw(canvas: Canvas) {
        val d = resources.displayMetrics.density
        paint.color = Color.BLACK
        canvas.drawRoundRect(0f, 0f, width.toFloat(), height.toFloat(), 8 * d, 8 * d, paint)
        val pad = 4 * d
        val gap = 2.5f * d
        // Ein Feld samt Abstand, das Raster hat 4 × 2 Felder
        val cellW = (width - 2 * pad + gap) / 4
        val cellH = (height - 2 * pad + gap) / 2
        paint.color = tint
        layout.boxes.forEach { b ->
            val x = pad + b.col * cellW
            val y = pad + b.row * cellH
            canvas.drawRoundRect(x, y, x + b.w * cellW - gap, y + b.h * cellH - gap, 4 * d, 4 * d, paint)
        }
    }
}
