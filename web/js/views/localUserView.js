import { html, mount } from '../ui/html.js';
import { message, threatBadge } from '../ui/components.js';
import { formatDateTime } from '../ui/format.js';
import { reportFormTemplate, attachReportForm } from './reportForm.js';

// What a local user is told about their own tip (the server sends these words, M1 slide 10).
const PUBLIC_STATUS_LABELS = { RECEIVED: 'Received', UNDER_INVESTIGATION: 'Being checked by rangers', CLOSED: 'Closed' };
export const publicStatusLabel = (s) => PUBLIC_STATUS_LABELS[s] ?? String(s ?? '');

/**
 * Local user page (#/my-tips): send a tip and follow its progress. Members of the public see progress
 * only, never investigation details or who the rangers are (Q5).
 * Dependencies: root element, api { myReports, sectors, createReport }.
 */
export function createLocalUserView({ root, api }) {
  async function show({ sent = false } = {}) {
    mount(root, message('Loading…'));
    let reports, sectors;
    try {
      [reports, sectors] = await Promise.all([api.myReports(), api.sectors()]);
    } catch (err) {
      mount(root, message(err.message, 'error'));
      return;
    }
    mount(root, html`
      <section class="card">
        <h1>Send a tip</h1>
        <p class="muted">Stay safe: do not go near people or machines. Only the supervisor at the ranger post can see who sent a tip.</p>
        ${sent ? message('Thank you. Your tip was sent to the ranger post for that area.', 'success') : ''}
        ${reportFormTemplate({ sectors: sectors.items, requireSector: true, submitLabel: 'Send tip' })}
      </section>
      <section>
        <h2 class="spaced">My tips</h2>
        ${reports.items.length ? html`<table><thead><tr><th>Sent</th><th>Threat</th><th>Progress</th><th class="wide">What you wrote</th></tr></thead>
          <tbody>${reports.items.map((r) => html`<tr><td>${formatDateTime(r.createdAt)}</td><td>${threatBadge(r.threatType)}</td>
            <td><span class="badge">${publicStatusLabel(r.status)}</span></td><td class="wide">${r.summary}</td></tr>`)}</tbody></table>`
          : message('You have not sent any tips yet.')}
      </section>`);

    const form = root.querySelector('#report-form');
    const read = attachReportForm(form);
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!form.reportValidity()) return;
      form.querySelector('button[type=submit]').disabled = true;
      try {
        await api.createReport(read());
        show({ sent: true });
      } catch (err) {
        mount(form.querySelector('#report-message'), message(err.message, 'error'));
        form.querySelector('button[type=submit]').disabled = false;
      }
    });
  }

  return { show: () => show() };
}
