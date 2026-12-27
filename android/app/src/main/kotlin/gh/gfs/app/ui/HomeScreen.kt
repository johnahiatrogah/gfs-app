package gh.gfs.app.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role as SemanticsRole
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import gh.gfs.app.AppContainer
import gh.gfs.app.BuildConfig
import gh.gfs.app.data.Session
import gh.gfs.core.CachedIncident
import gh.gfs.core.LocalReport
import gh.gfs.core.LocalState
import gh.gfs.core.OutboxKind
import gh.gfs.core.OutboxState
import gh.gfs.core.Role
import gh.gfs.core.ThreatType
import kotlinx.coroutines.launch
import java.time.LocalTime

/** My reports, and for rangers the cases saved for offline reading. Everything shown comes from the phone (Q4). */
@Composable
fun HomeScreen(
    container: AppContainer, data: AppContainer.UserData, session: Session, tab: Int, onTab: (Int) -> Unit,
    onNew: (ThreatType) -> Unit, onOpenDraft: (String) -> Unit, onOpenReport: (String) -> Unit, onOpenCase: (String) -> Unit, onSignInAgain: () -> Unit,
) {
    val reports by remember(data) { data.store.observeReports() }.collectAsStateWithLifecycle(emptyList())
    val outbox by remember(data) { data.store.observeOutbox() }.collectAsStateWithLifecycle(emptyList())
    val syncing by container.scheduler.running.collectAsStateWithLifecycle(false)
    val update by container.updates.available.collectAsStateWithLifecycle()
    var account by remember { mutableStateOf(false) }
    val waiting = outbox.count { it.state == OutboxState.PENDING }
    val isRanger = data.role == Role.RANGER

    val sync = @Composable { SyncPill(waiting, syncing, session.token != null) { container.syncNow() } }
    val avatar = @Composable { Avatar(session.name) { account = true } }
    val expired: LazyListScope.() -> Unit = {
        if (session.token == null) item {
            Notice("Your sign-in expired. " + (if (waiting > 0) "$waiting waiting to send. " else "") + "You can keep working offline.",
                Modifier.padding(horizontal = 20.dp), action = "Sign in", onAction = onSignInAgain)
        }
    }
    Box(Modifier.fillMaxSize()) {
        // Room at the end, so the last card can scroll clear of the floating bar.
        val space = PaddingValues(bottom = if (isRanger) 116.dp else 24.dp)
        if (tab == 1 && isRanger) CaseList(data, space, onOpenCase, sync, avatar, expired)
        else LazyColumn(Modifier.fillMaxSize(), contentPadding = space, verticalArrangement = Arrangement.spacedBy(12.dp)) {
            item { Welcome(session.name, sync, avatar, onNew) }
            expired()
            item { ListTitle("My reports") }
            if (reports.isEmpty()) item { EmptyText("No reports yet. You can write one without a signal.") }
            items(reports, key = { it.localId }) { r -> ReportCard(r) { if (r.state == LocalState.DRAFT) onOpenDraft(r.localId) else onOpenReport(r.localId) } }
        }
        if (isRanger) FloatingBar(Modifier.align(Alignment.BottomCenter)) {
            BarItem("My reports", Icons.Reports, tab == 0) { onTab(0) }
            BarItem("Cases", Icons.Cases, tab == 1) { onTab(1) }
        }
    }

    if (account) AlertDialog(
        onDismissRequest = { account = false },
        title = { Text(session.name) },
        text = {
            val drafts = reports.count { it.state == LocalState.DRAFT }
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("${session.email}\nGFS version ${BuildConfig.VERSION_NAME}")
                update?.let { SoftButton("Update to ${it.release.versionName}") { account = false; container.updates.start() } }
                Text("When you sign out, saved cases are removed from this phone. " + if (waiting + drafts > 0)
                    "Your drafts and unsent reports stay on this phone and are there when you sign in again." else "")
            }
        },
        confirmButton = { TextButton({ account = false; container.appScope.launch { container.signOut() } }) { Text("Sign out") } },
        dismissButton = { TextButton({ account = false }) { Text("Close") } },
    )
}

