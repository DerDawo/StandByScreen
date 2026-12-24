package de.derdawo.standbyscreen

import android.content.Context
import com.google.android.play.core.appupdate.AppUpdateManagerFactory
import com.google.android.play.core.install.model.UpdateAvailability

/** Fragt Google Play, ob es für die installierte App eine neue Version gibt. */
object UpdateSource {

    /**
     * [onResult] kommt auf dem Main-Thread: `versionCode` der neuen Version, 0 = keine.
     * Schlägt fehl, wenn Play nicht erreichbar ist oder die App nicht aus Play stammt.
     */
    fun check(context: Context, onResult: (Result<Int>) -> Unit) {
        AppUpdateManagerFactory.create(context).appUpdateInfo
            .addOnSuccessListener { info ->
                val available = info.updateAvailability() == UpdateAvailability.UPDATE_AVAILABLE
                onResult(Result.success(if (available) info.availableVersionCode() else 0))
            }
            .addOnFailureListener { onResult(Result.failure(it)) }
    }
}
