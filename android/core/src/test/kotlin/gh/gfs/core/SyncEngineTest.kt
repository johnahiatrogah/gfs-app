package gh.gfs.core

import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.encodeToJsonElement
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import kotlin.random.Random

class SyncEngineTest {
    private var role = Role.RANGER
    private fun setup(server: FakeServer = FakeServer(), files: Map<String, ByteArray> = emptyMap()): Triple<InMemoryLocalStore, ReportService, SyncEngine> {
        val store = InMemoryLocalStore()
        var t = 1_000L
        val service = ReportService(store, { role }, clock = { t++ })
        return Triple(store, service, SyncEngine(store, server, { role }, { files[it] }))
    }

    private fun ReportService.validDraft(i: Int = 0) = newDraft().copy(threatType = ThreatType.MINING,
        description = "Fresh pits number $i", latitude = 6.2, longitude = -0.57, accuracyM = 12.0, locationSource = LocationSource.GPS)

    @Test fun `invalid drafts are not queued`() = runTest {
        val (store, service, _) = setup()
        val problems = service.submit(service.newDraft())
        assertTrue(problems.any { it.contains("threat") })
        assertTrue(store.outbox().isEmpty())
    }

    @Test fun `public tips need a sector`() = runTest {
        role = Role.PUBLIC
        val (_, service, _) = setup()
        assertTrue(service.submit(service.validDraft()).any { it.contains("sector") })
        assertTrue(service.submit(service.validDraft().copy(sectorId = "sec_atewa_n")).isEmpty())
        role = Role.RANGER
    }

    @Test fun `offline submit stays pending, then arrives once on reconnect`() = runTest {
        val server = FakeServer(offline = true)
        val (store, service, engine) = setup(server)
        val draft = service.validDraft()
        service.saveDraft(draft)
        assertEquals(LocalState.DRAFT, store.report(draft.localId)!!.state)
        service.submit(draft)
        val offline = engine.run()
        assertTrue(offline.shouldRetry)
        assertEquals(LocalState.PENDING, store.report(draft.localId)!!.state)
        assertEquals(1, store.outbox().size)

        server.offline = false
        engine.run()
        assertEquals(LocalState.RECEIVED, store.report(draft.localId)!!.state)
        assertEquals("inc_1", store.report(draft.localId)!!.serverId)
        assertEquals(1, server.incidents.size)
        assertTrue(store.outbox().isEmpty())
    }

    @Test fun `Q3 - 100 queued updates on a flaky network arrive with zero duplicates or loss`() = runTest {
        // 30% of requests never arrive, 30% of replies are lost after the server committed.
        val server = FakeServer(Random(7), failBeforeRate = 0.3, dropReplyRate = 0.3)
        val (store, service, engine) = setup(server)
        repeat(100) { service.submit(service.validDraft(it)) }
        val started = System.nanoTime()
        var rounds = 0
        while (store.outbox().isNotEmpty() && rounds < 1000) { engine.run(); rounds++ }
        val elapsedMs = (System.nanoTime() - started) / 1_000_000
        val reports = store.reports()
        println("Q3 core simulation: 100 queued, ${server.requests} requests, $rounds sync rounds, ${elapsedMs} ms, server holds ${server.incidents.size}")
        assertTrue(store.outbox().isEmpty())
        assertEquals(100, server.incidents.size, "no duplicates and no loss on the server")
        assertEquals(100, reports.count { it.state == LocalState.RECEIVED })
        assertEquals(100, reports.mapNotNull { it.serverId }.toSet().size)
        assertEquals((0 until 100).map { "Fresh pits number $it" }.toSet(), server.incidents.values.map { it.description }.toSet())
    }

    @Test fun `photo is sent after its report and never blocks it`() = runTest {
        val server = FakeServer()
        val (store, service, engine) = setup(server, files = mapOf("/p/1.jpg" to ByteArray(2048), "/p/2.jpg" to ByteArray(1024)))
        service.submit(service.validDraft().copy(photoPaths = listOf("/p/1.jpg", "/p/2.jpg")))
        assertEquals(3, store.outbox().size)
        engine.run()
        assertEquals(1, server.incidents.size)
        assertEquals(listOf("inc_1" to 2048, "inc_1" to 1024), server.photos)
        assertTrue(store.outbox().isEmpty())
    }

