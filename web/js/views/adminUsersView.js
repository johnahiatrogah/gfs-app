import { html, mount } from '../ui/html.js';
import { message, options } from '../ui/components.js';
import { formatDateTime } from '../ui/format.js';

const ROLE_LABELS = { SUPERVISOR: 'Supervisor', RANGER: 'Ranger', ADMIN: 'Administrator', PUBLIC: 'Public reporter' };

/**
 * Admin screen: approve or reject account requests, and switch existing accounts on or off.
 * Rangers sign up without a post, so approving a ranger request means choosing their post here.
 * Dependencies: root element, api { users, posts, setUserActive, rejectRequest }.
 */
export function createAdminUsersView({ root, api }) {
  let posts = [];
  const needsPost = (u) => u.role === 'RANGER' && !u.postId;
  const postCell = (u) => (needsPost(u)
    ? html`<select data-post-for="${u.id}" aria-label="Post for ${u.name}">${options([['', 'Choose a post'], ...posts.map((p) => [p.id, p.name])], '')}</select>`
    : u.postName ?? '');

  const requestRow = (u) => html`
    <tr>
      <td>${u.name}</td><td>${u.email}</td><td>${ROLE_LABELS[u.role] ?? u.role}</td><td>${postCell(u)}</td>
      <td>${formatDateTime(u.createdAt)}</td>
      <td><div class="row-actions">
        <button type="button" data-approve="${u.id}" data-name="${u.name}">Approve</button>
        <button type="button" class="secondary" data-reject="${u.id}" data-name="${u.name}">Reject</button>
      </div></td>
    </tr>`;

  const accountRow = (u) => html`
    <tr>
      <td>${u.name}</td><td>${u.email}</td><td>${ROLE_LABELS[u.role] ?? u.role}</td><td>${u.postName ?? ''}</td>
      <td>${u.active ? 'Active' : html`<span class="flag">Deactivated</span>`}</td>
      <td>${u.role === 'ADMIN' ? '' : html`
        <button type="button" class="secondary small" data-active="${u.active ? 'false' : 'true'}" data-id="${u.id}" data-name="${u.name}">
          ${u.active ? 'Deactivate' : 'Reactivate'}</button>`}</td>
    </tr>`;

  function render(users, notice) {
    const pending = users.filter((u) => u.pending);
    const accounts = users.filter((u) => !u.pending);
    mount(root, html`
      <section aria-labelledby="admin-title">
        <div class="toolbar"><h1 id="admin-title">Accounts</h1></div>
        <div id="admin-message">${notice ? message(notice.text, notice.kind) : ''}</div>
        <h2>Requests waiting for approval (${pending.length})</h2>
        ${pending.length ? html`
          <table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Post</th><th>Requested</th><th></th></tr></thead>
          <tbody>${pending.map(requestRow)}</tbody></table>` : message('No requests waiting.')}
        <h2 class="spaced">All accounts</h2>
        <table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Post</th><th>Status</th><th></th></tr></thead>
        <tbody>${accounts.map(accountRow)}</tbody></table>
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
    root.querySelectorAll('[data-approve]').forEach((b) => b.addEventListener('click', () => {
      const select = root.querySelector(`[data-post-for="${b.dataset.approve}"]`);
      if (select && !select.value) {
        select.focus();
        mount(root.querySelector('#admin-message'), message(`Choose a ranger post for ${b.dataset.name} first.`, 'error'));
        return;
      }
      act(() => api.setUserActive(b.dataset.approve, true, select?.value), `Approved ${b.dataset.name}. They can sign in now.`);
    }));
    root.querySelectorAll('[data-reject]').forEach((b) => b.addEventListener('click', () => {
      if (!window.confirm(`Reject the request from ${b.dataset.name}? It will be deleted.`)) return;
      act(() => api.rejectRequest(b.dataset.reject), `Rejected the request from ${b.dataset.name}.`);
    }));
    root.querySelectorAll('[data-active]').forEach((b) => b.addEventListener('click', () => {
      const on = b.dataset.active === 'true';
      act(() => api.setUserActive(b.dataset.id, on), `${on ? 'Reactivated' : 'Deactivated'} ${b.dataset.name}.`);
    }));
  }

  async function load(notice) {
    try {
      const [list, postList] = await Promise.all([api.users(), posts.length ? { items: posts } : api.posts()]);
      posts = postList.items;
      render(list.items, notice);

    } catch (err) {
      mount(root, message(err.message, 'error'));
    }
  }

  return {
    show() {
      mount(root, message('Loading accounts…'));
      return load();
    },
  };
}
