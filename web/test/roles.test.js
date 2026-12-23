import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROLE_CHOICES, homeFor, roleChoice, roleLabel, TITLE_FOR_ROLE } from '../js/app/roles.js';
import { roleChoicesTemplate } from '../js/views/loginView.js';

test('the sign-in page offers the four roles, in this order', () => {
  assert.deepEqual(ROLE_CHOICES.map((c) => c.label), ['Supervisor', 'Ranger', 'Local user', 'Admin']);
});

test('each role has its own page and title after sign-in', () => {
  assert.equal(homeFor('SUPERVISOR'), '/incidents');
  assert.equal(homeFor('RANGER'), '/ranger');
  assert.equal(homeFor('PUBLIC'), '/my-tips');
  assert.equal(homeFor('ADMIN'), '/admin/users');
  assert.equal(homeFor(undefined), '/');
  for (const c of ROLE_CHOICES) assert.ok(TITLE_FOR_ROLE[c.role]);
});

test('?as= preselects a known role only', () => {
  assert.equal(roleChoice('RANGER'), 'RANGER');
  assert.equal(roleChoice('<script>'), 'SUPERVISOR');
  assert.equal(roleLabel('PUBLIC'), 'Local user');
});

test('the role picker checks exactly the selected role', () => {
  const markup = roleChoicesTemplate('PUBLIC').value;
  assert.equal((markup.match(/checked/g) || []).length, 1);
  assert.match(markup, /value="PUBLIC" checked/);
});
