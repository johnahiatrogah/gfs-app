// Data access for users, ranger posts and sectors. The only file with SQL for these tables.
function identityRepository(db) {
  const q = {
    findById: db.prepare('SELECT * FROM users WHERE id = ?'),
    findByEmail: db.prepare('SELECT * FROM users WHERE email = ?'),
    insert: db.prepare(`INSERT INTO users (id, email, password_hash, name, role, post_id, contact, active, pending, created_at)
      VALUES (@id, @email, @password_hash, @name, @role, @post_id, @contact, @active, @pending, @created_at)`),
    list: db.prepare(`SELECT u.id, u.email, u.name, u.role, u.post_id AS postId, p.name AS postName, u.active, u.pending,
        u.created_at AS createdAt
      FROM users u LEFT JOIN posts p ON p.id = u.post_id ORDER BY u.pending DESC, u.created_at`),
    // Approving or reactivating clears the pending flag; deactivating keeps the account for the history.
    setActive: db.prepare('UPDATE users SET active = ?, pending = 0 WHERE id = ?'),
    updateProfile: db.prepare('UPDATE users SET name = @name, contact = @contact WHERE id = @id'),
    setPassword: db.prepare('UPDATE users SET password_hash = ? WHERE id = ?'),
    remove: db.prepare('DELETE FROM users WHERE id = ? AND pending = 1'),
    posts: db.prepare('SELECT id, name FROM posts ORDER BY name'),
    postExists: db.prepare('SELECT 1 FROM posts WHERE id = ?'),
    sectors: db.prepare(`SELECT s.id, s.name, s.post_id AS postId, p.name AS postName
      FROM sectors s JOIN posts p ON p.id = s.post_id ORDER BY s.name`),
    activeRangersAtPost: db.prepare(`SELECT id, name FROM users
      WHERE role = 'RANGER' AND active = 1 AND post_id = ? ORDER BY name`),
    activeSupervisorCount: db.prepare(`SELECT COUNT(*) AS n FROM users
      WHERE role = 'SUPERVISOR' AND active = 1 AND post_id = ?`),
    setPost: db.prepare('UPDATE users SET post_id = ? WHERE id = ?'),
    rangerRequests: db.prepare(`SELECT id, name, email, created_at AS createdAt FROM users
      WHERE role = 'RANGER' AND pending = 1 AND post_id IS NULL ORDER BY created_at`),
  };
  return {
    findById: (id) => q.findById.get(id),
    findByEmail: (email) => q.findByEmail.get(email.toLowerCase()),
    insert: (u) => q.insert.run({ contact: null, active: 1, pending: 0, ...u }),
    list: () => q.list.all().map((u) => ({ ...u, active: !!u.active, pending: !!u.pending })),
    setActive: (id, active) => q.setActive.run(active ? 1 : 0, id),
    updateProfile: (id, { name, contact }) => q.updateProfile.run({ id, name, contact }),
    setPassword: (id, hash) => q.setPassword.run(hash, id),
    // Only a pending request can be deleted; real accounts are deactivated so case history keeps its names.
    removePending: (id) => q.remove.run(id).changes === 1,
    posts: () => q.posts.all(),
    postExists: (id) => !!q.postExists.get(id),
    sectors: () => q.sectors.all(),
    activeRangersAtPost: (postId) => q.activeRangersAtPost.all(postId),
    activeSupervisorCount: (postId) => q.activeSupervisorCount.get(postId).n,
    setPost: (id, postId) => q.setPost.run(postId, id),
    // Ranger sign-up requests that no supervisor or admin has placed at a post yet.
    rangerRequests: () => q.rangerRequests.all(),
  };


}

module.exports = { identityRepository };
