package de.derdawo.standbyscreen

import android.app.KeyguardManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.content.res.Configuration
import android.hardware.SensorManager
import android.os.BatteryManager
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.LocaleList
import android.os.Looper
import android.os.PowerManager
import android.provider.Settings
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat

/**
 * Vordergrund-Dienst, der die drei Bedingungen überwacht:
 *  1. Handy lädt (kabellos, oder per Kabel, wenn erlaubt)
 *  2. Handy steht im Querformat (Beschleunigungssensor), oder liegt flach, wenn erlaubt
 *  3. Handy ist gesperrt
 *  und, wenn eingestellt, die Uhrzeit liegt im Zeitfenster.
 * Sind alle erfüllt, wird [StandbyActivity] über dem Sperrbildschirm geöffnet.
 * Endet das Laden oder wird das Handy hochkant gedreht, schließt sich der Standby wieder.
 */
class StandbyMonitorService : Service() {

    companion object {
        private const val TAG = "StandbyMonitor"
        const val CHANNEL_MONITOR = "monitor"
        const val CHANNEL_LAUNCH = "launch"
        const val NOTIF_MONITOR = 1
        const val NOTIF_LAUNCH = 2
        private const val POLL_MS = 5_000L

        /** Wird gesetzt, wenn der Nutzer den Standby selbst geschlossen hat. Erst nach
         *  Laden-Ende oder Hochkant-Drehen wird wieder automatisch ausgelöst. */
        @Volatile var suppressedUntilReset = false

        fun start(context: Context) {
            ContextCompat.startForegroundService(context, Intent(context, StandbyMonitorService::class.java))
        }

        fun stop(context: Context) {
            context.stopService(Intent(context, StandbyMonitorService::class.java))
        }

        fun ensureChannels(context: Context) {
            val nm = context.getSystemService(NotificationManager::class.java)
            nm.createNotificationChannel(
                NotificationChannel(CHANNEL_MONITOR, context.getString(R.string.channel_monitor), NotificationManager.IMPORTANCE_MIN).apply {
                    description = context.getString(R.string.channel_monitor_desc)
                    setShowBadge(false)
                }
            )
            nm.createNotificationChannel(
                NotificationChannel(CHANNEL_LAUNCH, context.getString(R.string.channel_launch), NotificationManager.IMPORTANCE_HIGH).apply {
                    description = context.getString(R.string.channel_launch_desc)
                    setSound(null, null)
                    enableVibration(false)
                    setShowBadge(false)
                }
            )
        }
    }

    private val handler = Handler(Looper.getMainLooper())
    private lateinit var prefs: Prefs
    private lateinit var keyguard: KeyguardManager
    private lateinit var orientation: OrientationDetector
    private lateinit var power: PowerManager
    private var wakeLock: PowerManager.WakeLock? = null

    /**
     * Prüft während des Ladens regelmäßig nach. Nötig, weil Android keinen Broadcast schickt,
     * wenn die Sperre verzögert greift (z. B. Samsung „Automatisch sperren nach 5 s“), und
     * manche Geräte den Lagesensor bei ausgeschaltetem Bildschirm still anhalten.
     */
    private val poll = object : Runnable {
        override fun run() {
            orientation.restartIfStale()
            evaluate()
            handler.postDelayed(this, POLL_MS)
        }
    }

    private var charging = false
    private var locales: LocaleList? = null
    private var lastLaunchAt = -60_000L
    private var wireless = false

