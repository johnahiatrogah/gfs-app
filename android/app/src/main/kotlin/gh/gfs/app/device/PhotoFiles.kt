package gh.gfs.app.device

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.media.ExifInterface
import android.net.Uri
import androidx.core.content.FileProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.util.UUID

private const val MAX_SIDE_PX = 1280
private const val JPEG_QUALITY = 75

/**
 * Photos attached to reports, kept in the app's private folder so they survive restarts and are still
 * there when the gallery copy is deleted. A 4 to 12 MB camera picture becomes roughly 100 to 400 KB, and
 * saving it again drops the hidden metadata (phone model, exact position) that camera files carry.
 */
class PhotoFiles(private val context: Context) {
    private val dir get() = File(context.filesDir, "photos").apply { mkdirs() }

    /** An empty file for the camera app to write into, and the address to give it. */
    fun newCameraFile(): Pair<String, Uri> {
        val file = File(dir, "camera-${UUID.randomUUID()}.jpg")
        return file.path to FileProvider.getUriForFile(context, "${context.packageName}.photos", file)
    }

    /** Shrinks the picture the camera app saved at [path] and deletes the full-size original. Null if unreadable. */
    suspend fun importCamera(path: String): String? = withContext(Dispatchers.IO) {
        val original = File(path)
        try { shrink(Uri.fromFile(original)) } finally { original.delete() }
    }

    /** Copies and shrinks a picture chosen from the phone. The person's own file is not touched. */
    suspend fun importPicked(uri: Uri): String? = withContext(Dispatchers.IO) { shrink(uri) }

    fun read(path: String): ByteArray? = runCatching { File(path).readBytes() }.getOrNull()
    fun delete(path: String) { File(path).delete() }

    private fun shrink(uri: Uri): String? = runCatching {
        val open = { context.contentResolver.openInputStream(uri) ?: error("Cannot open $uri") }
        // Read the size first, then decode a reduced version: a full 12 MP bitmap needs about 48 MB of memory.
        val size = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        open().use { BitmapFactory.decodeStream(it, null, size) }
        val longest = maxOf(size.outWidth, size.outHeight)
        if (longest <= 0) return null
        var sample = 1
        while (longest / (sample * 2) >= MAX_SIDE_PX) sample *= 2
        val decoded = open().use { BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply { inSampleSize = sample }) } ?: return null
        val degrees = open().use { rotation(ExifInterface(it)) }

        val scale = minOf(1f, MAX_SIDE_PX.toFloat() / maxOf(decoded.width, decoded.height))
        val matrix = Matrix().apply { postScale(scale, scale); postRotate(degrees) }
        val upright = Bitmap.createBitmap(decoded, 0, 0, decoded.width, decoded.height, matrix, true)
        val out = File(dir, "${UUID.randomUUID()}.jpg")
        out.outputStream().use { upright.compress(Bitmap.CompressFormat.JPEG, JPEG_QUALITY, it) }
        out.path
    }.getOrNull()

    private fun rotation(exif: ExifInterface): Float =
        when (exif.getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)) {
            ExifInterface.ORIENTATION_ROTATE_90 -> 90f
            ExifInterface.ORIENTATION_ROTATE_180 -> 180f
            ExifInterface.ORIENTATION_ROTATE_270 -> 270f
            else -> 0f
        }
}

/** A small bitmap for the screen, so three thumbnails do not use the memory of three photos (Q4). */
suspend fun loadThumbnail(path: String): Bitmap? = withContext(Dispatchers.IO) {
    BitmapFactory.decodeFile(path, BitmapFactory.Options().apply { inSampleSize = 4 })
}
