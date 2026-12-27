package gh.gfs.core

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement

/** Outcome of one HTTP call. Network failures are kept apart from server answers. */
sealed interface ApiResult<out T> {
    data class Ok<T>(val value: T, val replayed: Boolean = false) : ApiResult<T>
    /** The server answered with an error. code is the API's error code, e.g. VERSION_CONFLICT. */
    data class HttpError(val status: Int, val code: String, val message: String) : ApiResult<Nothing> {
        /**
         * 5xx and 429 are worth retrying later, and so is REQUEST_IN_PROGRESS: the server is still working on
         * our first try with this key. Other 4xx are not (401 means: sign in again).
         */
        val retryable get() = status >= 500 || status == 429 || code == "REQUEST_IN_PROGRESS"
    }
    /** No answer: offline, timeout, connection dropped. The request may or may not have arrived. */
    data class NetworkError(val cause: Throwable) : ApiResult<Nothing>
}

@Serializable data class LoginResponse(val accessToken: String, val expiresIn: Int, val role: String, val userId: String, val name: String)
@Serializable data class Sector(val id: String, val name: String, val postId: String, val postName: String)
@Serializable data class SectorList(val items: List<Sector>)
/** The signed-in person's own profile. postId is set for rangers. */
@Serializable data class Profile(val id: String, val email: String, val name: String, val role: String, val postId: String? = null, val postName: String? = null)
@Serializable data class NewIncident(
    val threatType: String,
    val description: String,
    val latitude: Double? = null,
    val longitude: Double? = null,
    val locationAccuracyM: Double? = null,
    val locationSource: String? = null,
    val sectorId: String? = null,
    val landmark: String? = null,
    val observedAt: String,
)
@Serializable data class IncidentCreated(val incidentId: String, val status: String, val version: Int, val locationFlag: String)
@Serializable data class PhotoCreated(val photoId: String)
@Serializable data class AssignmentUpdate(
    val status: String,
    val expectedVersion: Int,
    val findings: String? = null,
    val confirmedLatitude: Double? = null,
    val confirmedLongitude: Double? = null,
)
@Serializable data class WorkflowResult(val assignmentId: String, val status: String, val version: Int)
@Serializable data class SyncChange(
    val recordType: String,
    val recordId: String,
    val operation: String,
    val version: Int? = null,
    val data: JsonElement? = null,
)
@Serializable data class SyncPage(val changes: List<SyncChange>, val nextCursor: String, val hasMore: Boolean)
@Serializable data class MyReport(val id: String, val threatType: String, val status: String, val createdAt: String, val summary: String)
@Serializable data class MyReportPage(val items: List<MyReport>, val nextCursor: String? = null)

/** The backend's REST contract (docs/openapi.yaml). The app depends on this interface, not on OkHttp. */
interface GfsApi {
    suspend fun login(email: String, password: String): ApiResult<LoginResponse>
    suspend fun register(email: String, password: String, name: String, contact: String?): ApiResult<LoginResponse>
    suspend fun me(): ApiResult<Profile>
    suspend fun sectors(): ApiResult<SectorList>
    suspend fun createIncident(idempotencyKey: String, body: NewIncident): ApiResult<IncidentCreated>
    suspend fun uploadPhoto(idempotencyKey: String, incidentId: String, bytes: ByteArray, mimeType: String): ApiResult<PhotoCreated>
    suspend fun updateAssignment(idempotencyKey: String, assignmentId: String, body: AssignmentUpdate): ApiResult<WorkflowResult>
    suspend fun sync(cursor: String?): ApiResult<SyncPage>
    suspend fun myReports(cursor: String?): ApiResult<MyReportPage>
}
