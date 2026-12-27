package gh.gfs.core

import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/** Reference implementation used by tests (and handy for previews). */
class InMemoryLocalStore : LocalStore {
    private val lock = Mutex()
    private val reports = LinkedHashMap<String, LocalReport>()
    private val outbox = LinkedHashMap<String, OutboxItem>()
    private val incidents = LinkedHashMap<String, CachedIncident>()
    private val assignments = LinkedHashMap<String, CachedAssignment>()
    private var sectors = emptyList<Sector>()
    private var cursor: String? = null

    override suspend fun upsertReport(report: LocalReport) = lock.withLock { reports[report.localId] = report }
    override suspend fun report(localId: String) = lock.withLock { reports[localId] }
    override suspend fun reports() = lock.withLock { reports.values.toList() }
    override suspend fun deleteReport(localId: String) = lock.withLock {
        reports.remove(localId)
        outbox.values.removeAll { it.reportLocalId == localId }
        Unit
    }
    override suspend fun submit(report: LocalReport, items: List<OutboxItem>) = lock.withLock {
        reports[report.localId] = report
        items.forEach { outbox[it.id] = it }
    }
    override suspend fun reopen(draft: LocalReport) = lock.withLock {
        outbox.values.removeAll { it.reportLocalId == draft.localId }
        reports[draft.localId] = draft
    }
    override suspend fun enqueue(item: OutboxItem, replacing: List<String>) = lock.withLock {
        replacing.forEach { outbox.remove(it) }
        outbox[item.id] = item
    }
    override suspend fun removeOutbox(id: String) = lock.withLock { outbox.remove(id); Unit }
    override suspend fun completeAssignmentUpdate(item: OutboxItem, result: WorkflowResult) = lock.withLock {
        outbox.remove(item.id)
        incidents.values.find { it.assignmentId == item.assignmentId }
            ?.let { incidents[it.id] = it.copy(status = result.status, version = result.version) }
        assignments[item.assignmentId]?.let { assignments[it.id] = it.copy(status = result.status) }
        Unit
    }
    override suspend fun outbox() = lock.withLock { outbox.values.sortedBy { it.createdAt } }
    override suspend fun updateOutbox(item: OutboxItem) = lock.withLock { outbox[item.id] = item }
    override suspend fun completeOutbox(item: OutboxItem, reportUpdate: LocalReport?) = lock.withLock {
        outbox.remove(item.id)
        reportUpdate?.let { reports[it.localId] = it }
        Unit
    }
    override suspend fun cursor() = lock.withLock { cursor }
    override suspend fun applySyncPage(upserts: List<CachedIncident>, assignmentUpserts: List<CachedAssignment>,
                                       removedIncidents: List<String>, removedAssignments: List<String>, nextCursor: String) = lock.withLock {
        upserts.forEach { incidents[it.id] = it }
        assignmentUpserts.forEach { assignments[it.id] = it }
        removedIncidents.forEach { incidents.remove(it) }
        removedAssignments.forEach { assignments.remove(it) }
        cursor = nextCursor
    }
    override suspend fun incidents() = lock.withLock { incidents.values.toList() }
    override suspend fun incident(id: String) = lock.withLock { incidents[id] }
    override suspend fun assignments() = lock.withLock { assignments.values.toList() }
    override suspend fun applyMyReports(items: List<MyReport>) = lock.withLock {
        val byServerId = reports.values.filter { it.serverId != null }.associateBy { it.serverId }
        for (m in items) byServerId[m.id]?.let { reports[it.localId] = it.copy(serverStatus = m.status) }
    }
    override suspend fun saveSectors(sectors: List<Sector>) = lock.withLock { this.sectors = sectors }
    override suspend fun sectors() = lock.withLock { sectors }
    override suspend fun clearCachedCases() = lock.withLock { incidents.clear(); assignments.clear(); cursor = null }
}