    @Test fun `server rejection marks the report FAILED with the message`() = runTest {
        val server = object : GfsApi by FakeServer() {
            override suspend fun createIncident(idempotencyKey: String, body: NewIncident) =
                ApiResult.HttpError(400, "VALIDATION_FAILED", "observedAt cannot be in the future.")
        }
        val store = InMemoryLocalStore()
        val service = ReportService(store, { Role.RANGER })
        val engine = SyncEngine(store, server, { Role.RANGER }, { null })
        val d = service.validDraft()
        service.submit(d)
        val rep = engine.run()
        assertEquals(1, rep.failed)
        assertEquals(LocalState.FAILED, store.report(d.localId)!!.state)
        assertEquals("observedAt cannot be in the future.", store.report(d.localId)!!.lastError)
    }

    @Test fun `offline start then findings use consecutive versions`() = runTest {
        val server = FakeServer().apply { caseVersion = 2 }
        val (store, service, engine) = setup(server)
        val case = CachedIncident("inc_9", "MINING", "ASSIGNED", 2, "Pits", 6.2, -0.57, "OK", observedAt = "2026-12-01T10:00:00Z",
            source = "RANGER", reportedByMe = false, assignmentId = "asg_1")
        service.queueAssignmentUpdate(case, "IN_PROGRESS")
        service.queueAssignmentUpdate(case, "FINDINGS_SUBMITTED", "Three pits and a pump", 6.21, -0.571)
        val rep = engine.run()
        assertEquals(2, rep.sent)
        assertEquals(4, server.caseVersion)
    }

    @Test fun `a version conflict is kept for review, not retried blindly`() = runTest {
        val server = FakeServer().apply { caseVersion = 5 }
        val (store, service, engine) = setup(server)
        val stale = CachedIncident("inc_9", "MINING", "ASSIGNED", 2, "Pits", observedAt = "x", locationFlag = "OK",
            source = "RANGER", reportedByMe = false, assignmentId = "asg_1")
        service.queueAssignmentUpdate(stale, "IN_PROGRESS")
        val rep = engine.run()
        assertEquals(1, rep.conflicts)
        assertEquals(OutboxState.CONFLICT, store.outbox().single().state)
    }

    @Test fun `pull applies pages with their cursor and honours removal markers`() = runTest {
        val server = FakeServer().apply {
            syncPages = mutableListOf(
                SyncPage(listOf(FakeServer.incident("inc_1", assignmentId = "asg_1"), FakeServer.assignment("asg_1", "inc_1")), "1", true),
                SyncPage(listOf(FakeServer.incident("inc_2")), "2", false),
            )
        }
        val (store, _, engine) = setup(server)
        engine.run()
        assertEquals(setOf("inc_1", "inc_2"), store.incidents().map { it.id }.toSet())
        assertEquals("2", store.cursor())

        server.syncPages.add(SyncPage(listOf(FakeServer.removed("INCIDENT", "inc_1"), FakeServer.removed("ASSIGNMENT", "asg_1")), "3", false))
        engine.run()
        assertEquals(listOf("inc_2"), store.incidents().map { it.id })
        assertTrue(store.assignments().isEmpty())
    }

    @Test fun `location flag matches the server rule`() {
        assertEquals(LocationFlag.MISSING, locationFlag(false, null, null))
        assertEquals(LocationFlag.WEAK, locationFlag(true, LocationSource.MANUAL, 5.0))
        assertEquals(LocationFlag.WEAK, locationFlag(true, LocationSource.GPS, 250.0))
        assertEquals(LocationFlag.OK, locationFlag(true, LocationSource.GPS, 12.0))
    }

    @Test fun `a rejected report can be corrected and sent again`() = runTest {
        val server = FakeServer()
        val refusing = object : GfsApi by server {
            override suspend fun createIncident(idempotencyKey: String, body: NewIncident) = ApiResult.HttpError(400, "VALIDATION_FAILED", "No.")
        }
        val (store, service, engine) = setup(server)
        val d = service.validDraft().copy(photoPaths = listOf("/gone.jpg"))
        service.submit(d)
        SyncEngine(store, refusing, { role }, { null }).run()
        val again = service.editRejected(store.report(d.localId)!!)
        assertTrue(store.outbox().isEmpty(), "the old report and photo writes are gone")
        service.submit(again.copy(description = "Corrected text"))
        engine.run()
        assertEquals(listOf("Corrected text"), server.incidents.values.map { it.description })
    }

