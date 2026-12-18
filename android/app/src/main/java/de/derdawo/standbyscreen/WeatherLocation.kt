package de.derdawo.standbyscreen

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.Looper
import java.util.Locale

/**
 * Ungefährer Standort fürs Wetter im Kalender (#23). Nimmt den letzten bekannten Standort
 * (kostet keinen Akku). Kennt Android noch keinen, wird einmalig einer angefragt; die Web-App
 * fragt beim nächsten Wetter-Abruf erneut nach. Auf zwei Nachkommastellen gerundet (~1 km),
 * mehr braucht das Wetter nicht.
 */
object WeatherLocation {
    @Volatile private var fresh: Location? = null
    @Volatile private var requesting = false
    @Volatile private var requestedAt = 0L

    fun get(context: Context): String {
        if (!Prefs(context).weatherEnabled) return ""
        if (context.checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) != PackageManager.PERMISSION_GRANTED) return ""
        val lm = context.getSystemService(LocationManager::class.java) ?: return ""
        val last = runCatching {
            lm.getProviders(true)
                .mapNotNull { lm.getLastKnownLocation(it) }
                .maxByOrNull { it.time }
        }.getOrNull()
        val best = listOfNotNull(last, fresh).maxByOrNull { it.time }
        if (best == null) {
            requestOnce(lm)
            return ""
        }
        return String.format(Locale.US, "%.2f,%.2f", best.latitude, best.longitude)
    }

    @Suppress("DEPRECATION", "MissingPermission")
    private fun requestOnce(lm: LocationManager) {
        // Kommt keine Antwort (z. B. kein Netz), nach zwei Minuten erneut versuchen dürfen
        if (requesting && System.currentTimeMillis() - requestedAt < 120_000) return
        val provider = when {
            lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER) -> LocationManager.NETWORK_PROVIDER
            Build.VERSION.SDK_INT >= 31 && lm.isProviderEnabled(LocationManager.FUSED_PROVIDER) -> LocationManager.FUSED_PROVIDER
            else -> return
        }
        requesting = true
        requestedAt = System.currentTimeMillis()
        runCatching {
            lm.requestSingleUpdate(provider, object : LocationListener {
                override fun onLocationChanged(location: Location) {
                    fresh = location
                    requesting = false
                }
                @Deprecated("Deprecated in Java")
                override fun onStatusChanged(provider: String?, status: Int, extras: android.os.Bundle?) {}
                override fun onProviderEnabled(provider: String) {}
                override fun onProviderDisabled(provider: String) { requesting = false }
            }, Looper.getMainLooper())
        }.onFailure { requesting = false }
    }
}
