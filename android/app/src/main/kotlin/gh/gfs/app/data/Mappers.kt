package gh.gfs.app.data

import gh.gfs.core.CachedAssignment
import gh.gfs.core.CachedIncident
import gh.gfs.core.LocalReport
import gh.gfs.core.OutboxItem
import gh.gfs.core.Sector
import kotlinx.serialization.json.Json

// Table rows <-> core classes. Nothing else.

private val format = Json { ignoreUnknownKeys = true }

fun LocalReport.toRow() = ReportRow(localId, threatType, description, latitude, longitude, accuracyM, locationSource, sectorId,
    landmark, observedAt, format.encodeToString(photoPaths), state, serverId, serverStatus, lastError, updatedAt)

fun ReportRow.toCore() = LocalReport(localId, threatType, description, latitude, longitude, accuracyM, locationSource, sectorId,
    landmark, observedAt, format.decodeFromString(photoPaths), state, serverId, serverStatus, lastError, updatedAt)

fun OutboxItem.toRow() = OutboxRow(id, kind, idempotencyKey, reportLocalId, payload, filePath, assignmentId, state, attempts,
    lastError, createdAt)

fun OutboxRow.toCore() = OutboxItem(id, kind, idempotencyKey, reportLocalId, payload, filePath, assignmentId, state, attempts,
    lastError, createdAt)

fun CachedIncident.toRow() = IncidentRow(id, assignmentId, observedAt, format.encodeToString(this))
fun IncidentRow.toCore(): CachedIncident = format.decodeFromString(json)

fun CachedAssignment.toRow() = AssignmentRow(id, format.encodeToString(this))
fun AssignmentRow.toCore(): CachedAssignment = format.decodeFromString(json)

fun Sector.toRow() = SectorRow(id, name, postId, postName)
fun SectorRow.toCore() = Sector(id, name, postId, postName)
