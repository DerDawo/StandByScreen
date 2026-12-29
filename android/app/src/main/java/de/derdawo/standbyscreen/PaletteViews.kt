package de.derdawo.standbyscreen

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RadialGradient
import android.graphics.Shader
import android.graphics.SweepGradient
import android.os.Bundle
import android.view.MotionEvent
import android.view.View
import android.view.accessibility.AccessibilityNodeInfo
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin

/** Fünf Farben als Felder nebeneinander, außen abgerundet. */
class PaletteStrip(context: Context) : View(context) {
    var colors: IntArray = IntArray(5)
        set(v) { if (!field.contentEquals(v)) { field = v; invalidate() } }

    private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val clip = Path()

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        val r = 8 * resources.displayMetrics.density
        clip.reset()
        clip.addRoundRect(0f, 0f, w.toFloat(), h.toFloat(), r, r, Path.Direction.CW)
    }

    override fun onDraw(c: Canvas) {
        c.clipPath(clip)
        val w = width / 5f
        colors.forEachIndexed { i, color ->
            paint.color = color
            // etwas überlappen, damit zwischen den Feldern keine Naht durchscheint
            c.drawRect(i * w, 0f, if (i == 4) width.toFloat() else (i + 1) * w + 1, height.toFloat(), paint)
        }
    }
}

/**
 * Farbkreis: Ziehen dreht die Grundfarbe (großer Punkt außen), die kleinen Punkte zeigen,
 * wo die fünf Farben der Palette liegen (helle weiter innen).
 */
class PaletteWheel(context: Context) : View(context) {
    var onHue: ((Float) -> Unit)? = null
    private var hue = 0f
    private var dots: List<Lch> = emptyList()

    private val d = resources.displayMetrics.density
    private val wheel = Paint(Paint.ANTI_ALIAS_FLAG)
    private val glow = Paint(Paint.ANTI_ALIAS_FLAG)
    private val fill = Paint(Paint.ANTI_ALIAS_FLAG)
    private val ring = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        color = Color.WHITE
        strokeWidth = 3 * d
        setShadowLayer(3 * d, 0f, d, 0xAA000000.toInt())
    }

    init {
        isFocusable = true
    }

    fun show(recipe: PaletteRecipe) {
        hue = recipe.hue
        dots = List(5) { recipe.at(it) }
        contentDescription = context.getString(R.string.wheel_a11y, hue.roundToInt())
        invalidate()
    }

    override fun onMeasure(widthSpec: Int, heightSpec: Int) {
        val size = min(MeasureSpec.getSize(widthSpec), (240 * d).toInt())
        setMeasuredDimension(size, size)
    }

    private fun radius() = width / 2f - 4 * d

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        val c = w / 2f
        wheel.shader = SweepGradient(c, c, IntArray(25) { base(it * 15f) }, null)
        glow.shader = RadialGradient(c, c, radius() * .88f, Color.WHITE, 0x00FFFFFF, Shader.TileMode.CLAMP)
    }

    private fun base(h: Float) = Lch(.75f, .17f, h).toColor()

    override fun onDraw(c: Canvas) {
        val m = width / 2f
        // SweepGradient beginnt rechts, 0 Grad soll oben liegen
        c.save()
        c.rotate(-90f, m, m)
        c.drawCircle(m, m, radius(), wheel)
        c.restore()
        c.drawCircle(m, m, radius(), glow)
        dots.forEach { dot(c, it.h, (.36f + (1 - it.l) * 1.7f).coerceIn(.4f, .88f), 11 * d, it.toColor()) }
        dot(c, hue, .88f, 16 * d, base(hue))
    }

    private fun dot(c: Canvas, h: Float, at: Float, size: Float, color: Int) {
        val a = Math.toRadians(h.toDouble())
        val x = width / 2f + radius() * at * sin(a).toFloat()
        val y = width / 2f - radius() * at * cos(a).toFloat()
        fill.color = color
        c.drawCircle(x, y, size, ring)
        c.drawCircle(x, y, size, fill)
    }

    @SuppressLint("ClickableViewAccessibility") // Bedienhilfen drehen über performAccessibilityAction
    override fun onTouchEvent(e: MotionEvent): Boolean {
        when (e.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                val dx = e.x - width / 2f
                val dy = e.y - height / 2f
                // Neben dem Kreis darf man die Seite weiter scrollen
                if (dx * dx + dy * dy > width * width / 4f) return false
                parent.requestDisallowInterceptTouchEvent(true)
                turn(e)
            }
            MotionEvent.ACTION_MOVE -> turn(e)
        }
        return true
    }

    private fun turn(e: MotionEvent) {
        val a = Math.toDegrees(atan2((e.x - width / 2f).toDouble(), (height / 2f - e.y).toDouble()))
        onHue?.invoke(a.toFloat().mod(360f))
    }

    override fun onInitializeAccessibilityNodeInfo(info: AccessibilityNodeInfo) {
        super.onInitializeAccessibilityNodeInfo(info)
        info.className = "android.widget.SeekBar"
        info.addAction(AccessibilityNodeInfo.AccessibilityAction.ACTION_SCROLL_FORWARD)
        info.addAction(AccessibilityNodeInfo.AccessibilityAction.ACTION_SCROLL_BACKWARD)
    }

    override fun performAccessibilityAction(action: Int, args: Bundle?): Boolean {
        val step = when (action) {
            AccessibilityNodeInfo.ACTION_SCROLL_FORWARD -> 10f
            AccessibilityNodeInfo.ACTION_SCROLL_BACKWARD -> -10f
            else -> return super.performAccessibilityAction(action, args)
        }
        onHue?.invoke((hue + step).mod(360f))
        return true
    }
}
