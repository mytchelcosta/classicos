// Rules unit tests for the four games (chess perft + edge cases, Brazilian checkers, dominoes, backgammon).
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const sb = { Math, JSON, Date, Object, Array, String, Number, Boolean, Set, Map };
sb.window = sb;
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'game-engine.js'), 'utf8'), sb);
const { Chess, Checkers, Trilha, Dominoes, Backgammon, Naval, Minas, Resta1 } = sb.ClassicRules;
const same = (a, b, msg) => assert.deepStrictEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)), msg);
const clone2 = (o) => JSON.parse(JSON.stringify(o));
const sq = (n) => (Number(n[1]) - 1) * 8 + (n.charCodeAt(0) - 97);
const seq = (vals) => { let i = 0; return () => vals[i++ % vals.length]; };
const die = (d) => (d - 1) / 6 + 0.01; // rng value that rolls d

// ---------------- Chess ----------------
const PERFT = [
  [Chess.START, [20, 400, 8902]],
  ['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', [48, 2039]],
  ['8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', [14, 191, 2812]],
  ['r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', [6, 264, 9467]],
  ['rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', [44, 1486]]
];
for (const [fen, counts] of PERFT) {
  counts.forEach((n, i) => assert.strictEqual(Chess.perft(Chess.fromFen(fen), i + 1), n, `perft ${i + 1} ${fen}`));
}
const play = (g, ...uci) => uci.reduce((s, u) => {
  const n = Chess.apply(s, { from: sq(u.slice(0, 2)), to: sq(u.slice(2, 4)), promo: u[4] });
  assert(n, `illegal ${u}`);
  return n;
}, g);
{
  // Castling: allowed, not through check, not out of check.
  const g = Chess.fromFen('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  const c = play(g, 'e1g1');
  assert.strictEqual(c.board[sq('f1')], 'R'); assert.strictEqual(c.board[sq('g1')], 'K');
  assert(!c.castling.includes('K') && !c.castling.includes('Q'));
  const through = Chess.fromFen('4k3/8/8/8/8/8/5r2/R3K2R w KQ - 0 1'); // f2 rook attacks f1
  assert(!Chess.legalMoves(through).some((m) => m.from === sq('e1') && m.to === sq('g1')), 'no castling through check');
  assert(!Chess.legalMoves(Chess.fromFen('4k3/8/8/8/8/8/4r3/R3K2R w KQ - 0 1')).some((m) => m.from === sq('e1') && Math.abs(m.to - m.from) === 2), 'no castling out of check');
  // En passant: capture removes the pawn; only immediately.
  let e = play(Chess.init(), 'e2e4', 'a7a6', 'e4e5', 'd7d5');
  const ep = play(e, 'e5d6');
  assert.strictEqual(ep.board[sq('d5')], ''); assert.strictEqual(ep.last.flag, 'ep');
  e = play(e, 'a2a3', 'a6a5');
  assert(!Chess.apply(e, { from: sq('e5'), to: sq('d6') }), 'en passant expires');
  // Promotion: choice of piece, required.
  const p = Chess.fromFen('8/P6k/8/8/8/8/8/K7 w - - 0 1');
  assert.strictEqual(Chess.legalMoves(p).filter((m) => m.from === sq('a7')).length, 4);
  assert(!Chess.apply(p, { from: sq('a7'), to: sq('a8') }), 'promotion piece required');
  assert.strictEqual(play(p, 'a7a8n').board[sq('a8')], 'N');
  // Checkmate, stalemate, 50 moves, repetition, insufficient material.
  const mate = play(Chess.init(), 'f2f3', 'e7e5', 'g2g4', 'd8h4');
  same(Chess.status(mate), { winner: 1, reason: 'checkmate' });
  same(Chess.status(Chess.fromFen('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')), { winner: null, reason: 'stalemate' });
  assert.strictEqual(Chess.status(play(Chess.fromFen('4k3/8/8/8/8/8/8/R3K3 w - - 99 80'), 'a1a2')).reason, 'fiftyMoves');
  let r = Chess.init();
  for (let i = 0; i < 2; i++) r = play(r, 'g1f3', 'g8f6', 'f3g1', 'f6g8');
  assert.strictEqual(Chess.status(r).reason, 'repetition');
  assert.strictEqual(Chess.status(Chess.fromFen('4k3/8/8/8/8/8/8/2B1K3 w - - 0 1')).reason, 'insufficient');
  assert.strictEqual(Chess.status(Chess.fromFen('4k3/8/8/8/8/8/8/R3K3 w - - 0 1')), null);
  // Bot finds mate in one.
  const m1 = Chess.fromFen('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1');
  const bm = Chess.bot(m1, Math.random);
  assert.strictEqual(Chess.status(Chess.apply(m1, bm)).reason, 'checkmate', 'bot plays back-rank mate');
}
console.log('✔ chess: perft (5 positions), castling, en passant, promotion, mate/stalemate/50-move/repetition/material, bot mate-in-1');

// ---------------- Checkers (Brazilian) ----------------
function ck(pieces, turn) {
  const b = new Array(64).fill('');
  for (const [n, p] of Object.entries(pieces)) b[sq(n)] = p;
  return Checkers.fromBoard(b, turn || 'w');
}
const paths = (g) => Checkers.legalMoves(g).map((m) => m.path.map((s) => String.fromCharCode(97 + (s % 8)) + (Math.floor(s / 8) + 1)).join('-')).sort();
{
  assert.strictEqual(Checkers.legalMoves(Checkers.init()).length, 7, '7 opening moves');
  assert.strictEqual(Checkers.init().board.filter(Boolean).length, 24);
  // Men capture backwards.
  same(paths(ck({ d4: 'w', c3: 'b', h8: 'b' })), ['d4-b2']);
  // Capture is mandatory and the maximum capture wins (two over one).
  same(paths(ck({ c3: 'w', b4: 'b', g3: 'w', f4: 'b', f6: 'b' })), ['g3-e5-g7']);
  // Flying king: long-range capture with a choice of landing squares.
  same(paths(ck({ a1: 'W', d4: 'b', h8: 'b' })), ['a1-e5', 'a1-f6', 'a1-g7']);
  // Flying king quiet moves slide any distance.
  assert.strictEqual(Checkers.legalMoves(ck({ a1: 'W', h8: 'b' })).length, 6);
  // A man that passes the last row mid-capture and continues stays a man.
  const pass = ck({ b6: 'w', c7: 'b', e7: 'b', a1: 'b' }); // b6xd8xf6
  const pm = Checkers.legalMoves(pass);
  assert.strictEqual(pm.length, 1); assert.strictEqual(pm[0].caps.length, 2);
  const after = Checkers.apply(pass, { path: pm[0].path });
  assert.strictEqual(after.board[pm[0].path[pm[0].path.length - 1]], 'w', 'no promotion when passing through');
  // Promotion when the move ends on the last row.
  assert.strictEqual(Checkers.apply(ck({ b7: 'w', h2: 'b' }), { path: [sq('b7'), sq('a8')] }).board[sq('a8')], 'W');
  // A piece can't be jumped twice; captured pieces stay until the end (Turkish strike).
  const t = ck({ a1: 'W', c3: 'b', e5: 'b', c7: 'b' });
  assert(Checkers.legalMoves(t).every((m) => new Set(m.caps).size === m.caps.length));
  // No moves = loss; 20 king moves each without capture = draw.
  same(Checkers.status(ck({ a1: 'w', b2: 'b', c3: 'b' })), { winner: 1, reason: 'blocked' });
  const kq = ck({ a1: 'W', h8: 'B' });
  kq.quiet = 40;
  assert.strictEqual(Checkers.status(kq).reason, 'kingMoves');
  assert(!Checkers.apply(Checkers.init(), { path: [sq('c3'), sq('c4')] }), 'illegal path refused');
}
console.log('✔ checkers: backwards capture, max capture, flying king, no mid-capture promotion, promotion, loss/draw');

// ---------------- Trilha ----------------
{
  const tr = (board, o) => Object.assign({ board: board.split('').map((x) => (x === '.' ? '' : x)), turn: 'w', hand: { w: 0, b: 0 }, remove: false, quiet: 0, history: [], last: null }, o);
  const g0 = Trilha.init();
  assert.strictEqual(Trilha.legalMoves(g0).length, 24, 'place anywhere');
  assert.strictEqual(Trilha.MILLS.length, 16);
  assert(Trilha.ADJ.every((a, i) => a.every((j) => Trilha.ADJ[j].includes(i))), 'adjacency is symmetric');
  // A mill makes the same player remove a piece; pieces in a mill are protected.
  const m = tr('ww......bbb.....b.......', { hand: { w: 3, b: 2 } });
  const g1 = Trilha.apply(m, { type: 'place', to: 2 });
  assert(g1.remove && g1.turn === 'w', 'mill -> remove');
  same(Trilha.legalMoves(g1).map((x) => x.at).sort((a, b) => a - b), [16], 'only the piece outside the mill');
  const g2 = Trilha.apply(g1, { type: 'remove', at: 16 });
  assert(!g2.remove && g2.turn === 'b');
  // When every rival piece is in a mill, any can go.
  const all = Trilha.apply(tr('ww......bbb.............', { hand: { w: 1, b: 0 } }), { type: 'place', to: 2 });
  assert.strictEqual(Trilha.legalMoves(all).length, 3);
  // Moving phase: adjacent only; flying at 3 pieces.
  const fly = tr('w.......w.......w.....bb', { turn: 'w' });
  // white has exactly 3 pieces: it flies to every empty point
  assert.strictEqual(Trilha.legalMoves(fly).length, 3 * 19);
  const walk = tr('w.......w.......w...w.bb', { turn: 'w' });
  assert(Trilha.legalMoves(walk).every((x) => Trilha.ADJ[x.from].includes(x.to)), 'adjacent moves with 4 pieces');
  // Fewer than 3 pieces after placing loses; no legal move loses.
  same(Trilha.status(tr('ww......bbb.............', { turn: 'b' })), { winner: 1, reason: 'fewPieces' });
  // Black on the outer corners, White on the outer midpoints: Black can't move and loses.
  same(Trilha.status(tr('bwbwbwbw................', { turn: 'b' })), { winner: 0, reason: 'blocked' });
  assert(!Trilha.apply(g0, { type: 'move', from: 0, to: 1 }), 'no moving while placing');
  // Bot plays legal moves to a result.
  let g = Trilha.init(), n = 0;
  while (g.winner === undefined && n++ < 300) { const x = Trilha.apply(g, Trilha.bot(g, Math.random)); assert(x, 'bot move legal'); g = x; }
}
console.log('✔ trilha: placing, mills and protected pieces, removal, adjacent moves, flying, losses, bot');

// ---------------- Batalha naval ----------------
{
  for (const n of Naval.SIZES) {
    const L = Naval.randomLayout(n, Naval.FLEETS[n], Math.random);
    assert(L && L.every((s, i) => s.cells.length === Naval.FLEETS[n][i] && Naval.fits(n, L, s.cells, i)), `random fleet fits ${n}`);
  }
  let g = Naval.init(3, 8);
  assert(!Naval.setupAction(g, 0, { type: 'ready' }), 'ready needs a full fleet');
  g = Naval.setupAction(g, 0, { type: 'place', ship: 0, cell: 0, dir: 'h' });       // cells 0-3
  assert(!Naval.setupAction(g, 0, { type: 'place', ship: 1, cell: 9, dir: 'h' }), 'ships may not touch diagonally');
  assert(!Naval.setupAction(g, 0, { type: 'place', ship: 1, cell: 6, dir: 'h' }), 'ships must stay on the board');
  assert(Naval.setupAction(g, 0, { type: 'place', ship: 1, cell: 16, dir: 'v' }), 'a clear spot is fine');
  // Move a placed ship, rotate it, remove just that one.
  let ed = Naval.setupAction(g, 0, { type: 'place', ship: 0, cell: 32, dir: 'h' });
  same(ed.layouts[0][0].cells, [32, 33, 34, 35], 'moved');
  ed = Naval.setupAction(ed, 0, { type: 'place', ship: 0, cell: 32, dir: 'v' });
  same(ed.layouts[0][0].cells, [32, 40, 48, 56], 'rotated in place');
  ed = Naval.setupAction(ed, 0, { type: 'remove', ship: 0 });
  assert.strictEqual(ed.layouts[0][0], null, 'removed');
  assert(!Naval.setupAction(ed, 0, { type: 'remove', ship: 0 }), 'nothing to remove');
  for (let p = 0; p < 3; p++) { g = Naval.setupAction(g, p, { type: 'random' }, Math.random); g = Naval.setupAction(g, p, { type: 'ready' }); }
  assert.strictEqual(g.phase, 'battle');
  // Shoot seat 1's ship cell by cell.
  const ship = g.layouts[1][g.fleet.length - 1].cells; // the 2-ship
  assert(!Naval.apply(g, { type: 'shot', target: 0, cell: 0 }), 'no shooting yourself');
  let h = Naval.apply(g, { type: 'shot', target: 1, cell: ship[0] });
  assert.strictEqual(h.last.result, 'hit'); assert.strictEqual(h.turn, 1);
  assert(!Naval.apply(Object.assign({}, h, { turn: 0 }), { type: 'shot', target: 1, cell: ship[0] }), 'no shooting a cell twice');
  h = Object.assign(h, { turn: 0 });
  h = Naval.apply(h, { type: 'shot', target: 1, cell: ship[1] });
  assert.strictEqual(h.last.result, 'sunk');
  same(Naval.publicView(h).sunk[1], [ship], 'sunk ship becomes public');
  // Sinking everyone else wins; dead seats are skipped.
  let w = clone2(g);
  for (const s of w.layouts[2]) for (const c of s.cells) w.shots[2] = w.shots[2].slice(0, c) + 'x' + w.shots[2].slice(c + 1);
  w.alive[2] = false;
  w.turn = 1;
  const last1 = w.layouts[0].flatMap((s) => s.cells);
  for (const c of last1.slice(1)) w.shots[0] = w.shots[0].slice(0, c) + 'x' + w.shots[0].slice(c + 1);
  const fin = Naval.apply(w, { type: 'shot', target: 0, cell: last1[0] });
  same(Naval.status(fin), { winner: 1, reason: 'fleetSunk' });
  // Bot shots are always legal.
  let b = g, k = 0;
  while (b.winner === undefined && k++ < 3000) { const x = Naval.apply(b, Naval.bot(b, Math.random)); assert(x); b = x; }
  assert(b.winner !== undefined);
}
console.log('✔ naval: random fleets fit, placement rules, ready, hits/sinks/outs, no repeats, winner, bot');

// ---------------- Campo minado ----------------
{
  for (const lv of Object.keys(Minas.LEVELS)) {
    const [r, c, m] = Minas.LEVELS[lv];
    const b = Minas.deal(lv, Math.random);
    assert.strictEqual(b.mines.reduce((s, x) => s + x, 0), m, 'mine count');
    assert(Minas.revealed(b) >= 9, 'a safe region is pre-opened');
    assert(b.open.every((o, i) => !o || !b.mines[i]));
    assert.strictEqual(b.rows * b.cols, r * c);
  }
  // Same seed, same board (race fairness).
  const seedR = (s) => () => ((s = (s * 1103515245 + 12345) >>> 0) / 4294967296);
  same(Minas.deal('medium', seedR(7)).mines, Minas.deal('medium', seedR(7)).mines);
  const b = Minas.deal('easy', seedR(3));
  const mine = b.mines.indexOf(1), safe = b.mines.findIndex((x, i) => !x && !b.open[i]);
  assert.strictEqual(Minas.act(b, { type: 'reveal', cell: mine }).result, 'boom');
  const f = Minas.act(b, { type: 'flag', cell: mine }).board;
  assert(!Minas.act(f, { type: 'reveal', cell: mine }), 'a flagged cell is not revealed');
  if (safe >= 0) assert.notStrictEqual(Minas.act(b, { type: 'reveal', cell: safe }).result, 'boom');
  // Flag every mine and chord/reveal the rest: clears.
  let c = b;
  for (let i = 0; i < c.mines.length; i++) if (!c.mines[i] && !c.open[i]) c = Minas.act(c, { type: 'reveal', cell: i }).board;
  assert.strictEqual(c.done, 'cleared');
  // The view hides mines while playing.
  assert(!/[m*]/.test(Minas.view(b).cells));
}
console.log('✔ minas: levels, safe start, seeded boards, boom, flags, clearing, hidden mines');

// ---------------- Resta 1 ----------------
{
  const b = Resta1.deal();
  assert.strictEqual(Resta1.left(b), 32); assert.strictEqual(Resta1.moves(b).length, 4, '4 opening jumps');
  const m = Resta1.moves(b)[0];
  const n = Resta1.act(b, m).board;
  assert.strictEqual(Resta1.left(n), 31); assert.strictEqual(n.pegs[m.over], 0); assert.strictEqual(n.pegs[24], 1);
  assert(!Resta1.act(b, { from: 0, to: 2 }), 'off-board holes refused');
  // One peg left = solved.
  const end = { pegs: new Array(49).fill(0), last: null, done: null };
  end.pegs[22] = 1; end.pegs[23] = 1;
  const fin = Resta1.act(end, { from: 22, to: 24 });
  assert.strictEqual(fin.result, 'solved');
}
console.log('✔ resta1: 32 pegs, 4 openings, jumps remove the peg, solved at one');

// ---------------- Dominoes ----------------
{
  for (const n of [2, 3, 4]) {
    const g = Dominoes.init(Math.random, n, 100);
    assert(g.hands.every((h) => h.length === 7)); assert.strictEqual(g.boneyard.length, 28 - 7 * n);
    const all = g.hands.flat().concat(g.boneyard).map(Dominoes.tileKey);
    assert.strictEqual(new Set(all).size, 28, 'full double-six set');
    // The opener must play the required tile.
    const ms = Dominoes.legalMoves(g);
    assert(ms.length === 1 && ms[0].tile === g.mustPlay);
    if (g.hands.flat().some((t) => t[0] === 6 && t[1] === 6)) assert.strictEqual(g.mustPlay, '6-6');
  }
  // Draw only when stuck; pass only when the boneyard is empty; blocked round goes to the lowest hand.
  const base = { players: 2, target: 100, scores: [0, 0], round: 1, leader: null, matchWinner: null, passes: 0, roundResult: null, last: null, mustPlay: null };
  const g = Object.assign({}, base, { hands: [[[1, 2], [3, 3]], [[0, 0], [4, 5]]], boneyard: [[2, 2]], line: [[6, 6]], turn: 0 });
  same(Dominoes.legalMoves(g), [{ type: 'draw' }]);
  assert(!Dominoes.apply(g, { type: 'pass' }), 'cannot pass while the boneyard has tiles');
  const d = Dominoes.apply(g, { type: 'draw' });
  assert.strictEqual(d.hands[0].length, 3); assert.strictEqual(d.turn, 0, 'drawer keeps the turn');
  const p1 = Dominoes.apply(d, { type: 'pass' });
  const p2 = Dominoes.apply(p1, { type: 'pass' });
  assert(p2.roundResult && p2.roundResult.blocked);
  assert.strictEqual(p2.roundResult.winner, 1, 'lowest hand wins a blocked round'); // 13 vs 9 pips
  assert.strictEqual(p2.scores[1], 13);
  // Domino: the winner scores every opponent pip.
  const w = Object.assign({}, base, { hands: [[[1, 6]], [[2, 3], [4, 4]]], boneyard: [], line: [[5, 6]], turn: 0 });
  const won = Dominoes.apply(w, { type: 'play', tile: '1-6', side: 'R' });
  assert.strictEqual(won.roundResult.winner, 0); assert.strictEqual(won.scores[0], 13);
  same(won.line[1], [6, 1], 'tile oriented to match');
  // Reaching the target wins the match.
  const m = Dominoes.apply(Object.assign({}, w, { scores: [90, 0] }), { type: 'play', tile: '1-6', side: 'R' });
  same(Dominoes.status(m), { winner: 0, reason: 'target' });
  // publicView hides hands and boneyard contents.
  const v = JSON.stringify(Dominoes.publicView(Dominoes.init(Math.random, 3, 100)));
  assert(!v.includes('"hands"') && /"boneyard":7/.test(v));
}
console.log('✔ dominoes: deal, opener, draw/pass, blocked scoring, domino scoring, match target, hidden hands');

// ---------------- Backgammon ----------------
{
  const g0 = Backgammon.init(seq([die(5), die(3)]));
  const count = (g, c) => g.pts.reduce((s, v) => s + (c === 'w' ? Math.max(v, 0) : Math.max(-v, 0)), 0);
  assert.strictEqual(count(g0, 'w'), 15); assert.strictEqual(count(g0, 'b'), 15);
  assert.strictEqual(g0.turn, 'w'); same(g0.dice, [5, 3]);
  assert.strictEqual(Backgammon.pip(g0, 'w'), 167);
  const mk = (o) => Object.assign({ pts: new Array(24).fill(0), bar: { w: 0, b: 0 }, off: { w: 0, b: 0 }, turn: 'w', dice: [], rolled: [], last: null, steps: [] }, o);
  // Bar first: only entering moves while a checker is on the bar.
  const bar = mk({ bar: { w: 1, b: 0 }, dice: [3, 4], rolled: [3, 4] });
  bar.pts[10] = 2; bar.pts[0] = -2;
  assert(Backgammon.legalMoves(bar).every((m) => m.from === 'bar'));
  // Fully blocked entry: no moves.
  const blk = mk({ bar: { w: 1, b: 0 }, dice: [1, 2], rolled: [1, 2] });
  blk.pts[23] = -2; blk.pts[22] = -2; blk.pts[0] = 3;
  assert.strictEqual(Backgammon.legalMoves(blk).length, 0);
  // Hitting a blot sends it to the bar.
  const hit = mk({ dice: [2, 6], rolled: [2, 6] });
  hit.pts[10] = 1; hit.pts[8] = -1; hit.pts[0] = -14; hit.pts[20] = 14;
  const h = Backgammon.apply(hit, { type: 'move', from: 10, die: 2 }, Math.random);
  assert.strictEqual(h.bar.b, 1); assert.strictEqual(h.pts[8], 1);
  // Bearing off: exact die, higher die only from the furthest checker.
  const off = mk({ dice: [6, 2], rolled: [6, 2] });
  off.pts[3] = 2; off.pts[1] = 1; off.pts[23] = -15; off.off.w = 12;
  const lm = Backgammon.legalMoves(off);
  assert(lm.some((m) => m.from === 1 && m.die === 2 && m.to === 'off'), 'exact bear-off');
  assert(lm.some((m) => m.from === 3 && m.die === 6 && m.to === 'off'), 'higher die from the furthest checker');
  assert(!lm.some((m) => m.from === 1 && m.die === 6), 'higher die not from a nearer checker');
  // No bearing off with a checker outside home.
  const out = mk({ dice: [6, 1], rolled: [6, 1] }); out.pts[0] = 14; out.pts[7] = 1; out.pts[23] = -15;
  assert(!Backgammon.legalMoves(out).some((m) => m.to === 'off'));
  // Larger-die rule: one checker on 13 (idx 12), black holds idx 5. 12-5=7 then 2 -> 5 blocked; 12-2=10 then 5 -> 5 blocked.
  const big = mk({ dice: [2, 5], rolled: [2, 5] });
  big.pts[12] = 1; big.off.w = 14; big.pts[5] = -2; big.pts[20] = -13;
  same(Backgammon.legalMoves(big), [{ from: 12, die: 5, to: 7 }]);
  // Both dice must be used when possible: with idx 7 open after 2, 12-2=10 then 5 -> 5 blocked, but 12-5=7 -> 5 blocked too,
  // so open idx 5 and both orders work, giving two first steps.
  const both = mk({ dice: [2, 5], rolled: [2, 5] });
  both.pts[12] = 1; both.off.w = 14; both.pts[20] = -15;
  assert.strictEqual(Backgammon.legalMoves(both).length, 2);
  const afterOne = Backgammon.apply(both, { type: 'move', from: 12, die: 5 }, Math.random);
  same(Backgammon.legalMoves(afterOne), [{ from: 7, die: 2, to: 5 }]);
  // Doubles give four moves.
  const dbl = Backgammon.apply(mk({ pts: (() => { const p = new Array(24).fill(0); p[23] = 15; p[0] = -15; return p; })() }), { type: 'roll' }, seq([die(3), die(3)]));
  assert.strictEqual(dbl.dice.length, 4);
  // Win and gammon / backgammon scoring.
  const fin = mk({ dice: [1, 2], rolled: [1, 2] }); fin.pts[0] = 1; fin.off.w = 14; fin.pts[20] = -15;
  const done = Backgammon.apply(fin, { type: 'move', from: 0, die: 1 }, Math.random);
  same(Backgammon.status(done), { winner: 0, reason: 'gammon', points: 2 });
  const fin2 = mk({ dice: [1, 2], rolled: [1, 2] }); fin2.pts[0] = 1; fin2.off.w = 14; fin2.pts[3] = -15;
  assert.strictEqual(Backgammon.status(Backgammon.apply(fin2, { type: 'move', from: 0, die: 1 }, Math.random)).points, 3);
  // Bot self-play never makes an illegal move.
  let g = Backgammon.init(Math.random), n = 0;
  while (g.winner == null && n++ < 2000) { const x = Backgammon.apply(g, Backgammon.bot(g, Math.random), Math.random); assert(x, 'bot move legal'); g = x; }
  assert(g.winner != null);
}
console.log('✔ backgammon: setup, bar entry, blocked entry, hits, bearing off, doubles, scoring, bot self-play');
