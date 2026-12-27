package gh.gfs.app

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import gh.gfs.app.data.GfsDatabase
import gh.gfs.app.data.RoomLocalStore
import gh.gfs.core.CachedAssignment
import gh.gfs.core.CachedIncident
import gh.gfs.core.LocalState
import gh.gfs.core.LocationSource
import gh.gfs.core.OutboxKind
import gh.gfs.core.ReportService
import gh.gfs.core.Role
import gh.gfs.core.ThreatType
import gh.gfs.core.WorkflowResult
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

/** The on-device database, using a real SQLite file that is closed and opened again like an app restart. */
@RunWith(AndroidJUnit4::class)
class RoomLocalStoreTest {
    private val context = ApplicationProvider.getApplicationContext<Context>()
    private var db = GfsDatabase.open(context, "test")
    private var store = RoomLocalStore(db)
    private fun service() = ReportService(store, { Role.RANGER })
    private fun restart() { db.close(); db = GfsDatabase.open(context, "test"); store = RoomLocalStore(db) }

    @After fun close() { db.close(); context.deleteDatabase("gfs-test.db") }

    private fun case(i: Int) = CachedIncident("inc_$i", "MINING", "ASSIGNED", 2, "Case $i", 6.2, -0.57, "OK",
        observedAt = "2026-12-01T10:%02d:00Z".format(i), source = "PUBLIC", reportedByMe = false, assignmentId = "asg_$i")

    @Test fun `Q2 - 20 cases, 10 drafts and the queue survive a restart`() = runBlocking {
        store.applySyncPage((1..20).map { case(it) }, (1..20).map { CachedAssignment("asg_$it", "inc_$it", "ASSIGNED", null, "x") },
            emptyList(), emptyList(), "cursor-20")
        val drafts = (1..10).map { service().newDraft().copy(description = "Draft $it", photoPaths = listOf("/p/$it.jpg")) }
        drafts.forEach { service().saveDraft(it) }
        val sent = service().newDraft().copy(threatType = ThreatType.FIRE, description = "Smoke on the ridge", latitude = 6.2,
            longitude = -0.57, accuracyM = 9.0, locationSource = LocationSource.GPS, photoPaths = listOf("/a.jpg", "/b.jpg"))
        assertTrue(service().submit(sent).isEmpty())
        val queued = store.outbox()

        restart()

        assertEquals((1..20).map { case(it) }.toSet(), store.incidents().toSet())
        assertEquals(20, store.assignments().size)
        assertEquals("cursor-20", store.cursor())
        val back = store.reports().filter { it.state == LocalState.DRAFT }
        assertEquals(drafts.map { it.description to it.photoPaths }.toSet(), back.map { it.description to it.photoPaths }.toSet())
        assertEquals(LocalState.PENDING, store.report(sent.localId)!!.state)
        assertEquals("same items, same order, same idempotency keys", queued, store.outbox())
        assertEquals(listOf(OutboxKind.CREATE_INCIDENT, OutboxKind.UPLOAD_PHOTO, OutboxKind.UPLOAD_PHOTO), store.outbox().map { it.kind })
    }

    @Test fun `a sent update moves the cached case to the new version`() = runBlocking {
        store.applySyncPage(listOf(case(1)), listOf(CachedAssignment("asg_1", "inc_1", "ASSIGNED", null, "x")), emptyList(), emptyList(), "1")
        service().queueAssignmentUpdate(case(1), "IN_PROGRESS")
        store.completeAssignmentUpdate(store.outbox().single(), WorkflowResult("asg_1", "IN_PROGRESS", 3))
        assertTrue(store.outbox().isEmpty())
        assertEquals("IN_PROGRESS" to 3, store.incident("inc_1")!!.let { it.status to it.version })
        assertEquals("IN_PROGRESS", store.assignments().single().status)
    }

    @Test fun `sign-out clears cases but keeps drafts`() = runBlocking {
        store.applySyncPage(listOf(case(1)), emptyList(), emptyList(), emptyList(), "1")
        service().saveDraft(service().newDraft().copy(description = "Keep me"))
        store.clearCachedCases()
        assertTrue(store.incidents().isEmpty())
        assertNull(store.cursor())
        assertEquals("Keep me", store.reports().single().description)
    }

    @Test fun `deleting a draft removes its queued writes`() = runBlocking {
        val d = service().newDraft().copy(threatType = ThreatType.FIRE, description = "Smoke", landmark = "Bridge")
        service().submit(d)
        store.deleteReport(d.localId)
        assertTrue(store.outbox().isEmpty() && store.reports().isEmpty())
    }
}
