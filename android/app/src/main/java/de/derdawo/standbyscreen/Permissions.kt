package de.derdawo.standbyscreen

import android.Manifest
import android.app.Activity
import android.app.NotificationManager
import android.content.ActivityNotFoundException
import android.content.ComponentName
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings

/**
 * Berechtigungen, die „Automatisch starten“ braucht, mit Status und Weg zum Erteilen. [open] führt auch bei
 * schon erteilter Berechtigung zur passenden Systemseite, damit man sie dort prüfen oder entziehen kann.
 */
class Permission(
    val title: String,
    val desc: String,
    val granted: Boolean,
    val open: () -> Unit,
    val request: () -> Unit = open,
)

object Permissions {

    fun all(a: Activity): List<Permission> = buildList {
        val nm = a.getSystemService(NotificationManager::class.java)
        val pm = a.getSystemService(PowerManager::class.java)
        if (Build.VERSION.SDK_INT >= 33) {
            add(Permission(
                "Benachrichtigungen",
                "Ohne sie darf die App nicht im Hintergrund aufpassen, ob du das Handy hinstellst.",
                a.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED,
                open = { openNotificationSettings(a) },
                request = {
                    // Nach zweimaligem Ablehnen zeigt Android keinen Dialog mehr: dann direkt in die Einstellungen
                    if (a.shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS) ||
                        !Prefs(a).notificationAsked) {
                        Prefs(a).notificationAsked = true
                        a.requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1)
                    } else openNotificationSettings(a)
                }
            ))
        }
        add(Permission(
            "Über anderen Apps anzeigen",
            "Damit der Standby von selbst aufgehen darf.",
            Settings.canDrawOverlays(a),
            { openSettings(a, Settings.ACTION_MANAGE_OVERLAY_PERMISSION) }
        ))
        if (Build.VERSION.SDK_INT >= 34) {
            add(Permission(
                "Vollbild-Benachrichtigungen",
                "Damit der Standby auch über dem Sperrbildschirm aufgehen darf.",
                nm.canUseFullScreenIntent(),
                { openSettings(a, Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT) }
            ))
        }
        add(Permission(
            "Akku-Optimierung aus",
            "Damit Android die App nicht zum Stromsparen beendet.",
            pm.isIgnoringBatteryOptimizations(a.packageName),
            // Schon erteilt: Systemliste, dort lässt sich die Ausnahme prüfen oder zurücknehmen
            open = { start(a, Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)) || openAppDetails(a) },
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
        if (!start(a, Intent(action, Uri.parse("package:${a.packageName}")))) openAppDetails(a)
    }

    /** App-Info von Lumo im System: Berechtigungen, Akku, Benachrichtigungen an einem Ort. */
    fun openAppDetails(a: Activity): Boolean =
        start(a, Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${a.packageName}")))

    fun openNotificationSettings(a: Activity) {
        val i = Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, a.packageName)
        if (!start(a, i)) openAppDetails(a)
    }

    fun isSamsung() = Build.MANUFACTURER.equals("samsung", ignoreCase = true)

    /**
     * Samsung-Liste „Nie in Standby versetzte Apps“ (Gerätewartung › Akku). Samsung hat dafür keine
     * offizielle Schnittstelle, deshalb der Reihe nach: direkt die Liste, sonst die Akku-Seite der
     * Gerätewartung, sonst die App-Info von Lumo. Gibt zurück, ob die Liste selbst aufging.
     */
    fun openSamsungNeverSleeping(a: Activity): Boolean {
        val list = Intent("com.samsung.android.sm.ACTION_OPEN_CHECKABLE_LISTACTIVITY")
            .setPackage("com.samsung.android.lool")
            .putExtra("activity_type", 2) // 0 = Standby, 1 = Tiefer Standby, 2 = Nie in Standby
        if (start(a, list)) return true
        val battery = listOf(
            "com.samsung.android.lool" to "com.samsung.android.sm.battery.ui.BatteryActivity",
            "com.samsung.android.lool" to "com.samsung.android.sm.ui.battery.BatteryActivity",
            "com.samsung.android.sm" to "com.samsung.android.sm.ui.battery.BatteryActivity",
        )
        if (battery.none { (pkg, cls) -> start(a, Intent().setComponent(ComponentName(pkg, cls))) }) openAppDetails(a)
        return false
    }

    /** Startet eine Systemseite; false, wenn es sie auf diesem Gerät nicht gibt oder sie gesperrt ist. */
    private fun start(a: Activity, i: Intent): Boolean = try {
        a.startActivity(i)
        true
    } catch (_: ActivityNotFoundException) {
        false
    } catch (_: SecurityException) {
        false
    }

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
