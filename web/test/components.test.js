import { test } from 'node:test';
import assert from 'node:assert/strict';
import { message } from '../js/ui/components.js';
import { mount } from '../js/ui/html.js';

test('an empty message can be mounted (clears the status line after a list loads)', () => {
  const el = { innerHTML: 'Loading reports…' };
  mount(el, message(''));
  assert.equal(el.innerHTML, '');
});

test('error messages are announced to screen readers', () => {
  assert.match(String(message('Failed', 'error')), /role="alert"/);
});
