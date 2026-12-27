package gh.gfs.core

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.encodeToJsonElement
import java.io.IOException
import kotlin.random.Random

/**
 * In-memory stand-in for the backend with the same idempotency rules, plus a flaky network:
 * - failBeforeRate: the request never reaches the server.
 * - dropReplyRate: the server commits, but the reply is lost on the way back (the dangerous case).
 */
class FakeServer(
    private val random: Random = Random(42),
    var failBeforeRate: Double = 0.0,
    var dropReplyRate: Double = 0.0,
    var offline: Boolean = false,
) : GfsApi {
    val incidents = LinkedHashMap<String, NewIncident>()
    val photos = mutableListOf<Pair<String, Int>>()
    private val keys = HashMap<String, Any>()
    var caseVersion = 1
    var syncPages: MutableList<SyncPage> = mutableListOf()
    var requests = 0

    private fun <T : Any> idempotent(key: String, block: () -> ApiResult<T>): ApiResult<T> {
        requests++
        if (offline || random.nextDouble() < failBeforeRate) return ApiResult.NetworkError(IOException("offline"))
        @Suppress("UNCHECKED_CAST")
        val result = (keys[key] as T?)?.let { ApiResult.Ok(it, replayed = true) } ?: block().also { r -> if (r is ApiResult.Ok) keys[key] = r.value }
        if (random.nextDouble() < dropReplyRate) return ApiResult.NetworkError(IOException("reply lost"))
        return result
    }

    override suspend fun createIncident(idempotencyKey: String, body: NewIncident) = idempotent(idempotencyKey) {
        val id = "inc_${incidents.size + 1}"
        incidents[id] = body
        ApiResult.Ok(IncidentCreated(id, "REPORTED", 1, "OK"))
    }

    override suspend fun uploadPhoto(idempotencyKey: String, incidentId: String, bytes: ByteArray, mimeType: String) =
        idempotent(idempotencyKey) { photos += incidentId to bytes.size; ApiResult.Ok(PhotoCreated("pho_${photos.size}")) }

    override suspend fun updateAssignment(idempotencyKey: String, assignmentId: String, body: AssignmentUpdate) =
        idempotent(idempotencyKey) {
            if (body.expectedVersion != caseVersion) ApiResult.HttpError(409, "VERSION_CONFLICT", "Reload the case.")
            else { caseVersion++; ApiResult.Ok(WorkflowResult(assignmentId, body.status, caseVersion)) }
        }

    override suspend fun sync(cursor: String?): ApiResult<SyncPage> {
        if (offline) return ApiResult.NetworkError(IOException("offline"))
        val i = cursor?.toInt() ?: 0
        return if (i < syncPages.size) ApiResult.Ok(syncPages[i]) else ApiResult.Ok(SyncPage(emptyList(), "$i", false))
    }

    override suspend fun myReports(cursor: String?) = ApiResult.Ok(MyReportPage(incidents.keys.map { MyReport(it, "MINING", "UNDER_INVESTIGATION", "", "") }))
    override suspend fun login(email: String, password: String): ApiResult<LoginResponse> = error("unused")
    override suspend fun register(email: String, password: String, name: String, contact: String?): ApiResult<LoginResponse> = error("unused")
    override suspend fun me(): ApiResult<Profile> = ApiResult.Ok(Profile("u", "kofi@gfs.test", "Kofi", "RANGER", "post_atewa"))
    override suspend fun sectors(): ApiResult<SectorList> = ApiResult.Ok(SectorList(listOf(
        Sector("sec_atewa_n", "Atewa North", "post_atewa", "Atewa"), Sector("sec_bia_e", "Bia East", "post_bia", "Bia"))))

    companion object {
        private val json = Json
        fun incident(id: String, version: Int = 1, assignmentId: String? = null) = SyncChange("INCIDENT", id, "UPSERT", version,
            json.encodeToJsonElement(CachedIncident(id, "MINING", "ASSIGNED", version, "Pits", 6.2, -0.57, "OK",
                observedAt = "2026-12-01T10:00:00Z", source = "PUBLIC", reportedByMe = false, assignmentId = assignmentId)))
        fun assignment(id: String, incidentId: String) = SyncChange("ASSIGNMENT", id, "UPSERT", 2,
            json.encodeToJsonElement(CachedAssignment(id, incidentId, "ASSIGNED", null, "2026-12-01T11:00:00Z")))
        fun removed(type: String, id: String) = SyncChange(type, id, "REMOVE")
    }
}
