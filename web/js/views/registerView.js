import { html, mount } from '../ui/html.js';
import { message, options } from '../ui/components.js';

/**
 * Staff sign-up page (ADR-0005). The request creates a locked account; an administrator must approve it
 * before the person can sign in. Rangers sign in on the Android app once approved.
 * Dependencies: root element, api { posts, requestAccount }.
 */
export function createRegisterView({ root, api }) {
  let posts = [];

  function render({ error = '', values = {} } = {}) {
    mount(root, html`
      <form id="register-form" class="card narrow">
        <h1>Request an account</h1>
        <p class="muted">For GFS supervisors and rangers. An administrator checks every request before the account works.</p>
        <label>Full name <input name="name" required maxlength="100" autocomplete="name" value="${values.name ?? ''}"></label>
        <label>Work email <input name="email" type="email" required autocomplete="email" value="${values.email ?? ''}"></label>
        <label>Password <input name="password" type="password" required minlength="8" autocomplete="new-password">
          <span class="muted">At least 8 characters.</span></label>
        <label>Role <select name="role" required>${options([['SUPERVISOR', 'Supervisor (web dashboard)'], ['RANGER', 'Ranger (Android app)']], values.role ?? 'SUPERVISOR')}</select></label>
        <label>Ranger post <select name="postId" required>${options([['', 'Choose your post'], ...posts.map((p) => [p.id, p.name])], values.postId ?? '')}</select></label>
        <button type="submit">Send request</button>
        ${message(error, 'error')}
        <p class="muted">Already have an account? <a href="#/login">Sign in</a></p>
      </form>`);
    root.querySelector('#register-form').addEventListener('submit', submit);
  }

  function done(name) {
    mount(root, html`
      <div class="card narrow">
        <h1>Request sent</h1>
        ${message(`Thank you, ${name}. An administrator will review your request. You can sign in once it is approved.`, 'success')}
        <a href="#/login">Back to sign in</a>
      </div>`);
  }

  async function submit(event) {
    event.preventDefault();
    const form = event.target;
    if (!form.reportValidity()) return;
    const values = Object.fromEntries(new FormData(form));
    values.name = values.name.trim();
    values.email = values.email.trim();
    const button = form.querySelector('button');
    button.disabled = true;
    button.textContent = 'Sending…';
    try {
      await api.requestAccount(values);
      done(values.name);
    } catch (err) {
      const text = err.code === 'EMAIL_TAKEN' ? 'An account with this email already exists. Sign in instead, or wait for approval.' : err.message;
      render({ error: text, values: { ...values, password: '' } });
    }
  }

  return {
    async show() {
      mount(root, message('Loading…'));
      try {
        posts = (await api.posts()).items;
        render();
      } catch (err) {
        mount(root, message(err.message, 'error'));
      }
    },
  };
}
