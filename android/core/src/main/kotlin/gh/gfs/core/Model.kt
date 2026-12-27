package gh.gfs.core

import kotlinx.serialization.Serializable

enum class Role { PUBLIC, RANGER, SUPERVISOR, ADMIN }

enum class ThreatType(val label: String) {
    MINING("Suspected mining"), LOGGING("Suspected logging"), FIRE("Forest fire alert")
}

enum class LocationSource { GPS, MANUAL }
enum class LocationFlag { OK, WEAK, MISSING }

/**
 * Where a report is on the phone. M1 slide 11: "show saved, pending and received states clearly".
 * DRAFT    saved on the phone only, still editable
 * PENDING  submitted by the user, waiting in the outbox for a connection
 * RECEIVED the server confirmed it (has a server id)
 * FAILED   the server rejected it (e.g. invalid field); needs the user's attention
 */
enum class LocalState { DRAFT, PENDING, RECEIVED, FAILED }

/** A report the user created on this phone (ranger observation or public tip). */
data class LocalReport(
    val localId: String,
    val threatType: ThreatType?,
    val description: String,
    val latitude: Double?,
    val longitude: Double?,
    val accuracyM: Double?,
    val locationSource: LocationSource?,
    val sectorId: String?,
    val landmark: String?,
    val observedAt: String,
    /** Files on this phone, already shrunk. Each is sent as its own request after the report. */
    val photoPaths: List<String> = emptyList(),
    val state: LocalState,
    val serverId: String? = null,
    val serverStatus: String? = null,
    val lastError: String? = null,
    val updatedAt: Long = System.currentTimeMillis(),
)

enum class OutboxKind { CREATE_INCIDENT, UPLOAD_PHOTO, UPDATE_ASSIGNMENT }
enum class OutboxState { PENDING, FAILED, CONFLICT }

/**
 * One write waiting to reach the server. The idempotency key is created when the item is
 * queued and never changes, so every retry is recognised by the server (Q3).
 */
data class OutboxItem(
    val id: String,
    val kind: OutboxKind,
    val idempotencyKey: String,
    /** Local report id for CREATE_INCIDENT and UPLOAD_PHOTO. */
    val reportLocalId: String? = null,
    /** JSON body for CREATE_INCIDENT / UPDATE_ASSIGNMENT. */
    val payload: String? = null,
    /** File path for UPLOAD_PHOTO. */
    val filePath: String? = null,
    /** Server assignment id for UPDATE_ASSIGNMENT. */
    val assignmentId: String? = null,
    val state: OutboxState = OutboxState.PENDING,
    val attempts: Int = 0,
    val lastError: String? = null,
    val createdAt: Long = System.currentTimeMillis(),
)

/** A case the ranger can read offline (from GET /sync). */
@Serializable
data class CachedIncident(
    val id: String,
    val threatType: String,
    val status: String,
    val version: Int,
    val description: String,
    val latitude: Double? = null,
    val longitude: Double? = null,
    val locationFlag: String,
    val sectorId: String? = null,
    val landmark: String? = null,
    val confirmedLatitude: Double? = null,
    val confirmedLongitude: Double? = null,
    val observedAt: String,
    val outcome: String? = null,
    val source: String,
    val reportedByMe: Boolean,
    val assignmentId: String? = null,
    val photoIds: List<String> = emptyList(),
)

@Serializable
data class CachedAssignment(
    val id: String,
    val incidentId: String,
    val status: String,
    val findings: String? = null,
    val assignedAt: String,
)

/** Same rule as the server (backend incidents/service.js), so the user sees the flag before sending. */
fun locationFlag(hasCoords: Boolean, source: LocationSource?, accuracyM: Double?): LocationFlag = when {
    !hasCoords -> LocationFlag.MISSING
    source == LocationSource.MANUAL || accuracyM == null || accuracyM > WEAK_ACCURACY_M -> LocationFlag.WEAK
    else -> LocationFlag.OK
}

const val WEAK_ACCURACY_M = 100.0

/** Enough to show the site, small enough for paid mobile data. */
const val MAX_PHOTOS = 3
