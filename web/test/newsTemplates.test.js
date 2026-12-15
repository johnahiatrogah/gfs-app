import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newsCard } from '../js/views/newsTemplates.js';

const article = { id: 'n1', title: 'Pits <b>closed</b>', summary: 'Summary', body: 'Body', category: 'MINING',
  sourceName: 'Example', sourceUrl: 'https://example.org/a', publishedAt: '2026-12-14T10:00:00Z' };

test('news card escapes text and links to the source in a new tab', () => {
  const out = String(newsCard(article));
  assert.ok(out.includes('Pits &lt;b&gt;closed&lt;/b&gt;'));
  assert.ok(out.includes('href="https://example.org/a"'));
  assert.ok(out.includes('rel="noopener noreferrer"'));
  assert.ok(out.includes('Galamsey and mining'));
});

test('a non-http source link is not rendered as a link', () => {
  const out = String(newsCard({ ...article, sourceUrl: 'javascript:alert(1)' }));
  assert.ok(!out.includes('javascript:'));
  assert.ok(out.includes('Source: Example'));
});
