package de.derdawo.standbyscreen

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.os.Build

/** Rückmeldung des System-Installers zum App-Update aus [Updater.installNativeUpdate]. */
class InstallResultReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        when (val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
            PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                // Android verlangt eine Bestätigung: System-Dialog "Aktualisieren" anzeigen
                val confirm = if (Build.VERSION.SDK_INT >= 33) {
                    intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent::class.java)
                } else {
                    @Suppress("DEPRECATION") intent.getParcelableExtra(Intent.EXTRA_INTENT)
                }
                confirm?.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                runCatching { context.startActivity(confirm) }
                Updater.reportInstallResult("Bitte das Update bestätigen", "Warte auf Bestätigung im System-Dialog")
            }
            PackageInstaller.STATUS_SUCCESS -> Updater.reportInstallResult("Update installiert", "APK installiert")
            else -> {
                val msg = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE) ?: "Status $status"
                Updater.reportInstallResult("Update abgebrochen", "APK-Installation abgebrochen: $msg")
            }
        }
    }
}
