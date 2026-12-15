/**
 * Safe HTML templates. Report text comes from members of the public, so it must never be able to run
 * script in a supervisor's browser (cross-site scripting).
 *
 *   html`<td>${report.description}</td>`
 *
 * escapes every inserted value automatically. Only values that are themselves built with html`...`
 * are inserted as markup. This makes the safe way the easy way: there is no "raw" escape hatch.
 */
const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ESCAPES[c]);

class SafeHtml {
  constructor(value) {
    this.value = value;
  }

  toString() {
    return this.value;
  }
}

function render(value) {
  if (value instanceof SafeHtml) return value.value;
  if (Array.isArray(value)) return value.map(render).join('');
  if (value === null || value === undefined || value === false) return '';
  return escapeHtml(value);
}

export function html(strings, ...values) {
  let out = strings[0];
  values.forEach((v, i) => {
    out += render(v) + strings[i + 1];
  });
  return new SafeHtml(out);
}

/** Puts a template into an element. Refuses plain strings, so unescaped text cannot sneak in. */
export function mount(element, template) {
  if (!(template instanceof SafeHtml)) throw new TypeError('mount() needs a html`...` template');
  element.innerHTML = template.value;
}

/** Adds a template at the end of an element (used for "Load more"). Same safety rule as mount(). */
export function append(element, template) {
  if (!(template instanceof SafeHtml)) throw new TypeError('append() needs a html`...` template');
  element.insertAdjacentHTML('beforeend', template.value);
}
