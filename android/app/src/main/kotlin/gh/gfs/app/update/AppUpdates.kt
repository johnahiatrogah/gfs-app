package gh.gfs.app.update

import android.content.Context
import android.content.Intent
import androidx.core.content.FileProvider
import androidx.core.content.edit
import androidx.core.content.pm.PackageInfoCompat
import gh.gfs.core.AppRelease
import gh.gfs.core.ReleaseApi
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import java.io.File
import java.io.IOException

/** A newer version, and how far getting it has come. [progress] is null when nothing is being downloaded. */
data class Update(val release: AppRelease, val prompt: Boolean, val progress: Float? = null, val problem: String? = null)

/** What only Android can do with an app file. Tests replace it. */
interface Installer {
    val installedVersion: Long
    /** The version inside [apk], or null when the file is broken or is another app. */
    fun versionOf(apk: File): Long?
    /** Opens Android's own install screen. The person confirms there, and Android checks the signature. */
    fun install(apk: File)
}

/** Finds, downloads and hands over a newer version of this app (ADR-0010). */
class AppUpdates(
    context: Context,
    private val api: ReleaseApi,
    private val installer: Installer,
    private val scope: CoroutineScope,
    private val now: () -> Long = System::currentTimeMillis,
) {
    private val prefs = context.getSharedPreferences("updates", Context.MODE_PRIVATE)
    private val dir = File(context.cacheDir, "updates")
    private val state = MutableStateFlow<Update?>(null)
    val available: StateFlow<Update?> = state

    suspend fun check() {
        if (state.value?.progress != null) return // busy
        val release = api.latest()
        if (state.value?.progress != null) return // the person tapped Update while we were asking
        if (release == null) return
        if (release.versionCode <= installer.installedVersion) {
            dir.deleteRecursively() // the file of an update that is now installed
            state.value = null
            return
        }
        val hidden = prefs.getLong("later-version", 0) == release.versionCode && now() < prefs.getLong("later-until", 0)
        val current = state.value
        state.value = Update(release, prompt = !hidden, problem = current?.problem.takeIf { current?.release == release })
    }

    /** Hide the prompt for a day. The account window still offers the update. */
    fun later() {
        val update = state.value ?: return
        prefs.edit { putLong("later-version", update.release.versionCode); putLong("later-until", now() + DAY_MS) }
        state.value = update.copy(prompt = false, problem = null)
    }

    /** Runs in the app's scope: the download goes on when the person opens another screen. */
    fun start() {
        val update = state.value ?: return
        if (update.progress != null) return
        val release = update.release
        state.value = Update(release, prompt = true, progress = 0f)
        scope.launch {
            val file = File(dir, "gfs-app-${release.versionCode}.apk")
            val problem = try {
                // Already there when the person closed Android's install screen and tries again.
                if (!isGood(file, release)) {
                    dir.deleteRecursively()
                    api.download(release, file) { p -> state.value = Update(release, prompt = true, progress = p) }
                }
                if (isGood(file, release)) { installer.install(file); null } else "The update file is not right. Tell your GFS administrator."
            } catch (_: IOException) {
                "The download stopped. Check your connection and try again."
            } catch (_: RuntimeException) { // no install screen, or blocked by the phone's owner
                "Android could not open the update."
            }
            state.value = Update(release, prompt = true, problem = problem)
        }
    }

    private fun isGood(file: File, release: AppRelease) = file.exists() && installer.versionOf(file) == release.versionCode

    private companion object { const val DAY_MS = 24 * 60 * 60 * 1000L }
}

class AndroidInstaller(private val context: Context) : Installer {
    private val packages get() = context.packageManager

    override val installedVersion get() = PackageInfoCompat.getLongVersionCode(packages.getPackageInfo(context.packageName, 0))

    override fun versionOf(apk: File): Long? =
        packages.getPackageArchiveInfo(apk.path, 0)?.takeIf { it.packageName == context.packageName }?.let(PackageInfoCompat::getLongVersionCode)

    override fun install(apk: File) = context.startActivity(Intent(Intent.ACTION_VIEW)
        .setDataAndType(FileProvider.getUriForFile(context, "${context.packageName}.photos", apk), "application/vnd.android.package-archive")
        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK))
}
