package gh.gfs.app.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.safeDrawingPadding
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
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import gh.gfs.app.AppContainer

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
    Box(Modifier.fillMaxSize().background(Green).safeDrawingPadding().background(MaterialTheme.colorScheme.background)) {
        val s = session
        var signingInAgain by rememberSaveable { mutableStateOf(false) }
        if (s?.token != null) signingInAgain = false
        if (s == null || signingInAgain) {
            BackHandler(enabled = s != null) { signingInAgain = false }
            SignInScreen(container, knownEmail = s?.email, onCancel = if (s == null) null else ({ signingInAgain = false }))
        } else key(s.userId) {
            val data = remember(s.userId, s.role) { container.userData(s) }
            var screen by rememberSaveable { mutableStateOf(HOME) }
            var homeTab by rememberSaveable { mutableIntStateOf(0) } // kept here, so Back from a case returns to Cases
            // Opening the app is a good moment to send and fetch. Does nothing offline.
            LaunchedEffect(s.token) { if (s.token != null) container.scheduler.syncNow() }
            BackHandler(enabled = screen != HOME) { screen = HOME }
            when {
                screen.startsWith(EDIT) -> key(screen) {
                    ReportEditScreen(container, data, screen.removePrefix(EDIT), onDone = { screen = HOME })
                }
                screen.startsWith(REPORT) -> ReportScreen(container, data, screen.removePrefix(REPORT),
                    onBack = { screen = HOME }, onEdit = { screen = EDIT + it })
                screen.startsWith(CASE) -> CaseScreen(container, data, screen.removePrefix(CASE), onBack = { screen = HOME })
                else -> HomeScreen(container, data, s, homeTab, { homeTab = it },
                    onNew = { screen = EDIT + data.reports.newDraft().localId },
                    onOpenDraft = { screen = EDIT + it },
                    onOpenReport = { screen = REPORT + it },
                    onOpenCase = { screen = CASE + it },
                    onSignInAgain = { signingInAgain = true })
            }
        }
    }
}
