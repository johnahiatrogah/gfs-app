/**
 * Markup for the case page. Pure functions of data: they return html`...` templates and never touch
 * the DOM or the network, so test/caseTemplates.test.js checks them in Node without a browser.
 * The behaviour (loading, clicks, API calls) lives in caseView.js. Separating "what it looks like"
 * from "what it does" is the Single Responsibility Principle applied to a view.
 */
import { html } from '../ui/html.js';
import { statusBadge, threatBadge, flagBadge, message, options } from '../ui/components.js';
import {
  formatCoords, formatDateTime, mapUrl, sourceLabel, outcomeLabel, distanceLabel, statusLabel,
} from '../ui/format.js';

const mapLink = (lat, lng) => html`<a href="${mapUrl(lat, lng)}" target="_blank" rel="noopener">open map</a>`;
const caseLink = (id, text) => html`<a href="#/incidents/${encodeURIComponent(id)}">${text}</a>`;
const row = (term, value) => (value === '' || value === null || value === undefined ? '' : html`<dt>${term}</dt><dd>${value}</dd>`);

function reporterText(c) {
  if (!c.reporter) return sourceLabel(c.source);
  return html`${sourceLabel(c.source)}: ${c.reporter.name}${c.reporter.contact ? html` (${c.reporter.contact})` : ''}`;
}

function positionText(c) {
  if (c.latitude === null || c.latitude === undefined) return html`Not available ${flagBadge(c.locationFlag)}`;
  const detail = [c.locationSource, c.locationAccuracyM ? `±${c.locationAccuracyM} m` : ''].filter(Boolean).join(', ');
  return html`${formatCoords(c.latitude, c.longitude)} (${detail}) · ${mapLink(c.latitude, c.longitude)} ${flagBadge(c.locationFlag)}`;
}

export function caseDetails(c, sectorName) {
  return html`
    <dl class="details">
      ${row('Source', reporterText(c))}
      ${row('Observed', formatDateTime(c.observedAt))}
      ${row('Reported', formatDateTime(c.createdAt))}
      ${row('Position', positionText(c))}
      ${row('Sector', sectorName(c.sectorId))}
      ${row('Landmark', c.landmark)}
      ${c.confirmedLatitude !== null && c.confirmedLatitude !== undefined
        ? row('Site marked by ranger', html`${formatCoords(c.confirmedLatitude, c.confirmedLongitude)} · ${mapLink(c.confirmedLatitude, c.confirmedLongitude)}`)
        : ''}
      ${row('Description', c.description)}
      ${row('Assigned to', c.assignment ? c.assignment.rangerName : 'Nobody yet')}
      ${row('Findings', c.assignment?.findings)}
      ${row('Outcome', c.outcome ? outcomeLabel(c.outcome) : '')}
      ${row('Duplicate of', c.duplicateOf ? caseLink(c.duplicateOf, c.duplicateOf) : '')}
    </dl>`;
}

export function assignForm(c, rangers) {
  if (!rangers.length) return message('There are no active rangers at your post to assign.', 'info');
  const current = c.assignment?.rangerId;
  const choices = rangers.filter((r) => r.id !== current).map((r) => [r.id, r.name]);
  if (!choices.length) return '';
  const verb = c.assignment ? 'Reassign' : 'Assign';
  return html`
    <form data-action="assign" class="inline">
      <label>${verb} to <select name="rangerId" required>${options(choices, '')}</select></label>
      <button type="submit">${verb}</button>
    </form>`;
}

export function duplicatesPanel(duplicates) {
  if (!duplicates.length) return html`<div><h3>Possible duplicates</h3>${message('No open reports of the same threat nearby in the last 7 days.')}</div>`;
  return html`
    <div>
      <h3>Possible duplicates</h3>
      <p class="muted">Open reports of the same threat within 1 km (or the same sector) and 7 days.</p>
      <ul class="duplicates">
        ${duplicates.map((d) => html`
          <li>
            ${statusBadge(d.status)} ${caseLink(d.id, d.summary)} <span class="muted">(${distanceLabel(d.distanceM)})</span>
            <button type="button" class="secondary" data-action="duplicate" data-original="${d.id}">This report repeats that one</button>
          </li>`)}
      </ul>
    </div>`;
}

export const dismissForm = () => html`
  <form data-action="close" data-outcome="DISMISSED" class="inline">
    <label>Dismiss after review <input name="note" required maxlength="1000" placeholder="Reason, e.g. licensed quarry"></label>
    <button type="submit" class="secondary">Dismiss tip</button>
  </form>`;

export const outcomeForm = () => html`
  <form data-action="close" class="inline">
    <label>Record outcome <input name="note" maxlength="1000" placeholder="Note (optional)"></label>
    <button type="submit" data-outcome="CONFIRMED">Close as confirmed</button>
    <button type="submit" class="secondary" data-outcome="NOT_CONFIRMED">Close as not confirmed</button>
  </form>`;

export function photosSection(c) {
  return html`
    <h3>Photos (${c.photos.length})</h3>
    <div class="photos">
      ${c.photos.length
        ? html`<button type="button" class="secondary" data-action="photos">Load ${c.photos.length} photo${c.photos.length > 1 ? 's' : ''}</button>
               <span class="muted">Photos load only when asked, to save data.</span>`
        : message('No photos attached.')}
    </div>`;
}

export function historyList(history) {
  return html`
    <h3>History</h3>
    <ol class="history">
      ${history.map((h) => html`
        <li>
          <time datetime="${h.at}">${formatDateTime(h.at)}</time>:
          ${h.event.replaceAll('_', ' ').toLowerCase()} by ${h.actor}${h.toStatus ? html` → ${statusLabel(h.toStatus)}` : ''}${h.note ? html` <q>${h.note}</q>` : ''}
        </li>`)}
    </ol>`;
}

/** The whole page. `actions` comes from domain/caseRules.js availableActions(). */
export function casePage({ c, actions, rangers, duplicates, sectorName, notice }) {
  const anyAction = actions.assign || actions.markDuplicate || actions.dismiss || actions.recordOutcome;
  return html`
    <a href="#/incidents" class="back">← Back to reports</a>
    <article class="card">
      <header class="case-header">
        <h1>${threatBadge(c.threatType)} Case ${c.id}</h1>
        ${statusBadge(c.status)}
      </header>
      <div id="case-message">${notice ? message(notice.text, notice.kind) : ''}</div>
      ${caseDetails(c, sectorName)}
      ${anyAction ? html`
        <section class="actions" aria-label="Review actions">
          <h2>Review</h2>
          ${actions.assign ? assignForm(c, rangers) : ''}
          ${actions.markDuplicate ? duplicatesPanel(duplicates) : ''}
          ${actions.dismiss ? dismissForm() : ''}
          ${actions.recordOutcome ? outcomeForm() : ''}
        </section>` : ''}
      ${photosSection(c)}
      ${historyList(c.history)}
    </article>`;
}
