// Data access for users, ranger posts and sectors. The only file with SQL for these tables.
function identityRepository(db) {
  const q = {
    findById: db.prepare('SELECT * FROM users WHERE id = ?'),
    findByEmail: db.prepare('SELECT * FROM users WHERE email = ?'),
    insert: db.prepare(`INSERT INTO users (id, email, password_hash, name, role, post_id, contact, active, created_at)
      VALUES (@id, @email, @password_hash, @name, @role, @post_id, @contact, 1, @created_at)`),
    list: db.prepare('SELECT id, email, name, role, post_id AS postId, active FROM users ORDER BY created_at'),
    setActive: db.prepare('UPDATE users SET active = ? WHERE id = ?'),
    postExists: db.prepare('SELECT 1 FROM posts WHERE id = ?'),
    sectors: db.prepare(`SELECT s.id, s.name, s.post_id AS postId, p.name AS postName
      FROM sectors s JOIN posts p ON p.id = s.post_id ORDER BY s.name`),
    activeRangersAtPost: db.prepare(`SELECT id, name FROM users
      WHERE role = 'RANGER' AND active = 1 AND post_id = ? ORDER BY name`),
  };
  return {
    findById: (id) => q.findById.get(id),
    findByEmail: (email) => q.findByEmail.get(email.toLowerCase()),
    insert: (u) => q.insert.run({ contact: null, ...u }),
    list: () => q.list.all(),
    setActive: (id, active) => q.setActive.run(active ? 1 : 0, id),
    postExists: (id) => !!q.postExists.get(id),
    sectors: () => q.sectors.all(),
    activeRangersAtPost: (postId) => q.activeRangersAtPost.all(postId),
  };
}

module.exports = { identityRepository };
