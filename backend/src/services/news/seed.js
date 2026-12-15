// Sample homepage news for the news service's own database.
const SEED_ADMIN_ID = 'usr_admin';

/**
 * Sample homepage news (ADR-0006). Every item is invented for the demo and labelled as a sample, so
 * nobody mistakes it for real reporting. Admins replace these with real articles and links.
 */
function seed(db) {
  if (db.prepare('SELECT COUNT(*) AS n FROM news').get().n > 0) return false;
  const admin = SEED_ADMIN_ID; // the demo admin seeded by the identity service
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
  return true;
}

module.exports = { seed };
