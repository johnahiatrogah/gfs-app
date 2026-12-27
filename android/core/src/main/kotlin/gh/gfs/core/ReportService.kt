package gh.gfs.core

import kotlinx.serialization.json.Json
import java.time.Instant
import java.util.UUID

/** Use cases the screens call. Every write goes to the local store first, never straight to the network. */
class ReportService(
    private val store: LocalStore,
    private val role: () -> Role,
    private val clock: () -> Long = System::currentTimeMillis,
    private val newId: () -> String = { UUID.randomUUID().toString() },
) {
    private val json = Json { explicitNulls = false }

    fun newDraft(): LocalReport = LocalReport(
        localId = newId(), threatType = null, description = "", latitude = null, longitude = null, accuracyM = null,
        locationSource = null, sectorId = null, landmark = null, observedAt = Instant.ofEpochMilli(clock()).toString(),
        state = LocalState.DRAFT, updatedAt = clock(),
    )

    suspend fun saveDraft(draft: LocalReport) {
        require(draft.state == LocalState.DRAFT) { "Only drafts can be edited." }
        store.upsertReport(draft.copy(updatedAt = clock()))
    }

    /**
     * Turns a draft into queued writes in one atomic step. The idempotency keys are created here,
     * once, and stored with the items, so a retry days later is still recognised by the server.
     * Text goes first; the optional photo is a separate item so a failed photo never blocks the report.
     */
    suspend fun submit(draft: LocalReport): List<String> {
        val problems = ReportRules.problems(draft, role())
        if (problems.isNotEmpty()) return problems
        val now = clock()
        val body = NewIncident(
            threatType = draft.threatType!!.name, description = draft.description.trim(),
            latitude = draft.latitude, longitude = draft.longitude,
            locationAccuracyM = draft.accuracyM.takeIf { draft.latitude != null },
            locationSource = draft.locationSource?.name.takeIf { draft.latitude != null },
            sectorId = draft.sectorId, landmark = draft.landmark?.trim()?.ifEmpty { null }, observedAt = draft.observedAt,
        )
        val items = buildList {
            add(OutboxItem(id = newId(), kind = OutboxKind.CREATE_INCIDENT, idempotencyKey = newId(),
                reportLocalId = draft.localId, payload = json.encodeToString(NewIncident.serializer(), body), createdAt = now))
            draft.photoPaths.forEachIndexed { i, path ->
                add(OutboxItem(id = newId(), kind = OutboxKind.UPLOAD_PHOTO, idempotencyKey = newId(),
                    reportLocalId = draft.localId, filePath = path, createdAt = now + 1 + i))
            }
        }
        store.submit(draft.copy(state = LocalState.PENDING, updatedAt = now), items)
        return emptyList()
    }

    /** The server refused this report. Make it editable again; submitting it later queues fresh writes. */
    suspend fun editRejected(report: LocalReport): LocalReport {
        require(report.state == LocalState.FAILED) { "Only rejected reports can be reopened." }
        return report.copy(state = LocalState.DRAFT, lastError = null, updatedAt = clock()).also { store.reopen(it) }
    }

    /** Ranger: start work or submit findings on an assigned case, queued for sync. */
    suspend fun queueAssignmentUpdate(incident: CachedIncident, status: String, findings: String? = null,
                                      siteLat: Double? = null, siteLng: Double? = null): List<String> {
        val assignmentId = incident.assignmentId ?: return listOf("This case is not assigned to you.")
        if (status == "FINDINGS_SUBMITTED" && (findings?.trim()?.length ?: 0) < 5) return listOf("Describe your findings (at least 5 characters).")
        if ((findings?.trim()?.length ?: 0) > 5000) return listOf("Findings are too long (5000 characters at most).")
        // The version we last saw. If someone else changes the case first, the server answers 409 and we refresh.
        // Updates still waiting to be sent will each raise the version by one. Rejected ones will not: they are replaced.
        val (waiting, rejected) = store.outbox()
            .filter { it.kind == OutboxKind.UPDATE_ASSIGNMENT && it.assignmentId == assignmentId }
            .partition { it.state == OutboxState.PENDING }
        val body = AssignmentUpdate(status, incident.version + waiting.size, findings?.trim(), siteLat, siteLng)
        store.enqueue(OutboxItem(id = newId(), kind = OutboxKind.UPDATE_ASSIGNMENT, idempotencyKey = newId(),
            assignmentId = assignmentId, payload = json.encodeToString(AssignmentUpdate.serializer(), body), createdAt = clock()), replacing = rejected.map { it.id })
        return emptyList()
    }
}
