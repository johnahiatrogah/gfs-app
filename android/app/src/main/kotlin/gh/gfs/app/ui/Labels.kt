package gh.gfs.app.ui

import gh.gfs.core.LocalReport
import gh.gfs.core.LocalState
import gh.gfs.core.LocationFlag
import java.time.Instant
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

fun locationFlagLabel(flag: LocationFlag) = when (flag) {
    LocationFlag.OK -> "Good position"
    LocationFlag.WEAK -> "Weak position: a supervisor will check it"
    LocationFlag.MISSING -> "No position: add a sector or landmark"
}

private val dateTime = DateTimeFormatter.ofPattern("d MMM yyyy, HH:mm")

fun localTime(iso: String, zone: ZoneId = ZoneId.systemDefault()): String =
    runCatching { dateTime.format(Instant.parse(iso).atZone(zone)) }.getOrDefault(iso)
