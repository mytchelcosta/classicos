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
// Optional PIN (rule 7): a wrong PIN renders no private data; 3 wrong tries wait 5 s.
await tv.click('#btn-lobby'); await pick('dominoes');
const tap = async (sel, digits) => { for (const d of digits) await tv.click(`${sel}="${d}"]`); };
for (const seat of ['p1', 'p2']) { await tv.click(`[data-pin="${seat}"]`); await tap('[data-pset', '1234'); await tv.click('[data-pin-save]'); await tv.waitForTimeout(100); }
if (await tv.locator('.pin-btn.on').count() !== 2) errs.push('PIN: lobby does not show both PINs set');
const noTiles = async (why) => { if (/data-tile=/.test(await tv.evaluate(() => document.body.innerHTML))) errs.push('LEAK: tiles in the DOM ' + why); };
// A new game must lock the shield again, even when its key matches the last game's opening.
await tv.click('#btn-start'); await tv.waitForTimeout(400); await noTiles('at the start of a new game');
await tv.click('[data-act="shield-open"]'); await tv.waitForTimeout(200);
await noTiles('at the PIN prompt');
for (let k = 0; k < 3; k++) { await tap('[data-punlock', '9999'); await tv.waitForTimeout(100); await noTiles('after a wrong PIN'); }
if (!(await tv.locator('[data-punlock="1"]').isDisabled())) errs.push('PIN: keypad not locked after 3 wrong tries');
await tv.screenshot({ path: D + '/sh-pin.png' });
await tv.waitForTimeout(5200); await tap('[data-punlock', '1234'); await tv.waitForTimeout(200);
if (!/data-tile=/.test(await tv.evaluate(() => document.body.innerHTML))) errs.push('PIN: right PIN did not open the hand');
await tv.click('#btn-lobby'); await pick('minas'); await tv.click('[data-mode="race"]'); await tv.click('#btn-start'); await tv.waitForTimeout(400);
// Both race boards take taps on the main screen (a tap may hit a mine, so compare the boards, not the turn).
let raceLive = 0;
for (const seat of ['p1', 'p2']) {
  const box = tv.locator(`[data-seat="${seat}"]`); const before = await box.innerHTML();
  await box.locator('.mc.hid[data-cell]').first().click(); await tv.waitForTimeout(200);
  if (await box.innerHTML() !== before) raceLive++;
}
await tv.screenshot({ path: D + '/sh4.png' });
errs.push('race boards live: ' + raceLive);
console.log(errs.join('\n')); await b.close();
const bad = errs.filter((x) => !/^(after setup|naval live|naval turn|dominoes line|race boards)/.test(x));
if (bad.length || !errs.some((x) => /race boards live: 2/.test(x))) process.exit(1);
console.log('✔ Shared-screen play works without phones.'); })();
