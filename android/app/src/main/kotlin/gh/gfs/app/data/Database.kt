package gh.gfs.app.data

import android.content.Context
import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.Upsert
import gh.gfs.core.LocalState
import gh.gfs.core.LocationSource
import gh.gfs.core.OutboxKind
import gh.gfs.core.OutboxState
import gh.gfs.core.ThreatType
import kotlinx.coroutines.flow.Flow

// Tables on the phone. The core module has no Android code, so it has its own classes;
// Mappers.kt converts between the two.

@Entity(tableName = "reports")
data class ReportRow(
    @PrimaryKey val localId: String,
    val threatType: ThreatType?,
    val description: String,
    val latitude: Double?,
    val longitude: Double?,
    val accuracyM: Double?,
    val locationSource: LocationSource?,
    val sectorId: String?,
    val landmark: String?,
    val observedAt: String,
    /** JSON list of file paths. */
    val photoPaths: String,
    val state: LocalState,
    val serverId: String?,
    val serverStatus: String?,
    val lastError: String?,
    val updatedAt: Long,
)

@Entity(tableName = "outbox", indices = [Index("createdAt"), Index("reportLocalId")])
data class OutboxRow(
    @PrimaryKey val id: String,
    val kind: OutboxKind,
    val idempotencyKey: String,
    val reportLocalId: String?,
    val payload: String?,
    val filePath: String?,
    val assignmentId: String?,
    val state: OutboxState,
    val attempts: Int,
    val lastError: String?,
    val createdAt: Long,
)

/** A cached case. The phone only reads it as a whole, so the server's record is kept as JSON. */
@Entity(tableName = "incidents", indices = [Index("assignmentId")])
data class IncidentRow(@PrimaryKey val id: String, val assignmentId: String?, val observedAt: String, val json: String)

@Entity(tableName = "assignments")
data class AssignmentRow(@PrimaryKey val id: String, val json: String)

@Entity(tableName = "sectors")
data class SectorRow(@PrimaryKey val id: String, val name: String, val postId: String, val postName: String)

/** Small single values, such as the sync cursor. */
@Entity(tableName = "meta")
data class MetaRow(@PrimaryKey val name: String, val value: String)

@Dao
interface GfsDao {
    @Upsert suspend fun upsertReport(row: ReportRow)
    @Query("SELECT * FROM reports WHERE localId = :id") suspend fun report(id: String): ReportRow?
    @Query("SELECT * FROM reports WHERE localId = :id") fun observeReport(id: String): Flow<ReportRow?>
    @Query("SELECT * FROM reports ORDER BY updatedAt DESC") suspend fun reports(): List<ReportRow>
    @Query("SELECT * FROM reports ORDER BY updatedAt DESC") fun observeReports(): Flow<List<ReportRow>>
    @Query("DELETE FROM reports WHERE localId = :id") suspend fun deleteReport(id: String)
    @Query("UPDATE reports SET serverStatus = :status WHERE serverId = :serverId AND serverStatus IS NOT :status")
    suspend fun setServerStatus(serverId: String, status: String)

    @Upsert suspend fun upsertOutbox(rows: List<OutboxRow>)
    // rowid breaks ties between items queued in the same millisecond.
    @Query("SELECT * FROM outbox ORDER BY createdAt, rowid") suspend fun outbox(): List<OutboxRow>
    @Query("SELECT * FROM outbox ORDER BY createdAt, rowid") fun observeOutbox(): Flow<List<OutboxRow>>
    @Query("DELETE FROM outbox WHERE id = :id") suspend fun deleteOutbox(id: String)
    @Query("DELETE FROM outbox WHERE reportLocalId = :localId") suspend fun deleteOutboxForReport(localId: String)

    @Upsert suspend fun upsertIncidents(rows: List<IncidentRow>)
    @Query("SELECT * FROM incidents WHERE id = :id") suspend fun incident(id: String): IncidentRow?
    @Query("SELECT * FROM incidents WHERE id = :id") fun observeIncident(id: String): Flow<IncidentRow?>
    @Query("SELECT * FROM incidents WHERE assignmentId = :assignmentId") suspend fun incidentFor(assignmentId: String): IncidentRow?
    @Query("SELECT * FROM incidents ORDER BY observedAt DESC") suspend fun incidents(): List<IncidentRow>
    @Query("SELECT * FROM incidents ORDER BY observedAt DESC") fun observeIncidents(): Flow<List<IncidentRow>>
    @Query("DELETE FROM incidents WHERE id IN (:ids)") suspend fun deleteIncidents(ids: List<String>)
    @Query("DELETE FROM incidents") suspend fun deleteAllIncidents()

    @Upsert suspend fun upsertAssignments(rows: List<AssignmentRow>)
    @Query("SELECT * FROM assignments") suspend fun assignments(): List<AssignmentRow>
    @Query("SELECT * FROM assignments") fun observeAssignments(): Flow<List<AssignmentRow>>
    @Query("SELECT * FROM assignments WHERE id = :id") suspend fun assignment(id: String): AssignmentRow?
    @Query("DELETE FROM assignments WHERE id IN (:ids)") suspend fun deleteAssignments(ids: List<String>)
    @Query("DELETE FROM assignments") suspend fun deleteAllAssignments()

    @Upsert suspend fun upsertSectors(rows: List<SectorRow>)
    @Query("DELETE FROM sectors") suspend fun deleteAllSectors()
    @Query("SELECT * FROM sectors ORDER BY name") suspend fun sectors(): List<SectorRow>
    @Query("SELECT * FROM sectors ORDER BY name") fun observeSectors(): Flow<List<SectorRow>>

    @Upsert suspend fun putMeta(row: MetaRow)
    @Query("SELECT value FROM meta WHERE name = :name") suspend fun meta(name: String): String?
    @Query("DELETE FROM meta WHERE name = :name") suspend fun deleteMeta(name: String)
}

@Database(
    entities = [ReportRow::class, OutboxRow::class, IncidentRow::class, AssignmentRow::class, SectorRow::class, MetaRow::class],
    version = 1,
)
abstract class GfsDatabase : RoomDatabase() {
    abstract fun dao(): GfsDao

    companion object {
        /**
         * One database file per account, so on a shared phone nobody sees or sends another person's
         * reports. No destructive migration: a missing migration must fail in testing, not erase drafts.
         */
        fun open(context: Context, userId: String): GfsDatabase =
            Room.databaseBuilder(context, GfsDatabase::class.java, "gfs-$userId.db").build()
    }
}
