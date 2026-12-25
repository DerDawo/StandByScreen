package de.derdawo.standbyscreen

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.res.ColorStateList
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.InsetDrawable
import android.graphics.drawable.RippleDrawable
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.text.Editable
import android.text.InputFilter
import android.text.TextUtils
import android.text.TextWatcher
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.inputmethod.EditorInfo
import android.widget.EditText
import android.widget.HorizontalScrollView
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.SeekBar
import android.widget.TextView
import android.widget.Toast
import android.window.OnBackInvokedDispatcher
import org.json.JSONObject
import kotlin.math.roundToInt
import kotlin.random.Random

/**
 * Editor für eigene Farbpaletten: Vorschlag oder Grundfarbe wählen, Harmonie und Stimmung
 * leiten daraus fünf Farben ab ([PaletteRecipe]), danach lässt sich jede einzeln ändern.
 * Die Vorschau oben zeichnet dieselbe Uhr wie die Widgets.
 */
class PaletteActivity : Activity() {

    companion object {
        private const val EXTRA_ID = "id"
        private const val STATE_PALETTE = "palette"
        private const val STATE_SLOT = "slot"
        private const val STATE_STYLE = "style"
        private const val STATE_TOUCHED = "touched"
        private const val STATE_DIRTY = "dirty"
        private val SLOTS = listOf("Stunde, erste Ziffer", "Stunde, zweite Ziffer", "Doppelpunkt", "Minute, erste Ziffer", "Minute, zweite Ziffer")
        private val STYLES = listOf(0, WidgetDraw.ANALOG_INDEX, DisplaySettings.LOADBAR_INDEX)
        private val ROTATIONS = floatArrayOf(-6f, 5f, 0f, 7f, -4f)

        /** [id] = eigene Palette zum Bearbeiten, ohne Angabe eine neue. */
        fun intent(context: Context, id: Int = 0) = Intent(context, PaletteActivity::class.java).putExtra(EXTRA_ID, id)
    }

    private lateinit var ui: Ui
    private lateinit var clock: DisplaySettings
    private lateinit var recipe: PaletteRecipe
    /** 0 = neu. Nicht „id“, das wäre in den View-Blöcken deren eigene. */
    private var paletteId = 0
    private var active = true
    private var name = ""
    /** Name selbst getippt: dann nicht mehr automatisch benennen. */
    private var nameTouched = false
    private var dirty = false
    private var slot = -1
    private var style = 0
    private var lastBack = -10_000L
    private var lastDelete = -10_000L
    /** Beim Auffrischen gesetzt, damit Regler und Namensfeld nicht als Eingabe zählen. */
    private var refreshing = false

    private lateinit var preview: ImageView
    private lateinit var wheel: PaletteWheel
    private lateinit var nameField: EditText
    private lateinit var fine: LinearLayout
    private lateinit var fineHint: TextView
    private lateinit var hueBar: ColorBar
    private lateinit var chromaBar: ColorBar
    private lateinit var lightBar: ColorBar
    private lateinit var toLeft: View
    private lateinit var toRight: View
    private lateinit var auto: View
    private val styleTabs = ArrayList<TextView>()
    private val harmonyTiles = ArrayList<Tile>()
    private val moodTiles = ArrayList<Tile>()
    private val ideaTiles = ArrayList<Tile>()
    private val slotViews = ArrayList<TextView>()

    private class Tile(val view: View, val background: GradientDrawable, val strip: PaletteStrip)
    private class ColorBar(val label: TextView, val bar: SeekBar, val track: GradientDrawable)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        ui = Ui(this)
        clock = DisplaySettings(this)
        paletteId = intent.getIntExtra(EXTRA_ID, 0)
        val stored = savedInstanceState?.getString(STATE_PALETTE)
            ?.let { s -> runCatching { CustomPalette.fromJson(JSONObject(s)) }.getOrNull() }
            ?: clock.customPalettes.firstOrNull { it.id == paletteId }
        if (stored == null) paletteId = 0 // neu, oder inzwischen gelöscht
        recipe = stored?.recipe ?: PaletteRecipe()
        name = stored?.name ?: PaletteRecipe.IDEAS[0].label
        active = stored?.active ?: true
        nameTouched = savedInstanceState?.getBoolean(STATE_TOUCHED) ?: (stored != null)
        slot = savedInstanceState?.getInt(STATE_SLOT) ?: -1
        style = savedInstanceState?.getInt(STATE_STYLE) ?: 0
        dirty = savedInstanceState?.getBoolean(STATE_DIRTY) ?: false

