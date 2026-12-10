const { chromium } = require('playwright');
// Plays every private-info game on the main screen alone (no phones): naval fleets behind the shield,
// dominoes hand behind the shield, minefield race on the main screen. Run: PORT=3192 node server.js, then node tools/shared-screen.js [outDir]
const D = require('path').resolve(process.argv[2] || 'shots'); require('fs').mkdirSync(D, { recursive: true });
(async () => { const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
const tv = await ctx.newPage(); const errs = []; tv.on('pageerror', e => errs.push(e.message));
await tv.goto('http://localhost:3192/?lang=pt'); await tv.waitForTimeout(1000);
const pick = async (g) => { await tv.click(`[data-game="${g}"]`); await tv.waitForTimeout(200); };
await pick('naval'); await tv.click('[data-type="p2:player"]'); await tv.click('#btn-start'); await tv.waitForTimeout(500);
await tv.screenshot({ path: D + '/sh1.png' });
// Locked shield: no private fleet in the DOM, nothing overflows at TV or phone width.
const lockedNaval = await tv.evaluate(() => document.body.innerHTML);
if (/data-ship-art|data-fe-ship|class="fleet-ed"/.test(lockedNaval)) errs.push('LEAK: fleet editor in the DOM while the shield is locked');
for (const w of [1440, 390]) {
  await tv.setViewportSize({ width: w, height: w > 600 ? 900 : 844 });
  if (await tv.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)) errs.push(`OVERFLOW: shield at ${w}px`);
}
await tv.setViewportSize({ width: 1440, height: 900 });
for (let k = 0; k < 2; k++) { await tv.click('[data-act="shield-open"]'); await tv.waitForTimeout(300);
  if (k === 0) await tv.screenshot({ path: D + '/sh2.png' });
  await tv.click('[data-fe="random"]'); await tv.waitForTimeout(300); await tv.click('[data-fe="ready"]'); await tv.waitForTimeout(300); }
errs.push('after setup: ' + await tv.locator('.turn-h').innerText() + ' shield=' + await tv.locator('.shield').count()); const live = await tv.locator('.sea.live [data-cell]').count(); errs.push('naval live cells: ' + live);
await tv.locator('.sea.live [data-cell]').nth(5).click(); await tv.waitForTimeout(300);
errs.push('naval turn after shot: ' + await tv.locator('.turn-h').innerText());
await tv.click('#btn-lobby'); await pick('dominoes'); await tv.click('#btn-start'); await tv.waitForTimeout(400);
const lockedDom = await tv.evaluate(() => document.body.innerHTML);
if (/data-tile=/.test(lockedDom)) errs.push('LEAK: domino tiles in the DOM while the shield is locked');
await tv.click('[data-act="shield-open"]'); await tv.waitForTimeout(300); await tv.screenshot({ path: D + '/sh3.png' });
for (const w of [1440, 390]) {
  await tv.setViewportSize({ width: w, height: w > 600 ? 900 : 844 });
  if (await tv.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)) errs.push(`OVERFLOW: open hand shield at ${w}px`);
}
await tv.setViewportSize({ width: 1440, height: 900 });
await tv.click('[data-act="shield-hide"]'); await tv.waitForTimeout(200);
if (/data-tile=/.test(await tv.evaluate(() => document.body.innerHTML))) errs.push('LEAK: tiles left in the DOM after hiding');
await tv.click('[data-act="shield-open"]'); await tv.waitForTimeout(200);
await tv.locator('.shield .tile-btn:not([disabled])').first().click(); await tv.waitForTimeout(400);
errs.push('dominoes line: ' + await tv.locator('.dline .dm').count());
await tv.click('#btn-lobby'); await pick('minas'); await tv.click('[data-mode="race"]'); await tv.click('#btn-start'); await tv.waitForTimeout(400);
for (const seat of ['p1', 'p2']) await tv.locator(`[data-seat="${seat}"] .mc.hid[data-cell]`).first().click();
await tv.waitForTimeout(300); await tv.screenshot({ path: D + '/sh4.png' });
errs.push('race boards live: ' + await tv.locator('.sea-box.turn').count());
console.log(errs.join('\n')); await b.close();
const bad = errs.filter((x) => !/^(after setup|naval live|naval turn|dominoes line|race boards)/.test(x));
if (bad.length || !errs.some((x) => /race boards live: 2/.test(x))) process.exit(1);
console.log('✔ Shared-screen play works without phones.'); })();
