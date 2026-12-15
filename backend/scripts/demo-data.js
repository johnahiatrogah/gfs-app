// Loads synthetic demo cases through the real API (M1 slide 8: fictional data only).
// Usage: npm start (in another terminal), then: node scripts/demo-data.js [baseUrl]
const crypto = require('crypto');
const BASE = (process.argv[2] || 'http://localhost:3000') + '/api/v1';

async function call(path, { token, method = 'GET', body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (method !== 'GET') headers['Idempotency-Key'] = crypto.randomUUID();
  const res = await fetch(BASE + path, { method, headers, body: body && JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${data.message}`);
  return data;
}
const login = async (email) => (await call('/auth/login', { method: 'POST', body: { email, password: 'Passw0rd!' } })).accessToken;
const daysAgo = (d, h = 9) => new Date(Date.now() - d * 864e5 - h * 36e5).toISOString();

(async () => {
  const [kofi, ama, yaa, sup] = await Promise.all(['kofi@gfs.test', 'ama@gfs.test', 'yaa@gfs.test', 'supervisor.atewa@gfs.test'].map(login));
  const make = (token, body) => call('/incidents', { token, method: 'POST', body });
  const cases = [
    [kofi, { threatType: 'MINING', description: '[SYNTHETIC] Fresh excavation pits and a water pump beside the forest track', latitude: 6.2051, longitude: -0.5713, locationAccuracyM: 12, observedAt: daysAgo(1) }],
    [yaa, { threatType: 'MINING', description: '[SYNTHETIC] Heard machines digging near the stream at night', latitude: 6.2063, longitude: -0.5720, locationAccuracyM: 40, sectorId: 'sec_atewa_n', observedAt: daysAgo(1, 2) }],
    [yaa, { threatType: 'FIRE', description: '[SYNTHETIC] Thick smoke rising from the hills behind the village', sectorId: 'sec_atewa_s', landmark: 'Behind Apapam junction', observedAt: daysAgo(0, 3) }],
    [kofi, { threatType: 'LOGGING', description: '[SYNTHETIC] Freshly cut mahogany stumps and chainsaw tracks', latitude: 6.1802, longitude: -0.5904, locationAccuracyM: 8, observedAt: daysAgo(2) }],
    [ama, { threatType: 'LOGGING', description: '[SYNTHETIC] Timber stacked by the road, no permit markings', latitude: 6.1755, longitude: -0.6010, locationSource: 'MANUAL', observedAt: daysAgo(3) }],
    [kofi, { threatType: 'FIRE', description: '[SYNTHETIC] Burnt undergrowth over about one hectare, fire now out', latitude: 6.2200, longitude: -0.5500, locationAccuracyM: 250, observedAt: daysAgo(4) }],
  ];
  const ids = [];
  for (const [token, body] of cases) ids.push((await make(token, body)).incidentId);
  // Move one case through the whole workflow so the history view has something to show.
  const a = await call(`/incidents/${ids[3]}/assignments`, { token: sup, method: 'POST', body: { rangerId: 'usr_rng_ama', expectedVersion: 1 } });
  await call(`/assignments/${a.assignmentId}`, { token: ama, method: 'PATCH', body: { status: 'IN_PROGRESS', expectedVersion: 2 } });
  await call(`/assignments/${a.assignmentId}`, { token: ama, method: 'PATCH', body: { status: 'FINDINGS_SUBMITTED', expectedVersion: 3,
    findings: '[SYNTHETIC] 14 stumps counted, chainsaw tracks lead to the road', confirmedLatitude: 6.1806, confirmedLongitude: -0.5899 } });
  // Fill the list to 20+ summaries for the Q1 measurement.
  for (let i = 0; i < 16; i++) {
    await make(kofi, { threatType: ['MINING', 'LOGGING', 'FIRE'][i % 3], description: `[SYNTHETIC] Patrol observation ${i + 1}: signs of activity along the boundary`,
      latitude: 6.15 + i * 0.01, longitude: -0.62 + i * 0.005, locationAccuracyM: 20, observedAt: daysAgo(5 + i) });
  }
  console.log(`Created ${ids.length + 16} synthetic cases.`);
})().catch((e) => { console.error(e.message); process.exit(1); });
