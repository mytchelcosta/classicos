// Game engine: ALL rules and state live here (STANDARD.md §2). No DOM, so it runs in Node tests.
//
// One pure rules module per game (Chess, Checkers, Dominoes, Backgammon), each with
//   init(rng) -> game state, legalMoves(g), apply(g, move) -> new state or null, status(g), bot(g, rng).
// GameEngine wraps them with the lobby, seats, turn gating and phone payloads. Guard rails:
//   - every phone action goes through handleSeatAction(), whitelisted by type and gated by actor/phase;
//   - every move is matched against the module's own legal-move list before it is applied;
//   - buildSeatPayload() sends a seat ONLY its own private data (domino hand);
//   - the fuzz test (tests/fuzz-actions.js) must keep passing.
(function (global) {
  'use strict';
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const inside = (r, f) => r >= 0 && r < 8 && f >= 0 && f < 8;

  // =====================================================================================
  // CHESS. Board: 64 squares, index = rank*8 + file (a1 = 0, h8 = 63). 'PNBRQK' white, lowercase black.
  // =====================================================================================
  const Chess = (function () {
    const KN = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
    const KG = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
    const DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
    const ORTH = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    const colorOf = (p) => (!p ? null : p === p.toUpperCase() ? 'w' : 'b');
    const other = (c) => (c === 'w' ? 'b' : 'w');
    const VAL = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };

    function fromFen(fen) {
      const [pos, turn, cast, ep, half, full] = fen.trim().split(/\s+/);
      const board = new Array(64).fill('');
      pos.split('/').forEach((row, i) => {
        let f = 0;
        for (const ch of row) {
          if (/\d/.test(ch)) f += Number(ch);
          else { board[(7 - i) * 8 + f] = ch; f += 1; }
        }
      });
      const epSq = ep && ep !== '-' ? (Number(ep[1]) - 1) * 8 + (ep.charCodeAt(0) - 97) : -1;
      const g = { board, turn: turn || 'w', castling: cast && cast !== '-' ? cast : '', ep: epSq,
        half: Number(half) || 0, full: Number(full) || 1, history: [], last: null, captured: { w: [], b: [] } };
      g.history.push(key(g));
      return g;
    }
    const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    function init() { return fromFen(START); }
    function key(g) { return g.board.map((p) => p || '.').join('') + g.turn + g.castling + g.ep; }
    function sqName(s) { return String.fromCharCode(97 + (s % 8)) + (Math.floor(s / 8) + 1); }

    function attacked(board, sq, by) {
      const r = Math.floor(sq / 8), f = sq % 8;
      const pr = by === 'w' ? r - 1 : r + 1; // a white pawn attacks upward, so it sits one rank below
      for (const df of [-1, 1]) {
        if (inside(pr, f + df) && board[pr * 8 + f + df] === (by === 'w' ? 'P' : 'p')) return true;
      }
      const N = by === 'w' ? 'N' : 'n', K = by === 'w' ? 'K' : 'k';
      for (const [dr, df] of KN) if (inside(r + dr, f + df) && board[(r + dr) * 8 + f + df] === N) return true;
      for (const [dr, df] of KG) if (inside(r + dr, f + df) && board[(r + dr) * 8 + f + df] === K) return true;
      const slide = (dirs, kinds) => {
        for (const [dr, df] of dirs) {
          let rr = r + dr, ff = f + df;
          while (inside(rr, ff)) {
            const p = board[rr * 8 + ff];
            if (p) {
              if (colorOf(p) === by && kinds.includes(p.toLowerCase())) return true;
              break;
            }
            rr += dr; ff += df;
          }
        }
        return false;
      };
      return slide(DIAG, 'bq') || slide(ORTH, 'rq');
    }
    function kingSq(board, c) { return board.indexOf(c === 'w' ? 'K' : 'k'); }
    function inCheck(g, c) { const k = kingSq(g.board, c || g.turn); return k >= 0 && attacked(g.board, k, other(c || g.turn)); }

    function pseudo(g) {
      const { board, turn } = g;
      const out = [];
      const add = (from, to, promo) => out.push(promo ? { from, to, promo } : { from, to });
      for (let s = 0; s < 64; s++) {
        const p = board[s];
        if (!p || colorOf(p) !== turn) continue;
        const r = Math.floor(s / 8), f = s % 8, t = p.toLowerCase();
        if (t === 'p') {
          const dir = turn === 'w' ? 1 : -1, last = turn === 'w' ? 7 : 0, start = turn === 'w' ? 1 : 6;
          const push = (to) => { if (Math.floor(to / 8) === last) for (const pr of 'qrbn') add(s, to, pr); else add(s, to); };
          const one = (r + dir) * 8 + f;
          if (inside(r + dir, f) && !board[one]) {
            push(one);
            const two = (r + 2 * dir) * 8 + f;
            if (r === start && !board[two]) add(s, two);
          }
          for (const df of [-1, 1]) {
            if (!inside(r + dir, f + df)) continue;
            const to = (r + dir) * 8 + f + df;
            if ((board[to] && colorOf(board[to]) !== turn) || to === g.ep) push(to);
          }
        } else if (t === 'n' || t === 'k') {
          for (const [dr, df] of t === 'n' ? KN : KG) {
            if (!inside(r + dr, f + df)) continue;
            const to = (r + dr) * 8 + f + df;
            if (colorOf(board[to]) !== turn) add(s, to);
          }
          if (t === 'k') {
            const home = turn === 'w' ? 4 : 60, opp = other(turn);
            const K = turn === 'w' ? 'K' : 'k', Q = turn === 'w' ? 'Q' : 'q', R = turn === 'w' ? 'R' : 'r';
            if (s === home && !attacked(board, s, opp)) {
              if (g.castling.includes(K) && board[s + 3] === R && !board[s + 1] && !board[s + 2] &&
                !attacked(board, s + 1, opp) && !attacked(board, s + 2, opp)) add(s, s + 2);
              if (g.castling.includes(Q) && board[s - 4] === R && !board[s - 1] && !board[s - 2] && !board[s - 3] &&
                !attacked(board, s - 1, opp) && !attacked(board, s - 2, opp)) add(s, s - 2);
            }
          }
        } else {
          const dirs = t === 'b' ? DIAG : t === 'r' ? ORTH : DIAG.concat(ORTH);
          for (const [dr, df] of dirs) {
            let rr = r + dr, ff = f + df;
            while (inside(rr, ff)) {
              const to = rr * 8 + ff;
              if (board[to]) { if (colorOf(board[to]) !== turn) add(s, to); break; }
              add(s, to);
              rr += dr; ff += df;
            }
          }
        }
      }
      return out;
    }

    // Applies a pseudo-legal move without validation; returns the new state (history not extended).
    function make(g, m) {
      const board = g.board.slice();
      const p = board[m.from], t = p.toLowerCase(), c = colorOf(p);
      let captured = board[m.to];
      board[m.to] = m.promo ? (c === 'w' ? m.promo.toUpperCase() : m.promo) : p;
      board[m.from] = '';
      let flag = '';
      if (t === 'p' && m.to === g.ep && !captured) {
        const cap = m.to + (c === 'w' ? -8 : 8);
        captured = board[cap];
        board[cap] = '';
        flag = 'ep';
      }
      if (t === 'k' && Math.abs(m.to - m.from) === 2) {
        if (m.to > m.from) { board[m.from + 1] = board[m.from + 3]; board[m.from + 3] = ''; flag = 'O-O'; }
        else { board[m.from - 1] = board[m.from - 4]; board[m.from - 4] = ''; flag = 'O-O-O'; }
      }
      let castling = g.castling;
      const strip = (chars) => { for (const ch of chars) castling = castling.replace(ch, ''); };
      if (p === 'K') strip('KQ');
      if (p === 'k') strip('kq');
      for (const s of [m.from, m.to]) {
        if (s === 0) strip('Q'); if (s === 7) strip('K'); if (s === 56) strip('q'); if (s === 63) strip('k');
      }
      let ep = -1;
      if (t === 'p' && Math.abs(m.to - m.from) === 16) {
        // Only record the en-passant square when an enemy pawn could actually take (cleaner repetition keys).
        const sq = (m.from + m.to) / 2, r = Math.floor(m.to / 8), f = m.to % 8, ep2 = c === 'w' ? 'p' : 'P';
        if ((f > 0 && board[r * 8 + f - 1] === ep2) || (f < 7 && board[r * 8 + f + 1] === ep2)) ep = sq;
      }
      const cap = { w: g.captured.w.slice(), b: g.captured.b.slice() };
      if (captured) cap[c].push(captured);
      return {
        board, turn: other(c), castling, ep,
        half: t === 'p' || captured ? 0 : g.half + 1,
        full: g.full + (c === 'b' ? 1 : 0),
        history: g.history,
        last: { from: m.from, to: m.to, promo: m.promo || null, capture: Boolean(captured), flag },
        captured: cap
      };
    }

    function legalMoves(g) {
      return pseudo(g).filter((m) => {
        const n = make(g, m);
        return !inCheck(n, g.turn);
      });
    }

    function apply(g, move) {
      if (!move || typeof move !== 'object') return null;
      const promo = move.promo == null ? undefined : move.promo;
      const m = legalMoves(g).find((x) => x.from === move.from && x.to === move.to && (x.promo || undefined) === promo);
      if (!m) return null;
      const n = make(g, m);
      n.last.check = inCheck(n);
      n.history = g.history.concat([key(n)]);
      return n;
    }

    function insufficient(board) {
      const rest = board.filter((p) => p && p.toLowerCase() !== 'k');
      if (rest.length === 0) return true;
      if (rest.length === 1 && 'nb'.includes(rest[0].toLowerCase())) return true;
      if (rest.every((p) => p.toLowerCase() === 'b')) {
        const shades = new Set();
        board.forEach((p, s) => { if (p && p.toLowerCase() === 'b') shades.add((Math.floor(s / 8) + (s % 8)) % 2); });
        return shades.size === 1;
      }
      return false;
    }

    // -> null while the game goes on, else { winner: 0|1|null, reason }
    function status(g, legal) {
      const moves = legal || legalMoves(g);
      const side = g.turn === 'w' ? 0 : 1;
      if (!moves.length) return inCheck(g) ? { winner: 1 - side, reason: 'checkmate' } : { winner: null, reason: 'stalemate' };
      if (g.half >= 100) return { winner: null, reason: 'fiftyMoves' };
      const k = g.history[g.history.length - 1];
      if (g.history.filter((x) => x === k).length >= 3) return { winner: null, reason: 'repetition' };
      if (insufficient(g.board)) return { winner: null, reason: 'insufficient' };
      return null;
    }

    function perft(g, depth) {
      if (depth === 0) return 1;
      const ms = legalMoves(g);
      if (depth === 1) return ms.length;
      let n = 0;
      for (const m of ms) n += perft(make(g, m), depth - 1);
      return n;
    }

    // ---------- Bot: alpha-beta (depth 2) + capture quiescence, material + light positional terms ----------
    const CENTER = [0, 1, 2, 3, 3, 2, 1, 0];
    function evaluate(g) { // from the side to move
      let s = 0;
      for (let i = 0; i < 64; i++) {
        const p = g.board[i];
        if (!p) continue;
        const t = p.toLowerCase(), c = colorOf(p), r = Math.floor(i / 8), f = i % 8;
        let v = VAL[t];
        if (t === 'p') v += (c === 'w' ? r - 1 : 6 - r) * 8 + (f >= 2 && f <= 5 ? CENTER[r] * 3 : 0);
        else if (t === 'n' || t === 'b') v += (CENTER[r] + CENTER[f]) * 5 - ((c === 'w' ? r === 0 : r === 7) ? 10 : 0);
        else if (t === 'q') v += (CENTER[r] + CENTER[f]) * 2;
        else if (t === 'k') v += (c === 'w' ? r === 0 : r === 7) && (f <= 2 || f >= 6) ? 20 : 0;
        s += c === g.turn ? v : -v;
      }
      return s;
    }
    function order(g, ms) {
      const score = (m) => (g.board[m.to] ? VAL[g.board[m.to].toLowerCase()] * 10 - VAL[g.board[m.from].toLowerCase()] : 0) + (m.promo === 'q' ? 800 : 0);
      return ms.sort((a, b) => score(b) - score(a));
    }
    function quiesce(g, alpha, beta, depth, budget) {
      const stand = evaluate(g);
      if (depth === 0 || budget.n-- <= 0) return stand;
      if (stand >= beta) return beta;
      if (stand > alpha) alpha = stand;
      const caps = order(g, pseudo(g).filter((m) => g.board[m.to] || m.promo));
      for (const m of caps) {
        const n = make(g, m);
        if (inCheck(n, g.turn)) continue;
        const v = -quiesce(n, -beta, -alpha, depth - 1, budget);
        if (v >= beta) return beta;
        if (v > alpha) alpha = v;
      }
      return alpha;
    }
    function search(g, depth, alpha, beta, budget) {
      const ms = legalMoves(g);
      if (!ms.length) return inCheck(g) ? -100000 - depth : 0;
      if (depth === 0) return quiesce(g, alpha, beta, 4, budget);
      for (const m of order(g, ms)) {
        const v = -search(make(g, m), depth - 1, -beta, -alpha, budget);
        if (v >= beta) return beta;
        if (v > alpha) alpha = v;
      }
      return alpha;
    }
    function bot(g, rng) {
      const ms = order(g, legalMoves(g));
      if (!ms.length) return null;
      const budget = { n: 60000 };
      const seen = new Set(g.history);
      const scored = ms.map((m) => {
        const n = make(g, m);
        let v = -search(n, 1, -Infinity, Infinity, budget);
        if (seen.has(key(n))) v -= 30; // avoid drifting into repetition draws
        return { m, v };
      });
      const best = Math.max(...scored.map((x) => x.v));
      const pool = scored.filter((x) => x.v >= best - 8);
      return pool[Math.floor(rng() * pool.length)].m;
    }

    return { init, fromFen, key, legalMoves, apply, status, perft, inCheck, bot, sqName, START };
  })();

  // =====================================================================================
  // CHECKERS (damas, Brazilian rules). 8x8, index = row*8 + col, dark squares where (row+col) is even
  // (a1 is dark). 'w' / 'W' = white man / king (seat 1, rows 0-2, moves first); 'b' / 'B' = black.
  // Men move forward and capture both ways; kings fly; the capture taking the most pieces is
  // mandatory; captured pieces leave only at the end of the move; a man promotes only if it ends there.
  // =====================================================================================
  const Checkers = (function () {
    const DIRS = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
    const colorOf = (p) => (!p ? null : p.toLowerCase());
    const isKing = (p) => p === 'W' || p === 'B';
    const other = (c) => (c === 'w' ? 'b' : 'w');
    const dark = (s) => (Math.floor(s / 8) + (s % 8)) % 2 === 0;

    function init() {
      const board = new Array(64).fill('');
      for (let s = 0; s < 64; s++) {
        if (!dark(s)) continue;
        const r = Math.floor(s / 8);
        if (r <= 2) board[s] = 'w';
        else if (r >= 5) board[s] = 'b';
      }
      return fromBoard(board, 'w');
    }
    function fromBoard(board, turn) {
      const g = { board, turn, quiet: 0, history: [], last: null };
      g.history.push(key(g));
      return g;
    }
    function key(g) { return g.board.map((p) => p || '.').join('') + g.turn; }

    // All capture sequences for the piece on `from`: [{ path: [from, ...landings], caps: [...] }]
    function captures(board, from) {
      const piece = board[from], me = colorOf(piece), king = isKing(piece);
      const out = [];
      const b = board.slice();
      b[from] = '';
      (function dfs(sq, path, caps) {
        let extended = false;
        const r = Math.floor(sq / 8), c = sq % 8;
        for (const [dr, dc] of DIRS) {
          let rr = r + dr, cc = c + dc;
          if (king) while (inside(rr, cc) && !b[rr * 8 + cc]) { rr += dr; cc += dc; }
          if (!inside(rr, cc)) continue;
          const mid = rr * 8 + cc;
          if (!b[mid] || colorOf(b[mid]) === me || caps.includes(mid)) continue;
          let lr = rr + dr, lc = cc + dc;
          while (inside(lr, lc) && !b[lr * 8 + lc]) {
            const land = lr * 8 + lc;
            extended = true;
            dfs(land, path.concat([land]), caps.concat([mid]));
            if (!king) break;
            lr += dr; lc += dc;
          }
        }
        if (!extended && caps.length) out.push({ path, caps });
      })(from, [from], []);
      return out;
    }

    function legalMoves(g) {
      const { board, turn } = g;
      let caps = [];
      const quiet = [];
      for (let s = 0; s < 64; s++) {
        if (colorOf(board[s]) !== turn) continue;
        caps = caps.concat(captures(board, s));
        const r = Math.floor(s / 8), c = s % 8, king = isKing(board[s]);
        for (const [dr, dc] of DIRS) {
          if (!king && dr !== (turn === 'w' ? 1 : -1)) continue;
          let rr = r + dr, cc = c + dc;
          while (inside(rr, cc) && !board[rr * 8 + cc]) {
            quiet.push({ path: [s, rr * 8 + cc], caps: [] });
            if (!king) break;
            rr += dr; cc += dc;
          }
        }
      }
      if (caps.length) {
        const max = Math.max(...caps.map((m) => m.caps.length));
        return caps.filter((m) => m.caps.length === max);
      }
      return quiet;
    }

    function make(g, m) {
      const board = g.board.slice();
      const from = m.path[0], to = m.path[m.path.length - 1];
      let p = board[from];
      board[from] = '';
      for (const c of m.caps) board[c] = '';
      const lastRow = g.turn === 'w' ? 7 : 0;
      let promoted = false;
      if (!isKing(p) && Math.floor(to / 8) === lastRow) { p = p.toUpperCase(); promoted = true; }
      board[to] = p;
      const kingQuiet = isKing(g.board[from]) && !m.caps.length;
      return { board, turn: other(g.turn), quiet: kingQuiet ? g.quiet + 1 : 0, history: g.history,
        last: { path: m.path.slice(), caps: m.caps.slice(), promoted } };
    }

    const samePath = (a, b) => Array.isArray(b) && a.length === b.length && a.every((x, i) => x === b[i]);
    function apply(g, move) {
      if (!move || !Array.isArray(move.path)) return null;
      const m = legalMoves(g).find((x) => samePath(x.path, move.path));
      if (!m) return null;
      const n = make(g, m);
      n.history = g.history.concat([key(n)]);
      return n;
    }

    function status(g, legal) {
      const moves = legal || legalMoves(g);
      const side = g.turn === 'w' ? 0 : 1;
      if (!moves.length) return { winner: 1 - side, reason: g.board.some((p) => colorOf(p) === g.turn) ? 'blocked' : 'noPieces' };
      if (g.quiet >= 40) return { winner: null, reason: 'kingMoves' }; // 20 king-only moves each, no capture
      const k = g.history[g.history.length - 1];
      if (g.history.filter((x) => x === k).length >= 3) return { winner: null, reason: 'repetition' };
      return null;
    }

    // ---------- Bot: alpha-beta, depth 4 (forced captures keep the tree small) ----------
    function evaluate(g) {
      let s = 0;
      for (let i = 0; i < 64; i++) {
        const p = g.board[i];
        if (!p) continue;
        const r = Math.floor(i / 8), c = i % 8, mine = colorOf(p) === g.turn;
        let v;
        if (isKing(p)) v = 300;
        else {
          const adv = colorOf(p) === 'w' ? r : 7 - r;
          v = 100 + adv * 4 + (adv === 0 ? 6 : 0) + (c >= 2 && c <= 5 ? 3 : 0);
        }
        s += mine ? v : -v;
      }
      return s;
    }
    function search(g, depth, alpha, beta, budget) {
      const ms = legalMoves(g);
      if (!ms.length) return -10000 - depth;
      if (depth <= 0 && !ms[0].caps.length) return evaluate(g);
      if (budget.n-- <= 0 || depth < -6) return evaluate(g);
      for (const m of ms) {
        const v = -search(make(g, m), depth - 1, -beta, -alpha, budget);
        if (v >= beta) return beta;
        if (v > alpha) alpha = v;
      }
      return alpha;
    }
    function bot(g, rng) {
      const ms = legalMoves(g);
      if (!ms.length) return null;
      const budget = { n: 40000 };
      const seen = new Set(g.history);
      const scored = ms.map((m) => {
        const n = make(g, m);
        let v = -search(n, 3, -Infinity, Infinity, budget);
        if (seen.has(key(n))) v -= 15;
        return { m, v };
      });
      const best = Math.max(...scored.map((x) => x.v));
      const pool = scored.filter((x) => x.v >= best - 4);
      return pool[Math.floor(rng() * pool.length)].m;
    }

    return { init, fromBoard, key, legalMoves, apply, status, bot, dark };
  })();

  // =====================================================================================
  // DOMINOES (dominó). Double-six, 2-4 players, 7 tiles each, draw-then-pass, line play.
  // Round 1 opens with the highest double (or heaviest tile); later rounds the last winner leads.
  // Round winner scores every opponent's remaining pips; a blocked round goes to the lowest hand.
  // Hands are private: only engine + owner's phone ever see them.
  // =====================================================================================
  const Dominoes = (function () {
    const tileKey = (t) => `${t[0]}-${t[1]}`;
    const pips = (h) => h.reduce((s, t) => s + t[0] + t[1], 0);
    const isDouble = (t) => t[0] === t[1];

    function shuffle(arr, rng) {
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
      }
      return arr;
    }

    function init(rng, players, target) {
      const g = { players, target: target || 100, scores: new Array(players).fill(0), round: 0, leader: null, matchWinner: null };
      return deal(g, rng);
    }

    function deal(prev, rng) {
      const g = clone(prev);
      const set = [];
      for (let a = 0; a <= 6; a++) for (let b = a; b <= 6; b++) set.push([a, b]);
      shuffle(set, rng);
      g.hands = [];
      for (let i = 0; i < g.players; i++) g.hands.push(set.splice(0, 7));
      g.boneyard = set;
      g.line = [];
      g.passes = 0;
      g.round += 1;
      g.roundResult = null;
      g.last = null;
      g.mustPlay = null;
      if (g.leader == null) {
        // Highest double opens; with none dealt (possible with 2-3 players), the heaviest tile.
        let best = null;
        g.hands.forEach((h, i) => h.forEach((t) => {
          const score = (isDouble(t) ? 100 : 0) + t[0] + t[1] + t[1] / 10;
          if (!best || score > best.score) best = { i, t, score };
        }));
        g.turn = best.i;
        g.mustPlay = tileKey(best.t);
      } else {
        g.turn = g.leader;
      }
      return g;
    }

    function ends(g) { return g.line.length ? [g.line[0][0], g.line[g.line.length - 1][1]] : null; }

    // Moves for the player to act: [{ tile: 'a-b', side: 'L'|'R' }]
    function playable(g, seat) {
      const out = [];
      const e = ends(g);
      for (const t of g.hands[seat]) {
        const k = tileKey(t);
        if (!e) { if (!g.mustPlay || g.mustPlay === k) out.push({ tile: k, side: 'R' }); continue; }
        if (t[0] === e[0] || t[1] === e[0]) out.push({ tile: k, side: 'L' });
        if (t[0] === e[1] || t[1] === e[1]) out.push({ tile: k, side: 'R' });
      }
      return out;
    }
    function legalMoves(g) {
      if (g.roundResult) return [];
      const plays = playable(g, g.turn);
      if (plays.length) return plays.map((p) => ({ type: 'play', tile: p.tile, side: p.side }));
      return [{ type: g.boneyard.length ? 'draw' : 'pass' }];
    }

    function apply(g, move) {
      if (!move || typeof move !== 'object' || g.roundResult || g.matchWinner != null) return null;
      const legal = legalMoves(g);
      const ok = legal.find((m) => m.type === move.type && (m.type !== 'play' || (m.tile === move.tile && m.side === move.side)));
      if (!ok) return null;
      const n = clone(g);
      const seat = n.turn;
      if (ok.type === 'draw') {
        n.hands[seat].push(n.boneyard.pop());
        n.last = { seat, type: 'draw' };
        return n; // same player keeps drawing until they can play
      }
      if (ok.type === 'pass') {
        n.passes += 1;
        n.last = { seat, type: 'pass' };
        if (n.passes >= n.players) return endRound(n, null);
        n.turn = (seat + 1) % n.players;
        return n;
      }
      const hand = n.hands[seat];
      const idx = hand.findIndex((t) => tileKey(t) === ok.tile);
      const t = hand.splice(idx, 1)[0];
      const e = ends(n);
      let placed;
      if (!e) { placed = [t[0], t[1]]; n.line.push(placed); }
      else if (ok.side === 'L') { placed = t[1] === e[0] ? [t[0], t[1]] : [t[1], t[0]]; n.line.unshift(placed); }
      else { placed = t[0] === e[1] ? [t[0], t[1]] : [t[1], t[0]]; n.line.push(placed); }
      n.mustPlay = null;
      n.passes = 0;
      n.last = { seat, type: 'play', tile: ok.tile, side: ok.side };
      if (!hand.length) return endRound(n, seat);
      n.turn = (seat + 1) % n.players;
      return n;
    }

    function endRound(n, domino) {
      const totals = n.hands.map(pips);
      let winner = domino;
      if (winner == null) {
        const low = Math.min(...totals);
        const lows = totals.map((v, i) => (v === low ? i : -1)).filter((i) => i >= 0);
        winner = lows.length === 1 ? lows[0] : null;
      }
      const points = winner == null ? 0 : totals.reduce((s, v, i) => (i === winner ? s : s + v), 0);
      if (winner != null) { n.scores[winner] += points; n.leader = winner; }
      else n.leader = (n.turn + 1) % n.players;
      n.roundResult = { winner, points, blocked: domino == null, totals, hands: clone(n.hands) };
      if (winner != null && n.scores[winner] >= n.target) n.matchWinner = winner;
      return n;
    }

    function nextRound(g, rng) { return g.roundResult && g.matchWinner == null ? deal(g, rng) : null; }

    function status(g) {
      return g.matchWinner != null ? { winner: g.matchWinner, reason: 'target' } : null;
    }

    // What everyone may see: no hands (counts only), no boneyard contents.
    function publicView(g) {
      const v = clone(g);
      v.handCounts = g.hands.map((h) => h.length);
      v.boneyard = g.boneyard.length;
      delete v.hands;
      delete v.mustPlay; // would reveal a tile in the opener's hand
      if (!g.roundResult) delete v.roundResult;
      return v;
    }

    // Greedy bot: heaviest playable tile; doubles first on ties; prefer keeping ends we can follow.
    function bot(g) {
      const ms = legalMoves(g);
      if (ms[0].type !== 'play') return ms[0];
      const hand = g.hands[g.turn];
      let best = null;
      for (const m of ms) {
        const [a, b] = m.tile.split('-').map(Number);
        const e = ends(g);
        let open; // the value the move leaves exposed on its side
        if (!e) open = [a, b];
        else { const match = m.side === 'L' ? e[0] : e[1]; open = [a === match ? b : a]; }
        const rest = hand.filter((t) => tileKey(t) !== m.tile);
        const follow = rest.filter((t) => open.some((v) => t[0] === v || t[1] === v)).length;
        const score = (a + b) * 10 + (a === b ? 15 : 0) + follow * 4;
        if (!best || score > best.score) best = { m, score };
      }
      return best.m;
    }

    return { init, legalMoves, playable, apply, nextRound, status, publicView, bot, tileKey, pips, ends };
  })();

  // =====================================================================================
  // BACKGAMMON (gamão). pts[0..23]: +n white checkers, -n black. White (seat 1) moves 23 -> 0 and
  // bears off below 0 (home = 0..5); black moves 0 -> 23 and bears off past 23 (home = 18..23).
  // A turn uses as many dice as possible (doubles = 4 moves); if only one die can be played, the
  // larger one must be. Single game: 1 point, gammon 2, backgammon 3. Doubling cube: M2.
  // =====================================================================================
  const Backgammon = (function () {
    const sign = (c) => (c === 'w' ? 1 : -1);
    const other = (c) => (c === 'w' ? 'b' : 'w');
    const rollDie = (rng) => 1 + Math.floor(rng() * 6);

    function init(rng) {
      const pts = new Array(24).fill(0);
      pts[23] = 2; pts[12] = 5; pts[7] = 3; pts[5] = 5;
      pts[0] = -2; pts[11] = -5; pts[16] = -3; pts[18] = -5;
      // Opening roll: one die each, re-roll ties; the higher die moves first with both dice.
      let a, b;
      do { a = rollDie(rng); b = rollDie(rng); } while (a === b);
      const g = { pts, bar: { w: 0, b: 0 }, off: { w: 0, b: 0 }, turn: a > b ? 'w' : 'b', dice: [], rolled: [], last: null, steps: [], opening: [a, b] };
      setDice(g, [a, b]);
      return g;
    }
    function setDice(g, d) {
      g.rolled = d.slice();
      g.dice = d[0] === d[1] ? [d[0], d[0], d[0], d[0]] : d.slice();
      g.steps = [];
    }
    const own = (g, c, i) => (c === 'w' ? g.pts[i] > 0 : g.pts[i] < 0);
    function allHome(g, c) {
      if (g.bar[c]) return false;
      for (let i = 0; i < 24; i++) if (own(g, c, i) && (c === 'w' ? i > 5 : i < 18)) return false;
      return true;
    }

    // One checker, one die: -> { from, die, to } or null. from: 'bar' or 0..23; to: 0..23 or 'off'.
    function stepFor(g, c, from, die) {
      if (from === 'bar') {
        if (!g.bar[c]) return null;
      } else {
        if (g.bar[c] || !own(g, c, from)) return null;
      }
      const start = from === 'bar' ? (c === 'w' ? 24 : -1) : from;
      const to = start - sign(c) * die;
      if (to < 0 || to > 23) {
        if (from === 'bar' || !allHome(g, c)) return null;
        const exact = c === 'w' ? to === -1 : to === 24;
        if (!exact) {
          // A higher die bears off only from the furthest-back checker.
          for (let i = 0; i < 24; i++) {
            if (!own(g, c, i)) continue;
            if (c === 'w' ? i > from : i < from) return null;
          }
        }
        return { from, die, to: 'off' };
      }
      const opp = g.pts[to] * sign(c);
      if (opp <= -2) return null;
      return { from, die, to };
    }
    function doStep(g, c, st) {
      const n = { pts: g.pts.slice(), bar: { ...g.bar }, off: { ...g.off }, turn: g.turn, dice: g.dice.slice(), rolled: g.rolled, last: g.last, steps: g.steps.slice(), opening: g.opening };
      const s = sign(c);
      if (st.from === 'bar') n.bar[c] -= 1; else n.pts[st.from] -= s;
      let hit = false;
      if (st.to === 'off') n.off[c] += 1;
      else {
        if (n.pts[st.to] === -s) { n.pts[st.to] = 0; n.bar[other(c)] += 1; hit = true; }
        n.pts[st.to] += s;
      }
      n.dice.splice(n.dice.indexOf(st.die), 1);
      n.steps.push({ from: st.from, to: st.to, die: st.die, hit });
      return n;
    }
    function singleSteps(g) {
      const c = g.turn, out = [], dice = [...new Set(g.dice)];
      const froms = g.bar[c] ? ['bar'] : g.pts.map((_, i) => i).filter((i) => own(g, c, i));
      for (const d of dice) for (const f of froms) { const st = stepFor(g, c, f, d); if (st) out.push(st); }
      return out;
    }
    const posKey = (g) => g.pts.join(',') + '|' + g.bar.w + g.bar.b + '|' + g.off.w + g.off.b + '|' + g.dice.join('');
    // Longest number of dice playable from g.
    function maxDepth(g, memo) {
      if (!g.dice.length || g.off[g.turn] === 15) return 0;
      const k = posKey(g);
      if (memo.has(k)) return memo.get(k);
      let best = 0;
      for (const st of singleSteps(g)) {
        best = Math.max(best, 1 + maxDepth(doStep(g, g.turn, st), memo));
        if (best === g.dice.length) break;
      }
      memo.set(k, best);
      return best;
    }
    // Legal single steps now: those that start a maximal sequence (plus the larger-die rule).
    function legalMoves(g) {
      if (g.winner != null || !g.dice.length) return [];
      const memo = new Map();
      const steps = singleSteps(g);
      const total = maxDepth(g, memo);
      if (!total) return [];
      let ok = steps.filter((st) => 1 + maxDepth(doStep(g, g.turn, st), memo) === total);
      if (total === 1 && g.dice.length === 2 && g.dice[0] !== g.dice[1]) {
        const hi = Math.max(...g.dice);
        const wins = (st) => st.to === 'off' && g.off[g.turn] === 14; // the last checker off ends the game either way
        if (ok.some((st) => st.die === hi)) ok = ok.filter((st) => st.die === hi || wins(st));
      }
      return ok.map((st) => ({ from: st.from, die: st.die, to: st.to }));
    }

    function endTurn(n) {
      n.last = { seat: n.turn === 'w' ? 0 : 1, steps: n.steps, rolled: n.rolled };
      n.turn = other(n.turn);
      n.dice = [];
      n.rolled = [];
      n.steps = [];
      return n;
    }
    function finish(n, c) {
      const o = other(c);
      let points = 1, kind = 'single';
      if (!n.off[o]) {
        points = 2; kind = 'gammon';
        let back = n.bar[o] > 0;
        for (let i = 0; i < 24; i++) if (own(n, o, i) && (c === 'w' ? i <= 5 : i >= 18)) back = true;
        if (back) { points = 3; kind = 'backgammon'; }
      }
      n.winner = c === 'w' ? 0 : 1;
      n.points = points;
      n.kind = kind;
      return n;
    }

    // Moves: { type: 'roll' } when no dice, or { type: 'move', from, die }.
    function apply(g, move, rng) {
      if (!move || typeof move !== 'object' || g.winner != null) return null;
      if (move.type === 'roll') {
        if (g.dice.length) return null;
        const n = clone(g);
        setDice(n, [rollDie(rng), rollDie(rng)]);
        if (!legalMoves(n).length) { n.noMoves = true; return endTurn(n); }
        n.noMoves = false;
        return n;
      }
      if (move.type !== 'move') return null;
      const st = legalMoves(g).find((m) => m.from === move.from && m.die === move.die);
      if (!st) return null;
      let n = doStep(g, g.turn, st);
      n.noMoves = false;
      if (n.off[n.turn] === 15) return finish(endTurnKeep(n), n.turn);
      if (!n.dice.length || !legalMoves(n).length) n = endTurn(n);
      return n;
    }
    function endTurnKeep(n) { n.last = { seat: n.turn === 'w' ? 0 : 1, steps: n.steps, rolled: n.rolled }; n.dice = []; return n; }

    function status(g) {
      return g.winner != null ? { winner: g.winner, reason: g.kind, points: g.points } : null;
    }
    function pip(g, c) {
      let s = g.bar[c] * 25;
      for (let i = 0; i < 24; i++) if (own(g, c, i)) s += Math.abs(g.pts[i]) * (c === 'w' ? i + 1 : 24 - i);
      return s;
    }

    // ---------- Bot: enumerate every full play, score the end position ----------
    function evaluate(g, c) {
      const o = other(c), s = sign(c);
      let v = pip(g, o) - pip(g, c) + g.off[c] * 6;
      // Farthest opposing checker (in our direction of travel): blots beyond it are safe.
      let oppBack = -1;
      for (let i = 0; i < 24; i++) if (own(g, o, i)) oppBack = c === 'w' ? Math.min(oppBack < 0 ? 99 : oppBack, i) : Math.max(oppBack, i);
      for (let i = 0; i < 24; i++) {
        const n = g.pts[i] * s;
        if (n >= 2) v += (c === 'w' ? i <= 5 : i >= 18) ? 7 : 3;
        if (n === 1) {
          const exposed = g.bar[o] > 0 || (c === 'w' ? oppBack >= 0 && oppBack < i : oppBack > i);
          if (exposed) v -= 8 + (c === 'w' ? 23 - i : i) * 0.4; // a hit far along costs more
        }
      }
      return v;
    }
    function bot(g, rng) {
      if (!g.dice.length) return { type: 'roll' };
      const c = g.turn;
      const ends = new Map();
      (function dfs(s, first) {
        const ms = legalMoves(s);
        if (!ms.length) { const k = posKey(s); if (!ends.has(k)) ends.set(k, { first, v: evaluate(s, c) }); return; }
        for (const m of ms) dfs(doStep(s, c, stepFor(s, c, m.from, m.die)), first || m);
      })(g, null);
      let best = null;
      for (const e of ends.values()) if (e.first && (!best || e.v > best.v || (e.v === best.v && rng() < 0.5))) best = e;
      return best ? { type: 'move', from: best.first.from, die: best.first.die } : null;
    }

    return { init, legalMoves, apply, status, bot, pip, allHome, stepFor };
  })();

  // =====================================================================================
  // TRILHA (Nine Men's Morris). 24 points: index = ring*8 + p, ring 0 outer .. 2 inner,
  // p clockwise from the top-left corner (0 TL, 1 TM, 2 TR, 3 MR, 4 BR, 5 BM, 6 BL, 7 ML).
  // 9 pieces each: place them all, then move to an adjacent point (fly at 3 pieces).
  // A mill (3 in a row) removes an opposing piece, never one in a mill unless all are.
  // Under 3 pieces or no legal move loses. Draw: threefold repetition or 100 plies without a capture.
  // =====================================================================================
  const Trilha = (function () {
    const ADJ = [];
    for (let i = 0; i < 24; i++) {
      const r = Math.floor(i / 8), p = i % 8;
      const a = [r * 8 + ((p + 1) % 8), r * 8 + ((p + 7) % 8)];
      if (p % 2 === 1) { if (r > 0) a.push(i - 8); if (r < 2) a.push(i + 8); }
      ADJ.push(a);
    }
    const MILLS = [];
    for (let r = 0; r < 3; r++) for (const [x, y, z] of [[0, 1, 2], [2, 3, 4], [4, 5, 6], [6, 7, 0]]) MILLS.push([r * 8 + x, r * 8 + y, r * 8 + z]);
    for (const p of [1, 3, 5, 7]) MILLS.push([p, 8 + p, 16 + p]);
    const MILLS_AT = Array.from({ length: 24 }, (_, i) => MILLS.filter((m) => m.includes(i)));
    const other = (c) => (c === 'w' ? 'b' : 'w');

    function init() {
      const g = { board: new Array(24).fill(''), turn: 'w', hand: { w: 9, b: 9 }, remove: false, quiet: 0, history: [], last: null };
      g.history.push(key(g));
      return g;
    }
    function key(g) { return g.board.map((x) => x || '.').join('') + g.turn + g.hand.w + g.hand.b + (g.remove ? 'R' : ''); }
    const count = (g, c) => g.board.filter((x) => x === c).length;
    const inMill = (board, i) => MILLS_AT[i].some((m) => m.every((s) => board[s] && board[s] === board[i]));

    // Steps: { type: 'place', to } | { type: 'move', from, to } | { type: 'remove', at }
    function legalMoves(g) {
      const c = g.turn, out = [];
      if (g.winner !== undefined) return out;
      if (g.remove) {
        const opp = [];
        g.board.forEach((x, i) => { if (x === other(c)) opp.push(i); });
        const free = opp.filter((i) => !inMill(g.board, i));
        for (const at of free.length ? free : opp) out.push({ type: 'remove', at });
        return out;
      }
      if (g.hand[c] > 0) {
        g.board.forEach((x, i) => { if (!x) out.push({ type: 'place', to: i }); });
        return out;
      }
      const fly = count(g, c) === 3;
      g.board.forEach((x, i) => {
        if (x !== c) return;
        const targets = fly ? g.board.map((y, j) => (y ? -1 : j)).filter((j) => j >= 0) : ADJ[i].filter((j) => !g.board[j]);
        for (const to of targets) out.push({ type: 'move', from: i, to });
      });
      return out;
    }

    function make(g, m) {
      const n = { board: g.board.slice(), turn: g.turn, hand: { ...g.hand }, remove: false, quiet: g.quiet + 1, history: g.history, last: m };
      const c = g.turn;
      if (m.type === 'remove') {
        n.board[m.at] = '';
        n.quiet = 0;
        n.turn = other(c);
        return n;
      }
      let to;
      if (m.type === 'place') { n.board[m.to] = c; n.hand[c] -= 1; to = m.to; }
      else { n.board[m.from] = ''; n.board[m.to] = c; to = m.to; }
      if (inMill(n.board, to)) n.remove = true; // same player removes next
      else n.turn = other(c);
      return n;
    }

    const same = (a, b) => a.type === b.type && a.to === b.to && a.from === b.from && a.at === b.at;
    function apply(g, move) {
      if (!move || typeof move !== 'object') return null;
      const m = legalMoves(g).find((x) => same(x, move));
      if (!m) return null;
      const n = make(g, m);
      n.history = g.history.concat([key(n)]);
      const st = status(n);
      if (st) n.winner = st.winner;
      return n;
    }

    function status(g) {
      if (g.remove) return null;
      const c = g.turn;
      for (const x of ['w', 'b']) if (g.hand[x] === 0 && count(g, x) < 3) return { winner: x === 'w' ? 1 : 0, reason: 'fewPieces' };
      if (!legalMoves(Object.assign({}, g, { winner: undefined })).length) return { winner: c === 'w' ? 1 : 0, reason: 'blocked' };
      if (g.quiet >= 100) return { winner: null, reason: 'noCapture' };
      const k = g.history[g.history.length - 1];
      if (g.hand.w + g.hand.b === 0 && g.history.filter((x) => x === k).length >= 3) return { winner: null, reason: 'repetition' };
      return null;
    }

    // ---------- Bot: alpha-beta over full turns (a step plus its removal) ----------
    function turns(g) {
      const out = [];
      for (const m of legalMoves(g)) {
        const n = make(g, m);
        if (n.remove) for (const r of legalMoves(n)) out.push({ steps: [m, r], end: make(n, r) });
        else out.push({ steps: [m], end: n });
      }
      return out;
    }
    function evaluate(g, c) {
      const o = other(c);
      let v = (count(g, c) + g.hand[c] - count(g, o) - g.hand[o]) * 100;
      for (const m of MILLS) {
        const mine = m.filter((s) => g.board[s] === c).length, theirs = m.filter((s) => g.board[s] === o).length;
        if (mine === 2 && !theirs) v += 14;
        if (theirs === 2 && !mine) v -= 16;
        if (mine === 3) v += 6;
      }
      if (!g.hand[c] && !g.hand[o]) {
        v += 2 * (legalMoves(Object.assign({}, g, { turn: c, winner: undefined })).length - legalMoves(Object.assign({}, g, { turn: o, winner: undefined })).length);
      }
      return v;
    }
    function search(g, depth, alpha, beta, budget) {
      const st = status(g);
      if (st) return st.winner == null ? 0 : (st.winner === (g.turn === 'w' ? 0 : 1) ? 10000 + depth : -10000 - depth);
      if (depth === 0 || budget.n-- <= 0) return evaluate(g, g.turn);
      for (const t of turns(g)) {
        const v = -search(t.end, depth - 1, -beta, -alpha, budget);
        if (v >= beta) return beta;
        if (v > alpha) alpha = v;
      }
      return alpha;
    }
    function bot(g, rng) {
      const ms = legalMoves(g);
      if (!ms.length) return null;
      if (g.remove) { // removal right after our mill: pick the one that hurts most
        let best = null;
        for (const m of ms) { const v = -search(make(g, m), 1, -Infinity, Infinity, { n: 4000 }); if (!best || v > best.v) best = { m, v }; }
        return best.m;
      }
      const budget = { n: 30000 };
      const scored = turns(g).map((t) => ({ m: t.steps[0], v: -search(t.end, 2, -Infinity, Infinity, budget) }));
      const top = Math.max(...scored.map((x) => x.v));
      const pool = scored.filter((x) => x.v >= top - 3);
      return pool[Math.floor(rng() * pool.length)].m;
    }

    return { init, legalMoves, apply, status, bot, ADJ, MILLS, inMill };
  })();

  // =====================================================================================
  // BATALHA NAVAL. Square board (8..30), fleet scaled to the size, 2-4 players.
  // Setup is simultaneous and private: each seat builds a layout (ships may not touch, even
  // diagonally) and marks ready. Battle: one shot per turn at a chosen opponent; a player whose
  // ships are all sunk is out; last one afloat wins. Shots and sunk ships are public; afloat ships
  // are known only to their owner.
  // =====================================================================================
  const Naval = (function () {
    const SIZES = [8, 10, 15, 20, 30];
    const FLEETS = {
      8: [4, 3, 3, 2], 10: [5, 4, 3, 3, 2], 15: [5, 4, 4, 3, 3, 3, 2, 2],
      20: [6, 5, 4, 4, 3, 3, 3, 2, 2, 2], 30: [6, 6, 5, 5, 4, 4, 4, 3, 3, 3, 3, 2, 2, 2, 2]
    };
    function init(players, size) {
      const n = SIZES.includes(size) ? size : 10;
      return {
        size: n, fleet: FLEETS[n].slice(), players, phase: 'setup', turn: 0,
        layouts: Array.from({ length: players }, () => FLEETS[n].map(() => null)), // [{cells}] per ship, null = not placed
        ready: new Array(players).fill(false),
        shots: Array.from({ length: players }, () => '.'.repeat(n * n)), // shots received: '.', 'o' miss, 'x' hit
        alive: new Array(players).fill(true), last: null, winner: undefined
      };
    }
    function shipCells(n, cell, len, dir) {
      const r = Math.floor(cell / n), c = cell % n, out = [];
      for (let k = 0; k < len; k++) {
        const rr = dir === 'v' ? r + k : r, cc = dir === 'v' ? c : c + k;
        if (rr >= n || cc >= n) return null;
        out.push(rr * n + cc);
      }
      return out;
    }
    // Is placing `cells` legal next to the other ships (no overlap, no touching)?
    function fits(n, ships, cells, skip) {
      const block = new Set();
      ships.forEach((s, i) => {
        if (!s || i === skip) return;
        for (const x of s.cells) {
          const r = Math.floor(x / n), c = x % n;
          for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
            const rr = r + dr, cc = c + dc;
            if (rr >= 0 && rr < n && cc >= 0 && cc < n) block.add(rr * n + cc);
          }
        }
      });
      return cells.every((x) => !block.has(x));
    }
    function randomLayout(n, fleet, rng) {
      for (let attempt = 0; attempt < 200; attempt++) {
        const ships = fleet.map(() => null);
        let ok = true;
        for (let i = 0; i < fleet.length && ok; i++) {
          ok = false;
          for (let t = 0; t < 300; t++) {
            const dir = rng() < 0.5 ? 'h' : 'v';
            const cells = shipCells(n, Math.floor(rng() * n * n), fleet[i], dir);
            if (cells && fits(n, ships, cells, i)) { ships[i] = { cells }; ok = true; break; }
          }
        }
        if (ok) return ships;
      }
      return null;
    }

    // ---------- Setup (seat-scoped, not turn-gated) ----------
    function setupAction(g, seat, a, rng) {
      if (g.phase !== 'setup' || seat < 0 || seat >= g.players || g.ready[seat] && a.type !== 'unready') return null;
      const n = clone(g);
      const L = n.layouts[seat];
      switch (a.type) {
        case 'random': n.layouts[seat] = randomLayout(n.size, n.fleet, rng); if (!n.layouts[seat]) return null; break;
        case 'clear': n.layouts[seat] = n.fleet.map(() => null); break;
        case 'remove': if (!Number.isInteger(a.ship) || a.ship < 0 || a.ship >= n.fleet.length || !L[a.ship]) return null; L[a.ship] = null; break;
        case 'place': {
          if (!Number.isInteger(a.ship) || a.ship < 0 || a.ship >= n.fleet.length) return null;
          const cells = shipCells(n.size, a.cell, n.fleet[a.ship], a.dir);
          if (!cells || !fits(n.size, L, cells, a.ship)) return null;
          L[a.ship] = { cells };
          break;
        }
        case 'ready': if (L.some((s) => !s)) return null; n.ready[seat] = true; break;
        case 'unready': if (!n.ready[seat]) return null; n.ready[seat] = false; break;
        default: return null;
      }
      if (n.ready.every(Boolean)) n.phase = 'battle';
      return n;
    }

    function sunkShips(g, p) {
      return g.layouts[p].filter((s) => s.cells.every((x) => g.shots[p][x] === 'x'));
    }
    function legalMoves(g) {
      if (g.phase !== 'battle' || g.winner !== undefined) return [];
      const out = [];
      for (let p = 0; p < g.players; p++) {
        if (p === g.turn || !g.alive[p]) continue;
        for (let x = 0; x < g.size * g.size; x++) if (g.shots[p][x] === '.') out.push({ type: 'shot', target: p, cell: x });
      }
      return out;
    }
    function apply(g, m) {
      if (!m || m.type !== 'shot' || g.phase !== 'battle' || g.winner !== undefined) return null;
      const p = m.target, x = m.cell;
      if (!Number.isInteger(p) || p === g.turn || p < 0 || p >= g.players || !g.alive[p]) return null;
      if (!Number.isInteger(x) || x < 0 || x >= g.size * g.size || g.shots[p][x] !== '.') return null;
      const n = clone(g);
      const ship = n.layouts[p].find((s) => s.cells.includes(x));
      n.shots[p] = n.shots[p].slice(0, x) + (ship ? 'x' : 'o') + n.shots[p].slice(x + 1);
      let result = ship ? 'hit' : 'miss';
      if (ship && ship.cells.every((c) => n.shots[p][c] === 'x')) result = 'sunk';
      if (n.layouts[p].every((s) => s.cells.every((c) => n.shots[p][c] === 'x'))) { n.alive[p] = false; result = 'out'; }
      n.last = { seat: g.turn, target: p, cell: x, result, len: ship ? ship.cells.length : 0 };
      const left = n.alive.map((a, i) => (a ? i : -1)).filter((i) => i >= 0);
      if (left.length === 1) { n.winner = left[0]; return n; }
      do { n.turn = (n.turn + 1) % n.players; } while (!n.alive[n.turn]);
      return n;
    }
    function status(g) { return g.winner !== undefined ? { winner: g.winner, reason: 'fleetSunk' } : null; }

    // Public: shots, sunk ships, ready flags. Never an afloat ship.
    function publicView(g) {
      return {
        size: g.size, fleet: g.fleet, players: g.players, phase: g.phase, turn: g.turn, ready: g.ready, alive: g.alive,
        shots: g.shots, last: g.last,
        sunk: g.layouts.map((L, p) => (g.phase === 'battle' ? sunkShips(g, p).map((s) => s.cells) : [])),
        placed: g.layouts.map((L) => L.filter(Boolean).length)
      };
    }

    // Bot: finish wounded ships first (extend a line of hits), else hunt on a parity grid.
    function bot(g, rng) {
      const ms = legalMoves(g);
      if (!ms.length) return null;
      const n = g.size;
      const sunkCells = new Set();
      for (let p = 0; p < g.players; p++) if (g.phase === 'battle') sunkShips(g, p).forEach((s) => s.cells.forEach((c) => sunkCells.add(`${p}:${c}`)));
      const targets = [];
      for (let p = 0; p < g.players; p++) {
        if (p === g.turn || !g.alive[p]) continue;
        const open = (x) => x >= 0 && x < n * n && g.shots[p][x] === '.';
        for (let x = 0; x < n * n; x++) {
          if (g.shots[p][x] !== 'x' || sunkCells.has(`${p}:${x}`)) continue;
          const r = Math.floor(x / n), c = x % n;
          const horiz = (c > 0 && g.shots[p][x - 1] === 'x' && !sunkCells.has(`${p}:${x - 1}`)) || (c < n - 1 && g.shots[p][x + 1] === 'x' && !sunkCells.has(`${p}:${x + 1}`));
          const vert = (r > 0 && g.shots[p][x - n] === 'x' && !sunkCells.has(`${p}:${x - n}`)) || (r < n - 1 && g.shots[p][x + n] === 'x' && !sunkCells.has(`${p}:${x + n}`));
          const cand = [];
          if (!vert) { if (c > 0) cand.push(x - 1); if (c < n - 1) cand.push(x + 1); }
          if (!horiz) { if (r > 0) cand.push(x - n); if (r < n - 1) cand.push(x + n); }
          for (const y of cand) if (open(y)) targets.push({ type: 'shot', target: p, cell: y, w: horiz || vert ? 3 : 1 });
        }
      }
      if (targets.length) {
        const top = Math.max(...targets.map((t) => t.w));
        const pool = targets.filter((t) => t.w === top);
        const t = pool[Math.floor(rng() * pool.length)];
        return { type: 'shot', target: t.target, cell: t.cell };
      }
      const parity = ms.filter((m) => (Math.floor(m.cell / n) + (m.cell % n)) % 2 === 0);
      const pool = parity.length ? parity : ms;
      return pool[Math.floor(rng() * pool.length)];
    }

    return { init, SIZES, FLEETS, setupAction, randomLayout, legalMoves, apply, status, publicView, bot, shipCells, fits, sunkShips };
  })();

  // =====================================================================================
  // CAMPO MINADO (Minesweeper). Mines are placed at deal time; a zero-region is pre-opened so
  // every player in a race starts from the same safe spot. Cells: mines[] (secret), open[] (0/1),
  // flag[] (0/1). view(): '#' hidden, 'F' flag, '0'-'8' open, '*' the mine that blew, 'm' mines shown at the end.
  // =====================================================================================
  const Minas = (function () {
    const LEVELS = { easy: [8, 8, 10], medium: [12, 12, 24], hard: [16, 16, 40] };
    function neighbours(b, i) {
      const r = Math.floor(i / b.cols), c = i % b.cols, out = [];
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        if (!dr && !dc) continue;
        const rr = r + dr, cc = c + dc;
        if (rr >= 0 && rr < b.rows && cc >= 0 && cc < b.cols) out.push(rr * b.cols + cc);
      }
      return out;
    }
    function deal(level, rng) {
      const [rows, cols, mines] = LEVELS[level] || LEVELS.easy;
      const b = { rows, cols, mines: new Array(rows * cols).fill(0), num: [], open: new Array(rows * cols).fill(0), flag: new Array(rows * cols).fill(0), boom: -1, done: null, count: mines };
      // Keep a 3x3 around the start free, so it opens a region.
      const start = Math.floor(rows / 2) * cols + Math.floor(cols / 2) + Math.floor(rng() * 3) - 1;
      const safe = new Set([start].concat(neighbours(b, start)));
      let placed = 0;
      while (placed < mines) { const i = Math.floor(rng() * rows * cols); if (!b.mines[i] && !safe.has(i)) { b.mines[i] = 1; placed++; } }
      b.num = b.mines.map((m, i) => neighbours(b, i).filter((j) => b.mines[j]).length);
      flood(b, start);
      return b;
    }
    function flood(b, i) {
      const stack = [i];
      while (stack.length) {
        const x = stack.pop();
        if (b.open[x] || b.flag[x]) continue;
        b.open[x] = 1;
        if (!b.num[x] && !b.mines[x]) for (const y of neighbours(b, x)) if (!b.open[y]) stack.push(y);
      }
    }
    const cleared = (b) => b.open.every((o, i) => o || b.mines[i]);
    // a: { type: 'reveal' | 'flag', cell } -> { board, result: 'ok' | 'boom' | 'cleared' } or null
    function act(b0, a) {
      if (!a || b0.done || !Number.isInteger(a.cell) || a.cell < 0 || a.cell >= b0.rows * b0.cols) return null;
      const b = clone(b0), i = a.cell;
      if (a.type === 'flag') {
        if (b.open[i]) return null;
        b.flag[i] = b.flag[i] ? 0 : 1;
        return { board: b, result: 'ok' };
      }
      if (a.type !== 'reveal' || b.flag[i]) return null;
      let targets;
      if (b.open[i]) { // chord: a number with all its flags placed opens the rest
        const nb = neighbours(b, i);
        if (!b.num[i] || nb.filter((j) => b.flag[j]).length !== b.num[i]) return null;
        targets = nb.filter((j) => !b.open[j] && !b.flag[j]);
        if (!targets.length) return null;
      } else targets = [i];
      for (const t of targets) {
        if (b.mines[t]) { b.boom = t; b.done = 'boom'; b.open[t] = 1; return { board: b, result: 'boom' }; }
        flood(b, t);
      }
      if (cleared(b)) { b.done = 'cleared'; return { board: b, result: 'cleared' }; }
      return { board: b, result: 'ok' };
    }
    const revealed = (b) => b.open.reduce((s, o, i) => s + (o && !b.mines[i] ? 1 : 0), 0);
    function view(b, showMines) {
      let s = '';
      for (let i = 0; i < b.rows * b.cols; i++) {
        if (i === b.boom || (b.open[i] && b.mines[i])) s += '*';
        else if (b.open[i]) s += String(b.num[i]);
        else if ((showMines || b.done) && b.mines[i]) s += b.flag[i] ? 'F' : 'm';
        else s += b.flag[i] ? 'F' : '#';
      }
      return { rows: b.rows, cols: b.cols, count: b.count, cells: s, done: b.done, revealed: revealed(b), safe: b.rows * b.cols - b.count };
    }
    // Bot: certain moves from single-number logic, else the hidden cell with the lowest local risk.
    function bot(b, rng, noFlags) {
      const v = view(b).cells, n = b.rows * b.cols;
      const hidden = (j) => v[j] === '#', flagged = (j) => v[j] === 'F';
      for (let i = 0; i < n; i++) {
        if (!/[1-8]/.test(v[i])) continue;
        const nb = neighbours(b, i), h = nb.filter(hidden), f = nb.filter(flagged), k = Number(v[i]);
        if (h.length && f.length === k) return { type: 'reveal', cell: h[0] };
        if (h.length && h.length + f.length === k && !noFlags) return { type: 'flag', cell: h[0] };
      }
      let best = null;
      for (let i = 0; i < n; i++) {
        if (!hidden(i)) continue;
        let risk = 0.2 + rng() * 0.05;
        for (const j of neighbours(b, i)) if (/[1-8]/.test(v[j])) {
          const nb = neighbours(b, j);
          risk = Math.max(risk, (Number(v[j]) - nb.filter(flagged).length) / Math.max(1, nb.filter(hidden).length));
        }
        if (!best || risk < best.risk) best = { i, risk };
      }
      return best ? { type: 'reveal', cell: best.i } : null;
    }
    return { LEVELS, deal, act, view, bot, revealed, neighbours };
  })();

  // =====================================================================================
  // RESTA 1 (peg solitaire, English cross). 7x7 grid, 33 holes, centre empty at the start.
  // A peg jumps an orthogonal neighbour into an empty hole two away; the jumped peg is removed.
  // Solved with one peg left (a perfect finish leaves it in the centre).
  // =====================================================================================
  const Resta1 = (function () {
    const ON = (i) => { const r = Math.floor(i / 7), c = i % 7; return (r >= 2 && r <= 4) || (c >= 2 && c <= 4); };
    function deal() { return { pegs: Array.from({ length: 49 }, (_, i) => (ON(i) && i !== 24 ? 1 : 0)), last: null, done: null }; }
    function moves(b) {
      const out = [];
      for (let i = 0; i < 49; i++) {
        if (!b.pegs[i]) continue;
        const r = Math.floor(i / 7), c = i % 7;
        for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const r2 = r + 2 * dr, c2 = c + 2 * dc;
          if (r2 < 0 || r2 > 6 || c2 < 0 || c2 > 6) continue;
          const over = (r + dr) * 7 + c + dc, to = r2 * 7 + c2;
          if (ON(to) && b.pegs[over] && !b.pegs[to]) out.push({ from: i, over, to });
        }
      }
      return out;
    }
    const left = (b) => b.pegs.reduce((s, p) => s + p, 0);
    function act(b0, a) {
      if (!a || b0.done) return null;
      const m = moves(b0).find((x) => x.from === a.from && x.to === a.to);
      if (!m) return null;
      const b = clone(b0);
      b.pegs[m.from] = 0; b.pegs[m.over] = 0; b.pegs[m.to] = 1;
      b.last = m;
      let result = 'ok';
      if (!moves(b).length) { b.done = left(b) === 1 ? 'solved' : 'stuck'; result = b.done; }
      return { board: b, result };
    }
    function view(b) { return { pegs: b.pegs, last: b.last, done: b.done, left: left(b), canMove: moves(b).length > 0 }; }
    // Bot: prefer moves that keep the most follow-ups and pull pegs toward the centre.
    function bot(b, rng) {
      const ms = moves(b);
      if (!ms.length) return null;
      let best = null;
      for (const m of ms) {
        const n = act(b, m).board;
        const r = Math.floor(m.to / 7), c = m.to % 7;
        const v = moves(n).length * 2 - (Math.abs(r - 3) + Math.abs(c - 3)) + rng();
        if (!best || v > best.v) best = { m, v };
      }
      return { from: best.m.from, to: best.m.to };
    }
    return { ON, deal, moves, act, view, bot, left };
  })();

  // =====================================================================================
  // GameEngine: lobby, seats, turn gating, bots, phone payloads.
  // =====================================================================================
  const GAMES = ['chess', 'checkers', 'trilha', 'dominoes', 'backgammon', 'naval', 'minas', 'resta1'];
  const PUZZLES = { minas: Minas, resta1: Resta1 };
  const MODES = ['coop', 'race', 'turns'];
  const TIMER_OPTIONS = [0, 30, 60, 90, 120]; // seconds per turn; 0 = off
  const DEFAULT_TIMER = { naval: 60 };
  // Seeded RNG so every board in a race is identical.
  const seeded = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const SEATS = { chess: [2, 2], checkers: [2, 2], trilha: [2, 2], dominoes: [2, 4], backgammon: [2, 2], naval: [2, 4], minas: [1, 4], resta1: [1, 4] };
  const MAX_SEATS = 4;
  const NAME_MAX = 18;
  const TARGETS = [50, 100, 150];
  const MODULES = { chess: Chess, checkers: Checkers, trilha: Trilha, dominoes: Dominoes, backgammon: Backgammon, naval: Naval };
  const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;

  class GameEngine {
    constructor({ onChange, random, now } = {}) {
      this.onChange = onChange || (() => {});
      this.random = random || Math.random;
      this.now = now || (() => Date.now());
      this.events = []; // sound/feedback events for the main screen: { name, arg }
      this.seq = 0;
      this.state = {
        phase: 'lobby', // 'lobby' | 'playing' | 'over'
        seats: [this.makeSeat(1, false), this.makeSeat(2, true)],
        settings: { lang: 'pt', game: 'chess', target: 100, navalSize: 10, mode: 'race', level: 'easy', timers: {} },
        clock: { seat: -1, deadline: null, left: null }, // turn timer
        paused: false,
        game: null,
        result: null, // { winner: seat index | null, reason, points? }
        drawOffer: null, // seat index that offered a draw (chess, checkers)
        moves: 0
      };
    }

    makeSeat(n, isBot) {
      return { id: `p${n}`, name: this.defaultName(n, isBot), isBot, connected: false };
    }

    defaultName(n, isBot) {
      const en = this.state && this.state.settings.lang === 'en';
      return `${isBot ? 'Bot' : en ? 'Player' : 'Jogador'} ${n}`;
    }
    isDefaultName(name) { return /^(Bot|Jogador|Player) \d+$/.test(name); }

    emit(name, arg) { this.events.push({ name, arg }); if (this.events.length > 20) this.events.shift(); }
    drainEvents() { const e = this.events; this.events = []; return e; }
    // Turn one applied move into feedback events (sounds), per game.
    moveFx(prev, next, move) {
      const l = next.last || {};
      switch (this.kind) {
        case 'chess':
          if (l.promo) this.emit('promote');
          else if (l.flag === 'O-O' || l.flag === 'O-O-O') this.emit('castle');
          else if (l.capture) this.emit('capture');
          else this.emit('move');
          if (l.check) this.emit('check');
          break;
        case 'checkers':
          if (l.caps && l.caps.length) this.emit('jump', l.caps.length); else this.emit('stone');
          if (l.promoted) this.emit('crown');
          break;
        case 'trilha':
          this.emit(move.type === 'remove' ? 'remove' : move.type === 'place' ? 'place' : 'move');
          if (next.remove) this.emit('mill');
          break;
        case 'dominoes':
          this.emit(move.type === 'draw' ? 'drawTile' : move.type === 'pass' ? 'knock' : 'clack');
          if (next.roundResult && !prev.roundResult) this.emit('round');
          break;
        case 'backgammon': {
          if (move.type === 'roll') { this.emit('dice'); if (next.noMoves) this.emit('noMoves'); break; }
          const steps = next.steps && next.steps.length ? next.steps : (next.last && next.last.steps) || [];
          const st = steps[steps.length - 1] || {};
          this.emit(st.hit ? 'hit' : st.to === 'off' ? 'bearOff' : 'checker');
          break;
        }
        case 'naval':
          this.emit('fire');
          this.emit({ miss: 'splash', hit: 'boom', sunk: 'sunk', out: 'fleetOut' }[l.result] || 'splash');
          break;
        default:
      }
    }

    changed() {
      this.syncClock();
      this.seq += 1;
      this.onChange(this.state);
    }

    // ---------- Turn timer and pause ----------
    get turnSeconds() {
      const t = this.state.settings.timers[this.kind];
      return t != null ? t : (DEFAULT_TIMER[this.kind] || 0);
    }
    // A new turn (the side to act changed) restarts the clock; anything else leaves it running.
    syncClock() {
      const c = this.state.clock, a = this.activeIndex(), secs = this.turnSeconds;
      if (this.state.phase !== 'playing' || a < 0 || !secs) { c.seat = a; c.deadline = null; c.left = null; return; }
      if (c.seat !== a || (c.deadline == null && c.left == null)) {
        c.seat = a;
        if (this.state.paused) { c.deadline = null; c.left = secs * 1000; } else { c.deadline = this.now() + secs * 1000; c.left = null; }
      }
    }
    timeLeftMs() {
      const c = this.state.clock;
      if (c.deadline != null) return Math.max(0, c.deadline - this.now());
      return c.left;
    }
    pause() {
      if (this.state.phase !== 'playing' || this.state.paused) return false;
      const c = this.state.clock;
      if (c.deadline != null) { c.left = Math.max(0, c.deadline - this.now()); c.deadline = null; }
      this.state.paused = true;
      this.emit('pause');
      this.changed();
      return true;
    }
    resume() {
      if (!this.state.paused) return false;
      const c = this.state.clock;
      if (c.left != null) { c.deadline = this.now() + c.left; c.left = null; }
      this.state.paused = false;
      this.emit('resume');
      this.changed();
      return true;
    }
    // Called by the main screen every second: an expired turn is played for the player (the bot's choice).
    tick() {
      const c = this.state.clock;
      if (this.state.phase !== 'playing' || this.state.paused || c.deadline == null || this.now() < c.deadline) return false;
      const a = this.activeSeat();
      if (!a) return false;
      this.state.lastTimeout = this.seatIndex(a.id);
      this.emit('timeout');
      let guard = 0;
      while (this.activeSeat() === a && this.state.phase === 'playing' && guard++ < 12) {
        const m = this.botMoveFor(this.seatIndex(a.id));
        if (!m || !this.act(a.id, m)) break;
      }
      return true;
    }
    botMoveFor(i) {
      const g = this.state.game;
      if (PUZZLES[this.kind]) return PUZZLES[this.kind].bot(g.boards[g.mode === 'race' ? i : 0], this.random, true);
      return MODULES[this.kind].bot(g, this.random);
    }

    getSeat(id) { return this.state.seats.find((s) => s.id === id) || null; }
    seatIndex(id) { return this.state.seats.findIndex((s) => s.id === id); }
    get kind() { return this.state.settings.game; }

    // Index of the seat to act, or -1.
    activeIndex() {
      const g = this.state.game;
      if (this.state.phase !== 'playing' || !g) return -1;
      switch (this.kind) {
        case 'chess': case 'checkers': case 'trilha': case 'backgammon': return g.turn === 'w' ? 0 : 1;
        case 'dominoes': return g.roundResult ? -1 : g.turn;
        case 'naval': return g.phase === 'battle' && g.winner === undefined ? g.turn : -1;
        case 'minas': case 'resta1': return g.mode === 'turns' ? g.turn : -1;
        default: return -1;
      }
    }
    activeSeat() { const i = this.activeIndex(); return i >= 0 ? this.state.seats[i] : null; }
    isActorsTurn(seatId) { const a = this.activeSeat(); return Boolean(a && a.id === seatId); }

    // ---------- Lobby (main screen only; phones can't call these) ----------
    setGame(kind) {
      if (this.state.phase !== 'lobby' || !GAMES.includes(kind)) return false;
      this.state.settings.game = kind;
      const [min, max] = SEATS[kind];
      if (this.state.seats.length > max) this.state.seats = this.state.seats.slice(0, max);
      while (this.state.seats.length < min) this.pushSeat(true); // e.g. back from a solo puzzle: the rival comes back as a bot
      this.fitMode();
      this.changed();
      return true;
    }

    pushSeat(isBot) {
      let n = 1;
      while (this.getSeat(`p${n}`)) n += 1;
      this.state.seats.push(this.makeSeat(n, Boolean(isBot)));
    }

    // Puzzle mode follows the table: one player -> solo (and back to the previous mode when players return).
    fitMode() {
      const st = this.state.settings;
      if (this.state.seats.length < 2) {
        if (st.mode !== 'coop') { st.modeBefore = st.mode; st.mode = 'coop'; }
      } else if (st.modeBefore) {
        st.mode = st.modeBefore;
        st.modeBefore = null;
      }
    }

    addSeat(isBot) {
      const [, max] = SEATS[this.kind];
      if (this.state.phase !== 'lobby' || this.state.seats.length >= max) return false;
      this.pushSeat(isBot);
      this.fitMode();
      this.changed();
      return true;
    }

    removeSeat(seatId) {
      const [min] = SEATS[this.kind];
      if (this.state.phase !== 'lobby') return false;
      if (this.state.seats.length <= min) {
        // The game needs this seat: a removed person is replaced by a bot (you vs the computer).
        const s = this.getSeat(seatId);
        return s && !s.isBot ? this.setSeatType(seatId, true) : false;
      }
      const before = this.state.seats.length;
      this.state.seats = this.state.seats.filter((s) => s.id !== seatId);
      this.fitMode();
      if (this.state.seats.length !== before) this.changed();
      return this.state.seats.length !== before;
    }

    // Swap the first two seats (who plays white / starts).
    swapSides() {
      if (this.state.phase !== 'lobby') return false;
      const s = this.state.seats;
      [s[0], s[1]] = [s[1], s[0]];
      this.changed();
      return true;
    }

    setSeatType(seatId, isBot) {
      const s = this.getSeat(seatId);
      if (!s || this.state.phase !== 'lobby') return false;
      s.isBot = Boolean(isBot);
      if (this.isDefaultName(s.name)) s.name = this.defaultName(Number(s.id.slice(1)), s.isBot);
      this.changed();
      return true;
    }

    renameSeat(seatId, name) {
      const s = this.getSeat(seatId);
      if (!s || this.state.phase !== 'lobby' || typeof name !== 'string') return false;
      const clean = name.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
      if (!clean) return false;
      s.name = clean;
      this.changed();
      return true;
    }

    setSeatConnected(seatId, connected) {
      const s = this.getSeat(seatId);
      if (!s || s.connected === Boolean(connected)) return;
      s.connected = Boolean(connected);
      this.changed();
    }

    updateSettings(patch) {
      if (!patch) return;
      if (patch.lang === 'pt' || patch.lang === 'en') {
        this.state.settings.lang = patch.lang;
        for (const s of this.state.seats) if (this.isDefaultName(s.name)) s.name = this.defaultName(Number(s.id.slice(1)), s.isBot);
      }
      if (TARGETS.includes(patch.target) && this.state.phase === 'lobby') this.state.settings.target = patch.target;
      if (Naval.SIZES.includes(patch.navalSize) && this.state.phase === 'lobby') this.state.settings.navalSize = patch.navalSize;
      if (TIMER_OPTIONS.includes(patch.turnSeconds) && this.state.phase === 'lobby') this.state.settings.timers[this.kind] = patch.turnSeconds;
      if (MODES.includes(patch.mode) && this.state.phase === 'lobby' && (patch.mode === 'coop' || this.state.seats.length > 1)) { this.state.settings.mode = patch.mode; this.state.settings.modeBefore = null; }
      if (Minas.LEVELS[patch.level] && this.state.phase === 'lobby') this.state.settings.level = patch.level;
      this.changed();
    }

    // ---------- Game loop ----------
    startGame() {
      const n = this.state.seats.length;
      const [min, max] = SEATS[this.kind];
      if (this.state.phase !== 'lobby' || n < min || n > max) return false;
      if (PUZZLES[this.kind] && this.state.settings.mode === 'turns' && n < 2) return false;
      this.state.game = this.newGame();
      this.state.result = null;
      this.state.drawOffer = null;
      this.state.moves = 0;
      this.state.phase = 'playing';
      this.emit(this.kind === 'dominoes' ? 'shuffle' : 'start');
      this.state.paused = false;
      this.state.clock = { seat: -1, deadline: null, left: null };
      this.state.lastTimeout = null;
      this.changed();
      return true;
    }

    newGame() {
      switch (this.kind) {
        case 'chess': return Chess.init();
        case 'checkers': return Checkers.init();
        case 'trilha': return Trilha.init();
        case 'dominoes': return Dominoes.init(this.random, this.state.seats.length, this.state.settings.target);
        case 'backgammon': return Backgammon.init(this.random);
        case 'naval': return Naval.init(this.state.seats.length, this.state.settings.navalSize);
        case 'minas': case 'resta1': {
          const n = this.state.seats.length, mode = this.state.settings.mode, seed = Math.floor(this.random() * 2 ** 31);
          const deal = () => (this.kind === 'minas' ? Minas.deal(this.state.settings.level, seeded(seed)) : Resta1.deal());
          return { mode, boards: Array.from({ length: mode === 'race' ? n : 1 }, deal), turn: 0, out: new Array(n).fill(false),
            score: new Array(n).fill(0), times: new Array(n).fill(null), start: this.now(), last: null };
        }
        default: return null;
      }
    }

    // Legal moves for the side to act (dominoes and backgammon: as accepted by act()).
    legalMoves() {
      const g = this.state.game;
      if (this.activeIndex() < 0 || PUZZLES[this.kind]) return [];
      if (this.kind === 'backgammon' && !g.dice.length) return [{ type: 'roll' }];
      return MODULES[this.kind].legalMoves(g);
    }

    // ---------- Puzzles (campo minado, resta 1): co-op, race or turns ----------
    canActPuzzle(i) {
      const g = this.state.game;
      if (this.state.phase !== 'playing' || i < 0 || !g || !PUZZLES[this.kind]) return false;
      if (g.mode === 'turns') return g.turn === i && !g.out[i];
      if (g.mode === 'race') return !g.boards[i].done;
      return !g.boards[0].done;
    }
    actPuzzle(seatId, move) {
      if (this.state.paused) return false;
      const i = this.seatIndex(seatId);
      if (!this.canActPuzzle(i)) return false;
      const g = this.state.game, M = PUZZLES[this.kind], bi = g.mode === 'race' ? i : 0;
      const before = this.kind === 'minas' ? Minas.revealed(g.boards[bi]) : 0;
      const res = M.act(g.boards[bi], move);
      if (!res) return false;
      const b = res.board;
      g.boards[bi] = b;
      g.last = { seat: i, move, result: res.result };
      if (this.kind === 'minas') g.score[i] += Math.max(0, Minas.revealed(b) - before);
      if (this.kind === 'minas') {
        if (move.type === 'flag') this.emit('flag');
        else if (res.result === 'boom') this.emit('explode');
        else if (res.result === 'cleared') this.emit('cleared');
        else this.emit('dig', Minas.revealed(b) - before);
      } else this.emit(res.result === 'solved' ? 'solved' : res.result === 'stuck' ? 'stuck' : 'peg');
      this.state.moves += 1;
      if (g.mode === 'race') {
        if (b.done) g.times[i] = this.now() - g.start;
        if (g.boards.every((x) => x.done)) this.finishRace();
      } else if (g.mode === 'coop') {
        if (b.done) this.finish({ winner: null, reason: b.done, team: true, left: this.kind === 'resta1' ? Resta1.left(b) : undefined, time: this.now() - g.start });
      } else if (this.kind === 'minas') {
        if (res.result === 'boom') { g.out[i] = true; b.done = null; b.boom = -1; }
        const alive = g.out.map((o, k) => (o ? -1 : k)).filter((k) => k >= 0);
        if (b.done === 'cleared') {
          const best = Math.max(...alive.map((k) => g.score[k]));
          const top = alive.filter((k) => g.score[k] === best);
          this.finish({ winner: top.length === 1 ? top[0] : null, reason: 'mostCells' });
        } else if (alive.length <= 1 && g.out.length > 1) {
          this.finish({ winner: alive.length ? alive[0] : null, reason: 'lastStanding' });
        } else if (move.type === 'reveal') {
          do { g.turn = (g.turn + 1) % g.out.length; } while (g.out[g.turn]);
        }
      } else { // resta 1 by turns: whoever makes the last possible jump wins
        if (b.done) this.finish({ winner: i, reason: 'lastJump', left: Resta1.left(b) });
        else g.turn = (g.turn + 1) % g.out.length;
      }
      this.changed();
      return true;
    }
    finishRace() {
      const g = this.state.game;
      const rows = g.boards.map((b, k) => ({ seat: k, done: b.done, time: g.times[k],
        score: this.kind === 'minas' ? Minas.revealed(b) : Resta1.left(b) }));
      const good = (r) => (r.done === 'cleared' || r.done === 'solved' ? 0 : 1);
      rows.sort((a, b) => good(a) - good(b) || (this.kind === 'minas' ? (good(a) ? b.score - a.score : a.time - b.time) : a.score - b.score || a.time - b.time));
      this.finish({ winner: rows[0].seat, reason: 'race', ranking: rows });
    }

    // The single entry point for a move, from a phone or from the shared main screen.
    act(seatId, move) {
      if (PUZZLES[this.kind]) return this.actPuzzle(seatId, move);
      if (this.state.paused) return false;
      if (!this.isActorsTurn(seatId)) return false;
      const M = MODULES[this.kind];
      const prev = this.state.game;
      const next = M.apply(this.state.game, move, this.random);
      if (!next) return false;
      this.moveFx(prev, next, move);
      this.state.game = next;
      this.state.moves += 1;
      this.state.drawOffer = null;
      this.checkEnd();
      this.changed();
      return true;
    }

    checkEnd() {
      const st = MODULES[this.kind].status(this.state.game);
      if (st) this.finish(st);
    }

    finish(result) {
      const good = result.reason === 'cleared' || result.reason === 'solved';
      this.emit(result.team ? (good ? 'win' : 'lose') : result.winner == null ? 'draw' : 'win');
      this.state.result = result;
      this.state.phase = 'over';
      this.state.drawOffer = null;
    }

    // Dominoes: deal the next round after a round result (main screen, or any human seat).
    nextRound() {
      if (this.kind !== 'dominoes' || this.state.phase !== 'playing' || this.state.paused) return false;
      const n = Dominoes.nextRound(this.state.game, this.random);
      if (!n) return false;
      this.emit('shuffle');
      this.state.game = n;
      this.changed();
      return true;
    }

    twoPlayer() { return ['chess', 'checkers', 'trilha', 'backgammon'].includes(this.kind); }

    // Batalha naval setup: private, simultaneous, per seat (not turn-gated).
    fleet(seatId, a) {
      if (this.kind !== 'naval' || this.state.phase !== 'playing' || this.state.paused || !a || typeof a !== 'object') return false;
      const i = this.seatIndex(seatId);
      const op = { random: 'random', clear: 'clear', ready: 'ready', unready: 'unready', place: 'place', remove: 'remove' }[a.op];
      if (i < 0 || !op) return false;
      const act = { type: op };
      if (op === 'remove') {
        if (!isInt(a.ship, 0, 20)) return false;
        act.ship = a.ship;
      }
      if (op === 'place') {
        const n = this.state.game.size;
        if (!isInt(a.ship, 0, 20) || !isInt(a.cell, 0, n * n - 1) || (a.dir !== 'h' && a.dir !== 'v')) return false;
        Object.assign(act, { ship: a.ship, cell: a.cell, dir: a.dir });
      }
      const next = Naval.setupAction(this.state.game, i, act, this.random);
      if (!next) return false;
      if (op === 'ready') this.emit(next.phase === 'battle' ? 'start' : 'ready');
      if (op === 'place') this.emit('checker');
      this.state.game = next;
      this.changed();
      return true;
    }

    resign(seatId) {
      const i = this.seatIndex(seatId);
      if (i < 0 || i > 1 || !this.twoPlayer() || this.state.phase !== 'playing') return false;
      const pts = this.kind === 'backgammon' ? 1 : undefined;
      this.finish(pts ? { winner: 1 - i, reason: 'resign', points: pts } : { winner: 1 - i, reason: 'resign' });
      this.changed();
      return true;
    }

    offerDraw(seatId) {
      const i = this.seatIndex(seatId);
      if (i < 0 || i > 1 || !['chess', 'checkers', 'trilha'].includes(this.kind) || this.state.phase !== 'playing') return false;
      if (this.state.drawOffer != null) return false;
      this.state.drawOffer = i;
      this.changed();
      return true;
    }

    answerDraw(seatId, accept) {
      const i = this.seatIndex(seatId);
      if (this.state.drawOffer == null || i < 0 || i > 1 || i === this.state.drawOffer || this.state.phase !== 'playing') return false;
      if (accept === true) this.finish({ winner: null, reason: 'agreed' });
      else this.state.drawOffer = null;
      this.changed();
      return true;
    }

    // Same players again; 2-player games swap colours.
    rematch() {
      if (this.state.phase !== 'over') return false;
      if (this.twoPlayer()) { const s = this.state.seats; [s[0], s[1]] = [s[1], s[0]]; }
      this.state.phase = 'lobby';
      return this.startGame();
    }

    backToLobby() {
      this.state.phase = 'lobby';
      this.state.paused = false;
      this.state.game = null;
      this.state.result = null;
      this.state.drawOffer = null;
      this.changed();
    }

    // Bots: called by the main screen on a timer, one move (or one backgammon step) per call.
    stepBot() {
      if (this.state.phase !== 'playing' || this.state.paused) return false;
      if (PUZZLES[this.kind]) {
        const g = this.state.game, M = PUZZLES[this.kind];
        let moved = false;
        this.state.seats.forEach((s, i) => {
          if (!s.isBot || !this.canActPuzzle(i) || (g.mode === 'coop' && moved)) return;
          const b = g.boards[g.mode === 'race' ? i : 0];
          const m = M.bot(b, this.random, g.mode !== 'race');
          if (m && this.actPuzzle(s.id, m)) moved = true;
        });
        return moved;
      }
      if (this.kind === 'naval' && this.state.game.phase === 'setup') {
        const s = this.state.seats.find((x, i) => x.isBot && !this.state.game.ready[i]);
        if (s) { this.fleet(s.id, { op: 'random' }); return this.fleet(s.id, { op: 'ready' }); }
        return false;
      }
      const off = this.state.drawOffer;
      if (off != null && this.state.seats[1 - off] && this.state.seats[1 - off].isBot) {
        return this.answerDraw(this.state.seats[1 - off].id, false);
      }
      const a = this.activeSeat();
      if (!a || !a.isBot) return false;
      const move = MODULES[this.kind].bot(this.state.game, this.random);
      return move ? this.act(a.id, move) : false;
    }

    // ---------- Phone -> engine (the ONLY entry point for phones) ----------
    // Shapes are checked here; legality is checked by the rules module against its own move list.
    cleanMove(raw) {
      if (!raw || typeof raw !== 'object') return null;
      switch (this.kind) {
        case 'chess':
          if (!isInt(raw.from, 0, 63) || !isInt(raw.to, 0, 63)) return null;
          if (raw.promo != null && !['q', 'r', 'b', 'n'].includes(raw.promo)) return null;
          return raw.promo ? { from: raw.from, to: raw.to, promo: raw.promo } : { from: raw.from, to: raw.to };
        case 'checkers':
          if (!Array.isArray(raw.path) || raw.path.length < 2 || raw.path.length > 13) return null;
          if (!raw.path.every((s) => isInt(s, 0, 63))) return null;
          return { path: raw.path.slice() };
        case 'trilha':
          if (raw.type === 'place' && isInt(raw.to, 0, 23)) return { type: 'place', to: raw.to };
          if (raw.type === 'move' && isInt(raw.from, 0, 23) && isInt(raw.to, 0, 23)) return { type: 'move', from: raw.from, to: raw.to };
          if (raw.type === 'remove' && isInt(raw.at, 0, 23)) return { type: 'remove', at: raw.at };
          return null;
        case 'dominoes':
          if (typeof raw.tile !== 'string' || !/^[0-6]-[0-6]$/.test(raw.tile) || (raw.side !== 'L' && raw.side !== 'R')) return null;
          return { type: 'play', tile: raw.tile, side: raw.side };
        case 'minas':
          if ((raw.type !== 'reveal' && raw.type !== 'flag') || !isInt(raw.cell, 0, 255)) return null;
          return { type: raw.type, cell: raw.cell };
        case 'resta1':
          if (!isInt(raw.from, 0, 48) || !isInt(raw.to, 0, 48)) return null;
          return { from: raw.from, to: raw.to };
        case 'naval':
          if (!isInt(raw.target, 0, 3) || !isInt(raw.cell, 0, 899)) return null;
          return { type: 'shot', target: raw.target, cell: raw.cell };
        case 'backgammon':
          if (!(raw.from === 'bar' || isInt(raw.from, 0, 23)) || !isInt(raw.die, 1, 6)) return null;
          return { type: 'move', from: raw.from, die: raw.die };
        default:
          return null;
      }
    }

    handleSeatAction(seatId, msg) {
      if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return false;
      const seat = this.getSeat(seatId);
      if (!seat || seat.isBot) return false;
      const playing = this.state.phase === 'playing' && !this.state.paused;
      if (this.state.paused && msg.type !== 'HELLO') return false;
      switch (msg.type) {
        case 'HELLO':
          this.setSeatConnected(seatId, true);
          return true;
        case 'SET_NAME':
          return this.state.phase === 'lobby' ? this.renameSeat(seatId, msg.name) : false;
        case 'MOVE': {
          if (!playing) return false;
          const m = this.cleanMove(msg.move);
          return m ? this.act(seatId, m) : false;
        }
        case 'ROLL':
          return playing && this.kind === 'backgammon' ? this.act(seatId, { type: 'roll' }) : false;
        case 'DRAW_TILE':
          return playing && this.kind === 'dominoes' ? this.act(seatId, { type: 'draw' }) : false;
        case 'PASS':
          return playing && this.kind === 'dominoes' ? this.act(seatId, { type: 'pass' }) : false;
        case 'FLEET':
          return this.fleet(seatId, msg);
        case 'NEXT_ROUND':
          return this.nextRound();
        case 'RESIGN':
          return this.resign(seatId);
        case 'OFFER_DRAW':
          return this.offerDraw(seatId);
        case 'ANSWER_DRAW':
          return this.answerDraw(seatId, msg.accept === true);
        default:
          return false;
      }
    }

    // What any viewer may see of the current game (no domino hands, no long histories).
    publicView() {
      const g = this.state.game;
      if (!g) return null;
      switch (this.kind) {
        case 'chess': return { board: g.board, turn: g.turn, last: g.last, captured: g.captured, check: Chess.inCheck(g) };
        case 'checkers': return { board: g.board, turn: g.turn, last: g.last };
        case 'trilha': return { board: g.board, turn: g.turn, last: g.last, hand: g.hand, remove: g.remove };
        case 'dominoes': return Dominoes.publicView(g);
        case 'naval': return Naval.publicView(g);
        case 'minas': case 'resta1': {
          const over = this.state.phase === 'over';
          return { mode: g.mode, turn: g.turn, out: g.out, score: g.score, times: g.times, start: g.start, last: g.last,
            boards: g.boards.map((b) => (this.kind === 'minas' ? Minas.view(b, over) : Resta1.view(b))) };
        }
        case 'backgammon': {
          const v = clone(g);
          v.pip = { w: Backgammon.pip(g, 'w'), b: Backgammon.pip(g, 'b') };
          return v;
        }
        default: return null;
      }
    }

    // ---------- Engine -> one phone: its own private data only ----------
    buildSeatPayload(seatId) {
      const seat = this.getSeat(seatId);
      const idx = this.seatIndex(seatId);
      const active = this.activeSeat();
      const mine = Boolean(active && seat && active.id === seat.id);
      const g = this.state.game;
      return {
        seq: this.seq,
        phase: this.state.phase,
        lang: this.state.settings.lang,
        kind: this.kind,
        me: seat ? { id: seat.id, name: seat.name } : null,
        mySide: idx,
        isMyTurn: PUZZLES[this.kind] ? this.canActPuzzle(idx) : mine,
        activeName: active ? active.name : '',
        players: this.state.seats.map((s) => ({ id: s.id, name: s.name, isBot: s.isBot, connected: s.connected })),
        view: this.state.phase === 'lobby' ? null : this.publicView(),
        hand: this.kind === 'dominoes' && g && idx >= 0 ? clone(g.hands[idx]) : null, // ONLY this seat's hand
        moves: mine && this.kind !== 'naval' && !PUZZLES[this.kind] ? this.legalMoves() : [], // naval: the phone derives open cells from the public grid
        fleet: this.kind === 'naval' && g && idx >= 0 ? clone(g.layouts[idx]) : null, // ONLY this seat's ships
        result: this.state.result,
        drawOffer: this.state.drawOffer,
        paused: this.state.paused,
        timer: this.state.clock.seat >= 0 && this.turnSeconds && this.state.phase === 'playing' ? { total: this.turnSeconds, leftMs: this.timeLeftMs(), seat: this.state.clock.seat } : null
      };
    }
  }

  global.GameEngine = GameEngine;
  global.ClassicRules = { Chess, Checkers, Dominoes, Backgammon, Trilha, Naval, Minas, Resta1 };
  global.GAME_LIMITS = { MAX_SEATS, NAME_MAX, SEATS, GAMES, TARGETS, TIMER_OPTIONS, MODES, LEVELS: Object.keys(Minas.LEVELS) };
})(typeof window !== 'undefined' ? window : globalThis);
