import { html, mount, append } from '../ui/html.js';
import { message } from '../ui/components.js';
import { newsCard } from './newsTemplates.js';

/**
 * Public homepage (ADR-0006): what GFS is, how to report, and the latest news on galamsey, lands and
 * natural resources. Sign in / Sign up live in the top bar (index.html), so they are on every page.
 * Dependencies: root element, api { latestNews }, session { isSignedIn }, home() for the dashboard link.
 */
export function createHomeView({ root, api, session, dashboardPath }) {
  let nextCursor = null;

  function renderFrame() {
    const signedIn = session.isSignedIn();
    mount(root, html`
      <section class="hero">
        <img src="img/logo.svg" alt="" width="88" height="88">
        <div>
          <h1>Ghana Forest Security</h1>
          <p>Report illegal mining, illegal logging and forest fires, and follow what happens next.
             Rangers investigate; supervisors at each ranger post review every report.</p>
          <p class="hero-actions">
            ${signedIn
              ? html`<a class="button" href="#${dashboardPath()}">Open the dashboard</a>`
              : html`<a class="button" href="#/register">Sign up</a> <a class="button secondary" href="#/login">Sign in</a>`}
          </p>
        </div>
      </section>
      <section class="how" aria-label="How GFS works">
        <div><h2>1. Report</h2><p>Members of the public and rangers send a report from the GFS Android app, even with weak signal.</p></div>
        <div><h2>2. Review</h2><p>The supervisor checks the report, spots duplicates and assigns a ranger.</p></div>
        <div><h2>3. Act</h2><p>The ranger investigates and records findings; the supervisor records the outcome.</p></div>
      </section>
      <section aria-labelledby="news-title">
        <h2 id="news-title">Latest news</h2>
        <p class="muted">Lands and natural resources, galamsey, and issues in mining areas.</p>
        <div id="news-list" class="news-list"></div>
        <div id="news-message"></div>
        <button type="button" class="secondary" id="more-news" hidden>More news</button>
      </section>`);
    root.querySelector('#more-news').addEventListener('click', () => load());
  }

  async function load() {
    const list = root.querySelector('#news-list');
    const status = root.querySelector('#news-message');
    const more = root.querySelector('#more-news');
    mount(status, message('Loading news…'));
    try {
      const page = await api.latestNews({ cursor: nextCursor });
      append(list, html`${page.items.map(newsCard)}`);
      nextCursor = page.nextCursor;
      more.hidden = !nextCursor;
      mount(status, message(list.children.length ? '' : 'No news yet.'));
    } catch (err) {
      mount(status, message(err.message, 'error'));
    }
  }

  return {
    show() {
      nextCursor = null;
      renderFrame();
      return load();
    },
  };
}
