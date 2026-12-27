package gh.gfs.app.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import gh.gfs.app.AppContainer
import gh.gfs.core.LocalState
import gh.gfs.core.locationFlag
import kotlinx.coroutines.launch

/** A report I sent: where it is now, and what I wrote. A rejected one can be corrected and sent again. */
@Composable
fun ReportScreen(container: AppContainer, data: AppContainer.UserData, localId: String, onBack: () -> Unit, onEdit: (String) -> Unit) {
    val scope = rememberCoroutineScope()
    val report by remember(localId) { data.store.observeReport(localId) }.collectAsStateWithLifecycle(null)
    val sectors by remember(data) { data.store.observeSectors() }.collectAsStateWithLifecycle(emptyList())
    val r = report ?: return FormScreen("My report", onBack) {}
    FormScreen(r.threatType?.label ?: "My report", onBack, "Seen ${localTime(r.observedAt)}", r.threatType, bottom = if (r.state != LocalState.FAILED) null else ({
        MainButton("Correct and send again") { scope.launch { data.reports.editRejected(r); onEdit(r.localId) } }
    })) {
        Text(r.description, style = MaterialTheme.typography.bodyLarge)
        r.lastError?.let { Problems(listOf(it)) }
        if (r.state == LocalState.RECEIVED) Timeline(progress(r.serverStatus ?: "RECEIVED")) else Notice(reportState(r))
        if (r.latitude != null) PlaceCard("%.5f, %.5f".format(r.latitude, r.longitude), locationFlagLabel(locationFlag(true, r.locationSource, r.accuracyM)))
        val sector = sectors.find { it.id == r.sectorId }?.name
        val landmark = r.landmark?.takeIf { it.isNotBlank() }
        if (sector != null || landmark != null) WhiteCard {
            sector?.let { Field("Forest sector", it) }
            landmark?.let { Field("Landmark", it) }
        }
        if (r.photoPaths.isNotEmpty()) {
            SectionTitle("Photos")
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) { r.photoPaths.forEachIndexed { i, p -> Photo(p, i + 1) } }
        }
    }
}