/** The forest header. The threat buttons sit half over its curved edge, one tap away from a report. */
@Composable
private fun Welcome(name: String, sync: @Composable () -> Unit, avatar: @Composable () -> Unit, onNew: (ThreatType) -> Unit) = Box {
    ForestScene(Modifier.matchParentSize().padding(bottom = 84.dp).clip(HeaderShape))
    Column(Modifier.padding(horizontal = 20.dp)) {
        Row(Modifier.padding(top = 16.dp)) {
            Column(Modifier.weight(1f), Arrangement.spacedBy(2.dp)) {
                Text(greeting(LocalTime.now().hour), color = Mint, style = MaterialTheme.typography.bodyMedium)
                Text(name, Modifier.semantics { heading() }, color = Color.White, style = MaterialTheme.typography.headlineSmall)
                sync()
            }
            avatar()
        }
        Spacer(Modifier.height(84.dp))
        ThreatButtons(null, onNew)
        Text("Tap what you see to report it, even without a signal", Modifier.fillMaxWidth().padding(top = 10.dp),
            color = InkSoft, style = MaterialTheme.typography.bodySmall, textAlign = TextAlign.Center)
    }
}

/** Says whether everything is sent. A tap sends and fetches now. */
@Composable
private fun SyncPill(waiting: Int, syncing: Boolean, enabled: Boolean, onSync: () -> Unit) =
    Surface(onSync, Modifier.semantics { onClick("Sync now", null) }, enabled, CircleShape, color = Color(0xFF0F3325), contentColor = Color.White) {
        Row(Modifier.padding(start = 10.dp, end = 14.dp, top = 6.dp, bottom = 6.dp), Arrangement.spacedBy(6.dp), Alignment.CenterVertically) {
            Icon(if (waiting > 0) Icons.Waiting else Icons.Sent, null, Modifier.size(18.dp), tint = Gold)
            Text(if (syncing) "Syncing" else if (waiting > 0) "$waiting waiting to send" else "Everything is sent", style = MaterialTheme.typography.labelMedium)
        }
    }

@Composable
private fun Avatar(name: String, onClick: () -> Unit) =
    Surface(onClick, Modifier.size(48.dp).semantics { contentDescription = "Account" }, shape = CircleShape, color = Color(0xFF0F3325), border = BorderStroke(2.dp, Gold)) {
        Box(contentAlignment = Alignment.Center) {
            Text(name.split(' ').filter { it.isNotEmpty() }.take(2).joinToString("") { it.take(1).uppercase() }, Modifier.clearAndSetSemantics {},
                color = Color.White, style = MaterialTheme.typography.labelLarge)
        }
    }

@Composable
private fun FloatingBar(modifier: Modifier, content: @Composable RowScope.() -> Unit) =
    Surface(modifier.padding(horizontal = 20.dp, vertical = 14.dp).fillMaxWidth(), shape = CircleShape, color = Color.White, shadowElevation = 8.dp) {
        Row(Modifier.padding(horizontal = 12.dp), content = content)
    }

@Composable
private fun RowScope.BarItem(text: String, icon: ImageVector, selected: Boolean, onClick: () -> Unit) =
    Column(Modifier.weight(1f).clip(CircleShape).selectable(selected, role = SemanticsRole.Tab, onClick = onClick).padding(vertical = 8.dp),
        horizontalAlignment = Alignment.CenterHorizontally) {
        val color = if (selected) Green else InkSoft
        Box(Modifier.size(64.dp, 32.dp).background(if (selected) Mint else Color.Transparent, CircleShape), Alignment.Center) { Icon(icon, null, tint = color) }
        Text(text, color = color, style = MaterialTheme.typography.labelMedium, fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium)
    }

