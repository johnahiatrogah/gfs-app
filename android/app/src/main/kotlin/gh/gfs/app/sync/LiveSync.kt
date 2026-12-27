package gh.gfs.app.sync

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.util.Log
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.conflate
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlin.time.Duration
import kotlin.time.Duration.Companion.seconds

/** How often an open app looks for changes. See android/README.md for what it costs. */
val WHILE_OPEN = 10.seconds

/** True when the phone has a connection. Says so at once when it already has one. */
fun connection(context: Context): Flow<Boolean> = callbackFlow {
    val manager = context.getSystemService(ConnectivityManager::class.java)
    val callback = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) { trySend(true) }
        override fun onLost(network: Network) { trySend(false) }
    }
    manager.registerDefaultNetworkCallback(callback)
    awaitClose { manager.unregisterNetworkCallback(callback) }
}.conflate().distinctUntilChanged()

/**
 * Sync when the connection comes, then again [every] so often until it goes. Runs only while the app is on screen;
 * in the background [SyncScheduler] takes over. One sync finishes before the next wait starts, so a slow
 * connection never has two at once.
 */
suspend fun syncWhileOnline(online: Flow<Boolean>, every: Duration = WHILE_OPEN, sync: suspend () -> Unit) =
    online.collectLatest { connected ->
        while (connected) {
            syncQuietly(sync)
            delay(every)
        }
    }

/** A sync nobody is waiting for must not close the app when it goes wrong; the next one tries again. */
suspend fun syncQuietly(sync: suspend () -> Unit) {
    try {
        sync()
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        Log.w("GFS", "Automatic sync failed", e)
    }
}
