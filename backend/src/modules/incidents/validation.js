const { badRequest } = require('../../shared/errors');

const THREAT_TYPES = ['MINING', 'LOGGING', 'FIRE'];
const WEAK_ACCURACY_M = 100; // positions less precise than this are flagged for supervisor review

/**
 * Checks a new report and turns it into database fields. Pure function: no I/O, easy to unit test.
 * Collects every problem at once so the reporter can fix them in one go on a slow connection.
 */
function validateReport(b) {
  const errors = [];
  if (!THREAT_TYPES.includes(b.threatType)) errors.push(`threatType must be one of ${THREAT_TYPES.join(', ')}`);
  const description = typeof b.description === 'string' ? b.description.trim() : '';
  if (description.length < 5 || description.length > 2000) errors.push('description must be 5 to 2000 characters');

  const present = (v) => v !== undefined && v !== null;
  const hasCoords = present(b.latitude) && present(b.longitude);
  const lat = Number(b.latitude);
  const lng = Number(b.longitude);
  if (hasCoords) {
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) errors.push('latitude must be between -90 and 90');
    if (!Number.isFinite(lng) || lng < -180 || lng > 180) errors.push('longitude must be between -180 and 180');
  } else if (present(b.latitude) || present(b.longitude)) {
    errors.push('send both latitude and longitude, or neither');
  }
  const landmark = typeof b.landmark === 'string' ? b.landmark.trim() : '';
  if (landmark.length > 200) errors.push('landmark must be at most 200 characters');
  const sectorId = b.sectorId || null;
  // M1 slide 7: accept a sector or landmark when GPS is unavailable.
  if (!hasCoords && !sectorId && !landmark) errors.push('give coordinates, a sectorId or a landmark');

  const observed = Date.parse(b.observedAt);
  if (!b.observedAt || Number.isNaN(observed)) errors.push('observedAt must be an ISO 8601 date-time');
  else if (observed > Date.now() + 5 * 60 * 1000) errors.push('observedAt cannot be in the future');
  const source = hasCoords ? (b.locationSource || 'GPS') : null;
  if (source && !['GPS', 'MANUAL'].includes(source)) errors.push('locationSource must be GPS or MANUAL');
  const accuracy = present(b.locationAccuracyM) ? Number(b.locationAccuracyM) : null;
  if (accuracy !== null && (!Number.isFinite(accuracy) || accuracy < 0)) errors.push('locationAccuracyM must be a positive number');
  if (errors.length) throw badRequest(`${errors.join('; ')}.`);

  return {
    threat_type: b.threatType,
    description,
    latitude: hasCoords ? lat : null,
    longitude: hasCoords ? lng : null,
    location_accuracy_m: hasCoords ? accuracy : null,
    location_source: source,
    location_flag: locationFlag(hasCoords, source, accuracy),
    sector_id: sectorId,
    landmark: landmark || null,
    observed_at: new Date(observed).toISOString(),
  };
}

// Flag weak or missing positions so supervisors check them (M1 slide 7).
function locationFlag(hasCoords, source, accuracy) {
  if (!hasCoords) return 'MISSING';
  if (source === 'MANUAL' || accuracy === null || accuracy > WEAK_ACCURACY_M) return 'WEAK';
  return 'OK';
}

module.exports = { validateReport, locationFlag, THREAT_TYPES };