@Composable
private fun CaseList(
    data: AppContainer.UserData, space: PaddingValues, onOpen: (String) -> Unit,
    sync: @Composable () -> Unit, avatar: @Composable () -> Unit, expired: LazyListScope.() -> Unit,
) {
    val cases by remember(data) { data.store.observeIncidents() }.collectAsStateWithLifecycle(emptyList())
    val outbox by remember(data) { data.store.observeOutbox() }.collectAsStateWithLifecycle(emptyList())
    // My open assignments first; the sync feed also holds cases I reported myself.
    val (toDo, rest) = cases.partition { it.assignmentId != null && it.status in setOf("ASSIGNED", "IN_PROGRESS") }
    val (finished, others) = rest.partition { it.status in setOf("CLOSED", "DUPLICATE") }
    val known = cases.mapNotNull { it.assignmentId }.toSet()
    // An update the server refused for a case that has since left this phone. Without this, the findings would vanish unseen.
    val orphaned = outbox.filter { it.kind == OutboxKind.UPDATE_ASSIGNMENT && it.state != OutboxState.PENDING && it.assignmentId !in known }
    LazyColumn(Modifier.fillMaxSize(), contentPadding = space, verticalArrangement = Arrangement.spacedBy(12.dp)) {
        item {
            Column {
                Header("Cases", null, "Saved on this phone", action = avatar)
                Box(Modifier.padding(start = 20.dp, top = 14.dp)) { sync() }
            }
        }
        expired()
        items(orphaned, key = { it.id }) { Box(Modifier.padding(horizontal = 20.dp)) { OrphanedUpdate(data, it) } }
        if (cases.isEmpty()) item { EmptyText("No cases on this phone yet. Cases a supervisor assigns to you appear here after a sync.") }
        section("Needs your action", toDo, onOpen)
        section("With the ranger post", others, onOpen)
        section("Finished", finished, onOpen)
    }
}

private fun LazyListScope.section(title: String, cases: List<CachedIncident>, onOpen: (String) -> Unit) {
    if (cases.isEmpty()) return
    item { ListTitle(title) }
    items(cases, key = { it.id }) { c ->
        ListCard(ThreatType.valueOf(c.threatType), c.description, statusLabel(c.status), progress(c), c.observedAt) { onOpen(c.id) }
    }
}

@Composable
private fun ReportCard(r: LocalReport, onClick: () -> Unit) {
    val progress = if (r.state == LocalState.RECEIVED) progress(r.serverStatus ?: "RECEIVED") else progress("REPORTED").copy(reached = 0)
    val color = when (r.state) {
        LocalState.FAILED -> MaterialTheme.colorScheme.error
        LocalState.RECEIVED -> Green
        else -> Amber
    }
    ListCard(r.threatType, r.description.ifBlank { "No description yet" }, reportState(r) + (r.lastError?.let { ". $it" } ?: ""), progress, r.observedAt, color, onClick)
}

@Composable
private fun ListTitle(text: String) =
    Text(text, Modifier.padding(start = 20.dp, end = 20.dp, top = 8.dp).semantics { heading() }, style = MaterialTheme.typography.titleLarge)

@Composable
private fun EmptyText(text: String) = Text(text, Modifier.padding(horizontal = 20.dp), color = InkSoft)

@Composable
private fun ListCard(threat: ThreatType?, text: String, status: String, progress: Progress, date: String, statusColor: Color = Green, onClick: () -> Unit) =
    Surface(onClick, Modifier.padding(horizontal = 20.dp).fillMaxWidth(), shape = CardShape, color = Color.White) {
        Column(Modifier.padding(14.dp), Arrangement.spacedBy(12.dp)) {
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                ThreatIcon(threat, 46.dp)
                Column(Modifier.weight(1f)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(threat?.label ?: "No threat type yet", Modifier.weight(1f), style = MaterialTheme.typography.titleSmall)
                        Spacer(Modifier.width(8.dp))
                        Text(shortDate(date), style = MaterialTheme.typography.bodySmall, color = InkSoft)
                    }
                    Text(text, maxLines = 1, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.bodyMedium, color = InkSoft)
                }
            }
            StepBar(progress.reached, progress.steps.size)
            Text(status, style = MaterialTheme.typography.labelLarge, color = statusColor)
        }
    }
