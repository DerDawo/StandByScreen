package de.derdawo.standbyscreen

import android.content.Context
import android.graphics.Typeface
import android.text.SpannableStringBuilder
import android.text.Spanned
import android.text.style.StyleSpan
import java.io.File

/**
 * Release Notes aus `CHANGELOG.md` (liegt bei der Web-App, kommt also auch mit stillen
 * Web-Updates neu). Versteht nur das Format, das der Changelog nutzt:
 * `## Version`, `*Datum*`, `### Gruppe`, Aufzählungen mit `- ` und `**fett**`.
 */
object ReleaseNotes {

    class Group(val title: String, val items: List<CharSequence>)
    class Release(val title: String, val meta: String, val intro: String, val groups: List<Group>)

    /** Text des Changelogs: heruntergeladene Web-App, sonst die aus der APK. */
    fun read(context: Context): String? {
        Updater.activeWebDir(context)?.let { dir ->
            val f = File(dir, "CHANGELOG.md")
            if (f.isFile) return runCatching { f.readText() }.getOrNull()
        }
        return runCatching {
            context.assets.open("web/CHANGELOG.md").bufferedReader().use { it.readText() }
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
