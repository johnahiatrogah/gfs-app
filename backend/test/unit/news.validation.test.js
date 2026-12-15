const { test } = require('node:test');
const assert = require('node:assert/strict');
const { validate } = require('../../src/services/news/service');

const ok = { title: 'A good title', summary: 'A short summary line', body: 'Some body text here', category: 'LANDS' };

test('valid article maps to database fields; no source is allowed', () => {
  assert.deepEqual(validate(ok), { title: 'A good title', summary: 'A short summary line', body: 'Some body text here',
    category: 'LANDS', source_name: null, source_url: null });
});

test('unknown category and short title are both reported', () => {
  assert.throws(() => validate({ ...ok, title: 'x', category: 'SPORT' }), (e) => /title/.test(e.message) && /category/.test(e.message));
});

test('only http and https source links', () => {
  assert.equal(validate({ ...ok, sourceUrl: 'https://example.org/a' }).source_url, 'https://example.org/a');
  for (const bad of ['javascript:alert(1)', 'data:text/html,hi', 'not a url']) {
    assert.throws(() => validate({ ...ok, sourceUrl: bad }), /sourceUrl/);
  }
});
