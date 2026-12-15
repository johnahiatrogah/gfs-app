/**
 * The "report a threat" form, shared by the ranger page and the local user page.
 * Template and reading are pure functions (no network), unit tested in test/reportForm.test.js.
 */
import { html } from '../ui/html.js';
import { options } from '../ui/components.js';
import { THREAT_LABELS } from '../ui/format.js';

/**
 * sectors: [{ id, name, postName }]. requireSector: local users must pick a sector, because that is
 * how the tip reaches the right ranger post.
 */
export function reportFormTemplate({ sectors = [], requireSector = false, submitLabel = 'Send report' } = {}) {
  const sectorOptions = [['', requireSector ? 'Choose the area' : 'Not sure / none'],
    ...sectors.map((s) => [s.id, s.postName ? `${s.name} (${s.postName})` : s.name])];
  return html`
    <form id="report-form" class="report-form" novalidate>
      <label>What did you see? <select name="threatType" required>${options([['', 'Choose one'], ...Object.entries(THREAT_LABELS)], '')}</select></label>
      <label>Describe it <textarea name="description" rows="3" required minlength="5" maxlength="2000"
        placeholder="What, how many, which direction. Do not go close to people or machines."></textarea></label>
      <label>Area <select name="sectorId" ${requireSector ? html`required` : ''}>${options(sectorOptions, '')}</select></label>
      <label>Nearest landmark or village <input name="landmark" maxlength="200" placeholder="Optional"></label>
      <label>When did you see it? <input name="observedAt" type="datetime-local" required></label>
      <div class="row-actions">
        <button type="button" class="secondary small" id="use-location">Add my GPS position</button>
        <span id="location-status" class="muted">No GPS position added (optional).</span>
      </div>
      <input type="hidden" name="latitude"><input type="hidden" name="longitude"><input type="hidden" name="locationAccuracyM">
      <button type="submit">${submitLabel}</button>
      <div id="report-message"></div>
    </form>`;
}

/**
 * Turns the form's values into the POST /incidents body. Empty optional fields are left out, so the
 * server's rules decide (for example, it flags a report with no GPS as MISSING).
 */
export function readReport(values) {
  const text = (v) => (typeof v === 'string' ? v.trim() : '');
  const body = { threatType: values.threatType, description: text(values.description) };
  if (text(values.sectorId)) body.sectorId = values.sectorId;
  if (text(values.landmark)) body.landmark = text(values.landmark);
  const observed = new Date(values.observedAt);
  body.observedAt = Number.isNaN(observed.getTime()) ? '' : observed.toISOString();
  if (text(values.latitude) && text(values.longitude)) {
    body.latitude = Number(values.latitude);
    body.longitude = Number(values.longitude);
    body.locationSource = 'GPS';
    if (text(values.locationAccuracyM)) body.locationAccuracyM = Number(values.locationAccuracyM);
  }
  return body;
}

// "2026-12-15T09:30" in the person's own time zone, for the datetime-local field's default value.
export function localDateTimeValue(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Wires the GPS button and returns a function that reads the form. Browser-only. */
export function attachReportForm(form, { geolocation = globalThis.navigator?.geolocation, now = () => new Date() } = {}) {
  form.elements.observedAt.value = localDateTimeValue(now());
  const status = form.querySelector('#location-status');
  form.querySelector('#use-location').addEventListener('click', () => {
    if (!geolocation) { status.textContent = 'This browser cannot share a position. Name a landmark instead.'; return; }
    status.textContent = 'Finding your position…';
    geolocation.getCurrentPosition((p) => {
      form.elements.latitude.value = p.coords.latitude;
      form.elements.longitude.value = p.coords.longitude;
      form.elements.locationAccuracyM.value = Math.round(p.coords.accuracy);
      status.textContent = `Position added (about ${Math.round(p.coords.accuracy)} m accurate).`;
    }, () => { status.textContent = 'Could not get a position. Name a landmark or pick the area instead.'; },
    { enableHighAccuracy: true, timeout: 15000 });
  });
  return () => readReport(Object.fromEntries(new FormData(form)));
}