        val landscape = resources.configuration.orientation == Configuration.ORIENTATION_LANDSCAPE
        val match = ViewGroup.LayoutParams.MATCH_PARENT
        val wrap = ViewGroup.LayoutParams.WRAP_CONTENT

        // Vorschau und Uhr-Auswahl bleiben stehen, darunter (quer: daneben) scrollt der Rest
        preview = ImageView(this).apply {
            scaleType = ImageView.ScaleType.FIT_CENTER
            background = ui.rounded(Color.BLACK, 20).apply { setStroke(ui.dp(1), Ui.DIVIDER) }
            clipToOutline = true
        }
        val top = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(ui.dp(16), 0, ui.dp(16), 0)
            addView(preview, LinearLayout.LayoutParams(match, ui.dp(160)))
            addView(LinearLayout(this@PaletteActivity).apply {
                STYLES.forEach { s ->
                    val tab = ui.text(DisplaySettings.FONTS[s].orEmpty(), 13f).apply {
                        gravity = Gravity.CENTER
                        setPadding(ui.dp(14), 0, ui.dp(14), 0)
                        setOnClickListener { style = s; refresh() }
                    }
                    styleTabs += tab
                    addView(tab, LinearLayout.LayoutParams(wrap, ui.dp(40)))
                }
            }, ui.lp(top = 4))
        }
        val content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(ui.dp(16), 0, ui.dp(16), ui.dp(32))
            // fängt den Fokus, damit nicht gleich die Tastatur für den Namen aufgeht
            isFocusableInTouchMode = true
        }
        build(content)
        val scroll = ScrollView(this).apply {
            isVerticalScrollBarEnabled = false
            addView(content)
        }
        val body = LinearLayout(this).apply {
            orientation = if (landscape) LinearLayout.HORIZONTAL else LinearLayout.VERTICAL
            if (landscape) {
                addView(top, LinearLayout.LayoutParams(0, wrap, 1f))
                addView(scroll, LinearLayout.LayoutParams(0, match, 1f))
            } else {
                addView(top, LinearLayout.LayoutParams(match, wrap))
                addView(scroll, LinearLayout.LayoutParams(match, 0, 1f))
            }
        }
        setContentView(LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.BLACK)
            fitsSystemWindows = true
            addView(ui.pageHeader(if (paletteId == 0) "Neue Palette" else "Palette bearbeiten") { back() }.apply {
                addView(ui.tonalButton("Überraschen") { surprise() })
            })
            addView(body, LinearLayout.LayoutParams(match, 0, 1f))
        })
        if (Build.VERSION.SDK_INT >= 33) {
            onBackInvokedDispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT) { back() }
        }
        refresh()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        outState.putString(STATE_PALETTE, CustomPalette(paletteId, name, active, recipe).toJson().toString())
        outState.putInt(STATE_SLOT, slot)
        outState.putInt(STATE_STYLE, style)
        outState.putBoolean(STATE_TOUCHED, nameTouched)
        outState.putBoolean(STATE_DIRTY, dirty)
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() = back()

    /** Ungespeichertes geht erst beim zweiten Zurück verloren. */
    private fun back() {
        val now = SystemClock.elapsedRealtime()
        if (!dirty || now - lastBack < 4000) { finish(); return }
        lastBack = now
        Toast.makeText(this, "Noch nicht gespeichert. Zum Verwerfen nochmal zurück.", Toast.LENGTH_SHORT).show()
    }

    // ---- Aufbau ----

    private fun build(content: LinearLayout) {
        content.addView(ui.groupTitle("Vorschläge").apply { setPadding(ui.dp(8), ui.dp(12), ui.dp(8), ui.dp(8)) })
        content.addView(HorizontalScrollView(this).apply {
            isHorizontalScrollBarEnabled = false
            addView(LinearLayout(this@PaletteActivity).apply {
                PaletteRecipe.IDEAS.forEach { idea ->
                    val t = tile(idea.label, null) {
                        recipe.apply(idea)
                        slot = -1
                        changed(idea.label)
                    }
                    t.strip.colors = PaletteRecipe(idea.hue, idea.harmony, idea.mood).colors()
                    ideaTiles += t
                    addView(t.view, LinearLayout.LayoutParams(ui.dp(104), ViewGroup.LayoutParams.WRAP_CONTENT).apply { rightMargin = ui.dp(8) })
                }
            })
        })

        content.addView(ui.groupTitle("Grundfarbe"))
        wheel = PaletteWheel(this).apply { onHue = { recipe.hue = it; changed() } }
        content.addView(ui.card().apply {
            gravity = Gravity.CENTER_HORIZONTAL
            setPadding(ui.dp(16), ui.dp(16), ui.dp(16), ui.dp(12))
            addView(wheel, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT))
            addView(ui.note("Der große Punkt ist deine Grundfarbe, die anderen folgen der Harmonie.").apply { gravity = Gravity.CENTER })
        })

        content.addView(ui.groupTitle("Harmonie"))
        grid(content, PaletteRecipe.HARMONIES.mapIndexed { i, h ->
            tile(h.label, h.summary) { recipe.harmony = i; changed() }.also { harmonyTiles += it }
        }, 2)

        content.addView(ui.groupTitle("Stimmung"))
        grid(content, PaletteRecipe.MOODS.mapIndexed { i, m ->
            tile(m.label, null) { recipe.mood = i; changed() }.also { moodTiles += it }
        }, 4)

        content.addView(ui.groupTitle("Feinschliff"))
        content.addView(ui.card().apply {
            setPadding(ui.dp(12), ui.dp(14), ui.dp(12), ui.dp(12))
            addView(LinearLayout(this@PaletteActivity).apply {
                SLOTS.indices.forEach { i ->
                    val v = ui.text("", 16f, Color.BLACK, bold = true).apply {
                        gravity = Gravity.CENTER
                        setOnClickListener { slot = if (slot == i) -1 else i; refresh() }
                    }
                    slotViews += v
                    addView(v, LinearLayout.LayoutParams(0, ui.dp(56), 1f).apply { leftMargin = ui.dp(4); rightMargin = ui.dp(4) })
                }
            })
            fineHint = ui.note("Farbe antippen, um sie frei zu ändern.").apply { gravity = Gravity.CENTER }
            addView(fineHint, ui.lp())
            fine = LinearLayout(this@PaletteActivity).apply {
                orientation = LinearLayout.VERTICAL
                hueBar = colorBar(this, "Farbton", 359) { v, old -> old.copy(h = v.toFloat(), c = maxOf(old.c, .02f)) }
                chromaBar = colorBar(this, "Sättigung", 100) { v, old -> old.copy(c = v / 100f * Lch.MAX_C) }
                lightBar = colorBar(this, "Helligkeit", 100) { v, old -> old.copy(l = Lch.MIN_L + v / 100f * (Lch.MAX_L - Lch.MIN_L)) }
                toLeft = ui.textButton("Nach links") { move(-1) }
                toRight = ui.textButton("Nach rechts") { move(1) }
                auto = ui.textButton("Automatisch") { recipe.pin(slot, null); changed() }
                addView(LinearLayout(this@PaletteActivity).apply {
                    addView(toLeft)
                    addView(toRight)
                    addView(View(this@PaletteActivity), LinearLayout.LayoutParams(0, 1, 1f))
                    addView(auto)
                }, ui.lp(top = 4))
                addView(ui.note("Geänderte Farben (●) bleiben fest, auch wenn du Harmonie oder Stimmung wechselst."))
            }
            addView(fine, ui.lp())
        })

        content.addView(ui.groupTitle("Name"))
        nameField = EditText(this).apply {
            setText(name)
            setTextColor(Ui.TEXT)
            textSize = 15f
            isSingleLine = true
            imeOptions = EditorInfo.IME_ACTION_DONE
            contentDescription = "Name der Palette"
            filters = arrayOf(InputFilter.LengthFilter(CustomPalette.MAX_NAME))
            background = ui.rounded(Ui.CARD, 20)
            setPadding(ui.dp(16), 0, ui.dp(16), 0)
            isSaveEnabled = false // steht schon in STATE_PALETTE
            addTextChangedListener(object : TextWatcher {
                override fun afterTextChanged(s: Editable) {
                    if (refreshing) return
                    name = s.toString()
                    nameTouched = true
                    dirty = true
                }
                override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
                override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {}
            })
        }
        content.addView(nameField, ui.lp().apply { height = ui.dp(56) })

        content.addView(ui.primaryButton("Speichern") { save() }, ui.lp(top = 16).apply { height = ui.dp(52) })
        if (paletteId != 0) {
            lateinit var delete: TextView
            delete = ui.textButton("Palette löschen") {
                val now = SystemClock.elapsedRealtime()
                if (now - lastDelete < 4000) {
                    clock.deleteCustomPalette(paletteId)
                    WidgetClock.updateAll(this, advance = false)
                    finish()
                } else {
                    lastDelete = now
                    delete.text = "Zum Löschen nochmal tippen"
                    delete.postDelayed({ delete.text = "Palette löschen" }, 4000)
                }
            }
            delete.setTextColor(Ui.ERROR)
            content.addView(delete, ui.lp(top = 8, wrap = true).apply { gravity = Gravity.CENTER_HORIZONTAL })
        }
    }

    /** Auswahlkachel: Farbstreifen, Name und optional eine Erklärung. */
    private fun tile(label: String, summary: String?, onClick: () -> Unit): Tile {
        val bg = ui.rounded(Ui.CARD, 16)
        val strip = PaletteStrip(this)
        val view = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(ui.dp(10), ui.dp(10), ui.dp(10), ui.dp(8))
            background = RippleDrawable(ColorStateList.valueOf(0x22FFFFFF), bg, null)
            isFocusable = true
            contentDescription = label
            addView(strip, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ui.dp(24)))
            addView(ui.text(label, if (summary == null) 13f else 14f).apply {
                maxLines = 1
                ellipsize = TextUtils.TruncateAt.END
            }, ui.lp(top = 6))
            if (summary != null) addView(ui.text(summary, 12f, Ui.TEXT_DIM), ui.lp(top = 1))
            setOnClickListener { onClick() }
        }
        return Tile(view, bg, strip)
    }

    private fun grid(content: LinearLayout, tiles: List<Tile>, columns: Int) = tiles.chunked(columns).forEachIndexed { r, row ->
        content.addView(LinearLayout(this).apply {
            row.forEachIndexed { i, t ->
                addView(t.view, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1f).apply { if (i > 0) leftMargin = ui.dp(8) })
            }
        }, ui.lp(top = if (r == 0) 0 else 8))
    }

    /** Regler, dessen Leiste die Farben zeigt, die er einstellt. */
    private fun colorBar(parent: LinearLayout, title: String, steps: Int, change: (Int, Lch) -> Lch): ColorBar {
        val label = ui.text(title, 13f, Ui.TEXT_DIM).apply { setPadding(ui.dp(8), ui.dp(12), ui.dp(8), 0) }
        val track = GradientDrawable().apply {
            orientation = GradientDrawable.Orientation.LEFT_RIGHT
            cornerRadius = ui.dp(8).toFloat()
        }
        val bar = SeekBar(this).apply {
            max = steps
            contentDescription = title
            progressDrawable = null
            background = InsetDrawable(track, ui.dp(8), ui.dp(14), ui.dp(8), ui.dp(14))
            thumb = GradientDrawable().apply {
                shape = GradientDrawable.OVAL
                setColor(Color.WHITE)
                setStroke(ui.dp(2), Ui.CARD)
                setSize(ui.dp(28), ui.dp(28))
            }
            thumbOffset = ui.dp(14)
            splitTrack = false
            setPadding(ui.dp(22), ui.dp(8), ui.dp(22), ui.dp(8))
            setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                override fun onProgressChanged(s: SeekBar, value: Int, fromUser: Boolean) {
                    if (refreshing || slot < 0) return
                    recipe.pin(slot, change(value, recipe.at(slot)))
                    changed()
                }
                override fun onStartTrackingTouch(s: SeekBar) {}
                override fun onStopTrackingTouch(s: SeekBar) {}
            })
        }
        parent.addView(label)
        parent.addView(bar, ui.lp().apply { height = ui.dp(44) })
        return ColorBar(label, bar, track)
    }

    // ---- Änderungen ----

    private fun changed(suggestion: String? = null) {
        dirty = true
        if (!nameTouched) {
            name = suggestion ?: (PaletteRecipe.HARMONIES[recipe.harmony].label + ", " + PaletteRecipe.MOODS[recipe.mood].label)
        }
        refresh()
    }

    /** Zufällige Grundfarbe, Harmonie und Stimmung; einzeln geänderte Farben bleiben. */
    private fun surprise() {
        recipe.hue = Random.nextInt(360).toFloat()
        recipe.harmony = Random.nextInt(PaletteRecipe.HARMONIES.size)
        recipe.mood = Random.nextInt(PaletteRecipe.MOODS.size)
        changed()
    }

    private fun move(by: Int) {
        val to = slot + by
        if (slot < 0 || to !in SLOTS.indices) return
        recipe.swap(slot, to)
        slot = to
        changed()
    }

    private fun save() {
        clock.saveCustomPalette(CustomPalette(paletteId, name.trim().ifEmpty { "Meine Palette" }, active, recipe))
        WidgetClock.updateAll(this, advance = false)
        finish()
    }

    private fun refresh() {
        refreshing = true
        val colors = recipe.colors()
        val look = WidgetDraw.Look(WidgetDraw.paletteColors(colors), white = false,
            rotations = if (clock.rotation) ROTATIONS else FloatArray(5), opacity = 0, analogHands = false)
        preview.setImageBitmap(WidgetClock.bitmap(this, style, 340f, 158f, look))
        styleTabs.forEachIndexed { i, tab ->
            val on = STYLES[i] == style
            tab.isSelected = on
            tab.setTextColor(if (on) Ui.TEXT else Ui.TEXT_DIM)
            tab.background = RippleDrawable(ColorStateList.valueOf(0x22FFFFFF),
                ui.rounded(if (on) Ui.DIVIDER else Color.TRANSPARENT, 20), ui.rounded(Color.WHITE, 20))
        }
        wheel.show(recipe)
        ideaTiles.forEachIndexed { i, t -> mark(t, recipe.matches(PaletteRecipe.IDEAS[i])) }
        harmonyTiles.forEachIndexed { i, t -> t.strip.colors = recipe.ruleColors(harmony = i); mark(t, i == recipe.harmony) }
        moodTiles.forEachIndexed { i, t -> t.strip.colors = recipe.ruleColors(mood = i); mark(t, i == recipe.mood) }
        slotViews.forEachIndexed { i, v ->
            v.background = ui.rounded(colors[i], 14).apply { if (i == slot) setStroke(ui.dp(3), Color.WHITE) }
            v.text = if (recipe.isPinned(i)) "●" else ""
            v.contentDescription = SLOTS[i] + if (recipe.isPinned(i)) ", fest" else ""
            v.isSelected = i == slot
        }
        fine.visibility = if (slot >= 0) View.VISIBLE else View.GONE
        fineHint.visibility = if (slot >= 0) View.GONE else View.VISIBLE
        if (slot >= 0) {
            val c = recipe.at(slot)
            show(hueBar, c.h.roundToInt() % 360) { c.copy(h = it * 359, c = maxOf(c.c, .08f)) }
            show(chromaBar, (c.c / Lch.MAX_C * 100).roundToInt()) { c.copy(c = it * Lch.MAX_C) }
            show(lightBar, ((c.l - Lch.MIN_L) / (Lch.MAX_L - Lch.MIN_L) * 100).roundToInt()) { c.copy(l = Lch.MIN_L + it * (Lch.MAX_L - Lch.MIN_L)) }
            enable(toLeft, slot > 0)
            enable(toRight, slot < SLOTS.size - 1)
            auto.visibility = if (recipe.isPinned(slot)) View.VISIBLE else View.INVISIBLE
        }
        if (nameField.text.toString() != name) nameField.setText(name)
        refreshing = false
    }

    private fun mark(t: Tile, on: Boolean) {
        t.view.isSelected = on
        t.background.setStroke(ui.dp(2), if (on) Ui.ACCENT_TEXT else Color.TRANSPARENT)
    }

    private fun enable(v: View, on: Boolean) {
        v.isEnabled = on
        v.alpha = if (on) 1f else .35f
    }

    private fun show(b: ColorBar, value: Int, color: (Float) -> Lch) {
        // Beim Ziehen steht der Regler schon richtig; Runden darf ihn nicht verschieben
        if (!b.bar.isPressed) b.bar.progress = value
        b.track.colors = IntArray(13) { color(it / 12f).toColor() }
    }
}
