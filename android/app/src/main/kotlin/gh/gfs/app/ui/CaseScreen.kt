package gh.gfs.app.ui

import android.content.Intent
import android.net.Uri
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import gh.gfs.app.AppContainer
import gh.gfs.core.AssignmentUpdate
import gh.gfs.core.CachedAssignment
import gh.gfs.core.CachedIncident
import gh.gfs.core.LocationFlag
import gh.gfs.core.OutboxItem
import gh.gfs.core.OutboxState
import gh.gfs.core.ThreatType
import kotlinx.coroutines.launch
import kotlinx.serialization.json.Json

private fun OutboxItem.update(): AssignmentUpdate = Json.decodeFromString(payload!!)

/** One case, read from the phone. A ranger can start work and submit findings without a signal. */
@Composable
fun CaseScreen(container: AppContainer, data: AppContainer.UserData, id: String, onBack: () -> Unit) {
    val case by remember(id) { data.store.observeIncident(id) }.collectAsStateWithLifecycle(null)
    val outbox by remember(data) { data.store.observeOutbox() }.collectAsStateWithLifecycle(emptyList())
    val assignments by remember(data) { data.store.observeAssignments() }.collectAsStateWithLifecycle(emptyList())
    val c = case ?: return FormScreen("Case", onBack) {}
    val mine = assignments.find { it.id == c.assignmentId }
    CaseDetails(container, data, c, mine, outbox.filter { mine != null && it.assignmentId == mine.id }, onBack)
}

@Composable
private fun CaseDetails(
    container: AppContainer, data: AppContainer.UserData, c: CachedIncident, mine: CachedAssignment?, updates: List<OutboxItem>, onBack: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    val waiting = updates.filter { it.state == OutboxState.PENDING }
    val refused = updates.filter { it.state != OutboxState.PENDING }
    // The status this case will have once the queue is sent.
    val status = waiting.lastOrNull()?.update()?.status ?: c.status
    var problems by remember { mutableStateOf(emptyList<String>()) }
    var findings by rememberSaveable { mutableStateOf("") }
    var site by rememberSaveable { mutableStateOf<List<Double>?>(null) }
    // Give refused findings back to the ranger instead of making them type everything again.
    LaunchedEffect(refused.map { it.id }) {
        refused.lastOrNull()?.update()?.takeIf { findings.isBlank() }?.let { u ->
            findings = u.findings.orEmpty()
            val lat = u.confirmedLatitude; val lng = u.confirmedLongitude
            if (lat != null && lng != null) site = listOf(lat, lng)
        }
    }
    fun send(newStatus: String) {
        scope.launch {
            problems = data.reports.queueAssignmentUpdate(c, newStatus, findings.takeIf { newStatus == "FINDINGS_SUBMITTED" }, site?.get(0), site?.get(1))
            if (problems.isEmpty()) container.scheduler.syncNow()
        }
    }
    val next: Pair<String, String>? = if (mine == null) null else when (status) {
        "ASSIGNED" -> "Start investigating" to "IN_PROGRESS"
        "IN_PROGRESS" -> "Submit findings" to "FINDINGS_SUBMITTED"
        else -> null
    }

    FormScreen(ThreatType.valueOf(c.threatType).label, onBack, "Seen ${localTime(c.observedAt)}", ThreatType.valueOf(c.threatType),
        bottom = next?.let { (label, newStatus) -> { Problems(problems); MainButton(label) { send(newStatus) } } }) {
        Text(c.description, style = MaterialTheme.typography.bodyLarge)
        if (waiting.isNotEmpty()) Notice("Waiting to send: ${waiting.joinToString { statusLabel(it.update().status) }}")
        refused.lastOrNull()?.let { Notice(it.lastError ?: "The server did not accept your last update.") }

        if (mine != null && status == "IN_PROGRESS") {
            SectionTitle("Your findings")
            Input(findings, { findings = it }, "What did you find?", minLines = 3)
            LocationButton(container, "I am at the site: use my location") { site = listOf(it.latitude, it.longitude) }
            site?.let { PlaceCard("%.5f, %.5f".format(it[0], it[1]), "The site, sent with your findings") }
        }
        Position(c.latitude, c.longitude, locationFlagLabel(LocationFlag.valueOf(c.locationFlag)))
        if (c.confirmedLatitude != null) Position(c.confirmedLatitude, c.confirmedLongitude, "Confirmed site")
        Timeline(progress(c, status), c.outcome?.lowercase()?.replace('_', ' ')?.replaceFirstChar { it.uppercase() })
        if (c.landmark != null || mine?.findings != null || c.photoIds.isNotEmpty()) WhiteCard {
            c.landmark?.let { Field("Landmark", it) }
            mine?.findings?.let { Field("Findings", it) }
            if (c.photoIds.isNotEmpty()) Field("Photos", "${c.photoIds.size} on the server")
        }
    }
}

@Composable
private fun Position(lat: Double?, lng: Double?, note: String) {
    val context = LocalContext.current
    PlaceCard(if (lat != null && lng != null) "%.5f, %.5f".format(lat, lng) else null, note) {
        if (lat != null && lng != null) SoftButton("Map") {
            // Any map app on the phone, so a ranger can use one with offline maps.
            runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("geo:$lat,$lng?q=$lat,$lng"))) }
        }
    }
}

/** Findings that could not be delivered because the case moved to someone else. */
@Composable
fun OrphanedUpdate(data: AppContainer.UserData, item: OutboxItem) {
    val scope = rememberCoroutineScope()
    WhiteCard {
        SectionTitle("An update was not accepted")
        Text(item.lastError ?: "The case is no longer assigned to you.")
        item.update().findings?.let { Field("Your findings", it) }
        TextButton({ scope.launch { data.store.removeOutbox(item.id) } }) { Text("Remove") }
    }
}
