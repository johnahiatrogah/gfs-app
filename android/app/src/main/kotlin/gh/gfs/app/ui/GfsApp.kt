package gh.gfs.app.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.windowInsetsTopHeight
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.repeatOnLifecycle
import gh.gfs.app.AppContainer
import gh.gfs.app.sync.syncWhileOnline
import gh.gfs.core.ThreatType
import kotlinx.coroutines.flow.first

/**
 * Which screen is open, as text so Android can restore it when it kills the app to free memory
 * (common on 2 GB phones, and likely while the camera is open).
 */
private const val HOME = "home"
private const val EDIT = "edit/"
private const val REPORT = "report/"
private const val CASE = "case/"

@Composable
fun GfsApp(container: AppContainer) {
    val session by container.sessions.session.collectAsStateWithLifecycle()
    // Green behind the clock, so the curved headers reach the top of the phone.
    Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background))
    Box(Modifier.fillMaxWidth().windowInsetsTopHeight(WindowInsets.safeDrawing).background(Forest))
    Box(Modifier.fillMaxSize().safeDrawingPadding()) {
        val s = session
        // Ask for a newer version each time the app comes on screen, and again after signing in: a test build then knows the server.
        val lifecycle = LocalLifecycleOwner.current.lifecycle
        LaunchedEffect(s?.userId, lifecycle) {
            lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) { container.online.first { it }; container.updates.check() }
        }
        var signingInAgain by rememberSaveable { mutableStateOf(false) }
        if (s?.token != null) signingInAgain = false
        if (s == null || signingInAgain) {
            BackHandler(enabled = s != null) { signingInAgain = false }
            SignInScreen(container, knownEmail = s?.email, onCancel = if (s == null) null else ({ signingInAgain = false }))
            UpdatePrompt(container.updates)
        } else key(s.userId) {
            val data = remember(s.userId, s.role) { container.userData(s) }
            var screen by rememberSaveable { mutableStateOf(HOME) }
            var homeTab by rememberSaveable { mutableIntStateOf(0) } // kept here, so Back from a case returns to Cases
            // Nobody should have to tap Sync: fetch when the app opens, when the connection returns, and regularly while it is on screen.
            LaunchedEffect(s.token, lifecycle) {
                if (s.token == null) return@LaunchedEffect
                container.scheduler.startBackground()
                lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) { syncWhileOnline(container.online) { container.sync() } }
            }
            BackHandler(enabled = screen != HOME) { screen = HOME }
            when {
                screen.startsWith(EDIT) -> key(screen) {
                    // "edit/<id>", or "edit/<id>/FIRE" for a new report started from a threat button.
                    val (id, threat) = (screen.removePrefix(EDIT) + "/").split('/')
                    ReportEditScreen(container, data, id, ThreatType.entries.find { it.name == threat }, onDone = { screen = HOME })
                }
                screen.startsWith(REPORT) -> ReportScreen(container, data, screen.removePrefix(REPORT),
                    onBack = { screen = HOME }, onEdit = { screen = EDIT + it })
                screen.startsWith(CASE) -> CaseScreen(container, data, screen.removePrefix(CASE), onBack = { screen = HOME })
                else -> {
                    UpdatePrompt(container.updates)
                    HomeScreen(container, data, s, homeTab, { homeTab = it },
                    onNew = { threat -> screen = EDIT + data.reports.newDraft().localId + "/" + threat.name },
                    onOpenDraft = { screen = EDIT + it },
                    onOpenReport = { screen = REPORT + it },
                    onOpenCase = { screen = CASE + it },
                    onSignInAgain = { signingInAgain = true })
                }
            }
        }
    }
}
