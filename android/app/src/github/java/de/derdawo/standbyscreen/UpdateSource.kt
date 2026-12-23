package de.derdawo.standbyscreen

import android.content.Context

/** Die APK von außerhalb des Play Stores bekommt keine Updates mehr, nur den Umzugshinweis ([Updater.moved]). */
object UpdateSource {
    fun check(@Suppress("UNUSED_PARAMETER") context: Context, onResult: (Result<Int>) -> Unit) = onResult(Result.success(0))
}
