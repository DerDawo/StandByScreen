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
 * Ungefährer Standort fürs Wetter im Kalender (#23) und in den Stilen „Himmel“ und „Orbit“ sowie für Weltkarte (#44) und Erde, nur,
 * wenn in der App eingeschaltet. Nimmt den letzten bekannten Standort
 * (kostet keinen Akku). Kennt Android noch keinen, wird einmalig einer angefragt; die Web-App
 * fragt beim nächsten Abruf erneut nach. Fürs Wetter auf zwei Nachkommastellen gerundet (~1 km),
 * für Karte und Erde auf eine (~10 km). Der Standort verlässt das Gerät nur für die Wetterabfrage.
 */
object WeatherLocation {
    @Volatile private var fresh: Location? = null
    @Volatile private var requesting = false
    @Volatile private var requestedAt = 0L

    fun get(context: Context): String =
        if (Prefs(context).weatherEnabled) rounded(context) else ""

    /** Für den Stil „Himmel“, mit eigenem Schalter. */
    fun forWeatherStyle(context: Context): String =
        if (Prefs(context).weatherStyleEnabled) rounded(context) else ""

    /** Für den Stil „Orbit“, mit eigenem Schalter. */
    fun forOrbit(context: Context): String =
        if (Prefs(context).orbitWeatherEnabled) rounded(context) else ""

    private fun rounded(context: Context): String {
        val best = locate(context) ?: return ""
        return String.format(Locale.US, "%.2f,%.2f", best.latitude, best.longitude)
    }

    /** Für die Weltkarte reicht eine Nachkommastelle. */
    fun forMap(context: Context): String =
        if (Prefs(context).mapLocationEnabled) coarse(context) else ""

    /** Für den Stil „Erde“, mit eigenem Schalter. */
    fun forEarth(context: Context): String =
        if (Prefs(context).earthLocationEnabled) coarse(context) else ""

    private fun coarse(context: Context): String {
        val best = locate(context) ?: return ""
        return String.format(Locale.US, "%.1f,%.1f", best.latitude, best.longitude)
    }

    private fun locate(context: Context): Location? {
        if (context.checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) != PackageManager.PERMISSION_GRANTED) return null
        val lm = context.getSystemService(LocationManager::class.java) ?: return null
        val last = runCatching {
            lm.getProviders(true)
                .mapNotNull { lm.getLastKnownLocation(it) }
                .maxByOrNull { it.time }
        }.getOrNull()
        val best = listOfNotNull(last, fresh).maxByOrNull { it.time }
        if (best == null) requestOnce(lm)
        return best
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
