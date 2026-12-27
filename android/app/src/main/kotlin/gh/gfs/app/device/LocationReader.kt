package gh.gfs.app.device

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationManager
import android.os.CancellationSignal
import androidx.core.content.ContextCompat
import androidx.core.location.LocationManagerCompat
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withTimeoutOrNull
import kotlin.coroutines.resume

/** One position fix, using the phone's own GPS. Works without mobile data and without Google Play services. */
class LocationReader(private val context: Context) {
    private val manager = context.getSystemService(LocationManager::class.java)

    fun hasPermission() = granted(Manifest.permission.ACCESS_COARSE_LOCATION) || granted(Manifest.permission.ACCESS_FINE_LOCATION)

    /** Null when location is off, not allowed, or no fix arrives in time (thick canopy, indoors). */
    suspend fun current(): Location? {
        val provider = listOfNotNull(
            LocationManager.GPS_PROVIDER.takeIf { granted(Manifest.permission.ACCESS_FINE_LOCATION) },
            LocationManager.NETWORK_PROVIDER.takeIf { hasPermission() },
        ).firstOrNull { it in manager.allProviders && manager.isProviderEnabled(it) } ?: return null
        return withTimeoutOrNull(45_000) { fix(provider) }
    }

    @SuppressLint("MissingPermission") // current() only picks providers we may use
    private suspend fun fix(provider: String): Location? = suspendCancellableCoroutine { cont ->
        val cancel = CancellationSignal()
        cont.invokeOnCancellation { cancel.cancel() }
        LocationManagerCompat.getCurrentLocation(manager, provider, cancel, ContextCompat.getMainExecutor(context)) {
            if (cont.isActive) cont.resume(it)
        }
    }

    private fun granted(p: String) = ContextCompat.checkSelfPermission(context, p) == PackageManager.PERMISSION_GRANTED
}
