package gh.gfs.app.ui

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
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
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import gh.gfs.app.AppContainer
import gh.gfs.core.AssignmentUpdate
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
    FormScreen("Case", onBack) {
        val c = case ?: return@FormScreen
        Text(ThreatType.valueOf(c.threatType).label, fontWeight = FontWeight.Bold)
        Text(c.description)
        Field("Status", statusLabel(c.status) + (c.outcome?.let { " (${it.lowercase().replace('_', ' ')})" } ?: ""))
        Field("Seen", localTime(c.observedAt))
        c.landmark?.let { Field("Landmark", it) }
        Position("Reported position", c.latitude, c.longitude, locationFlagLabel(LocationFlag.valueOf(c.locationFlag)))
        if (c.confirmedLatitude != null) Position("Confirmed site", c.confirmedLatitude, c.confirmedLongitude, null)
        if (c.photoIds.isNotEmpty()) Field("Photos", "${c.photoIds.size} on the server")

        val mine = assignments.find { it.id == c.assignmentId } ?: return@FormScreen
        mine.findings?.let { Field("Findings", it) }
        val updates = outbox.filter { it.assignmentId == mine.id }
        RangerActions(container, data, c, updates)
    }
}

@Composable
private fun Position(label: String, lat: Double?, lng: Double?, note: String?) {
    val context = LocalContext.current
    Field(label, listOfNotNull(if (lat != null && lng != null) "%.5f, %.5f".format(lat, lng) else null, note).joinToString("\n"))
    if (lat != null && lng != null) OutlinedButton({
        // Any map app on the phone, so a ranger can use one with offline maps.
        runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("geo:$lat,$lng?q=$lat,$lng"))) }
    }) { Text("Open in a map app") }
}

@Composable
private fun RangerActions(container: AppContainer, data: AppContainer.UserData, c: CachedIncident, updates: List<OutboxItem>) {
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
    fun send(newStatus: String) = scope.launch {
        problems = data.reports.queueAssignmentUpdate(c, newStatus, findings.takeIf { newStatus == "FINDINGS_SUBMITTED" }, site?.get(0), site?.get(1))
        if (problems.isEmpty()) container.scheduler.syncNow()
    }

    if (waiting.isNotEmpty()) Notice("Waiting to send: ${waiting.joinToString { statusLabel(it.update().status) }}")
    refused.lastOrNull()?.let { Notice(it.lastError ?: "The server did not accept your last update.") }
    when (status) {
        "ASSIGNED" -> {
            Text("This case is assigned to you.")
            Button({ send("IN_PROGRESS") }, Modifier.fillMaxWidth()) { Text("Start investigating") }
        }
        "IN_PROGRESS" -> {
            SectionTitle("Submit findings")
            OutlinedTextField(findings, { findings = it }, Modifier.fillMaxWidth(), label = { Text("What did you find?") }, minLines = 4)
            LocationButton(container, "I am at the site: use my location") { site = listOf(it.latitude, it.longitude) }
            site?.let { Text("Site: %.5f, %.5f".format(it[0], it[1])) }
            Button({ send("FINDINGS_SUBMITTED") }, Modifier.fillMaxWidth()) { Text("Submit findings") }
        }
    }
    Problems(problems)
}

/** Findings that could not be delivered because the case moved to someone else. */
@Composable
fun OrphanedUpdate(data: AppContainer.UserData, item: OutboxItem) {
    val scope = rememberCoroutineScope()
    Card(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(12.dp)) {
            Text("An update was not accepted", fontWeight = FontWeight.SemiBold)
            Text(item.lastError ?: "The case is no longer assigned to you.")
            item.update().findings?.let { Text("Your findings: $it") }
            TextButton({ scope.launch { data.store.removeOutbox(item.id) } }) { Text("Remove") }
        }
    }
}
