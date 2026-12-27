package gh.gfs.app

import androidx.test.ext.junit.runners.AndroidJUnit4
import gh.gfs.app.sync.syncWhileOnline
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import kotlin.time.Duration.Companion.seconds

@RunWith(AndroidJUnit4::class)
@OptIn(ExperimentalCoroutinesApi::class)
class LiveSyncTest {
    @Test fun `syncs when the connection comes, repeats, and stops when it goes`() = runTest {
        val online = MutableStateFlow(false)
        var syncs = 0
        val job = launch { syncWhileOnline(online, 30.seconds) { syncs++ } }
        advanceTimeBy(100.seconds)
        assertEquals(0, syncs)
        online.value = true
        runCurrent()
        assertEquals(1, syncs) // at once, not after the first wait
        advanceTimeBy(61.seconds)
        assertEquals(3, syncs)
        online.value = false
        advanceTimeBy(100.seconds)
        assertEquals(3, syncs)
        online.value = true
        runCurrent()
        assertEquals(4, syncs)
        job.cancel()
    }

    @Test fun `a slow sync is never doubled and a failed one does not end the loop`() = runTest {
        var now = 0
        var most = 0
        var runs = 0
        val job = launch {
            syncWhileOnline(MutableStateFlow(true), 30.seconds) {
                most = maxOf(most, ++now)
                try { delay(50.seconds); if (++runs == 1) error("broken answer") } finally { now-- }
            }
        }
        advanceTimeBy(300.seconds)
        assertEquals(1, most)
        assertEquals(4, runs) // 50 seconds of work and 30 of rest, four times
        job.cancel()
    }
}
