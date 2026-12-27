package gh.gfs.core

/** Mirrors the server's checks so a report is fixed on the phone, not rejected after a slow upload. */
object ReportRules {
    fun problems(r: LocalReport, role: Role): List<String> {
        val p = mutableListOf<String>()
        if (r.threatType == null) p += "Choose a threat type."
        val d = r.description.trim()
        if (d.length < 5) p += "Describe what you saw (at least 5 characters)."
        if (d.length > 2000) p += "Description is too long (2000 characters at most)."
        val hasCoords = r.latitude != null && r.longitude != null
        if ((r.latitude == null) != (r.longitude == null)) p += "Give both latitude and longitude, or neither."
        if (hasCoords) {
            if (r.latitude!! !in -90.0..90.0) p += "Latitude must be between -90 and 90."
            if (r.longitude!! !in -180.0..180.0) p += "Longitude must be between -180 and 180."
        }
        if (!hasCoords && r.sectorId == null && r.landmark.isNullOrBlank()) p += "Add a location, a sector or a landmark."
        if (role == Role.PUBLIC && r.sectorId == null) p += "Choose the forest sector so the tip reaches the right ranger post."
        if ((r.landmark?.length ?: 0) > 200) p += "Landmark is too long (200 characters at most)."
        if (r.photoPaths.size > MAX_PHOTOS) p += "Attach at most $MAX_PHOTOS photos."
        return p
    }
}
