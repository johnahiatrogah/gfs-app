// Q1 evidence: open the supervisor list 20 times on a throttled 3G profile and time
// how long until 20 report summaries are on screen. Target: under 10 s in at least 19 of 20 opens.
// Each open uses a fresh browser context (empty cache) to measure the worst case.
//
// Needs: npm start, node scripts/demo-data.js, and Playwright (npm i -D playwright && npx playwright install chromium).
// Usage: node scripts/measure-q1.js [baseUrl]
const fs = require('fs');
const path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');

const BASE = process.argv[2] || 'http://localhost:3000';
// Chrome DevTools "Slow 3G" preset: ~400 kbit/s each way, 2 s round-trip latency.
const PROFILE = { name: 'DevTools Slow 3G', offline: false, latency: 2000,
  downloadThroughput: (400 * 1024) / 8, uploadThroughput: (400 * 1024) / 8 };
const RUNS = 20, TARGET_MS = 10000;

(async () => {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  const login = await (await fetch(`${BASE}/api/v1/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'supervisor.atewa@gfs.test', password: 'Passw0rd!' }) })).json();
  const runs = [];
  for (let i = 0; i < RUNS; i++) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    // Start already signed in, as a supervisor who opens the dashboard would be (see web/js/app/session.js).
    await context.addInitScript(([t, user]) => {
      sessionStorage.setItem('gfs.token', t);
      sessionStorage.setItem('gfs.user', JSON.stringify(user));
    }, [login.accessToken, { name: login.name, role: login.role, expiresAt: Date.now() + login.expiresIn * 1000 }]);
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', PROFILE);
    let bytes = 0;
    cdp.on('Network.loadingFinished', (e) => { bytes += e.encodedDataLength; });
    const t0 = Date.now();
    await page.goto(`${BASE}/#/incidents`);
    await page.waitForFunction(() => document.querySelectorAll('#incident-table tbody tr').length >= 20, null, { timeout: 60000 });
    const ms = Date.now() - t0;
    runs.push({ run: i + 1, ms, transferredBytes: bytes, pass: ms < TARGET_MS });
    console.log(`run ${i + 1}: ${ms} ms, ${bytes} bytes`);
    await context.close();
  }
  await browser.close();
  const passed = runs.filter((r) => r.pass).length;
  const sorted = runs.map((r) => r.ms).sort((a, b) => a - b);
  const result = { generatedAt: new Date().toISOString(), requirement: 'Q1: 20 summaries within 10 s in at least 19 of 20 opens',
    profile: PROFILE, cache: 'empty (new context per run)', passed, total: RUNS, met: passed >= 19,
    medianMs: sorted[Math.floor(RUNS / 2)], maxMs: sorted[RUNS - 1], runs };
  const dir = path.join(__dirname, '..', 'evidence');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'q1-read-performance.json'), JSON.stringify(result, null, 2));
  console.log(`${passed}/${RUNS} under ${TARGET_MS} ms. Median ${result.medianMs} ms, max ${result.maxMs} ms.`);
})().catch((e) => { console.error(e); process.exit(1); });
