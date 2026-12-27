package gh.gfs.core

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.KSerializer
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.serializer
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.IOException
import java.util.concurrent.TimeUnit

/**
 * OkHttp implementation of [GfsApi]. OkHttp asks for gzip and decompresses it transparently,
 * which keeps report lists small on paid mobile data.
 */
class HttpGfsApi(
    private val baseUrl: () -> String,
    private val tokenProvider: () -> String?,
    client: OkHttpClient? = null,
) : GfsApi {
    private val json = Json { ignoreUnknownKeys = true; explicitNulls = false }
    private val jsonType = "application/json".toMediaType()
    private val http = client ?: OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(30, TimeUnit.SECONDS)
        .writeTimeout(60, TimeUnit.SECONDS)
        .build()

    override suspend fun login(email: String, password: String) =
        post<LoginResponse>("/auth/login", null, mapOf("email" to email, "password" to password).toJsonBody())

    override suspend fun register(email: String, password: String, name: String, contact: String?) =
        post<LoginResponse>("/auth/register", null,
            buildMap { put("email", email); put("password", password); put("name", name); contact?.let { put("contact", it) } }.toJsonBody())

    override suspend fun me() = get<Profile>("/me")

    override suspend fun sectors() = get<SectorList>("/sectors")

    override suspend fun createIncident(idempotencyKey: String, body: NewIncident) =
        post<IncidentCreated>("/incidents", idempotencyKey, json.encodeToString(NewIncident.serializer(), body).toRequestBody(jsonType))

    override suspend fun uploadPhoto(idempotencyKey: String, incidentId: String, bytes: ByteArray, mimeType: String): ApiResult<PhotoCreated> {
        val body = MultipartBody.Builder().setType(MultipartBody.FORM)
            .addFormDataPart("photo", "photo.jpg", bytes.toRequestBody(mimeType.toMediaType()))
            .build()
        return post("/incidents/$incidentId/photos", idempotencyKey, body)
    }

    override suspend fun updateAssignment(idempotencyKey: String, assignmentId: String, body: AssignmentUpdate) =
        send<WorkflowResult>(request("/assignments/$assignmentId", idempotencyKey)
            .patch(json.encodeToString(AssignmentUpdate.serializer(), body).toRequestBody(jsonType)).build())

    override suspend fun sync(cursor: String?) = get<SyncPage>("/sync" + (cursor?.let { "?cursor=$it" } ?: ""))

    override suspend fun myReports(cursor: String?) = get<MyReportPage>("/me/reports?limit=50" + (cursor?.let { "&cursor=$it" } ?: ""))

    // ---- plumbing
    private fun Map<String, String>.toJsonBody(): RequestBody =
        json.encodeToString(serializer<Map<String, String>>(), this).toRequestBody(jsonType)

    private fun request(path: String, idempotencyKey: String?): Request.Builder {
        val b = Request.Builder().url(baseUrl().trimEnd('/') + "/api/v1" + path)
        tokenProvider()?.let { b.header("Authorization", "Bearer $it") }
        idempotencyKey?.let { b.header("Idempotency-Key", it) }
        return b
    }

    private suspend inline fun <reified T> get(path: String): ApiResult<T> = send(request(path, null).get().build())
    private suspend inline fun <reified T> post(path: String, key: String?, body: RequestBody): ApiResult<T> =
        send(request(path, key).post(body).build())

    private suspend inline fun <reified T> send(req: Request): ApiResult<T> = send(req, serializer())

    private suspend fun <T> send(req: Request, ser: KSerializer<T>): ApiResult<T> = withContext(Dispatchers.IO) {
        try {
            http.newCall(req).execute().use { res ->
                val text = res.body?.string().orEmpty()
                if (res.isSuccessful) {
                    ApiResult.Ok(json.decodeFromString(ser, text), replayed = res.header("Idempotent-Replayed") == "true")
                } else {
                    val err = runCatching { json.parseToJsonElement(text).jsonObject }.getOrNull()
                    ApiResult.HttpError(res.code, err?.get("code")?.jsonPrimitive?.content ?: "HTTP_${res.code}",
                        err?.get("message")?.jsonPrimitive?.content ?: "Request failed (${res.code}).")
                }
            }
        } catch (e: IOException) {
            ApiResult.NetworkError(e)
        } catch (e: SerializationException) {
            // A "200 OK" that is not our API, such as a Wi-Fi sign-in page. Treat it as no connection.
            ApiResult.NetworkError(e)
        }
    }
}
