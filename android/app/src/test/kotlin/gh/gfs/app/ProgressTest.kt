package gh.gfs.app

import gh.gfs.app.ui.progress
import gh.gfs.app.ui.shortDate
import org.junit.Assert.assertEquals
import org.junit.Test
import java.time.LocalDate
import java.time.ZoneOffset

/** The steps shown must be true: a case must never look investigated when it was not. */
class ProgressTest {
    @Test fun `an open case shows how far it has come`() {
        assertEquals(2, progress("ASSIGNED").reached)
        assertEquals(5, progress("ASSIGNED").steps.size)
        assertEquals(listOf("Received by the ranger post", "Being investigated", "Closed"), progress("UNDER_INVESTIGATION").steps)
    }

    @Test fun `a closed report claims an investigation only when there was one`() {
        assertEquals(listOf("Reported", "Closed"), progress("CLOSED").steps)
        assertEquals(5, progress("CLOSED", investigated = true).steps.size)
        assertEquals(progress("CLOSED").steps.size, progress("CLOSED").reached)
    }

    @Test fun `lists show today or a short date`() {
        val today = LocalDate.of(2026, 12, 27)
        assertEquals("Today", shortDate("2026-12-27T08:00:00Z", ZoneOffset.UTC, today))
        assertEquals("20 Dec", shortDate("2026-12-20T08:00:00Z", ZoneOffset.UTC, today))
    }
}
