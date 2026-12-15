import { html, mount } from '../ui/html.js';
import { message } from '../ui/components.js';

/**
 * Sign-in screen. Only supervisors may use the dashboard; rangers and the public use the Android app.
 * Dependencies: root element, api { login }, session { start }, onSignedIn callback.
 */
export function createLoginView({ root, api, session, onSignedIn }) {
  function render(error = '') {
    // Shown when sign-in fails or the session ran out.
    mount(root, html`
      <form id="login-form" class="card narrow" novalidate>
        <h1>Sign in</h1>
        <p class="muted">GFS supervisor dashboard</p>
        <label>Email <input name="email" type="email" required autocomplete="username"></label>
        <label>Password <input name="password" type="password" required autocomplete="current-password"></label>
        <button type="submit">Sign in</button>
        ${message(error, 'error')}
      </form>`);
    root.querySelector('#login-form').addEventListener('submit', submit);
    root.querySelector('input[name=email]').focus();
  }

  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.target);
    const button = event.target.querySelector('button');
    button.disabled = true;
    button.textContent = 'Signing in…';
    try {
      const login = await api.login(String(form.get('email')).trim(), String(form.get('password')));
      if (login.role !== 'SUPERVISOR') {
        render('This dashboard is for supervisors. Rangers and members of the public use the GFS Android app.');
        return;
      }
      session.start(login);
      onSignedIn();
    } catch (err) {
      render(err.message);
    }
  }

  const REASONS = { expired: 'Your session expired. Sign in again.' };

  return { show: ({ query }) => render(REASONS[query.reason] ?? '') };
}
