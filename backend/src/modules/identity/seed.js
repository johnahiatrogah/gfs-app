const bcrypt = require('bcryptjs');
const { now } = require('../../shared/ids');

// Demo accounts, ranger posts and sectors for development and the lab demo. Password: Passw0rd!
// The news module seeds its own sample articles (modules/news/seed.js).
function seed(db) {
  if (db.prepare('SELECT COUNT(*) AS n FROM users').get().n > 0) return false;
  const hash = bcrypt.hashSync('Passw0rd!', 10);
  const ts = now();
  const posts = [
    { id: 'post_atewa', name: 'Atewa Range Forest Post' },
    { id: 'post_bia', name: 'Bia Forest Post' },
  ];
  const users = [
    ['usr_admin', 'admin@gfs.test', 'System Admin', 'ADMIN', null],
    ['usr_sup_atewa', 'supervisor.atewa@gfs.test', 'Akosua Mensah', 'SUPERVISOR', 'post_atewa'],
    ['usr_rng_kofi', 'kofi@gfs.test', 'Kofi Boateng', 'RANGER', 'post_atewa'],
    ['usr_rng_ama', 'ama@gfs.test', 'Ama Owusu', 'RANGER', 'post_atewa'],
    ['usr_sup_bia', 'supervisor.bia@gfs.test', 'Yaw Darko', 'SUPERVISOR', 'post_bia'],
    ['usr_rng_esi', 'esi@gfs.test', 'Esi Asante', 'RANGER', 'post_bia'],
    ['usr_pub_yaa', 'yaa@gfs.test', 'Yaa (public)', 'PUBLIC', null],
  ];
  // Fictional sectors (M1 slide 8: synthetic data only).
  const sectors = [
    ['sec_atewa_n', 'Atewa North', 'post_atewa'], ['sec_atewa_s', 'Atewa South', 'post_atewa'],
    ['sec_bia_e', 'Bia East', 'post_bia'],
  ];
  db.transaction(() => {
    for (const p of posts) db.prepare('INSERT INTO posts (id, name) VALUES (@id, @name)').run(p);
    for (const [id, name, postId] of sectors) db.prepare('INSERT INTO sectors (id, name, post_id) VALUES (?, ?, ?)').run(id, name, postId);
    for (const [id, email, name, role, postId] of users) {
      db.prepare(`INSERT INTO users (id, email, password_hash, name, role, post_id, active, created_at)
        VALUES (?, ?, ?, ?, ?, ?, 1, ?)`).run(id, email, hash, name, role, postId, ts);
    }
  })();
  return true;
}
module.exports = { seed };
