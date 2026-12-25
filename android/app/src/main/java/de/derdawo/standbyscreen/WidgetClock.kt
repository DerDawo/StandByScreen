package de.derdawo.standbyscreen

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.res.ColorStateList
import android.os.Build
import android.os.Bundle
import android.util.SizeF
import android.widget.RemoteViews
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.random.Random

/**
 * Homescreen-Widgets (#30): je Uhr ein eigenes Widget (Nunito, Analog, Ladebalken).
 * Antippen öffnet den Standby mit dieser Uhr. Lange drücken › „Widget bearbeiten“ öffnet
 * [WidgetConfigActivity] (Deckkraft des schwarzen Hintergrunds, Farbpalette).
 */
abstract class ClockWidgetProvider(private val style: Int) : AppWidgetProvider() {

    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        ids.forEach { WidgetClock.update(context, manager, it, style, advance = false) }
        WidgetClock.schedule(context)
    }

    override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, newOptions: Bundle) {
        // Größe geändert: neu zeichnen, ohne Farbe oder Drehung zu wechseln
        WidgetClock.update(context, manager, id, style, advance = false)
    }

    override fun onEnabled(context: Context) = WidgetClock.schedule(context)

    override fun onDisabled(context: Context) = WidgetClock.schedule(context)

    override fun onDeleted(context: Context, ids: IntArray) = ids.forEach { WidgetPrefs(context).remove(it) }
}

class NunitoWidget : ClockWidgetProvider(0)
class AnalogWidget : ClockWidgetProvider(WidgetDraw.ANALOG_INDEX)
class LoadbarWidget : ClockWidgetProvider(DisplaySettings.LOADBAR_INDEX)

/** Minutentakt, Zeit- und Zeitzonenwechsel, Neustart: alle Widgets neu zeichnen. */
class WidgetTickReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        WidgetClock.updateAll(context, advance = intent.action == WidgetClock.ACTION_TICK)
        WidgetClock.schedule(context)
    }
}

/** Einstellungen je Widget: Deckkraft (0–100 %) und Palette (-1 = wie in der App, sonst siehe [DisplaySettings.paletteColors]). */
class WidgetPrefs(context: Context) {
    private val sp = context.getSharedPreferences("widget_prefs", Context.MODE_PRIVATE)

    fun opacity(id: Int) = sp.getInt("op_$id", 100)
    fun palette(id: Int) = sp.getInt("pal_$id", PALETTE_APP)

    fun save(id: Int, opacity: Int, palette: Int) =
        sp.edit().putInt("op_$id", opacity).putInt("pal_$id", palette).apply()

    /** Zuletzt gezeigte Palette und Drehung, damit Größenänderungen nichts wechseln. */
    fun shown(id: Int) = sp.getInt("shown_$id", -2)
    fun rotations(id: Int) = FloatArray(5) { sp.getFloat("rot_${id}_$it", 0f) }
    fun saveShown(id: Int, palette: Int, rot: FloatArray) = sp.edit().apply {
        putInt("shown_$id", palette)
        rot.forEachIndexed { i, v -> putFloat("rot_${id}_$i", v) }
    }.apply()

    /** Welches der beiden Bilder (0 oder 1) gerade zu sehen ist, für die Überblendung. */
    fun flip(id: Int) = sp.getInt("flip_$id", 0)
    fun saveFlip(id: Int, v: Int) = sp.edit().putInt("flip_$id", v).apply()

    fun remove(id: Int) = sp.edit().apply {
        listOf("op_", "pal_", "shown_", "flip_").forEach { remove(it + id) }
        for (i in 0 until 5) remove("rot_${id}_$i")
    }.apply()

    companion object {
        const val PALETTE_APP = -1
        /** Keine Palette, alles weiß (wie im Standby, wenn keine Palette aktiv ist). */
        const val PALETTE_WHITE = 7
    }
}

object WidgetClock {
    const val ACTION_TICK = "de.derdawo.standbyscreen.WIDGET_TICK"
    const val EXTRA_STYLE = "style"

