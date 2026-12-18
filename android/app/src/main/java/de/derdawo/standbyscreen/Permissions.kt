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
                "Für die Überwachung im Hintergrund.",
                a.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
            ) { a.requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1) })
        }
        add(Permission(
            "Über anderen Apps anzeigen",
            "Damit der Standby aus dem Hintergrund starten darf.",
            Settings.canDrawOverlays(a)
        ) { openSettings(a, Settings.ACTION_MANAGE_OVERLAY_PERMISSION) })
        if (Build.VERSION.SDK_INT >= 34) {
            add(Permission(
                "Vollbild-Benachrichtigungen",
                "Ersatzweg, um im Sperrbildschirm zu starten.",
                nm.canUseFullScreenIntent()
            ) { openSettings(a, Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT) })
        }
        add(Permission(
            "Akku-Optimierung aus",
            "Damit das System die Überwachung nicht beendet.",
            pm.isIgnoringBatteryOptimizations(a.packageName)
        ) {
            @Suppress("BatteryLife")
            openSettings(a, Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS)
        })
    }

    fun missing(a: Activity) = all(a).filter { !it.granted }

    fun openSettings(a: Activity, action: String) {
        a.startActivity(Intent(action, Uri.parse("package:${a.packageName}")))
    }

    fun isSamsung() = Build.MANUFACTURER.equals("samsung", ignoreCase = true)

    /** App-Update installieren; Android verlangt einmalig "Unbekannte Apps installieren". */
    fun installNativeUpdate(a: Activity) {
        if (!a.packageManager.canRequestPackageInstalls()) {
            openSettings(a, Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES)
            return
        }
        Updater.installNativeUpdate(a)
    }
}
