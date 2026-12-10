// Hostile phone messages from any seat (incl. fake ids) must never throw, turn-gated actions must be
// ignored out of turn, and the state must stay valid (STANDARD.md §5). Covers every phone action in
// all four games. Run: npm run test:fuzz [games per kind]
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const sb = { Math, JSON, Date, Object, Array, String, Number, Boolean, Set, Map, location: { search: '' }, URLSearchParams };
sb.window = sb;
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'game-engine.js'), 'utf8'), sb);

let seed = Number(process.env.SEED || 20261209);
const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const int = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));
const TURN_GATED = ['MOVE', 'ROLL', 'DRAW_TILE', 'PASS'];
const TYPES = TURN_GATED.concat(['FLEET', 'FLEET', 'HELLO', 'SET_NAME', 'NEXT_ROUND', 'RESIGN', 'OFFER_DRAW', 'ANSWER_DRAW', 'END_TURN', 'BOGUS', '', '__proto__', 'constructor', 'toString']);
const JUNK = [null, undefined, 0, -1, 1e9, NaN, '', 'x'.repeat(500), '<script>', {}, [], { length: 3 }, true, '__proto__', 'bar', 'off', 'L', '6-6', [0, 1], 3.5];

function junkMove() {
  switch (int(0, 7)) {
    case 0: return pick(JUNK);
    case 1: return { from: int(-5, 70), to: int(-5, 70), promo: pick(['q', 'k', 'x', null, undefined, 7]) };
    case 2: return { path: Array.from({ length: int(0, 15) }, () => (rnd() < 0.9 ? int(-2, 66) : pick(JUNK))) };
    case 3: return { tile: pick([`${int(0, 7)}-${int(0, 7)}`, '6-6', '__proto__', 'a-b', JUNK[7]]), side: pick(['L', 'R', 'X', null]) };
    case 4: return { from: pick(['bar', int(-1, 25), 'off', null]), die: pick([int(0, 7), 2.5, '3']) };
    case 7: return { type: pick(['place', 'move', 'remove', 'x']), from: int(-2, 26), to: int(-2, 26), at: pick([int(-2, 26), '3', null]) };
    case 5: return { __proto__: { polluted: true }, from: 12, to: 28 };
    default: return { constructor: { prototype: { polluted: true } } };
  }
}
function legalAsMessage(e, seatId) {
  if (e.kind === 'minas' || e.kind === 'resta1') {
    const v = e.publicView(), i = e.seatIndex(seatId);
    const b = v.boards[v.mode === 'race' ? i : 0];
    if (e.kind === 'minas') {
      const hid = [...b.cells].map((c, k) => (c === '#' ? k : -1)).filter((k) => k >= 0);
      return hid.length ? { type: 'MOVE', move: { type: rnd() < 0.15 ? 'flag' : 'reveal', cell: pick(hid) } } : null;
    }
    const ms = sb.ClassicRules.Resta1.moves({ pegs: b.pegs });
    return ms.length ? { type: 'MOVE', move: pick(ms) } : null;
  }
  const ms = e.legalMoves();
  if (!ms.length) return null;
  const m = pick(ms);
  switch (e.kind) {
    case 'chess': return { type: 'MOVE', move: { from: m.from, to: m.to, promo: m.promo } };
    case 'checkers': return { type: 'MOVE', move: { path: m.path } };
    case 'trilha': return { type: 'MOVE', move: m };
    case 'naval': return { type: 'MOVE', move: { target: m.target, cell: m.cell } };
    case 'dominoes': return m.type === 'play' ? { type: 'MOVE', move: { tile: m.tile, side: m.side } } : { type: m.type === 'draw' ? 'DRAW_TILE' : 'PASS' };
    case 'backgammon': return m.type === 'roll' ? { type: 'ROLL' } : { type: 'MOVE', move: { from: m.from, die: m.die } };
    default: return null;
  }
}
function valid(e) {
  const g = e.state.game;
  if (!g) return;
  switch (e.kind) {
    case 'chess':
      assert.strictEqual(g.board.length, 64);
      assert.strictEqual(g.board.filter((p) => p === 'K').length, 1); assert.strictEqual(g.board.filter((p) => p === 'k').length, 1);
      break;
    case 'checkers':
      assert.strictEqual(g.board.length, 64);
      assert(g.board.filter((p) => p && p.toLowerCase() === 'w').length <= 12 && g.board.filter((p) => p && p.toLowerCase() === 'b').length <= 12);
      g.board.forEach((p, s) => { if (p) assert(sb.ClassicRules.Checkers.dark(s), 'pieces on dark squares'); });
      break;
    case 'trilha':
      assert.strictEqual(g.board.length, 24);
      for (const c of ['w', 'b']) assert(g.board.filter((x) => x === c).length + g.hand[c] <= 9, 'at most 9 pieces');
      break;
    case 'minas':
      for (const b of g.boards) assert.strictEqual(b.mines.reduce((s, m) => s + m, 0), b.count, 'mine count fixed');
      break;
    case 'resta1':
      for (const b of g.boards) assert(b.pegs.every((p, i) => !p || sb.ClassicRules.Resta1.ON(i)), 'pegs on holes');
      break;
    case 'naval': {
      const N = sb.ClassicRules.Naval;
      assert(g.shots.every((x) => x.length === g.size * g.size));
      assert(g.alive.some(Boolean), 'someone afloat');
      g.layouts.forEach((L) => L.forEach((s, i) => { if (s) { assert.strictEqual(s.cells.length, g.fleet[i]); assert(N.fits(g.size, L, s.cells, i), 'ships never touch'); } }));
      break;
    }
    case 'dominoes': {
      const tiles = g.hands.flat().concat(g.boneyard, g.line).map(([a, b]) => Math.min(a, b) * 10 + Math.max(a, b));
      assert.strictEqual(new Set(tiles).size, 28, '28 distinct tiles');
      break;
    }
    case 'backgammon':
      for (const c of ['w', 'b']) {
        const on = g.pts.reduce((s, v) => s + (c === 'w' ? Math.max(v, 0) : Math.max(-v, 0)), 0);
        assert.strictEqual(on + g.bar[c] + g.off[c], 15, 'fifteen checkers');
      }
      break;
    default:
  }
}

