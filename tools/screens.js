// Screenshot walkthrough with REAL phones over the local Wi-Fi server (needs Playwright).
//   node tools/screens.js [outDir]
// Starts server.js, opens the main screen, joins two phones by their QR links, starts each of the four
// games, plays a move from a phone, and saves TV + phone shots at desktop and narrow widths, light and dark. Fails on page errors or CSP violations.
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
      await ctx.addInitScript((t) => { try { localStorage.setItem('classicos_theme', t); localStorage.setItem('classicos_game', 'chess'); } catch (_) {} }, theme);
      const tv = await ctx.newPage();
      watch(tv, 'tv');
      await tv.setViewportSize({ width: 1440, height: 900 });
      await tv.goto(`${base}/?lang=${theme === 'dark' ? 'en' : 'pt'}`);
      await tv.waitForTimeout(1500);
      await tv.click('[data-type="p2:player"]');
      const links = await tv.$$eval('.small-link', (as) => as.map((a) => a.href.replace(/^http:\/\/[^/]+/, '')));
      const phones = [];
      for (const l of links.slice(0, 2)) {
        const ph = await ctx.newPage();
        watch(ph, 'phone');
        await ph.setViewportSize({ width: 360, height: 780 });
        await ph.goto(base + l);
        phones.push(ph);
      }
      await tv.waitForTimeout(2500);
      await tv.screenshot({ path: `${OUT}/tv-lobby-${theme}.png` });
      for (const w of [360, 768]) {
        await tv.setViewportSize({ width: w, height: 800 });
        await tv.screenshot({ path: `${OUT}/tv-lobby-${w}-${theme}.png`, fullPage: true });
        if (await tv.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)) problems.push(`${theme}: lobby scrolls sideways at ${w}px`);
      }
      await tv.setViewportSize({ width: 1440, height: 900 });
      for (const game of ['chess', 'checkers', 'trilha', 'dominoes', 'backgammon', 'naval', 'minas', 'resta1']) {
        await tv.click(`[data-game="${game}"]`);
        await tv.click('#btn-start');
        await tv.waitForTimeout(1200);
        // One real move from the phone that is to act (tap a highlighted piece, then a target).
        for (const ph of phones) {
          if (game === 'backgammon') {
            const src = await ph.$('.bg-board .man.can');
            if (!src) continue;
            const pt = await ph.evaluate(() => { const g = document.querySelector('.bg-board .man.can'); const c = g.querySelector('circle'); const r = c.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
            await ph.mouse.click(pt.x, pt.y);
            await ph.waitForTimeout(300);
          } else if (game === 'minas') {
            const c = ph.locator('.mc.hid[data-cell]').first();
            if (await c.count()) await c.click();
          } else if (game === 'resta1') {
            const p = ph.locator('.r1.can').first();
            if (!(await p.count())) continue;
            await p.click();
            await ph.waitForTimeout(200);
            await ph.screenshot({ path: `${OUT}/phone-${game}-select-${theme}.png`, fullPage: true });
            const t = ph.locator('.r1.tgt').first();
            if (await t.count()) await t.click();
          } else if (game === 'naval') {
            await ph.click('[data-act="frandom"]');
            await ph.waitForTimeout(500);
            await ph.screenshot({ path: `${OUT}/phone-${game}-setup-${theme}.png`, fullPage: true });
            await ph.click('[data-act="fready"]');
            await ph.waitForTimeout(500);
          } else if (game === 'trilha') {
            const hit = ph.locator('.tr-board .hit').first();
            if (!(await hit.count())) continue;
            await ph.screenshot({ path: `${OUT}/phone-${game}-place-${theme}.png`, fullPage: true });
            await hit.click();
          } else if (game === 'dominoes') {
            const tile = ph.locator('.tile-btn:not([disabled])').first();
            if (!(await tile.count())) continue;
            await ph.screenshot({ path: `${OUT}/phone-${game}-hand-${theme}.png`, fullPage: true });
            await tile.click();
          } else {
            const src = ph.locator('.sq.hint').first();
            if (!(await src.count())) continue;
            await src.click();
            await ph.waitForTimeout(200);
            await ph.screenshot({ path: `${OUT}/phone-${game}-select-${theme}.png`, fullPage: true });
            const tgt = ph.locator('.sq.tgt').first();
            if (await tgt.count()) await tgt.click();
          }
        }
        await tv.waitForTimeout(1200);
        await tv.screenshot({ path: `${OUT}/tv-${game}-${theme}.png` });
        for (let i = 0; i < phones.length; i++) await phones[i].screenshot({ path: `${OUT}/phone-${i + 1}-${game}-${theme}.png`, fullPage: true });
        for (const w of [360, 430]) {
          await tv.setViewportSize({ width: w, height: 800 });
          if (await tv.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)) problems.push(`${theme}: ${game} scrolls sideways at ${w}px`);
        }
        await tv.setViewportSize({ width: 360, height: 800 });
        await tv.screenshot({ path: `${OUT}/tv-${game}-360-${theme}.png`, fullPage: true });
        await tv.setViewportSize({ width: 1440, height: 900 });
        for (const ph of phones) if (await ph.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)) problems.push(`${theme}: phone ${game} scrolls sideways`);
        await tv.click('#btn-lobby');
        await tv.waitForTimeout(400);
      }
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
