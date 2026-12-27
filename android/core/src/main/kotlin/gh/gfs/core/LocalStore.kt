package gh.gfs.core

import kotlinx.coroutines.flow.Flow

/**
 * Everything the phone keeps between app restarts (Q2). The Android app implements this with
 * Room; tests use [InMemoryLocalStore]. Methods that change several things must be atomic.
 */
interface LocalStore {
    // My reports and drafts
    suspend fun upsertReport(report: LocalReport)
    suspend fun report(localId: String): LocalReport?
    suspend fun reports(): List<LocalReport>
    /** Atomically: remove the report and anything still queued for it. */
    suspend fun deleteReport(localId: String)

    /** Atomically: mark the draft PENDING and queue its writes. Nothing is lost if the app dies here. */
    suspend fun submit(report: LocalReport, items: List<OutboxItem>)
    /** Atomically: save the rejected report as a draft again and drop its queued writes. */
    suspend fun reopen(draft: LocalReport)

    // Outbox
    /** Atomically: queue [item], replacing the updates with these ids (rejected ones the user has redone). */
    suspend fun enqueue(item: OutboxItem, replacing: List<String> = emptyList())
    suspend fun outbox(): List<OutboxItem>          // oldest first
    suspend fun updateOutbox(item: OutboxItem)
    suspend fun removeOutbox(id: String)
    /** Atomically: remove the item and record what the server said about its report. */
    suspend fun completeOutbox(item: OutboxItem, reportUpdate: LocalReport?)
    /**
     * Atomically: remove the item and move the cached case to the status and version the server answered with,
     * so the next update from this phone is based on the right version even before the next pull.
     */
    suspend fun completeAssignmentUpdate(item: OutboxItem, result: WorkflowResult)

    // Cached cases (ranger) and sync cursor
    suspend fun cursor(): String?
    /** Atomically apply one page and save its cursor, so a crash never skips or repeats a page. */
    suspend fun applySyncPage(upserts: List<CachedIncident>, assignmentUpserts: List<CachedAssignment>,
                              removedIncidents: List<String>, removedAssignments: List<String>, nextCursor: String)
    suspend fun incidents(): List<CachedIncident>
    suspend fun incident(id: String): CachedIncident?
    suspend fun assignments(): List<CachedAssignment>

    /** Refresh the server status of my own reports. Only id and status are used. */
    suspend fun applyMyReports(items: List<MyReport>)

    /** Forest sectors this user may pick, kept so a report can be written offline. */
    suspend fun saveSectors(sectors: List<Sector>)
    suspend fun sectors(): List<Sector>

    /** Sign-out: drop other people's case data and the cursor. My reports, drafts and unsent updates stay. */
    suspend fun clearCachedCases()
}

/** Live queries for the screens. Separate from [LocalStore] because the sync engine never needs them. */
interface LocalQueries {
    fun observeReports(): Flow<List<LocalReport>>
    fun observeReport(localId: String): Flow<LocalReport?>
    fun observeIncidents(): Flow<List<CachedIncident>>
    fun observeIncident(id: String): Flow<CachedIncident?>
    fun observeAssignments(): Flow<List<CachedAssignment>>
    fun observeOutbox(): Flow<List<OutboxItem>>
    fun observeSectors(): Flow<List<Sector>>
}
