/**
 * Small reusable pieces of markup. Each returns an html`...` template, so they compose safely.
 */
import { html } from './html.js';
import { threatLabel, statusLabel, locationFlagLabel } from './format.js';

export const statusBadge = (status) => html`<span class="badge status-${status}">${statusLabel(status)}</span>`;

export const threatBadge = (threat) => html`<span class="badge threat-${threat}">${threatLabel(threat)}</span>`;

export function flagBadge(flag) {
  const text = locationFlagLabel(flag);
  return text ? html`<span class="flag" title="Check this position">${text}</span>` : '';
}

/** Loading, empty and error messages (M2 7.1: show all three states). */
// An empty text gives an empty template (not ''), so mount(element, message('')) clears the element.
export const message = (text, kind = 'info') =>
  (text ? html`<p class="message ${kind}" role="${kind === 'error' ? 'alert' : 'status'}">${text}</p>` : html``);

export function options(items, selected) {
  return items.map(([value, text]) => html`<option value="${value}" ${value === selected ? html`selected` : ''}>${text}</option>`);
}
