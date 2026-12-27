package gh.gfs.app.sync

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkInfo
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import gh.gfs.app.GfsApplication
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import java.util.concurrent.TimeUnit

/** Runs the sync engine in the background, even after the app is closed or the phone restarts. */
class SyncWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val report = (applicationContext as GfsApplication).container.sync() ?: return Result.success()
        return if (report.shouldRetry) Result.retry() else Result.success()
    }
}

/** When to sync. Android waits for a connection by itself, so nothing here checks for one. */
class SyncScheduler(context: Context) {
    private val work = WorkManager.getInstance(context)
    private val online = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()

    val running: Flow<Boolean> = work.getWorkInfosForUniqueWorkFlow(NOW).map { infos -> infos.any { it.state == WorkInfo.State.RUNNING } }

    /**
     * Sync as soon as there is a connection. REPLACE may stop a sync that is half way: that is safe, because
     * every queued write keeps its idempotency key (Q3), and it means a tap never waits out an old retry delay.
     */
    fun syncNow() {
        work.enqueueUniqueWork(NOW, ExistingWorkPolicy.REPLACE, OneTimeWorkRequestBuilder<SyncWorker>()
            .setConstraints(online).setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS).build())
    }

    /**
     * Fetch new assignments and status changes while the app is closed, every 15 minutes: the shortest Android allows, and it
     * may wait longer to save battery. Under 100 KB of data a day when nothing changes. UPDATE replaces an older interval.
     */
    fun startBackground() {
        work.enqueueUniquePeriodicWork(BACKGROUND, ExistingPeriodicWorkPolicy.UPDATE,
            PeriodicWorkRequestBuilder<SyncWorker>(15, TimeUnit.MINUTES).setConstraints(online).build())
    }

    fun stop() {
        work.cancelUniqueWork(NOW)
        work.cancelUniqueWork(BACKGROUND)
    }

    private companion object {
        const val NOW = "sync-now"
        const val BACKGROUND = "sync-hourly" // the name 0.1 and 0.2 used, so an update replaces that job
    }
}
