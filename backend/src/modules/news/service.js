const { newId, now } = require('../../shared/ids');
const { badRequest, notFound } = require('../../shared/errors');
const { encodeCursor, decodeCursor, pageSize } = require('../../shared/cursor');

const CATEGORIES = ['MINING', 'LANDS', 'FORESTS', 'COMMUNITIES'];

/**
 * News for the public homepage (ADR-0006): galamsey, lands and natural resources, forests, communities.
 * Anyone may read; only admins write (checked in routes.js).
 * Dependencies (injected by index.js): news repository.
 */
function newsService({ news }) {
  return {
    latest(query) {
      const size = pageSize(query.limit ?? 6);
      const afterSeq = query.cursor ? decodeCursor(query.cursor) : null;
      const rows = news.latest(afterSeq, size + 1);
      const items = rows.slice(0, size);
      return {
        items: items.map(toArticle),
        nextCursor: rows.length > size ? encodeCursor(items[items.length - 1].seq) : null,
      };
    },

    // One article, for a shareable link to it.
    get(id) {
      const article = news.findById(id);
      if (!article) throw notFound('News article not found.');
      return toArticle(article);
    },

    create(admin, body) {
      const ts = now();
      const article = { id: newId('nws'), ...validate(body), published_at: ts, created_by: admin.id, updated_at: ts };
      news.insert(article);
      return toArticle(news.findById(article.id));
    },

    update(id, body) {
      if (!news.findById(id)) throw notFound('News article not found.');
      news.update({ id, ...validate(body), updated_at: now() });
      return toArticle(news.findById(id));
    },

    remove(id) {
      if (!news.remove(id)) throw notFound('News article not found.');
      return { id, deleted: true };
    },
  };
}

function text(value, field, min, max, errors) {
  const v = typeof value === 'string' ? value.trim() : '';
  if (v.length < min || v.length > max) errors.push(`${field} must be ${min} to ${max} characters`);
  return v;
}

/** Pure: checks an article and returns database fields. */
function validate(b) {
  const errors = [];
  const article = {
    title: text(b.title, 'title', 5, 150, errors),
    summary: text(b.summary, 'summary', 10, 300, errors),
    body: text(b.body, 'body', 10, 5000, errors),
    category: b.category,
    source_name: null,
    source_url: null,
  };
  if (!CATEGORIES.includes(b.category)) errors.push(`category must be one of ${CATEGORIES.join(', ')}`);
  if (b.sourceName) article.source_name = text(b.sourceName, 'sourceName', 2, 100, errors);
  if (b.sourceUrl) {
    // Only real web links: a "javascript:" link would run code in a reader's browser.
    let url = null;
    try { url = new URL(b.sourceUrl); } catch { /* reported below */ }
    if (!url || !['http:', 'https:'].includes(url.protocol)) errors.push('sourceUrl must be an http or https link');
    else article.source_url = url.href;
  }
  if (errors.length) throw badRequest(`${errors.join('; ')}.`);
  return article;
}

const toArticle = (r) => ({
  id: r.id, title: r.title, summary: r.summary, body: r.body, category: r.category,
  sourceName: r.source_name, sourceUrl: r.source_url, publishedAt: r.published_at, updatedAt: r.updated_at,
});

module.exports = { newsService, validate, CATEGORIES };
