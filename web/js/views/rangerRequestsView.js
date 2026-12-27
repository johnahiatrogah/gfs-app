import { html, mount } from '../ui/html.js';
import { message } from '../ui/components.js';
import { formatDateTime } from '../ui/format.js';

/**
 * Supervisor screen: ranger sign-up requests. Rangers do not choose a post when they sign up;
 * approving a request here places the ranger at this supervisor's own post, and they can sign in.
 * Dependencies: root element, api { rangerRequests, approveRanger, rejectRangerRequest }.
 */
export function createRangerRequestsView({ root, api }) {
  const row = (r) => html`
    <tr>
      <td>${r.name}</td><td>${r.email}</td><td>${formatDateTime(r.createdAt)}</td>
      <td><div class="row-actions">
        <button type="button" data-approve="${r.id}" data-name="${r.name}">Approve to my post</button>
        <button type="button" class="secondary" data-reject="${r.id}" data-name="${r.name}">Reject</button>
      </div></td>
    </tr>`;

  function render(items, notice) {
    mount(root, html`
      <section aria-labelledby="requests-title">
        <div class="toolbar"><h1 id="requests-title">Ranger requests</h1></div>
        <p class="muted">People who signed up as rangers. Approve the ones who work at your post; they join your post and can sign in.</p>
        <div id="requests-message">${notice ? message(notice.text, notice.kind) : ''}</div>
        ${items.length ? html`
          <table><thead><tr><th>Name</th><th>Email</th><th>Requested</th><th></th></tr></thead>
          <tbody>${items.map(row)}</tbody></table>` : message('No ranger requests waiting.')}
      </section>`);
    bind();
  }

  async function act(change, successText) {
    root.querySelectorAll('button').forEach((b) => { b.disabled = true; });
    try {
      await change();
      await load({ text: successText, kind: 'success' });
    } catch (err) {
      await load({ text: err.message, kind: 'error' });
    }
  }

  function bind() {
    root.querySelectorAll('[data-approve]').forEach((b) => b.addEventListener('click', () =>
      act(() => api.approveRanger(b.dataset.approve), `${b.dataset.name} joined your post and can sign in now.`)));
    root.querySelectorAll('[data-reject]').forEach((b) => b.addEventListener('click', () => {
      if (!window.confirm(`Reject the request from ${b.dataset.name}? It will be deleted.`)) return;
      act(() => api.rejectRangerRequest(b.dataset.reject), `Rejected the request from ${b.dataset.name}.`);
    }));
  }

  async function load(notice) {
    try {
      render((await api.rangerRequests()).items, notice);
    } catch (err) {
      mount(root, message(err.message, 'error'));
    }
  }

  return {
    show() {
      mount(root, message('Loading ranger requests…'));
      return load();
    },
  };
}
