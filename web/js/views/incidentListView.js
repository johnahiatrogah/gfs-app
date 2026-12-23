import { html, mount, append } from '../ui/html.js';
import { statusBadge, threatBadge, flagBadge, message, options } from '../ui/components.js';
import { formatCoords, formatDateTime, sourceLabel, STATUS_LABELS, THREAT_LABELS } from '../ui/format.js';

const STATUS_OPTIONS = [['', 'All statuses'], ...Object.entries(STATUS_LABELS)];
const THREAT_OPTIONS = [['', 'All threats'], ...Object.entries(THREAT_LABELS)];
const FLAG_OPTIONS = [['', 'Any position'], ['WEAK', 'Weak position'], ['MISSING', 'No GPS']];

/**
 * Report list for the supervisor's post: filters, 20 rows per page, "Load more".
 * Filters live in the URL (#/incidents?status=REPORTED), so Back and refresh keep them.
 * Dependencies: root element, api { listIncidents }, sectors directory, router { go }.
 */
export function createIncidentListView({ root, api, sectors, router }) {
  let filters = {};
  let nextCursor = null;

  function renderFrame() {
    mount(root, html`
      <section aria-labelledby="list-title">
        <div class="toolbar">
          <h1 id="list-title">Reports</h1>
          <label>Status <select name="status">${options(STATUS_OPTIONS, filters.status ?? '')}</select></label>
          <label>Threat <select name="threatType">${options(THREAT_OPTIONS, filters.threatType ?? '')}</select></label>
          <label>Location <select name="locationFlag">${options(FLAG_OPTIONS, filters.locationFlag ?? '')}</select></label>
          <button type="button" class="secondary" id="refresh">Refresh</button>
        </div>
        <div id="list-message"></div>
        <table id="incident-table">
          <thead><tr>
            <th scope="col">Reported</th><th scope="col">Threat</th><th scope="col">Status</th>
            <th scope="col" class="wide">Source</th><th scope="col" class="wide">Location</th>
            <th scope="col">Summary</th><th scope="col" class="wide">Photos</th>
          </tr></thead>
          <tbody></tbody>
        </table>
        <button type="button" class="secondary" id="load-more" hidden>Load more</button>
      </section>`);

    root.querySelectorAll('select').forEach((select) => select.addEventListener('change', () => {
      router.go('/incidents', { ...filters, [select.name]: select.value }, { replace: true });
    }));
    root.querySelector('#refresh').addEventListener('click', () => load(true));
    root.querySelector('#load-more').addEventListener('click', () => load(false));
    // One listener for the whole table (event delegation): any click on a row opens the case.
    root.querySelector('tbody').addEventListener('click', (e) => {
      const row = e.target.closest('tr[data-id]');
      if (row && !e.target.closest('a')) router.go(`/incidents/${row.dataset.id}`);
    });
  }

  const row = (i) => html`
    <tr data-id="${i.id}">
      <td>${formatDateTime(i.createdAt)}</td>
      <td>${threatBadge(i.threatType)}</td>
      <td>${statusBadge(i.status)}</td>
      <td class="wide">${sourceLabel(i.source)}</td>
      <td class="wide">${formatCoords(i.latitude, i.longitude) || sectors.name(i.sectorId)} ${flagBadge(i.locationFlag)}</td>
      <td><a href="#/incidents/${encodeURIComponent(i.id)}">${i.summary}</a></td>
      <td class="wide">${i.photoCount}</td>
    </tr>`;

  async function load(reset) {
    const tbody = root.querySelector('tbody');
    const status = root.querySelector('#list-message');
    const more = root.querySelector('#load-more');
    if (reset) {
      tbody.textContent = '';
      nextCursor = null;
    }
    mount(status, message('Loading reports…'));
    more.disabled = true;
    try {
      // Sector names and the first page load in parallel: on 3G every round trip costs about 2 s (Q1).
      const [page] = await Promise.all([api.listIncidents({ ...filters, cursor: nextCursor }), sectors.load()]);
      append(tbody, html`${page.items.map(row)}`);
      nextCursor = page.nextCursor;
      more.hidden = !nextCursor;
      mount(status, message(tbody.children.length ? '' : 'No reports match these filters.'));
    } catch (err) {
      mount(status, message(err.message, 'error'));
    } finally {
      more.disabled = false;
    }
  }

  return {
    show({ query }) {
      filters = { status: query.status, threatType: query.threatType, locationFlag: query.locationFlag };
      renderFrame();
      return load(true);
    },
  };
}
