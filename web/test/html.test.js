import { test } from 'node:test';
import assert from 'node:assert/strict';
import { html, escapeHtml, mount } from '../js/ui/html.js';

test('inserted values are escaped', () => {
  const evil = '<img src=x onerror="alert(1)">';
  assert.equal(String(html`<td>${evil}</td>`), '<td>&lt;img src=x onerror=&quot;alert(1)&quot;&gt;</td>');
});

test('nested templates are inserted as markup, arrays are joined', () => {
  const items = ['a', '<b>'].map((x) => html`<li>${x}</li>`);
  assert.equal(String(html`<ul>${items}</ul>`), '<ul><li>a</li><li>&lt;b&gt;</li></ul>');
});

test('null, undefined and false render as nothing; 0 renders', () => {
  assert.equal(String(html`[${null}${undefined}${false}${0}]`), '[0]');
});

test('mount refuses plain strings', () => {
  assert.throws(() => mount({}, '<b>not escaped</b>'), TypeError);
});

test('escapeHtml handles quotes for attributes', () => {
  assert.equal(escapeHtml(`"'`), '&quot;&#39;');
});