    @Test fun `a redone update replaces the conflicted one and uses the fresh version`() = runTest {
        val server = FakeServer().apply {
            caseVersion = 5
            syncPages = mutableListOf(SyncPage(listOf(FakeServer.incident("inc_9", version = 5, assignmentId = "asg_1")), "1", false))
        }
        val (store, service, engine) = setup(server)
        val stale = CachedIncident("inc_9", "MINING", "ASSIGNED", 2, "Pits", observedAt = "x", locationFlag = "OK",
            source = "RANGER", reportedByMe = false, assignmentId = "asg_1")
        service.queueAssignmentUpdate(stale, "IN_PROGRESS")
        engine.run() // conflict, then the pull brings version 5
        service.queueAssignmentUpdate(store.incident("inc_9")!!, "IN_PROGRESS")
        assertEquals(1, engine.run().sent)
        assertTrue(store.outbox().isEmpty())
        assertEquals("IN_PROGRESS" to 6, store.incident("inc_9")!!.let { it.status to it.version })
    }

    @Test fun `a first try still running on the server is retried, not failed`() = runTest {
        val server = object : GfsApi by FakeServer() {
            override suspend fun createIncident(idempotencyKey: String, body: NewIncident) = ApiResult.HttpError(409, "REQUEST_IN_PROGRESS", "Wait.")
        }
        val store = InMemoryLocalStore()
        val service = ReportService(store, { role })
        service.submit(service.validDraft())
        assertTrue(SyncEngine(store, server, { role }, { null }).run().shouldRetry)
        assertEquals(OutboxState.PENDING, store.outbox().single().state)
    }

    @Test fun `an expired sign-in keeps everything queued`() = runTest {
        val server = object : GfsApi by FakeServer() {
            override suspend fun createIncident(idempotencyKey: String, body: NewIncident) = ApiResult.HttpError(401, "UNAUTHENTICATED", "Sign in again.")
        }
        val store = InMemoryLocalStore()
        val service = ReportService(store, { role })
        service.submit(service.validDraft())
        assertTrue(SyncEngine(store, server, { role }, { null }).run().needsSignIn)
        assertEquals(OutboxState.PENDING, store.outbox().single().state)
    }

    @Test fun `a ranger keeps only the sectors of their own post`() = runTest {
        val (store, _, engine) = setup()
        engine.run()
        assertEquals(listOf("sec_atewa_n"), store.sectors().map { it.id })
    }

    @Test fun `a Wi-Fi sign-in page counts as no connection`() = runTest {
        MockWebServer().use { web ->
            web.enqueue(MockResponse().setBody("<html>Welcome to Free Wi-Fi</html>"))
            assertTrue(HttpGfsApi({ web.url("/").toString() }, { null }).sectors() is ApiResult.NetworkError)
        }
    }

    @Test fun `a ranger's own report follows its case to Closed, even when the change was pulled earlier`() = runTest {
        fun page(status: String, version: Int, cursor: String) = SyncPage(listOf(SyncChange("INCIDENT", "inc_1", "UPSERT", version,
            Json.encodeToJsonElement(CachedIncident("inc_1", "MINING", status, version, "Pits", 6.2, -0.57, "OK",
                observedAt = "2026-12-01T10:00:00Z", source = "RANGER", reportedByMe = true)))), cursor, false)
        val server = FakeServer().apply { syncPages = mutableListOf(page("REPORTED", 1, "1")) }
        val (store, service, engine) = setup(server)
        val d = service.validDraft()
        service.submit(d)
        engine.run()
        assertEquals("REPORTED", store.report(d.localId)!!.serverStatus)

        server.syncPages.add(page("CLOSED", 5, "2"))
        engine.run()
        assertEquals("CLOSED", store.report(d.localId)!!.serverStatus)

        // A phone that pulled the change before this was fixed: the next sync, with nothing new, still corrects it.
        store.upsertReport(store.report(d.localId)!!.copy(serverStatus = "REPORTED"))
        assertEquals(0, engine.run().pulledChanges)
        assertEquals("CLOSED", store.report(d.localId)!!.serverStatus)
    }
}
