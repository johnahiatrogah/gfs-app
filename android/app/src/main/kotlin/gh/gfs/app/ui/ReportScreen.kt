package gh.gfs.app.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.Button
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import gh.gfs.app.AppContainer
import gh.gfs.core.LocalState
import kotlinx.coroutines.launch

/** A report I sent: where it is now, and what I wrote. A rejected one can be corrected and sent again. */
@Composable
fun ReportScreen(container: AppContainer, data: AppContainer.UserData, localId: String, onBack: () -> Unit, onEdit: (String) -> Unit) {
    val scope = rememberCoroutineScope()
    val report by remember(localId) { data.store.observeReport(localId) }.collectAsStateWithLifecycle(null)
    val sectors by remember(data) { data.store.observeSectors() }.collectAsStateWithLifecycle(emptyList())
    FormScreen("My report", onBack) {
        val r = report ?: return@FormScreen
        Text(r.threatType?.label.orEmpty(), fontWeight = FontWeight.Bold)
        Field("Status", reportState(r))
        r.lastError?.let { Problems(listOf(it)) }
        if (r.state == LocalState.FAILED) Button({ scope.launch { data.reports.editRejected(r); onEdit(r.localId) } }, Modifier.fillMaxWidth()) {
            Text("Correct and send again")
        }
        Field("What I saw", r.description)
        Field("When", localTime(r.observedAt))
        if (r.latitude != null) Field("Position", "%.5f, %.5f".format(r.latitude, r.longitude))
        sectors.find { it.id == r.sectorId }?.let { Field("Sector", it.name) }
        r.landmark?.takeIf { it.isNotBlank() }?.let { Field("Landmark", it) }
        if (r.photoPaths.isNotEmpty()) Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            r.photoPaths.forEachIndexed { i, p -> Photo(p, i + 1) }
        }
    }
}
