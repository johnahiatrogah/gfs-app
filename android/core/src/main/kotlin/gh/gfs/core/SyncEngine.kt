package gh.gfs.core

import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.decodeFromJsonElement

data class SyncReport(
    val sent: Int = 0,
    val replayed: Int = 0,
    val failed: Int = 0,
    val conflicts: Int = 0,
    val pulledChanges: Int = 0,
    val stoppedOffline: Boolean = false,
    val needsSignIn: Boolean = false,
) {
    /** Tell WorkManager to try again later. */
    val shouldRetry get() = stoppedOffline
}

/**
 * Push the outbox in order, then pull changes (rangers) or refresh tip status (public).
 *
 * Safety rules (Q3, M2 section 8.2):
 * - Every item keeps the idempotency key it was queued with, so resending after a lost reply is harmless.
 * - A network error stops the push and leaves everything queued; nothing is dropped.
 * - 409 VERSION_CONFLICT marks the item CONFLICT and the pull fetches the latest case.
 * - Other 4xx answers mark the item FAILED with the server's message, for the user to see.
 * - Several photos are separate items: one that fails does not hold back the report or the others.
 * - A photo waits until its report has a server id.
 * - Each pulled page is applied together with its cursor, in one transaction.
 */
class SyncEngine(
    private val store: LocalStore,
    private val api: GfsApi,
    private val role: () -> Role?,
    private val readFile: (String) -> ByteArray?,
) {
    private val json = Json { ignoreUnknownKeys = true }
    private val running = Mutex()

    suspend fun run(): SyncReport = running.withLock {
        val r = role() ?: return SyncReport(needsSignIn = true)
        var report = push()
        if (report.stoppedOffline || report.needsSignIn) return report
        if (store.sectors().isEmpty()) refreshSectors(r)
        report = when (r) {
            Role.RANGER -> pull(report)
            Role.PUBLIC -> refreshMyReports(report)
            else -> report
        }
        report
    }

    /** Keep the sector list on the phone. A ranger may only report in their own post's sectors (server rule). */
    suspend fun refreshSectors(role: Role) {
        val all = (api.sectors() as? ApiResult.Ok)?.value?.items ?: return
        val mine = if (role == Role.RANGER) {
            val postId = (api.me() as? ApiResult.Ok)?.value?.postId ?: return
            all.filter { it.postId == postId }
        } else all
        store.saveSectors(mine)
    }

    /** Sign-out. Waits for a running sync to stop, so it cannot put cases back after they were cleared. */
    suspend fun forgetCases() = running.withLock { store.clearCachedCases() }

    private suspend fun push(): SyncReport {
        var rep = SyncReport()
        for (item in store.outbox()) {
            if (item.state != OutboxState.PENDING) continue
            val result: ApiResult<*> = when (item.kind) {
                OutboxKind.CREATE_INCIDENT -> api.createIncident(item.idempotencyKey,
                    json.decodeFromString(NewIncident.serializer(), item.payload!!))
                OutboxKind.UPLOAD_PHOTO -> {
                    val serverId = store.report(item.reportLocalId!!)?.serverId ?: continue // parent not sent yet
                    val bytes = readFile(item.filePath!!)
                    if (bytes == null) {
                        store.completeOutbox(item, null) // photo was deleted from the phone; the report itself is safe
                        continue
                    }
                    api.uploadPhoto(item.idempotencyKey, serverId, bytes, "image/jpeg")
                }
                OutboxKind.UPDATE_ASSIGNMENT -> api.updateAssignment(item.idempotencyKey, item.assignmentId!!,
                    json.decodeFromString(AssignmentUpdate.serializer(), item.payload!!))
            }
            when (result) {
                is ApiResult.Ok<*> -> {
                    rep = rep.copy(sent = rep.sent + 1, replayed = rep.replayed + if (result.replayed) 1 else 0)
                    val value = result.value
                    val update = if (value is IncidentCreated) store.report(item.reportLocalId!!)?.copy(
                        state = LocalState.RECEIVED, serverId = value.incidentId, serverStatus = value.status, lastError = null)
                    else null
                    if (value is WorkflowResult) store.completeAssignmentUpdate(item, value) else store.completeOutbox(item, update)
                }
                is ApiResult.NetworkError -> {
                    store.updateOutbox(item.copy(attempts = item.attempts + 1, lastError = "No connection. Will retry."))
                    return rep.copy(stoppedOffline = true)
                }
                is ApiResult.HttpError -> when {
                    result.status == 401 -> return rep.copy(needsSignIn = true)
                    result.retryable -> {
                        store.updateOutbox(item.copy(attempts = item.attempts + 1, lastError = result.message))
                        return rep.copy(stoppedOffline = true)
                    }
                    result.code == "VERSION_CONFLICT" -> {
                        store.updateOutbox(item.copy(state = OutboxState.CONFLICT, lastError = "The case changed on the server. Review it and try again."))
                        rep = rep.copy(conflicts = rep.conflicts + 1)
                    }
                    else -> {
                        store.updateOutbox(item.copy(state = OutboxState.FAILED, lastError = result.message))
                        item.reportLocalId?.takeIf { item.kind == OutboxKind.CREATE_INCIDENT }?.let { id ->
                            store.report(id)?.let { store.upsertReport(it.copy(state = LocalState.FAILED, lastError = result.message)) }
                        }
                        // The report arrived but this photo did not: say so without calling the report itself failed.
                        item.reportLocalId?.takeIf { item.kind == OutboxKind.UPLOAD_PHOTO }?.let { id ->
                            store.report(id)?.let { store.upsertReport(it.copy(lastError = "A photo was not accepted: ${result.message}")) }
                        }
                        rep = rep.copy(failed = rep.failed + 1)
                    }
                }
            }
        }
        return rep
    }

    private suspend fun pull(start: SyncReport): SyncReport {
        var rep = start
        var cursor = store.cursor()
        while (true) {
            val page = when (val res = api.sync(cursor)) {
                is ApiResult.Ok -> res.value
                is ApiResult.NetworkError -> return rep.copy(stoppedOffline = true)
                is ApiResult.HttpError -> return if (res.status == 401) rep.copy(needsSignIn = true) else rep.copy(stoppedOffline = res.retryable)
            }
            val incidents = mutableListOf<CachedIncident>()
            val assignments = mutableListOf<CachedAssignment>()
            val removedIncidents = mutableListOf<String>()
            val removedAssignments = mutableListOf<String>()
            for (c in page.changes) {
                val upsert = c.operation == "UPSERT" && c.data != null
                when (c.recordType) {
                    "INCIDENT" -> if (upsert) incidents += json.decodeFromJsonElement<CachedIncident>(c.data!!) else removedIncidents += c.recordId
                    "ASSIGNMENT" -> if (upsert) assignments += json.decodeFromJsonElement<CachedAssignment>(c.data!!) else removedAssignments += c.recordId
                }
            }
            store.applySyncPage(incidents, assignments, removedIncidents, removedAssignments, page.nextCursor)
            rep = rep.copy(pulledChanges = rep.pulledChanges + page.changes.size)
            cursor = page.nextCursor
            if (!page.hasMore) break
        }
        // My own reports are also in the feed. Show their case status under "My reports". Done from everything saved,
        // not only this page, so a status that was missed before is put right by the next sync.
        store.applyMyReports(store.incidents().filter { it.reportedByMe }
            .map { MyReport(it.id, it.threatType, it.status, createdAt = "", summary = "") })
        // Conflicted updates were based on an old version; the fresh case is now cached for the ranger to review.
        return rep
    }

    private suspend fun refreshMyReports(start: SyncReport): SyncReport =
        when (val res = api.myReports(null)) {
            is ApiResult.Ok -> { store.applyMyReports(res.value.items); start }
            is ApiResult.NetworkError -> start.copy(stoppedOffline = true)
            is ApiResult.HttpError -> if (res.status == 401) start.copy(needsSignIn = true) else start
        }
}
