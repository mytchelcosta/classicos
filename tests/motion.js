// Motion specs: each game's last move maps to the right animations (pure, no DOM).
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const sb = { JSON, Math, Object, Array };
sb.window = sb;
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'motion.js'), 'utf8'), sb);
const M = sb.Motion;
const types = (l) => l.map((s) => s.type).join(',');

// Chess: castling moves king and rook; a capture leaves a ghost; nothing new -> nothing.
let s = M.specs('chess', { last: null }, { last: { from: 4, to: 6, flag: 'O-O' }, turn: 'b' });
assert.strictEqual(types(s), 'move,move'); assert(s[1].from.includes('"7"') && s[1].to.includes('"5"'));
s = M.specs('chess', { last: null }, { last: { from: 36, to: 43, capture: true, flag: 'ep' }, turn: 'b' });
assert.strictEqual(types(s), 'ghost,move'); assert(s[0].sel.includes('"35"'), 'en passant ghost on the passed pawn');
assert.strictEqual(M.specs('chess', { last: { from: 1, to: 2 } }, { last: { from: 1, to: 2 } }).length, 0);
// Checkers: every captured piece fades, the mover hops through each landing.
s = M.specs('checkers', { last: null }, { last: { path: [0, 18, 36], caps: [9, 27] } });
assert.strictEqual(types(s), 'ghost,ghost,move'); assert.strictEqual(s[2].via.length, 1);
// Trilha: place pops, remove shrinks.
assert.strictEqual(types(M.specs('trilha', { last: null }, { last: { type: 'place', to: 3 } })), 'pop');
assert.strictEqual(M.specs('trilha', { last: null }, { last: { type: 'remove', at: 3 } })[0].how, 'shrink');
// Backgammon: a step arcs, bearing off fades, a new roll tumbles the dice.
s = M.specs('backgammon', { steps: [], rolled: [] }, { steps: [{ from: 12, to: 7, die: 5 }], rolled: [5, 2] });
assert.strictEqual(types(s), 'move,tumble'); assert(s[0].arc);
assert.strictEqual(M.specs('backgammon', { steps: [] }, { steps: [{ from: 2, to: 'off', die: 3 }] })[0].type, 'ghost');
// Minefield: newly opened squares ripple out from the tap; a mine shakes the field.
s = M.specs('minas', { boards: [{ cols: 3, cells: '#########' }] }, { last: { move: { cell: 4 } }, boards: [{ cols: 3, cells: '1#1010*##' }] });
assert.strictEqual(types(s), 'ripple,shake');
assert.strictEqual(s[0].cells.find((c) => c.sel.includes('"4"')).d, 0);
// Race boards are scoped to their own board.
s = M.specs('resta1', { boards: [{ last: null }, { last: null }] }, { boards: [{ last: null }, { last: { from: 10, over: 17, to: 24 } }] });
assert(s.every((x) => (x.from || x.sel).startsWith('[data-board="1"]')));
// Smart-TV rule: animations and transitions change only transform and opacity.
const cssDir = path.join(__dirname, '..', 'public', 'css');
for (const f of fs.readdirSync(cssDir).filter((x) => x.endsWith('.css'))) {
  const css = fs.readFileSync(path.join(cssDir, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of css.matchAll(/@keyframes\s+([\w-]+)\s*\{((?:[^{}]*\{[^{}]*\})*)[^{}]*\}/g)) {
    for (const p of m[2].matchAll(/([a-z-]+)\s*:/g)) assert(['transform', 'opacity'].includes(p[1]), `${f}: @keyframes ${m[1]} animates ${p[1]}`);
  }
  for (const m of css.matchAll(/transition\s*:\s*([^;}]+)/g)) {
    for (const part of m[1].split(',')) {
      const prop = part.trim().split(/\s+/)[0];
      assert(['transform', 'opacity', 'none'].includes(prop), `${f}: transition on ${prop}`);
    }
  }
}
const mo = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'motion.js'), 'utf8');
for (const m of mo.matchAll(/animate\(\[([^\]]*)\]/g)) for (const p of m[1].matchAll(/([a-zA-Z]+)\s*:/g)) assert(['transform', 'opacity', 'offset'].includes(p[1]), `motion.js animates ${p[1]}`);
console.log('✔ Motion: chess, checkers, trilha, backgammon, minefield and peg solitaire map to the right animations.');