    private val PROVIDERS = listOf(
        NunitoWidget::class.java to 0,
        AnalogWidget::class.java to WidgetDraw.ANALOG_INDEX,
        LoadbarWidget::class.java to DisplaySettings.LOADBAR_INDEX,
    )

    fun styleOf(context: Context, id: Int): Int {
        val info = AppWidgetManager.getInstance(context).getAppWidgetInfo(id) ?: return 0
        return PROVIDERS.firstOrNull { it.first.name == info.provider.className }?.second ?: 0
    }

    private fun allIds(context: Context): List<Pair<Int, Int>> {
        val m = AppWidgetManager.getInstance(context)
        return PROVIDERS.flatMap { (cls, style) ->
            m.getAppWidgetIds(ComponentName(context, cls)).map { it to style }
        }
    }

    fun updateAll(context: Context, advance: Boolean) {
        val m = AppWidgetManager.getInstance(context)
        allIds(context).forEach { (id, style) -> runCatching { update(context, m, id, style, advance) } }
    }

    /**
     * Nächster Minutenwechsel. Der Wecker weckt das Handy nicht (RTC): bei ausgeschaltetem
     * Bildschirm wartet er und kommt sofort, wenn der Bildschirm wieder angeht.
     */
    fun schedule(context: Context) {
        val am = context.getSystemService(AlarmManager::class.java)
        val pi = PendingIntent.getBroadcast(
            context, 0,
            Intent(context, WidgetTickReceiver::class.java).setAction(ACTION_TICK),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        if (allIds(context).isEmpty()) {
            am.cancel(pi)
            return
        }
        val next = (System.currentTimeMillis() / 60_000L + 1) * 60_000L
        val exact = Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms()
        runCatching {
            if (exact) am.setExact(AlarmManager.RTC, next, pi) else am.setWindow(AlarmManager.RTC, next, 5_000L, pi)
        }.onFailure { am.setWindow(AlarmManager.RTC, next, 5_000L, pi) }
    }

    /** Aktuelle Größe des Widgets in dp (Breite, Höhe). */
    private fun sizeDp(manager: AppWidgetManager, id: Int): SizeF {
        val o = manager.getAppWidgetOptions(id)
        if (Build.VERSION.SDK_INT >= 31) {
            @Suppress("DEPRECATION")
            val sizes = o.getParcelableArrayList<SizeF>(AppWidgetManager.OPTION_APPWIDGET_SIZES)
            sizes?.firstOrNull()?.let { if (it.width > 0 && it.height > 0) return it }
        }
        // Hochformat: kleinste Breite, größte Höhe
        val w = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0)
        val h = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0)
        return if (w > 0 && h > 0) SizeF(w.toFloat(), h.toFloat()) else SizeF(140f, 90f)
    }

    /** Aussehen eines Widgets; [advance] = Minutenwechsel, dann ggf. neue Farbe und Drehung. */
    fun look(context: Context, id: Int, style: Int, advance: Boolean, opacity: Int? = null, palette: Int? = null): WidgetDraw.Look {
        val wp = WidgetPrefs(context)
        val ds = DisplaySettings(context)
        // Eine inzwischen gelöschte eigene Palette zählt als „Wie in der App“
        val choice = (palette ?: wp.palette(id)).takeIf { it == WidgetPrefs.PALETTE_WHITE || ds.paletteColors(it) != null }
            ?: WidgetPrefs.PALETTE_APP
        var shown = wp.shown(id)
        var rot = wp.rotations(id)
        val active = ds.activePaletteIds
        if (choice == WidgetPrefs.PALETTE_APP) {
            // Wie in der App: bei Farbwechsel jede Minute eine andere aktive Palette
            if (active.isEmpty()) shown = WidgetPrefs.PALETTE_WHITE
            else if (ds.colorChange && (advance || shown !in active)) {
                val others = active.filter { it != shown }
                shown = (others.ifEmpty { active }).random()
            } else if (!ds.colorChange || shown !in active) {
                shown = ds.paletteId.takeIf { it in active } ?: active.first()
            }
        } else {
            shown = choice
        }
        if (style == 0) {
            if (!ds.rotation) rot = FloatArray(5)
            else if (advance || rot.all { it == 0f }) rot = FloatArray(5) { Random.nextInt(-10, 11).toFloat() }
        }
        if (palette == null) wp.saveShown(id, shown, rot)
        return WidgetDraw.Look(
            palette = WidgetDraw.paletteColors(ds.paletteColors(shown)),
            white = shown == WidgetPrefs.PALETTE_WHITE,
            rotations = rot,
            opacity = opacity ?: wp.opacity(id),
            analogHands = Build.VERSION.SDK_INT >= 31,
        )
    }

    fun update(context: Context, manager: AppWidgetManager, id: Int, style: Int, advance: Boolean) {
        val size = sizeDp(manager, id)
        val look = look(context, id, style, advance)
        if (advance && style != WidgetDraw.ANALOG_INDEX) {
            // Minutenwechsel: neues Bild ins verdeckte Feld und hinüberblenden. Nur eine
            // Teil-Aktualisierung, damit das alte Bild für die Überblendung stehen bleibt.
            val wp = WidgetPrefs(context)
            val next = 1 - wp.flip(id)
            val rv = RemoteViews(context.packageName, R.layout.widget_clock)
            rv.setImageViewBitmap(if (next == 0) R.id.widget_image else R.id.widget_image_b,
                bitmap(context, style, size.width, size.height, look))
            rv.setDisplayedChild(R.id.widget_flipper, next)
            manager.partiallyUpdateAppWidget(id, rv)
            wp.saveFlip(id, next)
            return
        }
        manager.updateAppWidget(id, views(context, id, style, size.width, size.height, look))
    }

    /** Bitmap in Widget-Größe; höchstens etwa 1000 px an der langen Seite (Speichergrenze). */
    fun bitmap(context: Context, style: Int, wDp: Float, hDp: Float, look: WidgetDraw.Look): android.graphics.Bitmap {
        val dm = context.resources.displayMetrics
        val density = min(dm.density, 1000f / max(wDp, hDp))
        return WidgetDraw.render(
            context, style, (wDp * density).roundToInt(), (hDp * density).roundToInt(), density,
            WidgetDraw.cellsW(wDp), WidgetDraw.cellsH(hDp), look
        )
    }

    private fun views(context: Context, id: Int, style: Int, wDp: Float, hDp: Float, look: WidgetDraw.Look): RemoteViews {
        val analog = style == WidgetDraw.ANALOG_INDEX
        val rv = RemoteViews(context.packageName, if (analog) R.layout.widget_analog else R.layout.widget_clock)
        val bmp = bitmap(context, style, wDp, hDp, look)
        rv.setImageViewBitmap(R.id.widget_image, bmp)
        if (!analog) {
            // Beide Felder gleich, damit die nächste Überblendung vom aktuellen Bild ausgeht
            rv.setImageViewBitmap(R.id.widget_image_b, bmp)
            rv.setDisplayedChild(R.id.widget_flipper, WidgetPrefs(context).flip(id))
        }
        if (analog && Build.VERSION.SDK_INT >= 31) {
            // Sekundenzeiger in der mittleren Palettenfarbe, im 1×1 ausgeblendet
            val small = WidgetDraw.cellsW(wDp) == 1 && WidgetDraw.cellsH(hDp) == 1
            val sec = if (small) 0 else if (look.white) 0xDDFFFFFF.toInt() else look.palette[2]
            rv.setColorStateList(R.id.widget_analog_clock, "setSecondHandTintList", ColorStateList.valueOf(sec))
        }
        rv.setOnClickPendingIntent(R.id.widget_root, PendingIntent.getActivity(
            context, id,
            StandbyActivity.intent(context, automatic = false).putExtra(EXTRA_STYLE, style),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        ))
        return rv
    }
}
