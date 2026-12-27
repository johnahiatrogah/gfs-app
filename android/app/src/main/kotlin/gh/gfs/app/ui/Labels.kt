package gh.gfs.app.ui

import gh.gfs.core.CachedIncident
import gh.gfs.core.LocalReport
import gh.gfs.core.LocalState
import gh.gfs.core.LocationFlag
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter

// Words the screens show. Pure functions, so they are easy to test.

private val statusLabels = mapOf(
    "REPORTED" to "Reported", "ASSIGNED" to "Assigned", "IN_PROGRESS" to "Investigating",
    "FINDINGS_SUBMITTED" to "Findings submitted", "CLOSED" to "Closed", "DUPLICATE" to "Duplicate",
    // What members of the public are told about their own tip.
    "RECEIVED" to "Received by the ranger post", "UNDER_INVESTIGATION" to "Being investigated",
)

fun statusLabel(status: String) = statusLabels[status] ?: status

/** One line that says where a report is: on this phone, waiting, or with the ranger post (M1 slide 11). */
fun reportState(r: LocalReport): String = when (r.state) {
    LocalState.DRAFT -> "Draft, only on this phone"
    LocalState.PENDING -> "Waiting to send"
    LocalState.FAILED -> "Not accepted, needs a change"
    LocalState.RECEIVED -> when (val status = r.serverStatus ?: "RECEIVED") {
        "REPORTED" -> "Reported"
        "RECEIVED" -> "Reported, received by the ranger post"
        // Both steps: it arrived, and what has happened to it since.
        else -> "Reported, now ${statusLabel(status).replaceFirstChar { it.lowercase() }}"
    }
}

/** The steps a report goes through and how many it has reached. Drawn as a bar in lists and written out on a case. */
data class Progress(val steps: List<String>, val reached: Int)

private val staffSteps = listOf("REPORTED", "ASSIGNED", "IN_PROGRESS", "FINDINGS_SUBMITTED", "CLOSED")
private val publicSteps = listOf("RECEIVED", "UNDER_INVESTIGATION", "CLOSED") // what the server tells the sender of a tip

/** [investigated] says that a closed case is known to have gone through every step: a false tip is closed straight away. */
fun progress(status: String, investigated: Boolean = false): Progress = when {
    status == "DUPLICATE" -> Progress(listOf("Reported", "Same as an earlier report"), 2)
    status == "CLOSED" && !investigated -> Progress(listOf("Reported", "Closed"), 2)
    else -> (if (status in publicSteps && status != "CLOSED") publicSteps else staffSteps).let { Progress(it.map(::statusLabel), it.indexOf(status) + 1) }
}

/** A supervisor closes with an outcome; only a dismissed tip can skip the investigation. */
fun progress(c: CachedIncident, status: String = c.status) = progress(status, investigated = c.outcome != null && c.outcome != "DISMISSED")

fun locationFlagLabel(flag: LocationFlag) = when (flag) {
    LocationFlag.OK -> "Good position"
    LocationFlag.WEAK -> "Weak position: a supervisor will check it"
    LocationFlag.MISSING -> "No position: add a sector or landmark"
}

private val dateTime = DateTimeFormatter.ofPattern("d MMM yyyy, HH:mm")

fun localTime(iso: String, zone: ZoneId = ZoneId.systemDefault()): String =
    runCatching { dateTime.format(Instant.parse(iso).atZone(zone)) }.getOrDefault(iso)

private val dayMonth = DateTimeFormatter.ofPattern("d MMM")

/** For lists: "Today" or "20 Dec". */
fun shortDate(iso: String, zone: ZoneId = ZoneId.systemDefault(), today: LocalDate = LocalDate.now(zone)): String = runCatching {
    val day = Instant.parse(iso).atZone(zone).toLocalDate()
    if (day == today) "Today" else dayMonth.format(day)
}.getOrDefault("")

fun greeting(hour: Int) = when (hour) {
    in 4..11 -> "Good morning"
    in 12..16 -> "Good afternoon"
    else -> "Good evening"
}
