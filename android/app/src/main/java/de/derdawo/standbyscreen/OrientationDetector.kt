package de.derdawo.standbyscreen

import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.SystemClock
import kotlin.math.abs

/**
 * Erkennt über den Beschleunigungssensor, ob das Handy physisch im Querformat steht.
 * Die Display-Rotation hilft hier nicht, weil der Bildschirm im gesperrten Zustand aus ist
 * bzw. der Sperrbildschirm im Hochformat fixiert ist.
 *
 * Querformat = Schwerkraft zeigt überwiegend entlang der X-Achse (lange Seite unten),
 * das Handy liegt also nicht flach und steht nicht hochkant.
 * Flach = Schwerkraft zeigt durch die Rückseite (Display nach oben), z. B. auf einem Ladepad.
 */
class OrientationDetector(
    private val sensorManager: SensorManager,
    private val onChange: () -> Unit,
) : SensorEventListener {

    private val sensor: Sensor? =
        sensorManager.getDefaultSensor(Sensor.TYPE_GRAVITY)
            ?: sensorManager.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)

    private var running = false
    private val g = FloatArray(3)
    enum class Pose { LANDSCAPE, FLAT, OTHER }

    private var candidate: Pose? = null
    private var candidateSince = 0L
    private var lastEventAt = 0L
    var pose = Pose.OTHER
        private set
    val landscape get() = pose == Pose.LANDSCAPE
    val flat get() = pose == Pose.FLAT

    fun start() {
        if (running || sensor == null) return
        running = true
        candidate = null
        lastEventAt = SystemClock.elapsedRealtime()
        sensorManager.registerListener(this, sensor, SensorManager.SENSOR_DELAY_NORMAL)
    }

    /**
     * Manche Geräte (u. a. Samsung) liefern bei ausgeschaltetem Bildschirm still keine
     * Sensorwerte mehr. Kam länger nichts, den Sensor neu anmelden; der Zustand bleibt.
     */
    fun restartIfStale() {
        if (!running || sensor == null) return
        if (SystemClock.elapsedRealtime() - lastEventAt < 4_000) return
        sensorManager.unregisterListener(this)
        lastEventAt = SystemClock.elapsedRealtime()
        sensorManager.registerListener(this, sensor, SensorManager.SENSOR_DELAY_NORMAL)
    }

    fun stop() {
        if (!running) return
        running = false
        sensorManager.unregisterListener(this)
        if (pose != Pose.OTHER) {
            pose = Pose.OTHER
            onChange()
        }
    }

    override fun onSensorChanged(event: SensorEvent) {
        lastEventAt = SystemClock.elapsedRealtime()
        // Tiefpass, damit kurze Erschütterungen nicht zählen
        val a = 0.8f
        for (i in 0..2) g[i] = a * g[i] + (1 - a) * event.values[i]
        val x = abs(g[0]); val y = abs(g[1]); val z = abs(g[2])
        StandbyStatus.gravity = "x=%.1f y=%.1f z=%.1f".format(g[0], g[1], g[2])

        val nowPose = when {
            // klar im Querformat (auch leicht nach hinten geneigt auf einem Ladeständer)
            x > 5.0f && x > y * 1.5f && z < 8.0f -> Pose.LANDSCAPE
            // klar hochkant
            y > 5.0f && y > x * 1.2f -> Pose.OTHER
            // flach mit dem Display nach oben; mit dem Display nach unten zählt nicht
            z > 8.5f -> if (g[2] > 0) Pose.FLAT else Pose.OTHER
            else -> pose // Zwischenbereich: bisherigen Zustand halten (Hysterese)
        }

        val now = SystemClock.elapsedRealtime()
        if (nowPose != candidate) {
            candidate = nowPose
            candidateSince = now
        }
        // Zustand muss ~1,5 s stabil sein
        if (nowPose != pose && now - candidateSince >= 1500) {
            pose = nowPose
            onChange()
        }
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {}
}
