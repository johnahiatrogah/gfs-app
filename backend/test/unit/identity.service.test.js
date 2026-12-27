// Unit tests for the identity service, with no database, bcrypt or JWT.
// This works because the service receives its dependencies instead of creating them (DIP).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { identityService } = require('../../src/modules/identity/service');
const { inMemoryUsers, fakeHasher, fakeTokens } = require('../fakes/inMemoryUsers');

const kofi = { id: 'usr_kofi', email: 'kofi@gfs.test', password_hash: 'hashed:Passw0rd!', name: 'Kofi', role: 'RANGER', post_id: 'post_atewa' };
const make = (users = [kofi]) => identityService({ users: inMemoryUsers(users), hasher: fakeHasher, tokens: fakeTokens });

test('login returns a token issued by the injected TokenIssuer', () => {
  const result = make().login('KOFI@gfs.test', 'Passw0rd!');
  assert.equal(result.accessToken, 'token-for:usr_kofi:RANGER');
  assert.equal(result.role, 'RANGER');
});

test('wrong password and unknown email give the same error (no account probing)', () => {
  const s = make();
  const a = assert.throws(() => s.login('kofi@gfs.test', 'wrong'), { code: 'UNAUTHENTICATED' });
  const b = assert.throws(() => s.login('nobody@gfs.test', 'Passw0rd!'), { code: 'UNAUTHENTICATED' });
  assert.equal(a, b);
});

test('a deactivated account cannot sign in', () => {
  assert.throws(() => make([{ ...kofi, active: 0 }]).login('kofi@gfs.test', 'Passw0rd!'), { status: 401 });
});

test('register creates a PUBLIC user and stores only the hash of the password', () => {
  const users = inMemoryUsers();
  const s = identityService({ users, hasher: fakeHasher, tokens: fakeTokens });
  const created = s.register({ email: 'yaa@gfs.test', password: 'longenough', name: 'Yaa' });
  assert.equal(created.role, 'PUBLIC');
  assert.equal(users.findById(created.id).password_hash, 'hashed:longenough');
});

test('rangers and supervisors need a known post', () => {
  assert.throws(() => make().createUser({ email: 'x@gfs.test', password: 'longenough', name: 'X', role: 'RANGER', postId: 'nowhere' }),
    { status: 400 });
});

test('duplicate email is a 409 EMAIL_TAKEN', () => {
  assert.throws(() => make().register({ email: 'kofi@gfs.test', password: 'longenough', name: 'K' }), { code: 'EMAIL_TAKEN' });
});

test('an account request is locked until an admin approves it', () => {
  const users = inMemoryUsers();
  const s = identityService({ users, hasher: fakeHasher, tokens: fakeTokens });
  const req = s.requestAccount({ email: 'new@gfs.test', password: 'longenough', name: 'New', role: 'SUPERVISOR', postId: 'post_atewa' });
  assert.equal(req.pending, true);
  assert.throws(() => s.login('new@gfs.test', 'longenough'), { code: 'ACCOUNT_PENDING', status: 403 });
  s.setActive(req.id, true);
  assert.equal(s.login('new@gfs.test', 'longenough').role, 'SUPERVISOR');
});

test('a pending account with the wrong password still gets the generic error', () => {
  const s = make([{ ...kofi, active: 0, pending: 1 }]);
  assert.throws(() => s.login('kofi@gfs.test', 'wrong'), { code: 'UNAUTHENTICATED' });
});

test('nobody can request an admin or public account through the staff sign-up', () => {
  for (const role of ['ADMIN', 'PUBLIC']) {
    assert.throws(() => make().requestAccount({ email: `${role}@gfs.test`, password: 'longenough', name: 'X', role, postId: 'post_atewa' }),
      { status: 400 });
  }
});

test('only pending requests can be rejected', () => {
  const users = inMemoryUsers([kofi]);
  const s = identityService({ users, hasher: fakeHasher, tokens: fakeTokens });
  assert.throws(() => s.rejectRequest('usr_kofi'), { code: 'NOT_PENDING' });
  const req = s.requestAccount({ email: 'r@gfs.test', password: 'longenough', name: 'R', role: 'RANGER' });

  s.rejectRequest(req.id);
  assert.equal(users.findById(req.id), undefined);
});

test('login with a role: the right role passes, another role is refused after the password check', () => {
  const s = make();
  assert.equal(s.login('kofi@gfs.test', 'Passw0rd!', 'RANGER').role, 'RANGER');
  assert.throws(() => s.login('kofi@gfs.test', 'Passw0rd!', 'ADMIN'), { status: 403, code: 'ROLE_MISMATCH' });
  assert.throws(() => s.login('kofi@gfs.test', 'wrong', 'ADMIN'), { status: 401 });
});

test('a ranger request has no post; choosing one at sign-up is refused', () => {
  const s = make();
  assert.throws(() => s.requestAccount({ email: 'r1@gfs.test', password: 'longenough', name: 'R', role: 'RANGER', postId: 'post_atewa' }),
    { status: 400 });
  const req = s.requestAccount({ email: 'r2@gfs.test', password: 'longenough', name: 'R', role: 'RANGER' });
  assert.equal(req.postId, null);
  assert.deepEqual(s.rangerRequests().items.map((r) => r.id), [req.id]);
});

test('a supervisor approves a ranger request into their own post (retry is safe)', () => {
  const users = inMemoryUsers([], ['post_atewa', 'post_bia']);
  const s = identityService({ users, hasher: fakeHasher, tokens: fakeTokens });
  const req = s.requestAccount({ email: 'r@gfs.test', password: 'longenough', name: 'R', role: 'RANGER' });
  const sup = { id: 'usr_sup', role: 'SUPERVISOR', postId: 'post_bia' };
  assert.deepEqual(s.approveRanger(sup, req.id), { id: req.id, active: true, pending: false, postId: 'post_bia' });
  assert.deepEqual(s.approveRanger(sup, req.id).postId, 'post_bia');
  assert.throws(() => s.approveRanger({ ...sup, postId: 'post_atewa' }, req.id), { code: 'NOT_PENDING' });
  assert.equal(s.rangerRequests().items.length, 0);
});

test('an admin must choose a post when approving a ranger who has none', () => {
  const users = inMemoryUsers([], ['post_atewa']);
  const s = identityService({ users, hasher: fakeHasher, tokens: fakeTokens });
  const req = s.requestAccount({ email: 'r@gfs.test', password: 'longenough', name: 'R', role: 'RANGER' });
  assert.throws(() => s.setActive(req.id, true), { status: 400 });
  assert.throws(() => s.setActive(req.id, true, 'nowhere'), { status: 400 });
  s.setActive(req.id, true, 'post_atewa');
  assert.equal(users.findById(req.id).post_id, 'post_atewa');
  assert.throws(() => s.setActive(req.id, true, 'post_atewa'), { status: 400 }); // already has a post
});
