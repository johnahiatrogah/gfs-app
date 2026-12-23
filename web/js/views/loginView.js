import { html, mount } from '../ui/html.js';
import { message } from '../ui/components.js';
import { ROLE_CHOICES, roleChoice } from '../app/roles.js';

/**
 * Sign-in screen for all four kinds of account: Supervisor, Ranger, Local user and Admin.
 * The person picks a role; the server checks it against the account (403 ROLE_MISMATCH if it is not
 * theirs) and the app then opens that role's own page (see app/roles.js).
 * Dependencies: root element, api { login }, session { start }, onSignedIn callback.
 */
export function roleChoicesTemplate(selected) {
  return html`
    <fieldset class="role-choice">
      <legend>Sign in as</legend>
      ${ROLE_CHOICES.map((c) => html`
        <label class="role-option">
          <input type="radio" name="role" value="${c.role}" ${c.role === selected ? html`checked` : ''} required>
          <span><strong>${c.label}</strong><span class="muted">${c.hint}</span></span>
        </label>`)}
    </fieldset>`;
}

export function createLoginView({ root, api, session, onSignedIn }) {
  function render(error = '', { role = 'SUPERVISOR', email = '' } = {}) {
    // Shown when sign-in fails or the session ran out.
    mount(root, html`
      <form id="login-form" class="card narrow" novalidate>
        <img src="img/logo.svg" alt="GFS logo: a tree on green grass" width="72" height="72" class="card-logo">
        <h1>Sign in</h1>
        ${roleChoicesTemplate(roleChoice(role))}
        <label>Email <input name="email" type="email" required autocomplete="username" value="${email}"></label>
        <label>Password <input name="password" type="password" required autocomplete="current-password"></label>
        <button type="submit">Sign in</button>
        ${message(error, 'error')}
        <p class="muted">No account yet? <a href="#/register">Sign up</a></p>
        <p class="muted"><a href="#/">← Back to the homepage</a></p>
      </form>`);
    root.querySelector('#login-form').addEventListener('submit', submit);
    root.querySelector(email ? 'input[name=password]' : 'input[name=email]').focus();
  }

  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.target);
    const role = String(form.get('role') || 'SUPERVISOR');
    const email = String(form.get('email')).trim();
    const button = event.target.querySelector('button');
    button.disabled = true;
    button.textContent = 'Signing in…';
    try {
      const login = await api.login(email, String(form.get('password')), role);
      session.start(login);
      onSignedIn(login.role);
    } catch (err) {
      // Includes ROLE_MISMATCH ("This is not a Ranger account. Choose Supervisor ...") and
      // ACCOUNT_PENDING ("waiting for an administrator to approve it").
      render(err.message, { role, email });
    }
  }

  const REASONS = { expired: 'Your session expired. Sign in again.' };

  return { show: ({ query }) => render(REASONS[query.reason] ?? '', { role: query.as }) };
}
