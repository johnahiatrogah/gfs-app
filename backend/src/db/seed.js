const bcrypt = require('bcryptjs');
const { now } = require('../shared/ids');

// Demo data for development and the lab demo. Password for every account: Passw0rd!
function seed(db) {
  const seeded = seedAccounts(db);
  seedNews(db);
  return seeded;
}

function seedAccounts(db) {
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
/**
 * Sample homepage news (ADR-0006). Every item is invented for the demo and labelled as a sample, so
 * nobody mistakes it for real reporting. Admins replace these with real articles and links.
 * Runs on its own so databases created before the news feature also get the samples.
 */
function seedNews(db) {
  if (db.prepare('SELECT COUNT(*) AS n FROM news').get().n > 0) return;
  const admin = db.prepare("SELECT id FROM users WHERE role = 'ADMIN' LIMIT 1").get()?.id;
  if (!admin) return; // with SEED=false and no admin yet, there is nobody to credit the samples to
  const day = 864e5;
  const items = [
    ['MINING', 'Sample: Community watch groups report fewer river pits after joint patrols',
      'A demo article showing how mining news appears on the GFS homepage.',
      'This is sample content for the GFS demo. Real articles about galamsey and mining areas will be posted here by administrators, with a link to the original source.'],
    ['LANDS', 'Sample: What to do if you see digging on forest reserve land',
      'A short guide: stay safe, note the place and time, and send a tip through the GFS app.',
      'Sample guidance for the demo. Do not approach equipment or workers. Note the nearest landmark or village, the time, and what you saw or heard. Send a tip in the GFS Android app; GPS is optional. Your contact details are optional and only supervisors can see who sent a tip.'],
    ['FORESTS', 'Sample: Dry season fire safety near forest edges',
      'Demo article: why fires spread fast in the dry season and how to report smoke early.',
      'This sample article shows the forest category. Early reports of smoke let rangers respond before a fire spreads. Use the Forest fire option in the GFS app.'],
    ['COMMUNITIES', 'Sample: How GFS protects people who send tips',
      'Rangers never see who sent a public tip. Only the supervisor at the ranger post can.',
      'Sample content explaining privacy in GFS. A member of the public can send a tip without giving a phone number. Rangers who investigate see "Member of the public", not a name. This follows the Data Protection Act, 2012 (Act 843) principle of collecting less.'],
  ];
  const insert = db.prepare(`INSERT INTO news (id, title, summary, body, category, source_name, source_url, published_at, created_by, updated_at)
    VALUES (?, ?, ?, ?, ?, 'GFS demo content', NULL, ?, ?, ?)`);
  items.forEach(([category, title, summary, body], i) => {
    const at = new Date(Date.now() - (items.length - i) * day).toISOString();
    insert.run(`nws_sample_${i + 1}`, title, summary, body, category, at, admin, at);
  });
}

module.exports = { seed, seedNews };
