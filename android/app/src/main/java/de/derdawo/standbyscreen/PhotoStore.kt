package de.derdawo.standbyscreen

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.ImageDecoder
import android.graphics.Matrix
import android.media.ExifInterface
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import java.io.File
import org.json.JSONArray

/**
 * Fotos für die Diashow in Bento (#49). Ausgewählt über den System-Fotopicker (braucht keine
 * Berechtigung für die ganze Galerie). Die Bilder werden verkleinert in den App-Speicher
 * kopiert, damit sie auch bleiben, wenn sie in der Galerie gelöscht werden, und damit die
 * Diashow kleine, schnell dekodierbare Dateien bekommt. Der WebView liest sie unter /photos/.
 */
object PhotoStore {
    /** Längste Seite der gespeicherten Bilder, reicht für Tablets im Querformat. */
    private const val MAX_SIDE = 1920
    private const val MAX_PHOTOS = 200
    const val URL_PATH = "/photos/"

    @Volatile var importing = false
        private set

    fun dir(context: Context) = File(context.filesDir, "photos").apply { mkdirs() }

    fun files(context: Context): List<File> =
        dir(context).listFiles { f -> f.isFile && f.name.endsWith(".jpg") }?.sortedBy { it.name } ?: emptyList()

    fun count(context: Context) = files(context).size

    /** Für die Web-App: Adressen der Fotos als JSON-Liste. */
    fun json(context: Context): String = JSONArray(files(context).map { URL_PATH + it.name }).toString()

    fun clear(context: Context) {
        files(context).forEach { it.delete() }
    }

    /** Intent für den Fotopicker (Android 13+), sonst die Dateiauswahl für Bilder. */
    fun pickIntent(): Intent =
        if (Build.VERSION.SDK_INT >= 33) {
            Intent(MediaStore.ACTION_PICK_IMAGES)
                .putExtra(MediaStore.EXTRA_PICK_IMAGES_MAX, minOf(100, MediaStore.getPickImagesMaxLimit()))
        } else {
            Intent(Intent.ACTION_OPEN_DOCUMENT)
                .addCategory(Intent.CATEGORY_OPENABLE)
                .setType("image/*")
                .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
        }

    fun urisFrom(data: Intent?): List<Uri> {
        data ?: return emptyList()
        val clip = data.clipData
        if (clip != null) return (0 until clip.itemCount).mapNotNull { clip.getItemAt(it).uri }
        return listOfNotNull(data.data)
    }

    /** Kopiert die Bilder im Hintergrund; [done] läuft danach auf dem UI-Thread mit der Anzahl. */
    fun importPhotos(context: Context, uris: List<Uri>, done: (Int) -> Unit) {
        if (uris.isEmpty()) { done(0); return }
        val app = context.applicationContext
        importing = true
        Thread {
            var ok = 0
            val room = (MAX_PHOTOS - count(app)).coerceAtLeast(0)
            uris.take(room).forEachIndexed { i, uri ->
                runCatching {
                    val bmp = decode(app, uri) ?: return@runCatching
                    val file = File(dir(app), "${System.currentTimeMillis()}_$i.jpg")
                    file.outputStream().use { bmp.compress(Bitmap.CompressFormat.JPEG, 88, it) }
                    bmp.recycle()
                    ok++
                }
            }
            importing = false
            Handler(Looper.getMainLooper()).post { done(ok) }
        }.start()
    }

    private fun decode(context: Context, uri: Uri): Bitmap? {
        if (Build.VERSION.SDK_INT >= 28) {
            // ImageDecoder dreht das Bild selbst nach den EXIF-Angaben
            val src = ImageDecoder.createSource(context.contentResolver, uri)
            return ImageDecoder.decodeBitmap(src) { decoder, info, _ ->
                decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
                val w = info.size.width
                val h = info.size.height
                val scale = MAX_SIDE.toFloat() / maxOf(w, h)
                if (scale < 1f) decoder.setTargetSize((w * scale).toInt().coerceAtLeast(1), (h * scale).toInt().coerceAtLeast(1))
            }
        }
        val cr = context.contentResolver
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        cr.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
        var sample = 1
        while (maxOf(bounds.outWidth, bounds.outHeight) / (sample * 2) >= MAX_SIDE) sample *= 2
        val bmp = cr.openInputStream(uri)?.use {
            BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply { inSampleSize = sample })
        } ?: return null
        val rotation = runCatching {
            cr.openInputStream(uri)?.use {
                when (ExifInterface(it).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)) {
                    ExifInterface.ORIENTATION_ROTATE_90 -> 90f
                    ExifInterface.ORIENTATION_ROTATE_180 -> 180f
                    ExifInterface.ORIENTATION_ROTATE_270 -> 270f
                    else -> 0f
                }
            } ?: 0f
        }.getOrDefault(0f)
        val longest = maxOf(bmp.width, bmp.height)
        val scale = if (longest > MAX_SIDE) MAX_SIDE.toFloat() / longest else 1f
        if (rotation == 0f && scale == 1f) return bmp
        val m = Matrix().apply { postScale(scale, scale); postRotate(rotation) }
        return Bitmap.createBitmap(bmp, 0, 0, bmp.width, bmp.height, m, true).also { if (it !== bmp) bmp.recycle() }
    }
}
