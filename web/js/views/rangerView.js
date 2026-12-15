import { html, mount } from '../ui/html.js';
import { message, statusBadge, threatBadge, flagBadge } from '../ui/components.js';
import { formatDateTime } from '../ui/format.js';
import { reportFormTemplate, attachReportForm } from './reportForm.js';

/**
 * Ranger page (#/ranger): cases assigned to me (start, submit findings), report a threat, my reports.
 * The Android app remains the rangers' main tool in the field (offline drafts, sync); this page is for a
 * ranger at a computer or on a phone browser with coverage.
 * Dependencies: root element, api { myAssignments, myReports, sectors, createReport, updateAssignment }.
 */
export function assignmentCard(a) {
  const i = a.incident;
  return html`
    <li class="card assignment" data-id="${a.id}">
      <div class="news-meta">${threatBadge(i.threatType)} ${statusBadge(i.status)} ${flagBadge(i.locationFlag)}
        <span>Seen ${formatDateTime(i.observedAt)}</span></div>
      <p>${i.summary}</p>
      ${i.landmark ? html`<p class="muted">Near: ${i.landmark}</p>` : ''}
      ${i.status === 'ASSIGNED' ? html`
        <button type="button" class="small" data-action="start" data-version="${i.version}">Start investigating</button>` : ''}
      ${i.status === 'IN_PROGRESS' ? html`
        <form class="findings-form" data-version="${i.version}">
          <label>Findings <textarea name="findings" rows="3" required minlength="5" maxlength="5000"
            placeholder="What you found at the site"></textarea></label>
          <button type="submit" class="small">Submit findings</button>
        </form>` : ''}
      ${i.status === 'FINDINGS_SUBMITTED' ? html`<p class="muted">Findings sent. Your supervisor will close the case.</p>` : ''}
      <div class="row-message"></div>
    </li>`;
}

export function createRangerView({ root, api }) {
  async function show() {
    mount(root, message('Loading…'));
    let assigned, reports, sectors;
    try {
      [assigned, reports, sectors] = await Promise.all([api.myAssignments(), api.myReports(), api.sectors()]);
    } catch (err) {
      mount(root, message(err.message, 'error'));
      return;
    }
    mount(root, html`
      <section>
        <h1>Assigned to me</h1>
        ${assigned.items.length
          ? html`<ul class="assignment-list">${assigned.items.map(assignmentCard)}</ul>`
          : message('No cases are assigned to you right now.')}
      </section>
      <section class="card">
        <h2>Report a threat</h2>
        ${reportFormTemplate({ sectors: sectors.items })}
      </section>
      <section>
        <h2 class="spaced">My reports</h2>
        ${reports.items.length ? html`<table><thead><tr><th>Sent</th><th>Threat</th><th>Status</th><th class="wide">Summary</th></tr></thead>
          <tbody>${reports.items.map((r) => html`<tr><td>${formatDateTime(r.createdAt)}</td><td>${threatBadge(r.threatType)}</td>
            <td>${statusBadge(r.status)}</td><td class="wide">${r.summary}</td></tr>`)}</tbody></table>`
          : message('You have not sent any reports yet.')}
      </section>`);

    const form = root.querySelector('#report-form');
    const read = attachReportForm(form);
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const out = form.querySelector('#report-message');
      if (!form.reportValidity()) return;
      form.querySelector('button[type=submit]').disabled = true;
      try {
        await api.createReport(read());
        show();
      } catch (err) {
        mount(out, message(err.message, 'error'));
        form.querySelector('button[type=submit]').disabled = false;
      }
    });

    for (const card of root.querySelectorAll('.assignment')) {
      const out = card.querySelector('.row-message');
      const run = async (button, change) => {
        button.disabled = true;
        try {
          await api.updateAssignment(card.dataset.id, change);
          show();
        } catch (err) {
          const text = err.code === 'VERSION_CONFLICT' ? 'This case changed since you opened the page. It has been reloaded.' : err.message;
          if (err.code === 'VERSION_CONFLICT') show();
          mount(out, message(text, 'error'));
          button.disabled = false;
        }
      };
      card.querySelector('[data-action=start]')?.addEventListener('click', (e) =>
        run(e.target, { status: 'IN_PROGRESS', expectedVersion: Number(e.target.dataset.version) }));
      card.querySelector('.findings-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        if (!e.target.reportValidity()) return;
        run(e.target.querySelector('button'), { status: 'FINDINGS_SUBMITTED', expectedVersion: Number(e.target.dataset.version),
          findings: e.target.elements.findings.value.trim() });
      });
    }
  }

  return { show };
}
