/**
 * In-memory stand-in for the identity repository, for unit tests.
 * It has the same methods and behaviour as the SQLite repository, so the identity service cannot
 * tell the difference (Liskov Substitution). Tests run in milliseconds with no database.
 */
function inMemoryUsers(seedUsers = [], posts = ['post_atewa']) {
  const rows = new Map(seedUsers.map((u) => [u.id, { active: 1, pending: 0, contact: null, ...u }]));
  return {
    findById: (id) => rows.get(id),
    findByEmail: (email) => [...rows.values()].find((u) => u.email === email.toLowerCase()),
    insert: (u) => rows.set(u.id, { contact: null, active: 1, pending: 0, ...u }),
    list: () => [...rows.values()].map(({ id, email, name, role, post_id: postId, active, pending }) => (
      { id, email, name, role, postId, active: !!active, pending: !!pending })),
    setActive: (id, active) => Object.assign(rows.get(id), { active: active ? 1 : 0, pending: 0 }),
    updateProfile: (id, { name, contact }) => Object.assign(rows.get(id), { name, contact }),
    setPassword: (id, hash) => Object.assign(rows.get(id), { password_hash: hash }),
    removePending: (id) => (rows.get(id)?.pending ? rows.delete(id) : false),
    posts: () => posts.map((id) => ({ id, name: id })),
    postExists: (id) => posts.includes(id),
    sectors: () => [],
    activeRangersAtPost: (postId) => [...rows.values()]
      .filter((u) => u.role === 'RANGER' && u.active && u.post_id === postId)
      .map(({ id, name }) => ({ id, name })),
    activeSupervisorCount: (postId) => [...rows.values()]
      .filter((u) => u.role === 'SUPERVISOR' && u.active && u.post_id === postId).length,
    setPost: (id, postId) => Object.assign(rows.get(id), { post_id: postId }),
    rangerRequests: () => [...rows.values()]
      .filter((u) => u.role === 'RANGER' && u.pending && !u.post_id)
      .map(({ id, name, email, created_at: createdAt }) => ({ id, name, email, createdAt })),
  };


}

// Fake PasswordHasher: readable "hashes" so tests can see what was stored. Never use outside tests.
const fakeHasher = {
  hash: (plain) => `hashed:${plain}`,
  verify: (plain, hash) => hash === `hashed:${plain}`,
};

// Fake TokenIssuer: returns the claims as a string instead of signing them.
const fakeTokens = {
  ttlSeconds: 60,
  issue: (claims) => `token-for:${claims.sub}:${claims.role}`,
  verify: (token) => {
    const [, sub, role] = token.split(':');
    if (!sub) throw new Error('bad token');
    return { sub, role };
  },
};

module.exports = { inMemoryUsers, fakeHasher, fakeTokens };
