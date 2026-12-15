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
