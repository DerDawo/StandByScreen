package de.derdawo.standbyscreen

import android.content.Context
import android.content.res.Resources
import android.text.format.DateFormat
import androidx.core.text.util.LocalePreferences
import org.json.JSONObject
import java.text.NumberFormat
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale

/**
 * Sprache und Formate. Die Texte stehen in `res/values…/strings.xml` (Englisch ist der Rückfall),
 * die Sprache wählt Android nach der Sprachliste des Handys oder der Einstellung für Lumo.
 * Datum und Zahlen kommen in derselben Sprache aus dem System.
 */
object Lang {

    /** Sprache der gerade geltenden Texte, mit der Region des Nutzers, falls sie passt (z. B. de-AT). */
    fun locale(context: Context): Locale {
        val texts = Locale.forLanguageTag(context.getString(R.string.language_code))
        val list = context.resources.configuration.locales
        return (0 until list.size()).map { list[it] }.firstOrNull { it.language == texts.language } ?: texts
    }

    /** Uhren im 24-Stunden-Format? Nach der Einstellung in Lumo, sonst wie im Handy. */
    fun is24Hour(context: Context): Boolean = when (Prefs(context).timeFormat) {
        Prefs.TIME_24 -> true
        Prefs.TIME_12 -> false
        else -> DateFormat.is24HourFormat(context)
    }

    /** Volle Stunde in den Einstellungen: „21:00“ oder „9 PM“ (dort muss die Tageszeit erkennbar sein). */
    fun hour(context: Context, hour: Int): String {
        if (is24Hour(context)) return String.format(Locale.ROOT, "%02d:00", hour)
        val c = Calendar.getInstance().apply { set(Calendar.HOUR_OF_DAY, hour); set(Calendar.MINUTE, 0) }
        return SimpleDateFormat("h a", locale(context)).format(c.time)
    }

    /** Wie [hour], als Uhrzeit für sich: „21:00 Uhr“. */
    fun clockTime(context: Context, hour: Int): String =
        if (is24Hour(context)) context.getString(R.string.clock_time, hour(context, hour)) else hour(context, hour)

    /** „Di., 29. Dez.“ ([skeleton] „EEEdMMM“) oder „Dienstag, 29. Dezember“ („EEEEdMMMM“). */
    fun date(context: Context, d: Calendar, skeleton: String): String {
        val locale = locale(context)
        val text = SimpleDateFormat(DateFormat.getBestDateTimePattern(locale, skeleton), locale).format(d.time)
        return text.replaceFirstChar { it.titlecase(locale) }
    }

    /** „82 %“ */
    fun percent(context: Context, value: Int): String =
        NumberFormat.getPercentInstance(locale(context)).format(value / 100.0)

    /** Für die Web-App, siehe src/i18n/index.js. Wochenbeginn und Einheit kommen aus der Region des Handys. */
    fun json(context: Context): String {
        val phone = Resources.getSystem().configuration.locales[0]
        return JSONObject()
            .put("locale", locale(context).toLanguageTag())
            .put("hour24", is24Hour(context))
            .put("firstDay", Calendar.getInstance(phone).firstDayOfWeek - 1)
            .put("fahrenheit", LocalePreferences.getTemperatureUnit(phone) == LocalePreferences.TemperatureUnit.FAHRENHEIT)
            .toString()
    }
}
