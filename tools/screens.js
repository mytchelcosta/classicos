// Screenshot walkthrough with REAL phones over the local Wi-Fi server (needs Playwright).
//   node tools/screens.js [outDir]
// Starts server.js, opens the main screen, joins two phones by their QR links, plays a turn,
// and saves TV + phone shots at desktop and 360px, light and dark. Fails on page errors or CSP violations.
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const { chromium } = require('playwright');

const OUT = path.resolve(process.argv[2] || 'shots');
const PORT = 3198;
const base = `http://localhost:${PORT}`;

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 700));
  const b = await chromium.launch();
  const problems = [];
  const watch = (p, tag) => {
    p.on('pageerror', (e) => problems.push(`${tag}: ${e.message}`));
    p.on('console', (m) => { if (/Content Security Policy|Refused to/i.test(m.text())) problems.push(`${tag} CSP: ${m.text()}`); });
  };
  try {
    for (const theme of ['dark', 'light']) {
      const ctx = await b.newContext();
      await ctx.addInitScript((t) => { try { localStorage.setItem('classicos_theme', t); } catch (_) {} }, theme);
      const tv = await ctx.newPage();
      watch(tv, 'tv');
      await tv.setViewportSize({ width: 1440, height: 900 });
      await tv.goto(`${base}/?lang=en`);
      await tv.waitForTimeout(1500);
      const links = await tv.$$eval('.small-link', (as) => as.map((a) => a.href.replace(/^http:\/\/[^/]+/, '')));
      const phones = [];
      for (const l of links.slice(0, 2)) {
        const ph = await ctx.newPage();
        watch(ph, 'phone');
        await ph.setViewportSize({ width: 390, height: 780 });
        await ph.goto(base + l);
        phones.push(ph);
      }
      await tv.waitForTimeout(2500);
      await tv.screenshot({ path: `${OUT}/tv-lobby-${theme}.png` });
      await tv.setViewportSize({ width: 360, height: 780 });
      await tv.screenshot({ path: `${OUT}/tv-lobby-360-${theme}.png`, fullPage: true });
      await tv.setViewportSize({ width: 1440, height: 900 });
      await tv.click('#btn-start');
      await tv.waitForTimeout(1500);
      await tv.screenshot({ path: `${OUT}/tv-game-${theme}.png` });
      for (let i = 0; i < phones.length; i++) await phones[i].screenshot({ path: `${OUT}/phone-${i + 1}-${theme}.png`, fullPage: true });
      const sideways = await tv.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      if (sideways) problems.push(`${theme}: horizontal scroll on the main screen`);
      await ctx.close();
    }
  } finally {
    await b.close();
    srv.kill();
  }
  if (problems.length) {
    console.error(problems.join('\n'));
    process.exit(1);
  }
  console.log(`Screens saved to ${OUT} (0 page errors, 0 CSP violations).`);
})();
