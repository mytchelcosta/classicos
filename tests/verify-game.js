// Engine rules, payload secrecy, i18n parity and local-server security. Run: npm test
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const http = require('http');
const { spawn } = require('child_process');

function sandbox() {
  const store = () => ({ _d: {}, getItem(k) { return this._d[k] ?? null; }, setItem(k, v) { this._d[k] = String(v); } });
  const sb = { localStorage: store(), sessionStorage: store(), location: { search: '' }, URLSearchParams, Math, JSON, Date, Object, Array, String, Number, Boolean, Set, Map };
  sb.window = sb;
  for (const f of ['i18n.js', 'game-engine.js']) {
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'public', 'js', f), 'utf8'), sb, { filename: f });
  }
  return sb;
}

async function main() {
  const sb = sandbox();

  // 1. i18n: identical keys in pt and en
  const { STRINGS, escapeHtml } = sb.I18N;
  assert.deepStrictEqual(Object.keys(STRINGS.pt).sort(), Object.keys(STRINGS.en).sort(), 'pt/en keys must match');
  assert.strictEqual(escapeHtml('<img src=x onerror=1>"\''), '&lt;img src=x onerror=1&gt;&quot;&#39;');
  console.log('✔ i18n parity and escaping');

  // 2. Lobby rules
  const e = new sb.GameEngine({ random: () => 0.42 });
  assert.strictEqual(e.state.seats.length, 2);
  assert.strictEqual(e.state.seats[1].isBot, true, 'seat 2 starts as a bot');
  assert.strictEqual(e.removeSeat('p2'), false, 'a needed bot seat stays');
  assert.strictEqual(e.removeSeat('p1'), true, 'removing a needed person makes it a bot');
  assert.strictEqual(e.state.seats.length, 2); assert(e.state.seats[0].isBot);
  e.setSeatType('p1', false);
  assert.strictEqual(e.addSeat(false), false, 'chess is 2 seats');
  assert.strictEqual(e.setGame('dominoes'), true);
  for (let i = 0; i < 10; i++) e.addSeat(i % 2 === 1);
  assert.strictEqual(e.state.seats.length, 4, 'dominoes: up to 4 seats');
  assert.strictEqual(e.setGame('nope'), false);
  assert.strictEqual(e.renameSeat('p1', '  <b>Ana</b>   Maria ' + 'x'.repeat(40)), true);
  assert(e.getSeat('p1').name.length <= sb.GAME_LIMITS.NAME_MAX, 'names are trimmed to NAME_MAX');
  const four = new sb.GameEngine();
  four.setGame('dominoes'); four.addSeat(true); four.addSeat(true);
  four.setGame('backgammon');
  assert.strictEqual(four.state.seats.length, 2, 'switching to a 2-player game trims seats');
  console.log('✔ lobby rules');

  // 3. Turn loop (chess): actor gating, legal moves only, no renames mid-game, draw offers, resign
  const c = new sb.GameEngine();
  c.setSeatType('p2', false);
  assert.strictEqual(c.startGame(), true);
  assert.strictEqual(c.activeSeat().id, 'p1', 'seat 1 plays white');
  assert.strictEqual(c.handleSeatAction('p2', { type: 'MOVE', move: { from: 52, to: 36 } }), false, 'out-of-turn move ignored');
  assert.strictEqual(c.handleSeatAction('p1', { type: 'MOVE', move: { from: 12, to: 36 } }), false, 'illegal move ignored');
  assert.strictEqual(c.handleSeatAction('p1', { type: 'MOVE', move: { from: 12, to: 28 } }), true, 'e2-e4');
  assert.strictEqual(c.activeSeat().id, 'p2', 'turn advances');
  assert.strictEqual(c.handleSeatAction('p2', { type: 'SET_NAME', name: 'Hacker' }), false, 'no renames mid-game');
  assert.strictEqual(c.handleSeatAction('p2', { type: 'ROLL' }), false, 'no dice in chess');
  assert.strictEqual(c.handleSeatAction('p1', { type: 'OFFER_DRAW' }), true);
  assert.strictEqual(c.handleSeatAction('p1', { type: 'ANSWER_DRAW', accept: true }), false, 'cannot accept your own offer');
  assert.strictEqual(c.handleSeatAction('p2', { type: 'ANSWER_DRAW', accept: false }), true);
  assert.strictEqual(c.state.drawOffer, null);
  assert.strictEqual(c.handleSeatAction('p2', { type: 'RESIGN' }), true);
  assert.strictEqual(c.state.phase, 'over'); assert.strictEqual(c.state.result.winner, 0);
  assert.strictEqual(c.rematch(), true);
  assert.strictEqual(c.state.seats[0].id, 'p2', 'rematch swaps colours');
  // Every game runs bot vs bot to a result.
  for (const kind of sb.GAME_LIMITS.GAMES) {
    const b = new sb.GameEngine();
    b.setGame(kind); b.setSeatType('p1', true);
    b.startGame();
    let n = 0;
    while (b.state.phase === 'playing' && n++ < 4000) if (!b.stepBot()) b.nextRound();
    assert.strictEqual(b.state.phase, 'over', `${kind} bot game finishes`);
  }
  console.log('✔ turn loop, actor gating, draw offers, resign, rematch, bot games finish');

  // Turn timer and pause: off by default except naval; a timeout plays a move; pause freezes everything.
  let now = 0;
  const tm = new sb.GameEngine({ now: () => now });
  tm.setSeatType('p2', false);
  assert.strictEqual(tm.turnSeconds, 0, 'chess has no timer by default');
  tm.updateSettings({ turnSeconds: 30 });
  tm.startGame();
  assert.strictEqual(tm.buildSeatPayload('p1').timer.leftMs, 30000);
  now += 29000; assert.strictEqual(tm.tick(), false, 'not yet');
  assert.strictEqual(tm.pause(), true);
  assert.strictEqual(tm.handleSeatAction('p1', { type: 'MOVE', move: { from: 12, to: 28 } }), false, 'no moves while paused');
  assert.strictEqual(tm.handleSeatAction('p1', { type: 'RESIGN' }), false, 'no resign while paused');
  now += 60000; assert.strictEqual(tm.tick(), false, 'clock frozen while paused');
  assert.strictEqual(tm.buildSeatPayload('p2').paused, true);
  tm.resume();
  now += 1500; assert.strictEqual(tm.tick(), true, 'timeout after resume');
  assert.strictEqual(tm.activeSeat().id, 'p2', 'the timed-out turn was played');
  assert.strictEqual(tm.state.moves, 1);
  const nv2 = new sb.GameEngine(); nv2.setGame('naval');
  assert.strictEqual(nv2.turnSeconds, 60, 'naval defaults to 60s');
  console.log('✔ turn timer, timeout auto-move, pause');

  // 4. Payload secrecy: each phone sees only its own domino hand
  const d = new sb.GameEngine();
  d.setGame('dominoes'); d.addSeat(false); d.addSeat(false); d.setSeatType('p2', false);
  d.startGame();
  for (let step = 0; step < 12; step++) {
    for (const s of d.state.seats) {
      const payload = d.buildSeatPayload(s.id);
      const p = JSON.stringify(payload);
      const mine = d.seatIndex(s.id);
      assert.strictEqual(JSON.stringify(payload.hand), JSON.stringify(d.state.game.hands[mine]), 'own hand sent');
      assert(!p.includes('"hands"'), 'never send the hands array');
      d.state.game.hands.forEach((h, i) => {
        if (i === mine) return;
        for (const t of h) assert(!p.includes(`[${t[0]},${t[1]}]`) && !p.includes(`"${t[0]}-${t[1]}"`), `${s.id} sees a tile of seat ${i}`);
      });
      assert(/"boneyard":\d+/.test(p), 'boneyard is a count');
    }
    const a = d.activeSeat();
    if (!a) break;
    d.act(a.id, sb.ClassicRules.Dominoes.bot(d.state.game));
  }
  // Naval: each phone gets only its own fleet; afloat ships never appear in public data.
  const nv = new sb.GameEngine();
  nv.setGame('naval'); nv.setSeatType('p2', false); nv.addSeat(false);
  nv.startGame();
  for (const s of nv.state.seats) { nv.handleSeatAction(s.id, { type: 'FLEET', op: 'random' }); nv.handleSeatAction(s.id, { type: 'FLEET', op: 'ready' }); }
  assert.strictEqual(nv.state.game.phase, 'battle');
  for (const s of nv.state.seats) {
    const p = nv.buildSeatPayload(s.id), i = nv.seatIndex(s.id);
    assert.strictEqual(JSON.stringify(p.fleet), JSON.stringify(nv.state.game.layouts[i]), 'own fleet sent');
    assert(!JSON.stringify(p).includes('"layouts"'), 'never send all layouts');
    assert(p.view.sunk.every((x) => x.length === 0), 'nothing sunk yet, so no ship cells in public');
  }
  // Campo minado: mine positions never leave the engine while playing.
  for (const mode of ['coop', 'race', 'turns']) {
    const mz = new sb.GameEngine();
    mz.setGame('minas'); mz.updateSettings({ mode, level: 'hard' }); mz.setSeatType('p2', false);
    assert.strictEqual(mz.startGame(), true);
    const p = mz.buildSeatPayload('p1');
    const txt = JSON.stringify(p);
    assert(!txt.includes('"mines"') && !txt.includes('"num"'), 'no mine map in the payload');
    assert(p.view.boards.every((b) => !/[m*]/.test(b.cells)), 'no mines shown while playing');
    assert(txt.length < 16000);
  }
  // Seat count drives the puzzle mode, and switching back to a 2-player game restores a rival.
  const solo = new sb.GameEngine(); solo.setGame('resta1'); solo.updateSettings({ mode: 'turns' });
  solo.removeSeat('p2');
  assert.strictEqual(solo.state.settings.mode, 'coop', 'one player -> solo');
  solo.updateSettings({ mode: 'turns' });
  assert.strictEqual(solo.state.settings.mode, 'coop', 'turns refused with one player');
  solo.addSeat(true);
  assert.strictEqual(solo.state.settings.mode, 'turns', 'previous mode comes back with a second player');
  solo.removeSeat(solo.state.seats[1].id);
  assert.strictEqual(solo.startGame(), true, 'solo play with one seat');
  solo.backToLobby();
  solo.setGame('chess');
  assert.strictEqual(solo.state.seats.length, 2, 'a 2-player game gets its second seat back');
  assert(solo.state.seats[1].isBot);
  for (const kind of ['chess', 'checkers', 'backgammon']) {
    const x = new sb.GameEngine(); x.setGame(kind); x.startGame();
    const p = x.buildSeatPayload('p1');
    assert.strictEqual(p.hand, null);
    assert(JSON.stringify(p).length < 16000, 'payload stays small');
  }
  console.log('✔ payload secrecy');

  // 5. Local server: security headers, same-origin /api, path traversal
  const port = 3199;
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT: String(port) }, stdio: 'ignore' });
  try {
    await new Promise((r) => setTimeout(r, 700));
    const req = (p, opts = {}) => new Promise((resolve, reject) => {
      const r = http.request({ host: '127.0.0.1', port, path: p, ...opts }, (res) => {
        let d = '';
        res.on('data', (c) => (d += c));
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: d }));
      });
      r.on('error', reject);
      r.end(opts.body || undefined);
    });
    const home = await req('/');
    assert.strictEqual(home.status, 200);
    assert(/script-src 'self'/.test(home.headers['content-security-policy'] || ''), 'CSP from public/_headers');
    assert.strictEqual(home.headers['x-content-type-options'], 'nosniff');
    const cross = await req('/api/send', { method: 'POST', headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json' }, body: '{}' });
    assert.strictEqual(cross.status, 403, 'cross-origin /api is refused');
    const badRoom = await req('/api/events?room=..&role=host');
    assert.strictEqual(badRoom.status, 400, 'bad room format refused');
    const trav = await req('/../server.js');
    assert.notStrictEqual(trav.status, 200, 'no path traversal');
    console.log('✔ local server headers and request checks');
  } finally {
    srv.kill();
  }
  console.log('\nALL CHECKS PASSED');
}

main().catch((err) => { console.error(err); process.exit(1); });
