package gh.gfs.app.data

import android.content.Context
import androidx.core.content.edit
import gh.gfs.app.BuildConfig
import gh.gfs.core.LoginResponse
import gh.gfs.core.Role
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

/**
 * Who is signed in. [token] is null when the sign-in expired: the person can still read saved cases and
 * write reports, and only sending waits until they sign in again.
 */
data class Session(val userId: String, val name: String, val email: String, val role: Role, val token: String?)

/** Kept in the app's private storage, which other apps cannot read and backups skip. The password is never stored. */
class SessionStore(context: Context) {
    private val prefs = context.getSharedPreferences("session", Context.MODE_PRIVATE)
    private val state = MutableStateFlow(load())
    val session: StateFlow<Session?> = state

    val serverUrl: String
        get() = prefs.getString("serverUrl", null).takeIf { BuildConfig.TEST_BUILD } ?: BuildConfig.API_URL

    fun setServerUrl(url: String) = prefs.edit { putString("serverUrl", url.trim()) }

    fun signedIn(login: LoginResponse, email: String) =
        save(Session(login.userId, login.name, email, Role.valueOf(login.role), login.accessToken))

    /** The server refused [refusedToken]. Ignored if the person has signed in again since that request left. */
    fun expired(refusedToken: String?) {
        state.value?.takeIf { it.token == refusedToken }?.let { save(it.copy(token = null)) }
    }

    fun signOut() = save(null)

    private fun save(s: Session?) {
        prefs.edit(commit = true) {
            for (k in listOf("userId", "name", "email", "role", "token")) remove(k)
            s?.let {
                putString("userId", it.userId); putString("name", it.name); putString("email", it.email)
                putString("role", it.role.name); putString("token", it.token)
            }
        }
        state.value = s
    }

    private fun load(): Session? = prefs.getString("userId", null)?.let {
        Session(it, prefs.getString("name", "")!!, prefs.getString("email", "")!!,
            Role.valueOf(prefs.getString("role", null) ?: return null), prefs.getString("token", null))
    }
}
