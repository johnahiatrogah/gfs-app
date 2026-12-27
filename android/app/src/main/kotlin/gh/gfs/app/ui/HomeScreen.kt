package gh.gfs.app.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Tab
import androidx.compose.material3.TabRow
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import gh.gfs.app.AppContainer
import gh.gfs.app.data.Session
import gh.gfs.core.LocalState
import gh.gfs.core.OutboxKind
import gh.gfs.core.OutboxState
import gh.gfs.core.Role
import gh.gfs.core.ThreatType
import kotlinx.coroutines.launch

/** My reports, and for rangers the cases saved for offline reading. Everything shown comes from the phone (Q4). */
@Composable
fun HomeScreen(
    container: AppContainer, data: AppContainer.UserData, session: Session,
    onNew: () -> Unit, onOpenDraft: (String) -> Unit, onOpenReport: (String) -> Unit, onOpenCase: (String) -> Unit, onSignInAgain: () -> Unit,
) {
    val reports by remember(data) { data.store.observeReports() }.collectAsStateWithLifecycle(emptyList())
    val outbox by remember(data) { data.store.observeOutbox() }.collectAsStateWithLifecycle(emptyList())
    val syncing by container.scheduler.running.collectAsStateWithLifecycle(false)
    var tab by rememberSaveable { mutableIntStateOf(0) }
    var askSignOut by remember { mutableStateOf(false) }
    val waiting = outbox.count { it.state == OutboxState.PENDING }

    Column(Modifier.fillMaxSize()) {
        TopBar("GFS") {
            TextButton({ container.scheduler.syncNow() }, enabled = session.token != null) { Text(if (syncing) "Syncing" else "Sync", color = Gold) }
            TextButton({ askSignOut = true }) { Text("Sign out", color = Gold) }
        }
        when {
            session.token == null -> Notice("Your sign-in expired. " + (if (waiting > 0) "$waiting waiting to send. " else "") +
                "You can keep working offline.", action = "Sign in", onAction = onSignInAgain)
            waiting > 0 -> Notice("$waiting waiting to send. They go out by themselves when there is a connection.")
        }
        if (data.role == Role.RANGER) TabRow(tab) {
            Tab(tab == 0, { tab = 0 }, text = { Text("My reports") })
            Tab(tab == 1, { tab = 1 }, text = { Text("Cases") })
        }
        if (tab == 1) CaseList(data, onOpenCase, Modifier.weight(1f)) else {
            LazyColumn(Modifier.weight(1f), contentPadding = PaddingValues(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                if (reports.isEmpty()) item { Text("No reports yet. You can write one without a signal.", Modifier.padding(8.dp)) }
                items(reports, key = { it.localId }) { r ->
                    ListCard(r.threatType?.label ?: "No threat type yet", r.description.ifBlank { "No description yet" },
                        reportState(r) + (r.lastError?.let { ". $it" } ?: ""), isProblem = r.state == LocalState.FAILED) {
                        if (r.state == LocalState.DRAFT) onOpenDraft(r.localId) else onOpenReport(r.localId)
                    }
                }
            }
            Button(onNew, Modifier.fillMaxWidth().padding(12.dp)) { Text("Report a threat") }
        }
    }

    if (askSignOut) AlertDialog(
        onDismissRequest = { askSignOut = false },
        title = { Text("Sign out?") },
        text = {
            val drafts = reports.count { it.state == LocalState.DRAFT }
            Text("Saved cases are removed from this phone. " + if (waiting + drafts > 0)
                "$drafts drafts and $waiting unsent items stay on this phone and are there when you sign in again with ${session.email}." else "")
        },
        confirmButton = { TextButton({ askSignOut = false; container.appScope.launch { container.signOut() } }) { Text("Sign out") } },
        dismissButton = { TextButton({ askSignOut = false }) { Text("Stay signed in") } },
    )
}

@Composable
private fun CaseList(data: AppContainer.UserData, onOpen: (String) -> Unit, modifier: Modifier) {
    val cases by remember(data) { data.store.observeIncidents() }.collectAsStateWithLifecycle(emptyList())
    val outbox by remember(data) { data.store.observeOutbox() }.collectAsStateWithLifecycle(emptyList())
    // My assignments first; the sync feed also holds cases I reported myself.
    val (assigned, others) = cases.partition { it.assignmentId != null && !it.reportedByMe || it.status in setOf("ASSIGNED", "IN_PROGRESS") }
    val known = cases.mapNotNull { it.assignmentId }.toSet()
    // An update the server refused for a case that has since left this phone. Without this, the findings would vanish unseen.
    val orphaned = outbox.filter { it.kind == OutboxKind.UPDATE_ASSIGNMENT && it.state != OutboxState.PENDING && it.assignmentId !in known }
    LazyColumn(modifier, contentPadding = PaddingValues(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        items(orphaned, key = { it.id }) { OrphanedUpdate(data, it) }
        if (cases.isEmpty()) item { Text("No cases on this phone yet. Cases a supervisor assigns to you appear here after a sync.", Modifier.padding(8.dp)) }
        items(assigned + others, key = { it.id }) { c ->
            ListCard(ThreatType.valueOf(c.threatType).label, c.description, "${statusLabel(c.status)}, seen ${localTime(c.observedAt)}") { onOpen(c.id) }
        }
    }
}

@Composable
fun ListCard(title: String, text: String, status: String, isProblem: Boolean = false, onClick: () -> Unit) =
    Card(onClick, Modifier.fillMaxWidth()) {
        Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(title, fontWeight = FontWeight.SemiBold)
            Text(text, maxLines = 2, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.bodyMedium)
            Text(status, style = MaterialTheme.typography.labelMedium,
                color = if (isProblem) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