const PER = Number(process.argv[2] || 30);
let sent = 0, gated = 0, finished = 0, clock = 0;
for (const kind of sb.GAME_LIMITS.GAMES) {
  for (let n = 0; n < PER; n++) {
    const e = new sb.GameEngine({ random: rnd, now: () => clock });
    if (rnd() < 0.5) e.updateSettings({ turnSeconds: pick([30, 60]) });
    e.setGame(kind);
    if (kind === 'dominoes' || kind === 'naval') while (e.state.seats.length < 2 + (n % 3)) e.addSeat(rnd() < 0.3);
    if (kind === 'naval') e.updateSettings({ navalSize: pick([8, 10, 15]) });
    if (kind === 'minas' || kind === 'resta1') { while (e.state.seats.length < 1 + (n % 4)) e.addSeat(rnd() < 0.3); e.updateSettings({ mode: ['coop', 'race', 'turns'][n % 3], level: pick(['easy', 'medium', 'hard']) }); }
    e.state.seats.forEach((s) => e.setSeatType(s.id, rnd() < 0.25));
    e.startGame();
    for (let step = 0; step < 300 && e.state.phase !== 'lobby'; step++) {
      const active = e.activeSeat();
      const seatId = rnd() < 0.15 ? pick(['p99', '', null, '__proto__', 'constructor']) : pick(e.state.seats).id;
      let msg;
      const r = rnd();
      if (r < 0.08) msg = pick(JUNK);
      else if (r < 0.45 && (e.kind === 'minas' || e.kind === 'resta1')) { const h = pick(e.state.seats); msg = legalAsMessage(e, h.id); if (msg && rnd() < 0.5) { sent++; e.handleSeatAction(h.id, msg); msg = null; } }
      else if (r < 0.45 && active && !active.isBot) { msg = legalAsMessage(e, active.id); if (rnd() < 0.5) { sent++; e.handleSeatAction(active.id, msg); msg = null; } }
      else msg = { type: pick(TYPES), op: pick(['random', 'ready', 'place', 'remove', 'clear', 'unready', 'boom', null]), ship: pick([0, 1, 4, 30, -1, '2']), cell: int(-3, 910), dir: pick(['h', 'v', 'x']), name: pick(JUNK.concat(['Ana'])), accept: pick([true, false, 'yes', 1]), move: junkMove() };
      if (msg !== null) {
        const before = JSON.stringify(e.state.game);
        sent++;
        try {
          e.handleSeatAction(seatId, msg);
        } catch (err) {
          throw new Error(`${kind} threw on ${JSON.stringify({ seatId, msg })}: ${err.stack}`);
        }
        const freeForAll = (e.kind === 'minas' || e.kind === 'resta1') && e.state.game && e.state.game.mode !== 'turns';
        const isGated = !freeForAll && msg && typeof msg === 'object' && TURN_GATED.includes(msg.type);
        if (isGated && !(active && active.id === seatId)) {
          assert.strictEqual(JSON.stringify(e.state.game), before, `${kind}: out-of-turn ${msg.type} changed the game`);
          gated++;
        }
      }
      valid(e);
      assert(e.state.seats.every((s) => typeof s.name === 'string' && s.name.length <= sb.GAME_LIMITS.NAME_MAX), 'names valid');
      assert(!Object.prototype.polluted && !sb.Object.prototype.polluted, 'no prototype pollution');
      if (kind === 'naval' && e.state.game && e.state.game.phase === 'setup' && rnd() < 0.2) { const h = pick(e.state.seats); e.handleSeatAction(h.id, { type: 'FLEET', op: 'random' }); e.handleSeatAction(h.id, { type: 'FLEET', op: 'ready' }); }
      if (rnd() < 0.03) (e.state.paused ? e.resume() : e.pause());
      if (rnd() < 0.05) { clock += 200000; e.tick(); }
      if (rnd() < 0.4) e.stepBot();
      if (e.state.game && e.state.game.roundResult && rnd() < 0.3) e.nextRound();
      if (e.state.phase === 'over') { finished++; if (rnd() < 0.5) e.rematch(); else break; }
    }
  }
}
console.log(`FUZZ PASSED: ${PER} games x ${sb.GAME_LIMITS.GAMES.length} kinds, ${sent} messages (${gated} out-of-turn gated actions ignored, ${finished} games finished).`);
