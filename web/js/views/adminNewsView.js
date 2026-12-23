import { html, mount } from '../ui/html.js';
import { message, options } from '../ui/components.js';
import { NEWS_CATEGORY_LABELS } from '../ui/format.js';
import { newsCard } from './newsTemplates.js';

/**
 * Admin screen for homepage news: write a new article, edit or delete existing ones.
 * Dependencies: root element, api { latestNews, createNews, updateNews, deleteNews }.
 */
export function createAdminNewsView({ root, api }) {
  let articles = [];
  let editing = null; // the article being edited, or null for a new one

  const form = (a = {}) => html`
    <form id="news-form" class="card news-form">
      <h2>${editing ? 'Edit article' : 'New article'}</h2>
      <label>Headline <input name="title" required minlength="5" maxlength="150" value="${a.title ?? ''}"></label>
      <label>Category <select name="category" required>${options(Object.entries(NEWS_CATEGORY_LABELS), a.category ?? 'MINING')}</select></label>
      <label>Summary (shown on the homepage) <textarea name="summary" required minlength="10" maxlength="300" rows="2">${a.summary ?? ''}</textarea></label>
      <label>Full text <textarea name="body" required minlength="10" maxlength="5000" rows="6">${a.body ?? ''}</textarea></label>
      <label>Source name (optional) <input name="sourceName" maxlength="100" value="${a.sourceName ?? ''}" placeholder="e.g. the newspaper or agency"></label>
      <label>Source link (optional) <input name="sourceUrl" type="url" value="${a.sourceUrl ?? ''}" placeholder="https://…"></label>
      <div class="row-actions">
        <button type="submit">${editing ? 'Save changes' : 'Publish'}</button>
        ${editing ? html`<button type="button" class="secondary" id="cancel-edit">Cancel</button>` : ''}
      </div>
    </form>`;

  const row = (n) => html`
    <li>
      ${newsCard(n)}
      <div class="row-actions">
        <button type="button" class="secondary small" data-edit="${n.id}">Edit</button>
        <button type="button" class="secondary small" data-delete="${n.id}">Delete</button>
      </div>
    </li>`;

  function render(notice) {
    mount(root, html`
      <section aria-labelledby="news-admin-title">
        <div class="toolbar"><h1 id="news-admin-title">Homepage news</h1></div>
        <div id="news-admin-message">${notice ? message(notice.text, notice.kind) : ''}</div>
        ${form(editing ?? {})}
        <h2 class="spaced">Published (${articles.length})</h2>
        <ul class="admin-news">${articles.map(row)}</ul>
      </section>`);
    bind();
  }

  function bind() {
    root.querySelector('#news-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const values = Object.fromEntries(new FormData(e.target));
      e.submitter.disabled = true;
      try {
        if (editing) await api.updateNews(editing.id, values);
        else await api.createNews(values);
        const text = editing ? 'Article updated.' : 'Article published on the homepage.';
        editing = null;
        await load({ text, kind: 'success' });
      } catch (err) {
        mount(root.querySelector('#news-admin-message'), message(err.message, 'error'));
        e.submitter.disabled = false;
      }
    });
    root.querySelector('#cancel-edit')?.addEventListener('click', () => { editing = null; render(); });
    root.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => {
      editing = articles.find((a) => a.id === b.dataset.edit);
      render();
      root.querySelector('#news-form input').focus();
    }));
    root.querySelectorAll('[data-delete]').forEach((b) => b.addEventListener('click', async () => {
      if (!window.confirm('Delete this article from the homepage?')) return;
      try {
        await api.deleteNews(b.dataset.delete);
        await load({ text: 'Article deleted.', kind: 'success' });
      } catch (err) {
        mount(root.querySelector('#news-admin-message'), message(err.message, 'error'));
      }
    }));
  }

  async function load(notice) {
    try {
      articles = (await api.latestNews({ limit: 100 })).items;
      render(notice);
    } catch (err) {
      mount(root, message(err.message, 'error'));
    }
  }

  return {
    show() {
      editing = null;
      mount(root, message('Loading news…'));
      return load();
    },
  };
}
