package gh.gfs.core

import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Assumptions.assumeTrue
import org.junit.jupiter.api.Test
import java.util.UUID

/**
 * End-to-end against the real Node backend: start the backend, set GFS_API_URL=http://localhost:3000, then run ./gradlew :core:test
 * Uses the seeded demo accounts. Skipped when GFS_API_URL is not set.
 */
class HttpGfsApiIntegrationTest {
    private val url = System.getenv("GFS_API_URL").orEmpty()

    @Test fun `ranger queue reaches the real backend once, even when every request is sent twice`() = runBlocking {
        assumeTrue(url.isNotBlank(), "GFS_API_URL not set")
        var token: String? = null
        val api = HttpGfsApi({ url }, { token })
        val login = api.login("kofi@gfs.test", "Passw0rd!") as ApiResult.Ok
        token = login.value.accessToken
        assertEquals("RANGER", login.value.role)

        val store = InMemoryLocalStore()
        val service = ReportService(store, { Role.RANGER })
        // Wrap the real client: every write is sent, the reply thrown away, then sent again.
        val lossy = object : GfsApi by api {
            override suspend fun createIncident(idempotencyKey: String, body: NewIncident): ApiResult<IncidentCreated> {
                api.createIncident(idempotencyKey, body) // reply "lost"
                return api.createIncident(idempotencyKey, body)
            }
        }
        val engine = SyncEngine(store, lossy, { Role.RANGER }, { null })
        val tag = UUID.randomUUID().toString().take(8)
        repeat(100) {
            service.submit(service.newDraft().copy(threatType = ThreatType.entries[it % 3],
                description = "[SYNTHETIC] Android queue $tag #$it", latitude = 6.2, longitude = -0.57, accuracyM = 10.0,
                locationSource = LocationSource.GPS))
        }
        val t0 = System.currentTimeMillis()
        val rep = engine.run()
        val ms = System.currentTimeMillis() - t0
        println("Q3 end-to-end: sent=${rep.sent} replayed=${rep.replayed} pulled=${rep.pulledChanges} in $ms ms")
        assertEquals(100, rep.sent)
        assertEquals(100, rep.replayed, "every second send was recognised as a retry")
        assertEquals(100, store.reports().mapNotNull { it.serverId }.toSet().size)
        assertTrue(ms < 60_000)
        // The ranger's own reports come back through the sync feed for offline reading.
        assertTrue(store.incidents().count { it.description.contains(tag) } == 100)
    }

    @Test fun `a photo is accepted by the real backend and the ranger only gets their own sectors`() = runBlocking {
        assumeTrue(url.isNotBlank(), "GFS_API_URL not set")
        var token: String? = null
        val api = HttpGfsApi({ url }, { token })
        token = (api.login("kofi@gfs.test", "Passw0rd!") as ApiResult.Ok).value.accessToken
        val store = InMemoryLocalStore()
        val service = ReportService(store, { Role.RANGER })
        val engine = SyncEngine(store, api, { Role.RANGER }, { path -> ByteArray(2048) { path.length.toByte() } })
        service.submit(service.newDraft().copy(threatType = ThreatType.FIRE, description = "[SYNTHETIC] Smoke, two photos",
            landmark = "Near the old bridge", photoPaths = listOf("/a.jpg", "/bb.jpg")))
        assertEquals(3, engine.run().sent)
        assertEquals(2, store.incidents().single { it.id == store.reports().single().serverId }.photoIds.size)
        assertEquals(setOf("post_atewa"), store.sectors().map { it.postId }.toSet())
    }
}
