// End-to-end check of seat keys over the local Wi-Fi server (needs Playwright; run manually):
//   PORT=3197 node server.js &   then   node tools/seat-e2e.js http://localhost:3197
// - a phone with its own QR link connects and gets its private state;
// - a phone that swaps `seat=` (keeping another seat's key) gets nothing and can't act;
// - a link without its #k= key says "scan again";
// - a raw eavesdropper on the relay stream sees only ciphertext.
const assert = require('assert');
const http = require('http');
const { chromium } = require('playwright');

const base = process.argv[2] || 'http://localhost:3197';

function sniff(url, ms) {
  return new Promise((resolve) => {
    let data = '';
    const req = http.get(url, (res) => {
      res.on('data', (c) => { data += c; });
    });
    req.on('error', () => resolve(data));
    setTimeout(() => { req.destroy(); resolve(data); }, ms);
  });
}

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext();
  const errors = [];
  const tv = await ctx.newPage();
  tv.on('pageerror', (e) => errors.push('tv ' + e.message));
  await tv.goto(base + '/?lang=en');
  await tv.waitForTimeout(1500);
  await tv.click('[data-type="p2:player"]'); // seat 2 starts as a bot
  await tv.waitForTimeout(300);

  const urls = await tv.$$eval('.small-link', (as) => as.map((a) => a.href));
  assert(urls.length >= 2, 'need two human seats in the lobby');
  for (const u of urls) assert(/#k=[A-Za-z0-9_-]{43}$/.test(u), 'every seat link carries a 32-byte key in the fragment: ' + u);
  const local = (u) => u.replace(/^http:\/\/[^/]+/, base);
  const [u1, u2] = urls.map(local);
  const room = new URL(u1).searchParams.get('room');
  const key2 = new URL(u2).hash.slice(3);

  // Eavesdropper subscribes to seat p1's stream on the relay, with no key
  const sniffed = sniff(`${base}/api/events?room=CLS-${room}&role=seat&seat=p1`, 6000);

  // 1. Legit phone for p1
  const p1 = await ctx.newPage();
  p1.on('pageerror', (e) => errors.push('p1 ' + e.message));
  await p1.goto(u1);
  await p1.waitForTimeout(3500);
  assert.strictEqual(new URL(p1.url()).hash, '', 'key is stripped from the address bar');
  const p1Name = (await p1.textContent('#p-name')).trim();
  assert(p1Name && !/conectando|connecting/i.test(await p1.textContent('#p-root')), 'p1 receives its state');
  assert((await tv.$$('.seat.connected')).length >= 1, 'TV shows p1 connected');

  // 2. Seat swap: p1's link edited to seat=p2 (it still carries p1's key)
  const swapped = u1.replace('seat=p1', 'seat=p2');
  const evil = await ctx.newPage();
  await evil.goto(swapped);
  await evil.waitForTimeout(3500);
  const evilText = await evil.textContent('#p-root');
  assert(/conectando|connecting|aguarde|wait/i.test(evilText), 'swapped seat never receives p2 state, still on the connecting screen');
  assert.strictEqual((await tv.$$('.seat.connected')).length, 1, 'TV does not show the swapped seat p2 as connected');

  // 3. Link with no key at all
  const nokey = await ctx.newPage();
  await nokey.goto(u2.split('#')[0]);
  await nokey.waitForTimeout(800);
  assert(/scan your qr|escaneie seu qr/i.test(await nokey.textContent('#p-root')), 'missing key shows "scan again"');

  // 4. Legit phone for p2 still works (its key was never sent anywhere)
  const p2 = await ctx.newPage();
  await p2.goto(u2);
  await p2.waitForTimeout(3500);
  assert(!/conectando|connecting/i.test(await p2.textContent('#p-root')), 'p2 with its own key connects');
  assert(key2.length === 43);

  // 5. Eavesdropper saw traffic, but only ciphertext
  const raw = await sniffed;
  assert(raw.includes('"sv":1'), 'eavesdropper saw sealed messages');
  assert(!/"secret"|"phase"|"players"|"isMyTurn"/.test(raw), 'no readable game state on the wire');

  assert.deepStrictEqual(errors, [], 'no page errors');
  console.log('✔ Seat keys end to end: legit phones connect, seat swap gets nothing, keyless link says scan again, wire is ciphertext only.');
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
