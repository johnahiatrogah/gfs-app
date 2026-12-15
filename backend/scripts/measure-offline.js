// Offline evidence for the web dashboard (ADR-0007). Opens the dashboard online once (so the service
// worker saves the app and what was viewed), switches the network off, and checks what still works.
//
// Needs: NODE_ENV=production npm start, npm run demo-data, and Playwright (see measure-q1.js).
// Usage: node scripts/measure-offline.js [baseUrl]
const fs = require('fs');
const path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');

const BASE = process.argv[2] || 'http://localhost:3000';
const RUNS = 20;

(async () => {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const result = { generatedAt: new Date().toISOString(), checks: {} };

  // Online: first visit installs the service worker; the reload lets it take control.
  await page.goto(`${BASE}/`);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForSelector('.news-card');
  await page.goto(`${BASE}/#/login`);
  await page.fill('input[name=email]', 'supervisor.atewa@gfs.test');
  await page.fill('input[name=password]', 'Passw0rd!');
  await page.click('button[type=submit]');
  await page.waitForSelector('#incident-table tbody tr');
  const caseId = await page.$eval('#incident-table tbody tr', (r) => r.dataset.id);
  await page.goto(`${BASE}/#/incidents/${caseId}`);
  await page.waitForSelector('.case-header');

  await ctx.setOffline(true);
  await page.goto(`${BASE}/`);
  await page.waitForSelector('.news-card', { timeout: 10000 });
  result.checks.homepageOffline = { newsCards: await page.locator('.news-card').count(), banner: await page.textContent('#offline-banner') };

  await page.goto(`${BASE}/#/incidents`);
  await page.waitForSelector('#incident-table tbody tr', { timeout: 10000 });
  result.checks.reportListOffline = { rows: await page.locator('#incident-table tbody tr').count() };

  const times = [];
  for (let i = 0; i < RUNS; i++) {
    await page.goto(`${BASE}/#/incidents`);
    await page.waitForSelector('#incident-table tbody tr');
    const t0 = Date.now();
    await page.goto(`${BASE}/#/incidents/${caseId}`);
    await page.waitForSelector('.case-header');
    times.push(Date.now() - t0);
  }
  times.sort((a, b) => a - b);
  result.checks.savedCaseDetailOffline = { runs: RUNS, medianMs: times[Math.floor(RUNS / 2)], maxMs: times[RUNS - 1], under2s: times.filter((t) => t < 2000).length };

  await page.click('#logout');
  await page.waitForSelector('#login-form');
  await page.waitForTimeout(500);
  result.checks.afterSignOut = await page.evaluate(async () => {
    const out = {};
    for (const name of await caches.keys()) out[name] = (await (await caches.open(name)).keys()).length;
    return out;
  });
  await browser.close();

  const dir = path.join(__dirname, '..', 'evidence');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'web-offline.json'), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result.checks, null, 2));
})().catch((e) => { console.error(e); process.exit(1); });
