// Hostile phone messages from any seat (incl. fake ids) must never throw, must be ignored out of turn,
// and must keep the state valid (STANDARD.md §5). Run: npm run test:fuzz [games]
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const sb = { Math, JSON, Date, Object, Array, String, Number, Boolean, Set, Map, location: { search: '' }, URLSearchParams };
sb.window = sb;
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'game-engine.js'), 'utf8'), sb);

let seed = Number(process.env.SEED || 20261130);
const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const TYPES = ['HELLO', 'SET_NAME', 'END_TURN', 'BOGUS', '', '__proto__', 'constructor', 'toString'];
const JUNK = [null, undefined, 0, -1, 1e9, NaN, '', 'x'.repeat(500), '<script>', {}, [], { length: 3 }, true, '__proto__'];

function snapshot(e) {
  const s = e.state;
  return JSON.stringify({ phase: s.phase, turn: s.turnIndex, round: s.round, secrets: s.secrets, names: s.seats.map((x) => x.name) });
}

const GAMES = Number(process.argv[2] || 30);
let sent = 0, outOfTurn = 0;
for (let g = 0; g < GAMES; g++) {
  const e = new sb.GameEngine({ random: rnd });
  while (e.state.seats.length < 2 + (g % 6)) e.addSeat(rnd() < 0.3);
  e.startGame();
  for (let step = 0; step < 400; step++) {
    const active = e.activeSeat();
    const seatId = rnd() < 0.15 ? pick(['p99', '', null, '__proto__', 'constructor']) : pick(e.state.seats).id;
    const msg = rnd() < 0.1 ? pick(JUNK) : { type: pick(TYPES), name: pick(JUNK.concat(['Ana', 'Bo'])) };
    const before = snapshot(e);
    sent++;
    try {
      e.handleSeatAction(seatId, msg);
    } catch (err) {
      throw new Error(`threw on ${JSON.stringify({ seatId, msg })}: ${err.stack}`);
    }
    if (!(active && active.id === seatId)) {
      assert.strictEqual(snapshot(e), before, `out-of-turn message changed state: ${JSON.stringify({ seatId, msg })}`);
      outOfTurn++;
    }
    assert(e.state.turnIndex >= 0 && e.state.turnIndex < e.state.seats.length, 'turn index in range');
    assert(e.state.seats.every((s) => typeof s.name === 'string' && s.name.length <= sb.GAME_LIMITS.NAME_MAX), 'names valid');
    assert(!Object.prototype.polluted, 'no prototype pollution');
    if (rnd() < 0.3) e.stepBot();
  }
}
console.log(`FUZZ PASSED: ${GAMES} games, ${sent} hostile messages (${outOfTurn} out of turn, all ignored).`);
