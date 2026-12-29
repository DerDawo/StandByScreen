package de.derdawo.standbyscreen

import android.content.Context
import android.graphics.Typeface
import android.text.SpannableStringBuilder
import android.text.Spanned
import android.text.style.StyleSpan
import java.io.File
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.Locale

/**
 * Release Notes aus `CHANGELOG.md` (Deutsch) und `changelog/<sprache>.md`. Sie liegen bei der
 * Web-App, kommen also auch mit stillen Web-Updates neu. Versteht nur das Format, das der Changelog nutzt:
 * `## Version`, `*Datum*`, `### Gruppe`, Aufzählungen mit `- ` und `**fett**`.
 */
object ReleaseNotes {

    class Group(val title: String, val items: List<CharSequence>)
    class Release(val title: String, val meta: String, val intro: String, val groups: List<Group>)

    /**
     * Alle Versionen in der Sprache der App. Ältere Einträge gibt es nur auf Deutsch und Englisch,
     * andere Sprachen zeigen dort Englisch.
     */
    fun all(context: Context): List<Release> {
        fun load(file: String) = read(context, file)?.let(::parse).orEmpty()
        val language = context.getString(R.string.language_code)
        val english = if (language == "de") emptyList() else load("changelog/en.md")
        if (english.isEmpty()) return load("CHANGELOG.md")
        val own = if (language == "en") emptyMap() else load("changelog/${Locale.forLanguageTag(language).language}.md").associateBy { it.title }
        return english.map { localize(context, own[it.title] ?: it) }
    }

    /** Übersetzungen haben neutrale Angaben: englische Gruppen, „2026-12-29 · 1.0.0-dev.278“. */
    private fun localize(context: Context, r: Release): Release {
        val meta = r.meta.split(" · ").joinToString(" · ") { part ->
            when {
                Regex("\\d{4}-\\d\\d-\\d\\d").matches(part) -> runCatching {
                    LocalDate.parse(part).format(DateTimeFormatter.ofLocalizedDate(FormatStyle.LONG).withLocale(Lang.locale(context)))
                }.getOrDefault(part)
                Regex("\\d+\\.\\d+\\.\\d+\\S*").matches(part) -> context.getString(R.string.version, part)
                else -> part
            }
        }
        return Release(r.title, meta, r.intro, r.groups.map { Group(when (it.title) {
            "New" -> context.getString(R.string.notes_new)
            "Improved" -> context.getString(R.string.notes_improved)
            "Fixed" -> context.getString(R.string.notes_fixed)
            else -> it.title
        }, it.items) })
    }

    /** Datei aus der heruntergeladenen Web-App, sonst die aus der APK. */
    private fun read(context: Context, file: String): String? {
        Updater.activeWebDir(context)?.let { dir ->
            val f = File(dir, file)
            if (f.isFile) return runCatching { f.readText() }.getOrNull()
        }
        return runCatching {
            context.assets.open("web/$file").bufferedReader().use { it.readText() }
        }.getOrNull()
    }

    fun parse(md: String): List<Release> {
        val releases = mutableListOf<Release>()
        var title: String? = null
        var meta = ""
        val intro = StringBuilder()
        val groups = mutableListOf<Group>()
        var groupTitle: String? = null
        val items = mutableListOf<StringBuilder>()

        fun closeGroup() {
            if (groupTitle != null || items.isNotEmpty()) {
                groups += Group(groupTitle ?: "", items.map { inline(it.toString()) })
            }
            groupTitle = null
            items.clear()
        }
        fun closeRelease() {
            closeGroup()
            title?.let { releases += Release(it, meta, intro.toString().trim(), groups.toList()) }
            title = null; meta = ""; intro.clear(); groups.clear()
        }

        for (raw in md.lines()) {
            val line = raw.trimEnd()
            val t = line.trim()
            when {
                line.startsWith("## ") -> { closeRelease(); title = line.removePrefix("## ").trim() }
                title == null -> Unit // Kopf der Datei
                line.startsWith("### ") -> { closeGroup(); groupTitle = line.removePrefix("### ").trim() }
                t == "---" -> Unit
                t.startsWith("- ") -> items += StringBuilder(t.removePrefix("- "))
                t.isEmpty() -> Unit
                // Fortsetzung eines Aufzählungspunkts (eingerückt)
                line.startsWith(" ") && items.isNotEmpty() -> items.last().append(' ').append(t)
                t.length > 2 && t.startsWith("*") && t.endsWith("*") && !t.startsWith("**") && meta.isEmpty() ->
                    meta = t.trim('*')
                groupTitle == null && items.isEmpty() -> intro.append(t).append(' ')
            }
        }
        closeRelease()
        return releases
    }

    /** `**fett**` als fette Spans, `Code`-Backticks fallen weg. */
    private fun inline(s: String): CharSequence {
        val out = SpannableStringBuilder()
        val parts = s.replace("`", "").split("**")
        parts.forEachIndexed { i, part ->
            val start = out.length
            out.append(part)
            if (i % 2 == 1) out.setSpan(StyleSpan(Typeface.BOLD), start, out.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
        }
        return out
    }
}
