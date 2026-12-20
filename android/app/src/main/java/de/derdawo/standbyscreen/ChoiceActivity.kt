package de.derdawo.standbyscreen

import android.app.Activity
import android.content.Intent
import android.content.res.ColorStateList
import android.graphics.Color
import android.os.Bundle
import android.view.ViewGroup
import android.widget.LinearLayout
import android.widget.RadioButton
import android.widget.ScrollView

/**
 * Auswahlseite statt System-Dialog: eine echte Unterseite (gleiche Übergangsanimation wie die
 * übrigen Menüs) mit Kopfzeile, Radio-Liste in einer Karte und Erklärung darunter.
 * Antippen übernimmt die Wahl sofort, die Seite bleibt offen; zurück geht es nur über den
 * Pfeil oder die Zurück-Geste. Die Wahl landet über [Ui.choose] bei der aufrufenden Seite.
 */
class ChoiceActivity : Activity() {

    companion object {
        private const val EXTRA_TITLE = "title"
        private const val EXTRA_LABELS = "labels"
        private const val EXTRA_SELECTED = "selected"
        private const val EXTRA_DESCRIPTION = "description"
        private const val EXTRA_TOKEN = "token"

        /** Rückweg zur aufrufenden Seite; gilt nur für die zuletzt geöffnete Auswahl. */
        internal var onPick: ((Int) -> Unit)? = null
        private var token = 0

        fun start(a: Activity, title: String, labels: List<String>, selected: Int, description: String?, pick: (Int) -> Unit) {
            onPick = pick
            token++
            a.startActivity(Intent(a, ChoiceActivity::class.java)
                .putExtra(EXTRA_TITLE, title)
                .putExtra(EXTRA_LABELS, labels.toTypedArray())
                .putExtra(EXTRA_SELECTED, selected)
                .putExtra(EXTRA_DESCRIPTION, description)
                .putExtra(EXTRA_TOKEN, token))
        }
    }

    private lateinit var ui: Ui
    private var selected = -1

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Nach einem Neustart des Prozesses fehlt der Rückweg: dann nichts anzeigen, was nicht wirkt.
        if (onPick == null || intent.getIntExtra(EXTRA_TOKEN, -1) != token) { finish(); return }
        ui = Ui(this)
        val labels = intent.getStringArrayExtra(EXTRA_LABELS) ?: emptyArray()
        selected = savedInstanceState?.getInt(EXTRA_SELECTED) ?: intent.getIntExtra(EXTRA_SELECTED, -1)

        val radios = ArrayList<RadioButton>()
        val list = ui.card()
        labels.forEachIndexed { i, label ->
            val radio = RadioButton(this).apply {
                isChecked = i == selected
                isClickable = false
                isFocusable = false
                buttonTintList = ColorStateList(
                    arrayOf(intArrayOf(android.R.attr.state_checked), intArrayOf()),
                    intArrayOf(Ui.ACCENT_TEXT, Ui.TEXT_DIM)
                )
            }
            radios += radio
            list.addView(ui.choiceRow(label, radio) {
                if (i == selected) return@choiceRow
                selected = i
                radios.forEachIndexed { j, r -> r.isChecked = j == i }
                onPick?.invoke(i)
            })
        }
        val body = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(ui.dp(16), 0, ui.dp(16), ui.dp(32))
            addView(list, ui.lp(top = 12))
            intent.getStringExtra(EXTRA_DESCRIPTION)?.takeIf { it.isNotEmpty() }?.let { addView(ui.note(it)) }
        }
        setContentView(LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.BLACK)
            fitsSystemWindows = true
            addView(ui.pageHeader(intent.getStringExtra(EXTRA_TITLE) ?: "") { finish() })
            addView(ScrollView(this@ChoiceActivity).apply {
                isVerticalScrollBarEnabled = false
                addView(body)
            }, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
        })
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        outState.putInt(EXTRA_SELECTED, selected)
    }
}
