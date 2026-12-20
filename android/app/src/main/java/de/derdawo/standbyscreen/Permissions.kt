package de.derdawo.standbyscreen

import android.Manifest
import android.app.Activity
import android.app.NotificationManager
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings

/** Berechtigungen, die die Automatik braucht, mit Status und Weg zum Erteilen. */
class Permission(val title: String, val desc: String, val granted: Boolean, val request: () -> Unit)

object Permissions {

    fun all(a: Activity): List<Permission> = buildList {
        val nm = a.getSystemService(NotificationManager::class.java)
        val pm = a.getSystemService(PowerManager::class.java)
        if (Build.VERSION.SDK_INT >= 33) {
            add(Permission(
                "Benachrichtigungen",
                "Ohne sie darf die App nicht im Hintergrund aufpassen, ob du das Handy hinstellst.",
                a.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
            ) { a.requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1) })
        }
        add(Permission(
            "Über anderen Apps anzeigen",
            "Damit der Standby von selbst aufgehen darf.",
            Settings.canDrawOverlays(a)
        ) { openSettings(a, Settings.ACTION_MANAGE_OVERLAY_PERMISSION) })
        if (Build.VERSION.SDK_INT >= 34) {
            add(Permission(
                "Vollbild-Benachrichtigungen",
                "Damit der Standby auch über dem Sperrbildschirm aufgehen darf.",
                nm.canUseFullScreenIntent()
            ) { openSettings(a, Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT) })
        }
        add(Permission(
            "Akku-Optimierung aus",
            "Damit Android die App nicht zum Stromsparen beendet.",
            pm.isIgnoringBatteryOptimizations(a.packageName)
        ) {
            if (BuildConfig.PLAY_STORE) {
                // Play erlaubt die direkte Abfrage nur wenigen App-Arten: Systemliste öffnen
                a.startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
            } else {
                @Suppress("BatteryLife")
                openSettings(a, Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS)
            }
        })
    }

    fun missing(a: Activity) = all(a).filter { !it.granted }

    fun openSettings(a: Activity, action: String) {
        a.startActivity(Intent(action, Uri.parse("package:${a.packageName}")))
    }

    fun isSamsung() = Build.MANUFACTURER.equals("samsung", ignoreCase = true)

    /** App-Update installieren; Android verlangt einmalig "Unbekannte Apps installieren". */
    fun installNativeUpdate(a: Activity) {
        if (BuildConfig.PLAY_STORE) return
        if (!a.packageManager.canRequestPackageInstalls()) {
            openSettings(a, Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES)
            return
        }
        Updater.installNativeUpdate(a)
    }
}
