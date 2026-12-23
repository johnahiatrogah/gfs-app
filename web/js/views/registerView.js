import { html, mount } from '../ui/html.js';
import { message, options } from '../ui/components.js';

const ROLE_OPTIONS = [['PUBLIC', 'Local user (send tips, no approval needed)'], ['SUPERVISOR', 'Supervisor'], ['RANGER', 'Ranger']];

/**
 * Sign-up page.
 *   Local user: the account works at once (POST /auth/register) and the person is signed in.
 *   Supervisor (ADR-0005): picks their ranger post; an administrator approves the request.
 *   Ranger: does not pick a post. A supervisor (into their own post) or an administrator chooses it
 *   when approving, so nobody places themselves at a post.
 * Dependencies: root element, api { posts, requestAccount, register }, onRegistered(login) for local users.
 */
export function createRegisterView({ root, api, onRegistered = () => {} }) {
  let posts = [];

  function render({ error = '', values = {} } = {}) {
    mount(root, html`
      <form id="register-form" class="card narrow">
        <h1>Request an account</h1>
        <p class="muted">Local users can start sending tips at once. Supervisor and ranger accounts are checked first.</p>
        <label>Full name <input name="name" required maxlength="100" autocomplete="name" value="${values.name ?? ''}"></label>
        <label>Email <input name="email" type="email" required autocomplete="email" value="${values.email ?? ''}"></label>
        <label>Password <input name="password" type="password" required minlength="8" autocomplete="new-password">
          <span class="muted">At least 8 characters.</span></label>
        <label>I am a <select name="role" required>${options(ROLE_OPTIONS, values.role ?? 'PUBLIC')}</select></label>
        <label id="post-field">Ranger post <select name="postId" required>${options([['', 'Choose your post'], ...posts.map((p) => [p.id, p.name])], values.postId ?? '')}</select></label>
        <p id="ranger-note" class="muted">A supervisor or an administrator will choose your ranger post when they approve your request.</p>
        <button type="submit">Send request</button>
        ${message(error, 'error')}
        <p class="muted">Already have an account? <a href="#/login">Sign in</a></p>
      </form>`);
    const form = root.querySelector('#register-form');
    // Only supervisors pick their post. Rangers get one when approved; local users have none.
    const syncPost = () => {
      const role = form.elements.role.value;
      form.querySelector('#post-field').hidden = role !== 'SUPERVISOR';
      form.elements.postId.required = role === 'SUPERVISOR';
      form.querySelector('#ranger-note').hidden = role !== 'RANGER';
    };
    form.elements.role.addEventListener('change', syncPost);
    syncPost();
    form.addEventListener('submit', submit);
  }

  function done(name) {
    mount(root, html`
      <div class="card narrow">
        <h1>Request sent</h1>
        ${message(`Thank you, ${name}. Your request will be reviewed. You can sign in once it is approved.`, 'success')}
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
      if (values.role === 'PUBLIC') {
        const { name, email, password } = values;
        onRegistered(await api.register({ name, email, password }));
        return;
      }
      if (values.role !== 'SUPERVISOR') delete values.postId;
      await api.requestAccount(values);

      done(values.name);
    } catch (err) {
      const text = err.code === 'EMAIL_TAKEN' ? 'An account with this email already exists. Sign in instead, or wait for approval.' : err.message;
      button.disabled = false;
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
