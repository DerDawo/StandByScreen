package de.derdawo.standbyscreen

import android.app.Activity
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.ColorDrawable
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.FrameLayout
import android.widget.ProgressBar
import android.widget.RadioButton
import android.widget.ScrollView
import android.widget.TextView

/**
 * Gemeinsame Bausteine für Startscreen und Einstellungsseiten, damit alle Menüs gleich
 * aussehen: Gruppen-Karten, Listenzeilen (Icon, Titel, aktueller Wert) und eigene
 * Auswahlseiten mit Radio-Liste statt System-Dialogen und -Schaltern. Material-3-Maße, dunkel, Akzent = Grün aus dem App-Icon.
 */
class Ui(private val a: Activity) {

    fun dp(v: Int) = (v * a.resources.displayMetrics.density).toInt()

    fun text(s: CharSequence, sp: Float, color: Int = TEXT, bold: Boolean = false) = TextView(a).apply {
        text = s
        setTextColor(color)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, sp)
        if (bold) typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
    }

    fun lp(top: Int = 0, wrap: Boolean = false) = LinearLayout.LayoutParams(
        if (wrap) ViewGroup.LayoutParams.WRAP_CONTENT else ViewGroup.LayoutParams.MATCH_PARENT,
        ViewGroup.LayoutParams.WRAP_CONTENT
    ).apply { topMargin = dp(top) }

    fun rounded(color: Int, radiusDp: Int) = GradientDrawable().apply {
        setColor(color)
        cornerRadius = dp(radiusDp).toFloat()
    }

    /** Ripple für Zeilen; die Karte schneidet ihn an den runden Ecken ab. */
    fun rowRipple() = RippleDrawable(ColorStateList.valueOf(0x22FFFFFF), null, ColorDrawable(Color.WHITE))

    /** Gruppen-Karte, die Listenzeilen ohne eigenen Innenabstand aufnimmt. */
    fun card(highlight: Int? = null) = LinearLayout(a).apply {
        orientation = LinearLayout.VERTICAL
        background = rounded(CARD, 20).apply { if (highlight != null) setStroke(dp(1), highlight) }
        clipToOutline = true
    }

    /** Überschrift über einer Karte, auf dem Startscreen und den Einstellungsseiten. */
    fun groupTitle(title: String) = text(title, 13f, TEXT_DIM, bold = true).apply {
        setPadding(dp(8), dp(20), dp(8), dp(8))
    }

    /** Erklärtext unter oder über einer Karte, bündig mit den Gruppen-Überschriften. */
    fun note(s: String) = text(s, 13f, TEXT_DIM).apply {
        setPadding(dp(8), dp(8), dp(8), 0)
        setLineSpacing(0f, 1.1f)
    }

    private fun icon(res: Int, color: Int = TEXT_DIM) = ImageView(a).apply {
        setImageResource(res)
        imageTintList = ColorStateList.valueOf(color)
    }

    private fun baseRow(minHeight: Int = 56) = LinearLayout(a).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        minimumHeight = dp(minHeight)
        setPadding(dp(16), dp(8), dp(16), dp(8))
    }

    private fun texts(title: String, summary: CharSequence?, enabled: Boolean, summaryColor: Int) =
        LinearLayout(a).apply {
            orientation = LinearLayout.VERTICAL
            addView(text(title, 15f, if (enabled) TEXT else TEXT_DISABLED))
            if (!summary.isNullOrEmpty()) {
                addView(text(summary, 13f, if (enabled) summaryColor else TEXT_DISABLED).apply { tag = SUMMARY }, lp(top = 2))
            }
        }

    /** Wertzeile einer Zeile, z. B. um den Fortschritt live aufzufrischen. */
    fun summaryOf(row: View) = row.findViewWithTag<TextView>(SUMMARY)

    private fun LinearLayout.clickable(onClick: () -> Unit) {
        background = rowRipple()
        isClickable = true
        isFocusable = true
        setOnClickListener { onClick() }
    }

    /** Kleines Icon vorn in einer Zeile, wie im Hauptmenü. */
    private fun LinearLayout.leadingIcon(res: Int?, color: Int) {
        if (res != null) addView(icon(res, color), LinearLayout.LayoutParams(dp(22), dp(22)).apply { rightMargin = dp(16) })
    }

    /** Zeile, die eine Unterseite öffnet: Icon, Titel, aktueller Wert, Pfeil. */
    fun navRow(iconRes: Int, title: String, summary: CharSequence, onClick: () -> Unit) = baseRow(60).apply {
        leadingIcon(iconRes, TEXT_DIM)
        addView(texts(title, summary, true, TEXT_DIM), LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        addView(icon(R.drawable.ic_chevron), LinearLayout.LayoutParams(dp(20), dp(20)).apply { leftMargin = dp(8) })
        clickable(onClick)
    }

    /** Einfache Zeile: Icon, Titel und Wert, optional antippbar (z. B. Auswahl per Dialog). */
    fun row(
        title: String,
        summary: CharSequence? = null,
        enabled: Boolean = true,
        summaryColor: Int = TEXT_DIM,
        trailingIcon: Int? = null,
        iconRes: Int? = null,
        iconColor: Int = TEXT_DIM,
        onClick: (() -> Unit)? = null,
    ) = baseRow(if (iconRes != null) 60 else 56).apply {
        leadingIcon(iconRes, if (enabled) iconColor else TEXT_DISABLED)
        addView(texts(title, summary, enabled, summaryColor), LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        if (trailingIcon != null) addView(icon(trailingIcon), LinearLayout.LayoutParams(dp(20), dp(20)).apply { leftMargin = dp(8) })
        if (onClick != null && enabled) clickable(onClick)
    }

    /**
     * An/Aus-Einstellung: eine normale Zeile mit dem aktuellen Wert, die eine Auswahlseite
     * mit „An“ und „Aus“ öffnet. [summary] steht dort als Erklärung unter der Auswahl.
     */
    fun switchRow(
        title: String,
        summary: String? = null,
        checked: Boolean,
        enabled: Boolean = true,
        iconRes: Int? = null,
        onChange: (Boolean) -> Unit,
    ) = row(title, if (checked) "An" else "Aus", enabled = enabled, trailingIcon = R.drawable.ic_chevron, iconRes = iconRes) {
        choose(title, listOf(true to "An", false to "Aus"), checked, summary) { if (it != checked) onChange(it) }
    }

    /** Kopfzeile einer Unterseite mit Zurück-Pfeil (die System-Zurück-Geste macht dasselbe). */
    fun pageHeader(title: String, onBack: () -> Unit) = LinearLayout(a).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        minimumHeight = dp(64)
        setPadding(dp(4), 0, dp(16), 0)
        addView(ImageView(a).apply {
            setImageResource(R.drawable.ic_back)
            imageTintList = ColorStateList.valueOf(TEXT)
            scaleType = ImageView.ScaleType.CENTER
            contentDescription = "Zurück"
            background = RippleDrawable(ColorStateList.valueOf(0x22FFFFFF), null, null)
            isClickable = true
            isFocusable = true
            setOnClickListener { onBack() }
        }, LinearLayout.LayoutParams(dp(48), dp(48)))
        addView(text(title, 20f), LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply { leftMargin = dp(8) })
    }

    fun primaryButton(label: String, onClick: () -> Unit) = button(label, ACCENT, Color.BLACK, 16f, onClick)

    /** Ausgegrauter Knopf ohne Funktion, z. B. solange eine angestoßene Aktion läuft. */
    fun disabledButton(label: String) = button(label, Color.rgb(44, 48, 45), TEXT_DISABLED, 16f) {}.apply {
        isClickable = false
        isFocusable = false
        isEnabled = false
        background = rounded(Color.rgb(44, 48, 45), 24)
    }

    /** Fortschrittsbalken im Akzent-Grün; [fraction] `null` = unbestimmt (läuft hin und her). */
    fun progressBar(fraction: Float?) = ProgressBar(a, null, android.R.attr.progressBarStyleHorizontal).apply {
        max = 1000
        progressTintList = ColorStateList.valueOf(ACCENT)
        progressBackgroundTintList = ColorStateList.valueOf(TONAL)
        indeterminateTintList = ColorStateList.valueOf(ACCENT)
        setFraction(fraction)
    }

    fun ProgressBar.setFraction(fraction: Float?) {
        isIndeterminate = fraction == null
        if (fraction != null) progress = (fraction * 1000).toInt()
    }

    fun tonalButton(label: String, onClick: () -> Unit) = button(label, TONAL, TONAL_TEXT, 14f, onClick).apply {
        setPadding(dp(20), dp(10), dp(20), dp(10))
    }

    fun textButton(label: String, onClick: () -> Unit) = button(label, Color.TRANSPARENT, ACCENT_TEXT, 14f, onClick).apply {
        setPadding(dp(12), dp(10), dp(12), dp(10))
    }

    private fun button(label: String, bg: Int, fg: Int, sp: Float, onClick: () -> Unit) = TextView(a).apply {
        text = label
        gravity = Gravity.CENTER
        setTextColor(fg)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, sp)
        typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
        minHeight = dp(40)
        background = RippleDrawable(ColorStateList.valueOf(0x33FFFFFF), rounded(bg, 24), rounded(Color.WHITE, 24))
        isClickable = true
        isFocusable = true
        setOnClickListener { onClick() }
    }

    fun divider() = View(a).apply { setBackgroundColor(DIVIDER) }

    fun dot(color: Int) = View(a).apply {
        background = GradientDrawable().apply { shape = GradientDrawable.OVAL; setColor(color) }
    }

    private var overlay: View? = null
    private var backCallback: Any? = null

    /**
     * Auswahlseite statt System-Dialog: legt sich als eigene Unterseite (Kopfzeile mit Zurück,
     * Karte mit Radio-Liste, Erklärung darunter) über die aktuelle Seite. Antippen wählt und
     * schließt, Zurück schließt ohne Änderung.
     */
    fun <T> choose(title: String, options: List<Pair<T, String>>, current: T, description: String? = null, onPick: (T) -> Unit) {
        closeChoice()
        val list = card()
        options.forEach { (value, label) ->
            val selected = value == current
            list.addView(baseRow().apply {
                addView(text(label, 15f), LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
                addView(RadioButton(a).apply {
                    isChecked = selected
                    isClickable = false
                    isFocusable = false
                    buttonTintList = ColorStateList(
                        arrayOf(intArrayOf(android.R.attr.state_checked), intArrayOf()),
                        intArrayOf(ACCENT_TEXT, TEXT_DIM)
                    )
                })
                contentDescription = label + if (selected) ", ausgewählt" else ""
                clickable {
                    closeChoice()
                    onPick(value)
                }
            })
        }
        val body = LinearLayout(a).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(16), 0, dp(16), dp(32))
            addView(list, lp(top = 12))
            if (!description.isNullOrEmpty()) addView(note(description))
        }
        val page = LinearLayout(a).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.BLACK)
            fitsSystemWindows = true
            isClickable = true  // nichts darunter antippbar
            addView(pageHeader(title) { closeChoice() })
            addView(ScrollView(a).apply {
                isVerticalScrollBarEnabled = false
                addView(body)
            }, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
        }
        a.findViewById<ViewGroup>(android.R.id.content).addView(page, FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        page.requestApplyInsets()
        overlay = page
        // Ab Android 13 kommt Zurück über den Dispatcher, davor über onBackPressed → [closeChoice].
        if (android.os.Build.VERSION.SDK_INT >= 33) {
            val cb = android.window.OnBackInvokedCallback { closeChoice() }
            a.onBackInvokedDispatcher.registerOnBackInvokedCallback(android.window.OnBackInvokedDispatcher.PRIORITY_OVERLAY, cb)
            backCallback = cb
        }
    }

    /** Schließt eine offene Auswahlseite; true, wenn eine offen war (für onBackPressed). */
    fun closeChoice(): Boolean {
        val page = overlay ?: return false
        (page.parent as? ViewGroup)?.removeView(page)
        overlay = null
        if (android.os.Build.VERSION.SDK_INT >= 33) {
            (backCallback as? android.window.OnBackInvokedCallback)?.let { a.onBackInvokedDispatcher.unregisterOnBackInvokedCallback(it) }
        }
        backCallback = null
        return true
    }

    companion object {
        private const val SUMMARY = "summary"
        // Grün aus dem App-Icon
        val ACCENT = Color.rgb(71, 158, 117)
        /** Hellere Variante für Text auf dunklem Grund (Kontrast). */
        val ACCENT_TEXT = Color.rgb(127, 211, 166)
        val OK = ACCENT
        val WARN = Color.rgb(240, 180, 80)
        val ERROR = Color.rgb(255, 120, 120)
        val CARD = Color.rgb(26, 28, 27)
        val TONAL = Color.rgb(46, 74, 60)
        val TONAL_TEXT = Color.rgb(205, 239, 219)
        val DIVIDER = Color.rgb(44, 48, 45)
        val TEXT = Color.rgb(227, 227, 224)
        val TEXT_DIM = Color.rgb(185, 194, 187)
        val TEXT_DISABLED = Color.rgb(100, 104, 101)
    }
}
