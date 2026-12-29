package de.derdawo.standbyscreen

import android.app.Activity
import android.appwidget.AppWidgetManager
import android.content.Intent
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.SeekBar
import android.widget.TextView
import kotlin.math.min

/**
 * „Widget bearbeiten“ (#30): Deckkraft des schwarzen Hintergrunds (0 % = transparent) und
 * Farbpalette (wie in der App oder fest für dieses Widget). Öffnet sich beim Hinzufügen
 * (bis Android 11) bzw. über lange drücken › Bearbeiten (ab Android 12).
 */
class WidgetConfigActivity : Activity() {

    private lateinit var ui: Ui
    private lateinit var prefs: WidgetPrefs
    private lateinit var clock: DisplaySettings
    private var id = AppWidgetManager.INVALID_APPWIDGET_ID
    private var style = 0
    private var opacity = 100
    private var palette = WidgetPrefs.PALETTE_APP
    private lateinit var preview: ImageView
    private lateinit var opacityLabel: TextView
    private lateinit var paletteList: LinearLayout

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        id = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID)
        // Zurück ohne „Fertig“ = abbrechen (beim Hinzufügen wird das Widget dann nicht angelegt)
        setResult(RESULT_CANCELED, Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id))
        if (id == AppWidgetManager.INVALID_APPWIDGET_ID) { finish(); return }

        ui = Ui(this)
        prefs = WidgetPrefs(this)
        style = WidgetClock.styleOf(this, id)
        opacity = prefs.opacity(id)
        clock = DisplaySettings(this)
        palette = prefs.palette(id).takeIf { it == WidgetPrefs.PALETTE_WHITE || clock.paletteColors(it) != null } ?: WidgetPrefs.PALETTE_APP

        val content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(ui.dp(16), 0, ui.dp(16), ui.dp(24))
        }

        // Vorschau auf einem dunklen „Hintergrundbild“, damit die Deckkraft sichtbar ist
        preview = ImageView(this).apply { scaleType = ImageView.ScaleType.FIT_CENTER }
        content.addView(FrameLayout(this).apply {
            background = GradientDrawable(
                GradientDrawable.Orientation.TL_BR,
                intArrayOf(Color.rgb(58, 90, 138), Color.rgb(26, 29, 38), Color.rgb(122, 61, 106))
            ).apply { cornerRadius = ui.dp(24).toFloat() }
            setPadding(ui.dp(24), ui.dp(24), ui.dp(24), ui.dp(24))
            addView(preview, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ui.dp(180)))
        }, ui.lp(top = 4))

        content.addView(ui.groupTitle(getString(R.string.background)))
        val bgCard = ui.card()
        content.addView(bgCard)
        opacityLabel = ui.text("", 15f)
        bgCard.addView(LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(ui.dp(16), ui.dp(16), ui.dp(16), 0)
            addView(ImageView(this@WidgetConfigActivity).apply {
                setImageResource(R.drawable.ic_eye)
                imageTintList = android.content.res.ColorStateList.valueOf(Ui.TEXT_DIM)
            }, LinearLayout.LayoutParams(ui.dp(22), ui.dp(22)).apply { rightMargin = ui.dp(16) })
            addView(opacityLabel)
        })
        bgCard.addView(SeekBar(this).apply {
            max = 20 // Schritte zu 5 %
            progress = opacity / 5
            setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                override fun onProgressChanged(s: SeekBar, value: Int, fromUser: Boolean) {
                    opacity = value * 5
                    refresh()
                }
                override fun onStartTrackingTouch(s: SeekBar) {}
                override fun onStopTrackingTouch(s: SeekBar) {}
            })
        }, ui.lp(top = 8).apply { leftMargin = ui.dp(8); rightMargin = ui.dp(8); bottomMargin = ui.dp(16) })
        content.addView(ui.note(getString(R.string.background_note)))

        content.addView(ui.groupTitle(getString(R.string.color_palette)))
        paletteList = ui.card()
        content.addView(paletteList)

        content.addView(ui.primaryButton(getString(R.string.done)) { save() }, ui.lp(top = 24).apply { height = ui.dp(52) })

        setContentView(LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.BLACK)
            fitsSystemWindows = true
            addView(ui.pageHeader(getString(R.string.edit_widget, DisplaySettings.FONTS[style]?.let(::getString).orEmpty())) { finish() })
            addView(ScrollView(this@WidgetConfigActivity).apply {
                isVerticalScrollBarEnabled = false
                addView(content)
            }, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
        })
        refresh()
    }

    private fun refresh() {
        opacityLabel.text = getString(if (opacity == 0) R.string.opacity_transparent else R.string.opacity, Lang.percent(this, opacity))
        buildPalettes()
        val manager = AppWidgetManager.getInstance(this)
        val o = manager.getAppWidgetOptions(id)
        val w = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0).takeIf { it > 0 } ?: 220
        val h = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0).takeIf { it > 0 } ?: 110
        val base = WidgetClock.look(this, id, style, advance = false, opacity = opacity, palette = palette)
        // In der Vorschau die Zeiger der Analoguhr mitzeichnen (im Widget macht das Android)
        val look = WidgetDraw.Look(base.palette, base.white, base.rotations, base.opacity, analogHands = false)
        val scale = min(1f, min(320f / w, 180f / h))
        preview.setImageBitmap(WidgetClock.bitmap(this, style, w * scale, h * scale, look))
    }

    private fun buildPalettes() {
        paletteList.removeAllViews()
        val options = listOf(WidgetPrefs.PALETTE_APP to getString(R.string.like_app)) +
            clock.customPalettes.map { it.id to it.name } +
            DisplaySettings.PALETTES.mapIndexed { i, p -> i to getString(p.name) } +
            listOf(WidgetPrefs.PALETTE_WHITE to getString(R.string.palette_white))
        options.forEachIndexed { n, (value, name) ->
            if (n > 0) paletteList.addView(ui.divider(), LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 1))
            paletteList.addView(paletteRow(value, name, value == palette))
        }
    }

    private fun paletteRow(value: Int, name: String, selected: Boolean) = LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        minimumHeight = ui.dp(52)
        setPadding(ui.dp(16), ui.dp(8), ui.dp(16), ui.dp(8))
        background = ui.rowRipple()
        isClickable = true
        isFocusable = true
        setOnClickListener { palette = value; refresh() }
        val colors: IntArray? = when (value) {
            WidgetPrefs.PALETTE_APP -> null
            WidgetPrefs.PALETTE_WHITE -> IntArray(5) { Color.WHITE }
            else -> clock.paletteColors(value)
        }
        addView(LinearLayout(this@WidgetConfigActivity).apply {
            orientation = LinearLayout.HORIZONTAL
            colors?.forEach { c ->
                addView(View(this@WidgetConfigActivity).apply { background = ui.rounded(c, 3) },
                    LinearLayout.LayoutParams(ui.dp(9), ui.dp(16)).apply { rightMargin = ui.dp(2) })
            }
        }, LinearLayout.LayoutParams(ui.dp(56), ViewGroup.LayoutParams.WRAP_CONTENT))
        addView(ui.text(if (value == WidgetPrefs.PALETTE_APP) getString(R.string.like_app_note) else name, 15f),
            LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        if (selected) addView(ui.text("✓", 18f, Ui.ACCENT_TEXT, bold = true))
        contentDescription = if (selected) getString(R.string.a11y_selected, name) else name
    }

    private fun save() {
        prefs.save(id, opacity, palette)
        WidgetClock.update(this, AppWidgetManager.getInstance(this), id, style, advance = true)
        WidgetClock.schedule(this)
        setResult(RESULT_OK, Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id))
        finish()
    }
}
