/**
 * Turning API values into words a supervisor reads. Pure functions only: no DOM, no network,
 * so every one of them is unit tested in test/format.test.js.
 */
export const THREAT_LABELS = { MINING: 'Suspected mining', LOGGING: 'Suspected logging', FIRE: 'Forest fire' };

export const STATUS_LABELS = {
  REPORTED: 'Reported',
  ASSIGNED: 'Assigned',
  IN_PROGRESS: 'In progress',
  FINDINGS_SUBMITTED: 'Findings submitted',
  DUPLICATE: 'Duplicate',
  CLOSED: 'Closed',
};

export const NEWS_CATEGORY_LABELS = {
  MINING: 'Galamsey and mining', LANDS: 'Lands and natural resources', FORESTS: 'Forests', COMMUNITIES: 'Communities',
};
export const newsCategoryLabel = (c) => NEWS_CATEGORY_LABELS[c] ?? String(c ?? '');

export const OUTCOME_LABELS = { CONFIRMED: 'Confirmed', NOT_CONFIRMED: 'Not confirmed', DISMISSED: 'Dismissed (false tip)' };

const label = (table) => (value) => table[value] ?? String(value ?? '');
export const threatLabel = label(THREAT_LABELS);
export const statusLabel = label(STATUS_LABELS);
export const outcomeLabel = label(OUTCOME_LABELS);

export const sourceLabel = (source) => (source === 'PUBLIC' ? 'Public tip' : 'Ranger report');

export function locationFlagLabel(flag) {
  if (flag === 'MISSING') return 'No GPS';
  if (flag === 'WEAK') return 'Weak position';
  return '';
}

const hasValue = (v) => v !== null && v !== undefined;

export function formatCoords(lat, lng) {
  if (!hasValue(lat) || !hasValue(lng)) return '';
  return `${Number(lat).toFixed(4)}, ${Number(lng).toFixed(4)}`;
}

export function mapUrl(lat, lng) {
  return `https://www.openstreetmap.org/?mlat=${Number(lat)}&mlon=${Number(lng)}#map=15/${Number(lat)}/${Number(lng)}`;
}

export function distanceLabel(metres) {
  if (!hasValue(metres)) return 'same sector';
  if (metres < 1000) return `${Math.round(metres)} m away`;
  return `${(metres / 1000).toFixed(1)} km away`;
}

export function formatDate(iso, locale = undefined) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(locale, { dateStyle: 'medium' });
}

export function formatDateTime(iso, locale = undefined) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
}