    private val receiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            when (intent.action) {
                Intent.ACTION_BATTERY_CHANGED -> updateCharging(intent)
                Intent.ACTION_POWER_CONNECTED, Intent.ACTION_POWER_DISCONNECTED -> {
                    // Aufs Ladepad gelegt: gute Gelegenheit, still nach Updates zu schauen
                    if (intent.action == Intent.ACTION_POWER_CONNECTED) Updater.checkAsync(context)
                    // ACTION_BATTERY_CHANGED liefert den genauen Ladetyp kurz danach
                    registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))?.let { updateCharging(it) }
                }
                Intent.ACTION_SCREEN_OFF, Intent.ACTION_SCREEN_ON, Intent.ACTION_USER_PRESENT -> {
                    StandbyStatus.lastEvent = intent.action!!.substringAfterLast('.')
                    // Sperre wird teils erst kurz nach SCREEN_OFF aktiv
                    handler.postDelayed({ evaluate() }, 600)
                    evaluate()
                }
            }
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        prefs = Prefs(this)
        keyguard = getSystemService(KeyguardManager::class.java)
        power = getSystemService(PowerManager::class.java)
        orientation = OrientationDetector(getSystemService(SensorManager::class.java)) { evaluate() }
        ensureChannels(this)

        ServiceCompat.startForeground(
            this, NOTIF_MONITOR, buildMonitorNotification(),
            if (Build.VERSION.SDK_INT >= 34) ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE else 0
        )
        StandbyStatus.serviceRunning = true
        locales = resources.configuration.locales

        val filter = IntentFilter().apply {
            addAction(Intent.ACTION_BATTERY_CHANGED)
            addAction(Intent.ACTION_POWER_CONNECTED)
            addAction(Intent.ACTION_POWER_DISCONNECTED)
            addAction(Intent.ACTION_SCREEN_OFF)
            addAction(Intent.ACTION_SCREEN_ON)
            addAction(Intent.ACTION_USER_PRESENT)
        }
        ContextCompat.registerReceiver(this, receiver, filter, ContextCompat.RECEIVER_NOT_EXPORTED)
    }

    /** Sprache gewechselt: Benachrichtigung und Kanäle neu beschriften. */
    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        if (newConfig.locales == locales) return
        locales = newConfig.locales
        ensureChannels(this)
        getSystemService(NotificationManager::class.java).notify(NOTIF_MONITOR, buildMonitorNotification())
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (!prefs.autoStandbyEnabled) {
            stopSelf()
            return START_NOT_STICKY
        }
        evaluate()
        return START_STICKY
    }

    override fun onDestroy() {
        StandbyStatus.serviceRunning = false
        runCatching { unregisterReceiver(receiver) }
        orientation.stop()
        releaseWakeLock()
        handler.removeCallbacksAndMessages(null)
        super.onDestroy()
    }

    private fun updateCharging(intent: Intent) {
        val plugged = intent.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0)
        val newCharging = plugged != 0
        val newWireless = plugged == BatteryManager.BATTERY_PLUGGED_WIRELESS
        if (newCharging == charging && newWireless == wireless) return
        charging = newCharging
        wireless = newWireless
        StandbyStatus.charging = charging
        StandbyStatus.wireless = wireless
        StandbyStatus.lastEvent = if (wireless) "Wireless charging" else if (charging) "Wired charging" else "Charging ended"
        Log.d(TAG, "charging=$charging wireless=$wireless")

        if (qualifiesCharging()) {
            // Während des Ladens den Sensor aktiv halten (kostet kaum Akku, da am Lader)
            acquireWakeLock()
            orientation.start()
            handler.removeCallbacks(poll)
            handler.postDelayed(poll, POLL_MS)
        } else {
            handler.removeCallbacks(poll)
            orientation.stop()
            releaseWakeLock()
            suppressedUntilReset = false
        }
        evaluate()
    }

    private fun qualifiesCharging() = wireless || (prefs.allowWiredCharging && charging)

    private fun evaluate() {
        val landscape = orientation.landscape
        // „Position passt“: quer stehend, oder flach liegend, wenn das erlaubt ist
        val positionOk = landscape || (prefs.allowFlat && orientation.flat)
        val inWindow = prefs.inTimeWindow(java.util.Calendar.getInstance().get(java.util.Calendar.HOUR_OF_DAY))
        // „Gesperrt“ heißt auch: Bildschirm aus. Die Sperre selbst greift je nach Einstellung
        // erst Sekunden später, ohne dass Android das meldet.
        val locked = keyguard.isKeyguardLocked || !power.isInteractive
        StandbyStatus.landscape = landscape
        StandbyStatus.flat = orientation.flat
        StandbyStatus.inWindow = inWindow
        StandbyStatus.locked = locked

        // Nur bei gesperrtem Handy: nie mitten in der Benutzung (z. B. Video im Querformat) öffnen
        // Das Zeitfenster gilt nur fürs Öffnen; ein offener Standby bleibt nach dessen Ende offen.
        val shouldShow = prefs.autoStandbyEnabled && qualifiesCharging() && positionOk && locked && inWindow

        if (!qualifiesCharging() || !positionOk) {
            suppressedUntilReset = false
            lastLaunchAt = -60_000L
        }

        if (shouldShow) {
            // Nicht öfter als alle 30 s erneut versuchen (sonst blinkt bei fehlender
            // Vollbild-Erlaubnis alle paar Sekunden die Benachrichtigung auf)
            val now = android.os.SystemClock.elapsedRealtime()
            if (!StandbyActivity.isShowing && !suppressedUntilReset && now - lastLaunchAt > 30_000) {
                lastLaunchAt = now
                launchStandby()
            }
        } else if (StandbyActivity.isShowing && StandbyActivity.startedAutomatically) {
            // Bedingungen weggefallen (Laden beendet / hochkant gedreht) -> Standby beenden.
            // Entsperren allein beendet den Standby nicht.
            if (!qualifiesCharging() || !positionOk) StandbyActivity.finishCurrent()
        }
    }

    private fun launchStandby() {
        Log.d(TAG, "launching standby")
        StandbyStatus.lastEvent = "Standby started"
        val intent = StandbyActivity.intent(this, automatic = true)

        // Weg 1: Mit "Über anderen Apps anzeigen" darf die App direkt aus dem Hintergrund starten.
        // Ab Android 15 gilt das nur noch, solange die App selbst ein Overlay-Fenster zeigt;
        // sonst blockiert Android den Start still, ohne Fehler. Dort zusätzlich Weg 2.
        if (Settings.canDrawOverlays(this)) {
            try {
                startActivity(intent)
                if (Build.VERSION.SDK_INT < 35) return
            } catch (e: Exception) {
                Log.w(TAG, "direct start failed", e)
            }
        }
        // Weg 2: Vollbild-Benachrichtigung (wie ein Wecker) – startet die Activity bei gesperrtem Handy.
        val nm = getSystemService(NotificationManager::class.java)
        if (Build.VERSION.SDK_INT >= 34 && !nm.canUseFullScreenIntent()) {
            StandbyStatus.lastEvent = "Full-screen notifications not allowed"
        }
        // Erst entfernen, damit Android die Vollbild-Absicht wirklich neu auslöst
        nm.cancel(NOTIF_LAUNCH)
        val pi = PendingIntent.getActivity(
            this, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val n = NotificationCompat.Builder(this, CHANNEL_LAUNCH)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle("Lumo")
            .setContentText(getString(R.string.launch_notification))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setFullScreenIntent(pi, true)
            .setContentIntent(pi)
            .setAutoCancel(true)
            .setTimeoutAfter(60_000)
            .build()
        nm.notify(NOTIF_LAUNCH, n)
    }

    private fun buildMonitorNotification(): Notification {
        val pi = PendingIntent.getActivity(
            this, 1, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE
        )
        return NotificationCompat.Builder(this, CHANNEL_MONITOR)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle(getString(R.string.monitor_title))
            .setContentText(
                getString(
                    if (prefs.allowWiredCharging) (if (prefs.allowFlat) R.string.monitor_flat else R.string.monitor_landscape)
                    else if (prefs.allowFlat) R.string.monitor_flat_wireless else R.string.monitor_landscape_wireless
                )
            )
            .setOngoing(true)
            .setPriority(NotificationCompat.PRIORITY_MIN)
            .setContentIntent(pi)
            .build()
    }

    private fun acquireWakeLock() {
        if (wakeLock?.isHeld == true) return
        wakeLock = getSystemService(PowerManager::class.java)
            .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "StandByScreen:monitor")
            .apply { setReferenceCounted(false); acquire(12 * 60 * 60 * 1000L) }
    }

    private fun releaseWakeLock() {
        wakeLock?.let { if (it.isHeld) it.release() }
        wakeLock = null
    }
}
