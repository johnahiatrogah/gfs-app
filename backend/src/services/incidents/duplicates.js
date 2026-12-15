const { distanceMetres } = require('./geo');

const DUPLICATE_RADIUS_M = 1000; // M1: supervisors flag likely duplicates
const DUPLICATE_WINDOW_DAYS = 7;

// The time window to search, around when the threat was observed.
function duplicateWindow(incident) {
  const t = Date.parse(incident.observed_at);
  const w = DUPLICATE_WINDOW_DAYS * 864e5;
  return { from: new Date(t - w).toISOString(), to: new Date(t + w).toISOString() };
}

/**
 * From open cases of the same threat in the time window, keep the ones near this case:
 * within 1 km when both have GPS, or in the same sector when one has no GPS. Nearest first.
 * Pure function, so the rule can be unit tested and tuned without a database.
 */
function rankDuplicates(incident, candidates, limit = 10) {
  const items = [];
  for (const c of candidates) {
    let distanceM = null;
    if (incident.latitude !== null && c.latitude !== null) {
      distanceM = Math.round(distanceMetres(incident.latitude, incident.longitude, c.latitude, c.longitude));
    }
    const sameSector = !!incident.sector_id && incident.sector_id === c.sector_id;
    const near = distanceM !== null ? distanceM <= DUPLICATE_RADIUS_M : sameSector;
    if (near) items.push({ candidate: c, distanceM, sameSector });
  }
  items.sort((a, b) => (a.distanceM ?? Infinity) - (b.distanceM ?? Infinity));
  return items.slice(0, limit);
}

module.exports = { duplicateWindow, rankDuplicates, DUPLICATE_RADIUS_M, DUPLICATE_WINDOW_DAYS };
