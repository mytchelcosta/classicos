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
  assert.strictEqual(e.removeSeat('p1'), false, 'cannot go below 2 seats');
  for (let i = 0; i < 10; i++) e.addSeat(i % 2 === 1);
  assert.strictEqual(e.state.seats.length, sb.GAME_LIMITS.MAX_SEATS, 'seat cap');
  assert.strictEqual(e.renameSeat('p1', '  <b>Ana</b>   Maria ' + 'x'.repeat(40)).toString(), 'true');
  assert(e.getSeat('p1').name.length <= sb.GAME_LIMITS.NAME_MAX, 'names are trimmed to NAME_MAX');
  console.log('✔ lobby rules');

  // 3. Turn loop
  assert.strictEqual(e.startGame(), true);
  const first = e.activeSeat();
  assert(first, 'someone starts');
  const other = e.state.seats.find((s) => s.id !== first.id);
  assert.strictEqual(e.handleSeatAction(other.id, { type: 'END_TURN' }), false, 'out-of-turn END_TURN ignored');
  assert.strictEqual(e.activeSeat().id, first.id);
  assert.strictEqual(e.endTurn(first.id), true);
  assert.notStrictEqual(e.activeSeat().id, first.id, 'turn advances');
  assert.strictEqual(e.handleSeatAction(other.id, { type: 'SET_NAME', name: 'Hacker' }), false, 'no renames mid-game');
  console.log('✔ turn loop and actor gating');

  // 4. Payload secrecy: each phone sees only its own secret
  const secrets = Object.values(e.state.secrets);
  assert.strictEqual(new Set(secrets).size, secrets.length, 'secrets are distinct');
  for (const s of e.state.seats) {
    const p = JSON.stringify(e.buildSeatPayload(s.id));
    for (const o of e.state.seats) {
      if (o.id === s.id) continue;
      assert(!p.includes(`"${e.state.secrets[o.id]}"`), `${s.id}'s payload leaks ${o.id}'s secret`);
    }
    assert(!p.includes('"secrets"'), 'never send the secrets map');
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
