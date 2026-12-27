package gh.gfs.core

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.File
import java.io.IOException

/** A version of this app that the backend offers (ADR-0010). */
@Serializable
data class AppRelease(val versionCode: Long, val versionName: String, val sizeBytes: Long, val notes: String? = null)

/** Asks the backend for the newest app version and downloads it. Needs no sign-in. */
class ReleaseApi(private val baseUrl: () -> String, private val http: OkHttpClient = OkHttpClient()) {
    private val json = Json { ignoreUnknownKeys = true }

    /** Null when nothing is published, offline, or the backend is too old to know about releases. */
    suspend fun latest(): AppRelease? = withContext(Dispatchers.IO) {
        try {
            http.newCall(request("/app/latest")).execute().use { if (it.isSuccessful) json.decodeFromString<AppRelease>(it.body!!.string()) else null }
        } catch (_: IOException) {
            null
        } catch (_: SerializationException) {
            null // not our API, such as a Wi-Fi sign-in page
        }
    }

    /** Writes to a second file first, so [into] only ever holds a complete download. */
    suspend fun download(release: AppRelease, into: File, onProgress: (Float) -> Unit) = withContext(Dispatchers.IO) {
        val part = File(into.path + ".part")
        into.parentFile?.mkdirs()
        http.newCall(request("/app/versions/${release.versionCode}")).execute().use { res ->
            if (!res.isSuccessful) throw IOException("Download failed (${res.code})")
            part.outputStream().use { out ->
                val input = res.body!!.byteStream()
                val buffer = ByteArray(64 * 1024)
                var done = 0L
                while (true) {
                    ensureActive()
                    val n = input.read(buffer)
                    if (n < 0) break
                    out.write(buffer, 0, n)
                    done += n
                    onProgress((done.toFloat() / release.sizeBytes).coerceAtMost(1f))
                }
                if (done != release.sizeBytes) throw IOException("Download is incomplete")
            }
        }
        if (!part.renameTo(into)) throw IOException("Cannot save the download")
    }

    private fun request(path: String) = Request.Builder().url(baseUrl().trimEnd('/') + "/api/v1" + path).build()
}
