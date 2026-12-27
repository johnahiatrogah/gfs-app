package gh.gfs.app

import android.app.Application
import android.content.Context
import gh.gfs.app.data.GfsDatabase
import gh.gfs.app.data.RoomLocalStore
import gh.gfs.app.data.Session
import gh.gfs.app.data.SessionStore
import gh.gfs.app.device.LocationReader
import gh.gfs.app.device.PhotoFiles
import gh.gfs.app.sync.SyncScheduler
import gh.gfs.app.sync.connection
import gh.gfs.app.sync.syncQuietly
import gh.gfs.app.update.AndroidInstaller
import gh.gfs.app.update.AppUpdates
import gh.gfs.core.ApiResult
import gh.gfs.core.GfsApi
import gh.gfs.core.HttpGfsApi
import gh.gfs.core.LoginResponse
import gh.gfs.core.ReleaseApi
import gh.gfs.core.ReportService
import gh.gfs.core.Role
import gh.gfs.core.SyncEngine
import gh.gfs.core.SyncReport
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

class GfsApplication : Application() {
    val container by lazy { AppContainer(this) }
}

/**
 * Composition root: the only place that creates objects and connects them, like backend/src/app.js
 * and web/js/main.js. Screens and the sync worker receive what they need from here.
 */
class AppContainer(context: Context) {
    private val appContext = context.applicationContext
    val sessions = SessionStore(appContext)
    val photos = PhotoFiles(appContext)
    val location = LocationReader(appContext)
    val scheduler = SyncScheduler(appContext)
    val online = connection(appContext)
    /** For signing in only; it carries no token. */
    private val publicApi: GfsApi = HttpGfsApi({ sessions.serverUrl }, { null })

    /** For work that must finish even if the screen closes, such as saving the last words of a draft. */
    val appScope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    val updates = AppUpdates(appContext, ReleaseApi({ sessions.serverUrl }), AndroidInstaller(appContext), appScope)

    /** Everything that belongs to one account. */
    class UserData(val userId: String, val role: Role, val store: RoomLocalStore, val reports: ReportService, val engine: SyncEngine)

    private var current: UserData? = null

    @Synchronized
    fun userData(session: Session): UserData {
        current?.let { if (it.userId == session.userId && it.role == session.role) return it }
        // Only this account's token: if someone else signs in while a sync runs, its writes must not go out in their name.
        val api = HttpGfsApi({ sessions.serverUrl }, { sessions.session.value?.takeIf { it.userId == session.userId }?.token })
        val store = RoomLocalStore(GfsDatabase.open(appContext, session.userId))
        return UserData(session.userId, session.role, store, ReportService(store, { session.role }),
            SyncEngine(store, api, { session.role }, photos::read)).also { current = it }
    }

    /** Called by the background worker. Null when nobody is signed in or the sign-in has expired. */
    suspend fun sync(): SyncReport? {
        val session = sessions.session.value?.takeIf { it.token != null } ?: return null
        val report = userData(session).engine.run()
        if (report.needsSignIn) sessions.expired(session.token)
        return report
    }

    /**
     * Send right away, from this process: the background job can take seconds to start. The job is queued as well, for when
     * there is no connection or the app closes half way. Both may run; the engine takes turns and never sends twice (Q3).
     */
    fun syncNow() {
        scheduler.syncNow()
        appScope.launch { syncQuietly { sync() } }
    }

    /** Null when signed in, otherwise a message for the person. */
    suspend fun signIn(email: String, password: String): String? = open(email, publicApi.login(email.trim(), password))

    suspend fun register(email: String, password: String, name: String, contact: String?): String? =
        open(email, publicApi.register(email.trim(), password, name.trim(), contact?.trim()?.ifEmpty { null }))

    private suspend fun open(email: String, result: ApiResult<LoginResponse>): String? = when (result) {
        is ApiResult.HttpError -> result.message
        is ApiResult.NetworkError -> "No connection to the GFS server. Signing in needs internet once; after that you can work offline."
        is ApiResult.Ok -> if (result.value.role != Role.RANGER.name && result.value.role != Role.PUBLIC.name) {
            "This app is for rangers and the public. Supervisors and admins use the GFS website."
        } else {
            sessions.signedIn(result.value, email.trim())
            val session = sessions.session.value!!
            appScope.launch { userData(session).engine.refreshSectors(session.role) }
            scheduler.startBackground()
            syncNow()
            null
        }
    }

    /** Case data leaves the phone. My own drafts and unsent reports stay, and go out when I sign in again. */
    suspend fun signOut() {
        val session = sessions.session.value ?: return
        scheduler.stop()
        sessions.signOut()
        userData(session).engine.forgetCases()
    }
}
