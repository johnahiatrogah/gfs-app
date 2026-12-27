package gh.gfs.app.data

import androidx.room.withTransaction
import gh.gfs.core.CachedAssignment
import gh.gfs.core.CachedIncident
import gh.gfs.core.LocalQueries
import gh.gfs.core.LocalReport
import gh.gfs.core.LocalStore
import gh.gfs.core.MyReport
import gh.gfs.core.OutboxItem
import gh.gfs.core.Sector
import gh.gfs.core.WorkflowResult
import kotlinx.coroutines.flow.map

private const val CURSOR = "syncCursor"

/** [LocalStore] on Room. Every method the interface calls atomic is one database transaction (Q2, Q3). */
class RoomLocalStore(private val db: GfsDatabase) : LocalStore, LocalQueries {
    private val dao = db.dao()

    override suspend fun upsertReport(report: LocalReport) = dao.upsertReport(report.toRow())
    override suspend fun report(localId: String) = dao.report(localId)?.toCore()
    override suspend fun reports() = dao.reports().map { it.toCore() }
    override suspend fun deleteReport(localId: String) = db.withTransaction {
        dao.deleteOutboxForReport(localId)
        dao.deleteReport(localId)
    }
    override suspend fun submit(report: LocalReport, items: List<OutboxItem>) = db.withTransaction {
        dao.upsertReport(report.toRow())
        dao.upsertOutbox(items.map { it.toRow() })
    }
    override suspend fun reopen(draft: LocalReport) = db.withTransaction {
        dao.deleteOutboxForReport(draft.localId)
        dao.upsertReport(draft.toRow())
    }

    override suspend fun enqueue(item: OutboxItem, replacing: List<String>) = db.withTransaction {
        replacing.forEach { dao.deleteOutbox(it) }
        dao.upsertOutbox(listOf(item.toRow()))
    }
    override suspend fun outbox() = dao.outbox().map { it.toCore() }
    override suspend fun updateOutbox(item: OutboxItem) = dao.upsertOutbox(listOf(item.toRow()))
    override suspend fun removeOutbox(id: String) = dao.deleteOutbox(id)
    override suspend fun completeOutbox(item: OutboxItem, reportUpdate: LocalReport?) = db.withTransaction {
        dao.deleteOutbox(item.id)
        reportUpdate?.let { dao.upsertReport(it.toRow()) }
        Unit
    }
    override suspend fun completeAssignmentUpdate(item: OutboxItem, result: WorkflowResult) = db.withTransaction {
        dao.deleteOutbox(item.id)
        val assignmentId = item.assignmentId ?: return@withTransaction
        dao.incidentFor(assignmentId)?.toCore()?.let {
            dao.upsertIncidents(listOf(it.copy(status = result.status, version = result.version).toRow()))
        }
        dao.assignment(assignmentId)?.toCore()?.let { dao.upsertAssignments(listOf(it.copy(status = result.status).toRow())) }
        Unit
    }

    override suspend fun cursor() = dao.meta(CURSOR)
    override suspend fun applySyncPage(
        upserts: List<CachedIncident>, assignmentUpserts: List<CachedAssignment>,
        removedIncidents: List<String>, removedAssignments: List<String>, nextCursor: String,
    ) = db.withTransaction {
        dao.upsertIncidents(upserts.map { it.toRow() })
        dao.upsertAssignments(assignmentUpserts.map { it.toRow() })
        dao.deleteIncidents(removedIncidents)
        dao.deleteAssignments(removedAssignments)
        dao.putMeta(MetaRow(CURSOR, nextCursor))
    }
    override suspend fun incidents() = dao.incidents().map { it.toCore() }
    override suspend fun incident(id: String) = dao.incident(id)?.toCore()
    override suspend fun assignments() = dao.assignments().map { it.toCore() }

    override suspend fun applyMyReports(items: List<MyReport>) = db.withTransaction {
        items.forEach { dao.setServerStatus(it.id, it.status) }
    }
    override suspend fun saveSectors(sectors: List<Sector>) = db.withTransaction {
        dao.deleteAllSectors()
        dao.upsertSectors(sectors.map { it.toRow() })
    }
    override suspend fun sectors() = dao.sectors().map { it.toCore() }
    override suspend fun clearCachedCases() = db.withTransaction {
        dao.deleteAllIncidents()
        dao.deleteAllAssignments()
        dao.deleteMeta(CURSOR)
    }

    override fun observeReports() = dao.observeReports().map { rows -> rows.map { it.toCore() } }
    override fun observeReport(localId: String) = dao.observeReport(localId).map { it?.toCore() }
    override fun observeIncidents() = dao.observeIncidents().map { rows -> rows.map { it.toCore() } }
    override fun observeIncident(id: String) = dao.observeIncident(id).map { it?.toCore() }
    override fun observeAssignments() = dao.observeAssignments().map { rows -> rows.map { it.toCore() } }
    override fun observeOutbox() = dao.observeOutbox().map { rows -> rows.map { it.toCore() } }
    override fun observeSectors() = dao.observeSectors().map { rows -> rows.map { it.toCore() } }
}
