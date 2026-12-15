/**
 * Markup for news articles, shared by the homepage and the admin news screen. Pure functions.
 */
import { html } from '../ui/html.js';
import { formatDate, newsCategoryLabel } from '../ui/format.js';

// The server only accepts http(s) links; checking again here means a bad row can never become a script link.
const safeLink = (url) => /^https?:\/\//i.test(url ?? '');

/** One article: headline and summary, with the full text behind "Read more" (no extra download). */
export const newsCard = (n) => html`
  <article class="news-card">
    <p class="news-meta"><span class="badge news-${n.category}">${newsCategoryLabel(n.category)}</span>
      <time datetime="${n.publishedAt}">${formatDate(n.publishedAt)}</time></p>
    <h3>${n.title}</h3>
    <p>${n.summary}</p>
    <details>
      <summary>Read more</summary>
      <p class="news-body">${n.body}</p>
      ${safeLink(n.sourceUrl) ? html`<p><a href="${n.sourceUrl}" target="_blank" rel="noopener noreferrer">Source: ${n.sourceName || n.sourceUrl}</a></p>`
        : n.sourceName ? html`<p class="muted">Source: ${n.sourceName}</p>` : ''}
    </details>
  </article>`;
