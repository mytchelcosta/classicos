// Board renderers shared by the main screen and the phones: pure functions from a public game view
// to HTML/SVG strings. Every piece, board, tile and die is drawn here (no image assets).
// Tap targets carry data-sq (chess/checkers), data-pt (backgammon) or data-tile (dominoes).
(function (global) {
  'use strict';

  // ---------- Chess piece sprite (inject once per page) ----------
  // Shapes inherit fill/stroke from the <use>; details use --pc-line.
  const BASE = '<path d="M25 82h50a4 4 0 0 1 4 4v4a4 4 0 0 1-4 4H25a4 4 0 0 1-4-4v-4a4 4 0 0 1 4-4z"/>';
  const PIECES = {
    p: `<circle cx="50" cy="30" r="12"/><path d="M38 47h24l-3-6H41z"/><path d="M42 47c0 14-8 24-12 35h40c-4-11-12-21-12-35z"/>${BASE}`,
    r: `<path d="M30 18h9v7h7v-7h8v7h7v-7h9v18l-6 6H36l-6-6z"/><path d="M37 42h26l3 40H34z"/><path d="M33 50h34" style="fill:none;stroke:var(--pc-line)"/>${BASE}`,
    n: `<path d="M30 82c0-10 2-16 8-23 4-5 5-9 3-13-5 2-9 4-13 5-5 1-8-3-7-7 2-9 9-19 15-23l3-8 4 7c9 1 16 8 20 16 6 11 9 26 9 46z"/><circle cx="41" cy="31" r="2.6" style="fill:var(--pc-line);stroke:none"/><path d="M60 34c3 8 5 22 5 40" style="fill:none;stroke:var(--pc-line);stroke-width:1.6;opacity:.55"/>${BASE}`,
    b: `<circle cx="50" cy="11" r="5"/><path d="M50 17c11 9 15 19 11 29H39c-4-10 0-20 11-29z"/><path d="M53 24l-7 11" style="fill:none;stroke:var(--pc-line)"/><path d="M38 46h24l-2 6H40z"/><path d="M42 52c0 12-6 20-10 30h36c-4-10-10-18-10-30z"/>${BASE}`,
    q: `<circle cx="25" cy="25" r="5"/><circle cx="40" cy="18" r="5"/><circle cx="60" cy="18" r="5"/><circle cx="75" cy="25" r="5"/><circle cx="50" cy="14" r="5"/><path d="M25 30l9 28 6-34 10 32 10-32 6 34 9-28-6 32H31z"/><path d="M31 62h38l-3 6H34z"/><path d="M35 68c0 6-2 9-4 14h38c-2-5-4-8-4-14z"/>${BASE}`,
    k: `<path d="M47 6h6v8h7v6h-7v8h-6v-8h-7v-6h7z"/><path d="M50 30c-14 0-20 8-17 17l4 9h26l4-9c3-9-3-17-17-17z"/><path d="M36 56h28l-2 6H38z"/><path d="M39 62c0 8-3 13-6 20h34c-3-7-6-12-6-20z"/>${BASE}`
  };
  function sprite() {
    const syms = Object.entries(PIECES).map(([k, d]) => `<symbol id="pc-${k}" viewBox="0 0 100 100">${d}</symbol>`).join('');
    return `<svg class="sprite" aria-hidden="true" width="0" height="0" style="position:absolute">
      <defs>
        <linearGradient id="g-ivory" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fffaf0"/><stop offset=".55" stop-color="#efe3c8"/><stop offset="1" stop-color="#cdb98f"/></linearGradient>
        <linearGradient id="g-maple" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e8cc9c"/><stop offset="1" stop-color="#c99f68"/></linearGradient>
        <linearGradient id="g-ebony" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4a4038"/><stop offset=".5" stop-color="#241d18"/><stop offset="1" stop-color="#0d0a08"/></linearGradient>
      </defs>${syms}</svg>`;
  }
  function pieceSvg(p) {
    const white = p === p.toUpperCase();
    return `<svg class="pc ${white ? 'pc-w' : 'pc-b'}" viewBox="0 0 100 100" aria-hidden="true"><use href="#pc-${p.toLowerCase()}"/></svg>`;
  }
  const PIECE_NAMES = { k: 'K', q: 'Q', r: 'R', b: 'B', n: 'N', p: '' };
  const sqName = (s) => String.fromCharCode(97 + (s % 8)) + (Math.floor(s / 8) + 1);

  // ---------- 8x8 grid shared by chess and checkers ----------
  // o: { flip, sel, targets: Set, hints: Set (selectable), last: [sqs], check: sq, interactive, kind }
  function grid(cells, o) {
    let html = '';
    for (let vr = 0; vr < 8; vr++) {
      for (let vc = 0; vc < 8; vc++) {
        const r = o.flip ? vr : 7 - vr, c = o.flip ? 7 - vc : vc, s = r * 8 + c;
        const dark = (r + c) % 2 === 0;
        const cls = ['sq', dark ? 'dk' : 'lt'];
        if (o.sel === s) cls.push('sel');
        if (o.targets && o.targets.has(s)) cls.push(cells[s] ? 'tgt cap' : 'tgt');
        if (o.hints && o.hints.has(s)) cls.push('hint');
        if (o.last && o.last.includes(s)) cls.push('last');
        if (o.check === s) cls.push('check');
        if (o.dead && o.dead.has(s)) cls.push('dead');
        const coordR = vc === 0 ? `<i class="cr">${r + 1}</i>` : '';
        const coordF = vr === 7 ? `<i class="cf">${String.fromCharCode(97 + c)}</i>` : '';
        const tag = o.interactive ? 'button' : 'div';
        const attr = (o.interactive ? ` type="button" data-sq="${s}" aria-label="${sqName(s)}"` : '') + ` data-s="${s}"`;
        html += `<${tag} class="${cls.join(' ')}"${attr}>${coordR}${coordF}${cells[s] || ''}</${tag}>`;
      }
    }
    return `<div class="board8 ${o.kind}${o.interactive ? ' live' : ''}">${html}</div>`;
  }

  function chess(view, o) {
    o = o || {};
    const cells = view.board.map((p) => (p ? pieceSvg(p) : ''));
    let check = -1;
    if (view.check) check = view.board.indexOf(view.turn === 'w' ? 'K' : 'k');
    const last = view.last ? [view.last.from, view.last.to] : [];
    return grid(cells, Object.assign({ kind: 'chess', last, check }, o));
  }

  function checkerPiece(p) {
    const white = p.toLowerCase() === 'w', king = p === 'W' || p === 'B';
    return `<span class="ck ${white ? 'ck-w' : 'ck-b'}${king ? ' ck-k' : ''}">${king ? '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M8 27l3-13 6 7 3-10 3 10 6-7 3 13z"/></svg>' : ''}</span>`;
  }
  function checkers(view, o) {
    o = o || {};
    const cells = view.board.map((p) => (p ? checkerPiece(p) : ''));
    const last = view.last ? view.last.path : [];
    return grid(cells, Object.assign({ kind: 'checkers', last }, o));
  }

  // Captured chess pieces, sorted by value.
  function capturedRow(list) {
    const order = 'qrbnp';
    return list.slice().sort((a, b) => order.indexOf(a.toLowerCase()) - order.indexOf(b.toLowerCase())).map(pieceSvg).join('');
  }

  // ---------- Dominoes ----------
  const PIPS = {
    0: [], 1: [[50, 50]], 2: [[26, 26], [74, 74]], 3: [[26, 26], [50, 50], [74, 74]],
    4: [[26, 26], [74, 26], [26, 74], [74, 74]], 5: [[26, 26], [74, 26], [50, 50], [26, 74], [74, 74]],
    6: [[26, 24], [74, 24], [26, 50], [74, 50], [26, 76], [74, 76]]
  };
  // A tile drawn horizontally (a | b) or vertically (a over b). o: { vertical, cls, attrs, back }
  function tile(a, b, o) {
    o = o || {};
    const v = Boolean(o.vertical);
    const half = (n, ox, oy) => PIPS[n].map(([x, y]) => `<circle cx="${ox + x}" cy="${oy + y}" r="9"/>`).join('');
    const w = v ? 100 : 200, h = v ? 200 : 100;
    const body = o.back
      ? `<rect class="dm-mark" x="${w / 2 - 18}" y="${h / 2 - 18}" width="36" height="36" rx="6" transform="rotate(45 ${w / 2} ${h / 2})"/>`
      : `${half(a, 0, 0)}${v ? half(b, 0, 100) : half(b, 100, 0)}<path class="dm-line" d="${v ? 'M12 100H88' : 'M100 12V88'}"/><circle class="dm-pin" cx="${v ? 50 : 100}" cy="${v ? 100 : 50}" r="5"/>`;
    return `<svg class="dm${o.back ? ' dm-back' : ''}${v ? ' dm-v' : ' dm-h'} ${o.cls || ''}" viewBox="0 0 ${w} ${h}" ${o.attrs || ''} aria-label="${o.back ? '' : `${a}-${b}`}"><rect class="dm-body" x="3" y="3" width="${w - 6}" height="${h - 6}" rx="16"/><g class="dm-pips">${body}</g></svg>`;
  }
  // The line of play as a snake: rows alternate direction so neighbouring pips stay adjacent.
  // `units` = row capacity in half-tile units (a tile is 2 wide, a crosswise double 1).
  function dominoLine(line, o) {
    o = o || {};
    const units = o.units || 26;
    const rows = [];
    let row = [], used = 0;
    line.forEach((t, i) => {
      const w = t[0] === t[1] ? 1 : 2;
      if (used + w > units) { rows.push(row); row = []; used = 0; }
      row.push({ t, i, w });
      used += w;
    });
    if (row.length) rows.push(row);
    const lastIdx = o.lastIdx;
    return `<div class="dline${rows.length === 1 ? ' one' : ''}" style="--u:${(100 / units).toFixed(4)}%">${rows.map((r, ri) => {
      const rev = ri % 2 === 1;
      return `<div class="drow${rev ? ' rev' : ''}">${r.map(({ t, i, w }) => {
        const [a, b] = rev ? [t[1], t[0]] : t;
        const cls = `${w === 1 ? 'dbl' : 'sgl'}${i === lastIdx ? ' just' : ''}`;
        return tile(a, b, { vertical: w === 1, cls });
      }).join('')}</div>`;
    }).join('')}</div>`;
  }

  // ---------- Dice ----------
  function die(n, o) {
    o = o || {};
    const dots = (PIPS[n] || []).map(([x, y]) => `<circle cx="${x}" cy="${y}" r="10"/>`).join('');
    return `<svg class="die${o.used ? ' used' : ''}${o.cls ? ` ${o.cls}` : ''}" viewBox="0 0 100 100" aria-label="${n}"><rect x="4" y="4" width="92" height="92" rx="18"/>${dots}</svg>`;
  }

  // ---------- Backgammon ----------
  // o: { flip (black at the bottom), sel, sources: Set, targets: Map(to -> die), interactive, dice: {rolled, left} }
  function backgammon(view, o) {
    o = o || {};
    const W = 1000, H = 740, PW = 62, L = 24, BAR0 = 396, BAR1 = 456, R0 = 456, EDGE = 852, TRAY0 = 868, TRAY1 = 976, T = 24, B = 716, PH = 286;
    const slotX = (k) => (k < 6 ? L + k * PW : R0 + (k - 6) * PW);
    const bottomIdx = (k) => (o.flip ? 12 + k : 11 - k);
    const topIdx = (k) => (o.flip ? 11 - k : 12 + k);
    let tri = '', men = '', hits = '', marks = '';
    const tgt = o.targets || new Map();
    const src = o.sources || new Set();
    const stack = (cx, yBase, dir, n, white, idx) => {
      const r = 28, shown = Math.min(n, 5);
      let s = '';
      for (let j = 0; j < shown; j++) {
        const cy = yBase + dir * (r + j * 2 * r + 2);
        const top = j === shown - 1;
        const cls = `man ${white ? 'man-w' : 'man-b'}${top && o.sel === idx ? ' sel' : ''}${top && src.has(idx) ? ' can' : ''}`;
        s += `<g class="${cls}"${top ? ` data-top="${idx}"` : ''}><circle cx="${cx}" cy="${cy}" r="${r}"/><circle class="ring" cx="${cx}" cy="${cy}" r="${r - 9}"/>${top && n > 5 ? `<text x="${cx}" y="${cy + 9}">${n}</text>` : ''}</g>`;
      }
      return s;
    };
    for (let k = 0; k < 12; k++) {
      const x = slotX(k), cx = x + PW / 2;
      for (const [idx, isTop] of [[topIdx(k), true], [bottomIdx(k), false]]) {
        const y0 = isTop ? T : B, y1 = isTop ? T + PH : B - PH;
        const shade = (k + (isTop ? 0 : 1)) % 2 === 0 ? 'pa' : 'pb';
        const t = tgt.has(idx);
        tri += `<path class="pt ${shade}${t ? ' tgt' : ''}" d="M${x + 3} ${y0}L${cx} ${y1}L${x + PW - 3} ${y0}z"/>`;
        const v = view.pts[idx];
        if (v) men += stack(cx, y0, isTop ? 1 : -1, Math.abs(v), v > 0, idx);
        if (t) {
          const n = Math.abs(v);
          const cy = isTop ? T + 28 + Math.min(n, 4) * 56 + 2 : B - 28 - Math.min(n, 4) * 56 - 2;
          marks += `<circle class="land" cx="${cx}" cy="${cy}" r="24"/>`;
        }
        if (o.interactive) hits += `<rect class="hit" data-pt="${idx}" x="${x}" y="${isTop ? T : B - PH - 40}" width="${PW}" height="${PH + 40}"/>`;
        const label = (o.flip ? 24 - idx : idx + 1);
        tri += `<text class="ptn" x="${cx}" y="${isTop ? T - 6 : B + 18}">${label}</text>`;
      }
    }
    // Bar: the bottom player's checkers sit in the lower half, the other's in the upper half.
    const barCx = (BAR0 + BAR1) / 2;
    const lowC = o.flip ? 'b' : 'w', highC = o.flip ? 'w' : 'b';
    if (view.bar[lowC]) men += stack(barCx, H / 2 + 20, 1, view.bar[lowC], lowC === 'w', 'bar');
    if (view.bar[highC]) men += stack(barCx, H / 2 - 20, -1, view.bar[highC], highC === 'w', 'bar-x');
    if (src.has('bar')) marks += `<rect class="bar-can" x="${BAR0 + 4}" y="${H / 2 + 4}" width="${BAR1 - BAR0 - 8}" height="${H / 2 - 28}" rx="10"/>`;
    if (o.interactive) hits += `<rect class="hit" data-pt="bar" x="${BAR0}" y="${H / 2}" width="${BAR1 - BAR0}" height="${H / 2 - T}"/>`;
    // Bear-off trays: the bottom player's tray is lower right.
    const tray = (c, low) => {
      const n = view.off[c], y0 = low ? B : T, dir = low ? -1 : 1;
      let s = '';
      for (let j = 0; j < n; j++) s += `<rect class="offm ${c === 'w' ? 'man-w' : 'man-b'}" x="${TRAY0 + 10}" y="${y0 + dir * (j * 18 + 2) - (low ? 16 : 0)}" width="${TRAY1 - TRAY0 - 20}" height="16" rx="5"/>`;
      return s;
    };
    const trayTgt = tgt.has('off');
    let trays = `<rect class="tray${trayTgt ? ' tgt' : ''}" x="${TRAY0}" y="${T}" width="${TRAY1 - TRAY0}" height="${PH + 20}" rx="10"/><rect class="tray${trayTgt ? ' tgt' : ''}" x="${TRAY0}" y="${B - PH - 20}" width="${TRAY1 - TRAY0}" height="${PH + 20}" rx="10"/>`;
    trays += tray(lowC, true) + tray(highC, false);
    if (o.interactive) hits += `<rect class="hit" data-pt="off" x="${TRAY0}" y="${H / 2}" width="${TRAY1 - TRAY0}" height="${H / 2 - T}"/>`;
    // Dice on the right half of the board.
    let dice = '';
    if (view.rolled && view.rolled.length) {
      const left = view.dice.slice();
      const all = view.rolled[0] === view.rolled[1] ? [view.rolled[0], view.rolled[0], view.rolled[0], view.rolled[0]] : view.rolled.slice();
      const used = all.map((d) => { const i = left.indexOf(d); if (i >= 0) { left.splice(i, 1); return false; } return true; });
      const size = all.length > 2 ? 58 : 70;
      const x0 = (R0 + EDGE) / 2 - (all.length * (size + 12) - 12) / 2;
      const col = view.turn === 'w' ? 'dw' : 'db';
      dice = all.map((d, i) => {
        const dots = (PIPS[d] || []).map(([x, y]) => `<circle cx="${x}" cy="${y}" r="10"/>`).join('');
        return `<g class="die ${col}${used[i] ? ' used' : ''}" transform="translate(${x0 + i * (size + 12)} ${H / 2 - size / 2}) scale(${size / 100})"><rect x="4" y="4" width="92" height="92" rx="18"/>${dots}</g>`;
      }).join('');
    }
    return `<svg class="bg-board${o.interactive ? ' live' : ''}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Backgammon">
      <rect class="frame" x="0" y="0" width="${W}" height="${H}" rx="22"/>
      <rect class="felt" x="${L}" y="${T}" width="${BAR0 - L}" height="${B - T}"/>
      <rect class="felt" x="${R0}" y="${T}" width="${EDGE - R0}" height="${B - T}"/>
      <rect class="bar" x="${BAR0}" y="${T - 10}" width="${BAR1 - BAR0}" height="${B - T + 20}"/>
      ${tri}${trays}${marks}${men}${dice}${hits}</svg>`;
  }

  // ---------- Trilha (Nine Men's Morris) ----------
  // Point i = ring*8 + p, p clockwise from top-left. o: { targets: Set, sources: Set, sel, removable: Set, interactive }
  function trilhaXY(i) {
    const r = Math.floor(i / 8), p = i % 8, a = 50 + r * 90, b = 550 - r * 90, m = 300;
    return [[a, a], [m, a], [b, a], [b, m], [b, b], [m, b], [a, b], [a, m]][p];
  }
  function trilha(view, o) {
    o = o || {};
    let lines = '';
    for (let r = 0; r < 3; r++) { const a = 50 + r * 90, w = 500 - r * 180; lines += `<rect x="${a}" y="${a}" width="${w}" height="${w}"/>`; }
    lines += '<path d="M300 50V230M300 370V550M50 300H230M370 300H550"/>';
    const last = view.last || {};
    let pts = '';
    view.board.forEach((x, i) => {
      const [cx, cy] = trilhaXY(i);
      const cls = [];
      if (o.sel === i) cls.push('sel');
      if (o.sources && o.sources.has(i)) cls.push('can');
      if (o.removable && o.removable.has(i)) cls.push('rm');
      if (last.to === i || last.from === i || last.at === i) cls.push('last');
      pts += `<circle class="tp" cx="${cx}" cy="${cy}" r="9"/>`;
      if (x) pts += `<g class="tman ${x === 'w' ? 'man-w' : 'man-b'} ${cls.join(' ')}" data-p="${i}"><circle cx="${cx}" cy="${cy}" r="30"/><circle class="ring" cx="${cx}" cy="${cy}" r="18"/></g>`;
      else if (last.at === i) pts += `<circle class="tgone" cx="${cx}" cy="${cy}" r="22"/>`;
      if (o.targets && o.targets.has(i)) pts += `<circle class="land" cx="${cx}" cy="${cy}" r="24"/>`;
      if (o.interactive) pts += `<circle class="hit" data-sq="${i}" cx="${cx}" cy="${cy}" r="40"/>`;
    });
    return `<svg class="tr-board${o.interactive ? ' live' : ''}" viewBox="0 0 600 600" role="img" aria-label="Trilha"><rect class="frame" width="600" height="600" rx="22"/><rect class="wood" x="14" y="14" width="572" height="572" rx="14"/><g class="lines">${lines}</g>${pts}</svg>`;
  }

  // ---------- Batalha naval ----------
  // A sea grid. o: { shots: string, ships: [[cells]] (own, afloat or not), sunk: [[cells]], last: cell,
  //   target: seat index for data attrs, interactive, win: { x, y, w } window, preview: Set (placement), bad }
  // Illustrated warships, drawn top-down with the bow to the right, in a (len*100) x 100 box.
  function turret(x, y, big) {
    const r = big ? 15 : 11, bl = big ? 34 : 24;
    return `<rect class="sh-gun" x="${x}" y="${y - (big ? 9 : 6)}" width="${bl}" height="${big ? 5 : 4}" rx="2"/><rect class="sh-gun" x="${x}" y="${y + (big ? 4 : 2)}" width="${bl}" height="${big ? 5 : 4}" rx="2"/><circle class="sh-tur" cx="${x}" cy="${y}" r="${r}"/><circle class="sh-dot" cx="${x - 3}" cy="${y - 3}" r="${r / 3}"/>`;
  }
  function shipArt(len) {
    const L = len * 100;
    const hull = len === 5
      ? `M14 22 L${L - 70} 18 C${L - 30} 20 ${L - 8} 38 ${L - 6} 50 C${L - 8} 62 ${L - 30} 80 ${L - 70} 82 L14 78 C8 70 8 30 14 22Z`
      : `M12 50 C12 30 34 20 70 18 L${L - 80} 18 C${L - 34} 20 ${L - 8} 38 ${L - 4} 50 C${L - 8} 62 ${L - 34} 80 ${L - 80} 82 L70 82 C34 80 12 70 12 50Z`;
    let deck = '';
    if (len === 2) deck = `<rect class="sh-sup" x="70" y="36" width="54" height="28" rx="6"/><circle class="sh-tur" cx="150" cy="50" r="8"/><rect class="sh-gun" x="150" y="47" width="20" height="5" rx="2"/>`;
    else if (len === 3) deck = turret(222, 50) + `<rect class="sh-sup" x="118" y="32" width="66" height="36" rx="8"/><ellipse class="sh-fun" cx="100" cy="50" rx="13" ry="10"/>` + turret(62, 50);
    else if (len === 4) deck = turret(320, 50, 1) + turret(270, 50, 1) + `<rect class="sh-sup" x="160" y="28" width="80" height="44" rx="10"/><rect class="sh-sup2" x="178" y="38" width="40" height="24" rx="6"/><ellipse class="sh-fun" cx="140" cy="50" rx="16" ry="12"/>` + turret(96, 50, 1);
    else if (len === 5) deck = `<rect class="sh-deck" x="24" y="26" width="${L - 110}" height="48" rx="6"/><path class="sh-line" d="M40 50H${L - 100}"/><path class="sh-line thin" d="M60 34L${L - 140} 66"/><rect class="sh-sup" x="250" y="74" width="80" height="12" rx="4"/>`
      + [120, 210, 300].map((x) => `<path class="sh-plane" d="M${x} 42l14 8-14 8 3-8z M${x + 2} 50h-12"/>`).join('');
    else deck = turret(L - 100, 50, 1) + turret(L - 150, 50, 1) + `<rect class="sh-sup" x="${L / 2 - 60}" y="28" width="110" height="44" rx="10"/><ellipse class="sh-fun" cx="${L / 2 - 80}" cy="50" rx="16" ry="12"/><ellipse class="sh-fun" cx="${L / 2 - 112}" cy="50" rx="14" ry="11"/>` + turret(140, 50, 1) + turret(90, 50, 1);
    const wake = `<path class="sh-wake" d="M18 38 C-10 36 -30 28 -46 24 M18 62 C-10 64 -30 72 -46 76"/><ellipse class="sh-foam" cx="${L - 8}" cy="50" rx="10" ry="26"/>`;
    return `${wake}<path class="sh-hull" d="${hull}"/><path class="sh-rim" d="${hull}"/>${deck}`;
  }
  function shipIcon(len) { return `<svg class="shipart icon" viewBox="-50 0 ${len * 100 + 50} 100" aria-hidden="true">${shipArt(len)}</svg>`; }
  // A ship laid over the grid. cells: indexes, n: board size, win: visible window.
  function shipSprite(cells, n, x0, y0, w, cls) {
    const r0 = Math.floor(cells[0] / n), c0 = cells[0] % n, len = cells.length;
    const vertical = len > 1 && cells[1] - cells[0] === n;
    const left = ((c0 - x0) / w) * 100, top = ((r0 - y0) / w) * 100;
    const L = len * 100;
    const box = vertical ? `viewBox="0 0 100 ${L}" style="left:${left}%;top:${top}%;width:${100 / w}%;height:${(len * 100) / w}%"`
      : `viewBox="0 0 ${L} 100" style="left:${left}%;top:${top}%;width:${(len * 100) / w}%;height:${100 / w}%"`;
    return `<svg class="shipart ${cls}" ${box} preserveAspectRatio="none" aria-hidden="true"><g${vertical ? ` transform="translate(100 0) rotate(90)"` : ''}>${shipArt(len)}</g></svg>`;
  }
  // A sea grid over a painted ocean. o: { shots, ships: [[cells]] (own), sunk: [[cells]], last, target, interactive, win }
  function navalGrid(n, o) {
    o = o || {};
    const shots = o.shots || '.'.repeat(n * n);
    const w = o.win ? o.win.w : n, x0 = o.win ? o.win.x : 0, y0 = o.win ? o.win.y : 0;
    let cells = '', fx = '';
    for (let r = y0; r < y0 + w; r++) {
      for (let c = x0; c < x0 + w; c++) {
        const i = r * n + c, s = shots[i];
        const cls = ['nc'];
        if (o.last === i) cls.push('last');
        const open = s === '.' && o.interactive;
        if (open) cls.push('open');
        const attr = o.interactive ? ` data-cell="${i}"${o.target != null ? ` data-target="${o.target}"` : ''}` : '';
        cells += `<${o.interactive ? 'button type="button"' : 'div'} class="${cls.join(' ')}"${attr}></${o.interactive ? 'button' : 'div'}>`;
        if (s === 'o' || s === 'x') {
          const pos = `style="left:${((c - x0) / w) * 100}%;top:${((r - y0) / w) * 100}%;width:${100 / w}%;height:${100 / w}%"`;
          const fresh = o.last === i ? ' fresh' : '';
          fx += s === 'o'
            ? `<svg class="mark splash${fresh}" ${pos} viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="30"/><circle cx="50" cy="50" r="17"/><circle class="drop" cx="50" cy="50" r="6"/></svg>`
            : `<svg class="mark fire${fresh}" ${pos} viewBox="0 0 100 100" aria-hidden="true"><circle class="smoke" cx="58" cy="38" r="24"/><path class="flame" d="M50 86c-18 0-26-14-20-30 3 8 8 10 10 8-4-14 4-28 16-36-2 10 4 16 10 22 6 6 8 12 6 20-2 10-10 16-22 16z"/><path class="core" d="M50 82c-8 0-12-7-9-14 4 4 7 3 8 0 3 4 8 6 8 10s-3 4-7 4z"/></svg>`;
        }
      }
    }
    const inWin = (cs) => cs.some((c) => { const r = Math.floor(c / n), cc = c % n; return r >= y0 && r < y0 + w && cc >= x0 && cc < x0 + w; });
    const sunk = (o.sunk || []).filter(inWin).map((cs) => shipSprite(cs, n, x0, y0, w, 'wreck')).join('');
    const sunkKeys = new Set((o.sunk || []).map((cs) => cs.join(',')));
    const own = (o.ships || []).map((cs, i) => (cs && inWin(cs) && !sunkKeys.has(cs.join(',')) ? shipSprite(cs, n, x0, y0, w, `own${o.selShip === i ? ' picked' : ''}" data-ship-art="${i}`) : '')).join('');
    return `<div class="sea${o.interactive ? ' live' : ''}${o.setup ? ' setup' : ''}"><div class="sea-in" style="--n:${w}"><div class="sea-paint"></div>${own}${sunk}<div class="sea-grid">${cells}</div>${fx}</div></div>`;
  }

  // ---------- Campo minado ----------
  // view: { rows, cols, cells } ('#' hidden, 'F' flag, '0'-'8', '*' blown mine, 'm' mine). o: { interactive, win: { x, y, w } }
  function minas(view, o) {
    o = o || {};
    const n = view.cols, w = o.win ? o.win.w : n, h = o.win ? Math.min(o.win.w, view.rows) : view.rows;
    const x0 = o.win ? o.win.x : 0, y0 = o.win ? o.win.y : 0;
    let html = '';
    for (let r = y0; r < y0 + h; r++) for (let c = x0; c < x0 + w; c++) {
      const i = r * n + c, ch = view.cells[i];
      const hidden = ch === '#' || ch === 'F';
      const cls = `mc ${hidden ? 'hid' : 'opn'}${ch === 'F' ? ' flg' : ''}${ch === '*' ? ' blown' : ''}${ch === 'm' ? ' mine' : ''}${/[1-8]/.test(ch) ? ` n${ch}` : ''}${o.last === i ? ' last' : ''}`;
      const label = /[1-8]/.test(ch) ? ch : '';
      const tap = o.interactive && (hidden || /[1-8]/.test(ch));
      html += tap ? `<button type="button" class="${cls}" data-cell="${i}" data-ci="${i}">${label}</button>` : `<div class="${cls}" data-ci="${i}">${label}</div>`;
    }
    return `<div class="mfield${o.interactive ? ' live' : ''}" style="--n:${w};--rows:${h}">${html}</div>`;
  }

  // ---------- Resta 1 ----------
  const R1_ON = (i) => { const r = Math.floor(i / 7), c = i % 7; return (r >= 2 && r <= 4) || (c >= 2 && c <= 4); };
  function r1Moves(pegs) {
    const out = [];
    for (let i = 0; i < 49; i++) {
      if (!pegs[i]) continue;
      const r = Math.floor(i / 7), c = i % 7;
      for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const r2 = r + 2 * dr, c2 = c + 2 * dc;
        if (r2 < 0 || r2 > 6 || c2 < 0 || c2 > 6) continue;
        const over = (r + dr) * 7 + c + dc, to = r2 * 7 + c2;
        if (R1_ON(to) && pegs[over] && !pegs[to]) out.push({ from: i, over, to });
      }
    }
    return out;
  }
  // o: { interactive, sel, targets: Set, sources: Set }
  function resta1(view, o) {
    o = o || {};
    const last = view.last || {};
    let html = '';
    for (let i = 0; i < 49; i++) {
      if (!R1_ON(i)) { html += '<span class="r1-void"></span>'; continue; }
      const cls = ['r1'];
      if (view.pegs[i]) cls.push('peg');
      if (o.sel === i) cls.push('sel');
      if (o.sources && o.sources.has(i)) cls.push('can');
      if (o.targets && o.targets.has(i)) cls.push('tgt');
      if (last.to === i) cls.push('last');
      if (last.over === i) cls.push('gone');
      const peg = view.pegs[i] ? '<i class="pg"></i>' : '';
      html += o.interactive ? `<button type="button" class="${cls.join(' ')}" data-hole="${i}" data-h="${i}" aria-label="${i}">${peg}</button>` : `<span class="${cls.join(' ')}" data-h="${i}">${peg}</span>`;
    }
    return `<div class="r1-board${o.interactive ? ' live' : ''}">${html}</div>`;
  }

  // ---------- Move pickers (tap-to-select logic shared by main screen and phones) ----------
  const Pick = {
    // Naval placement (mirrors the engine's rules: on the board, no overlap, no touching).
    navCells(n, cell, len, dir) {
      const r = Math.floor(cell / n), c = cell % n, out = [];
      for (let k = 0; k < len; k++) {
        const rr = dir === 'v' ? r + k : r, cc = dir === 'v' ? c : c + k;
        if (rr < 0 || cc < 0 || rr >= n || cc >= n) return null;
        out.push(rr * n + cc);
      }
      return out;
    },
    navFits(n, ships, cells, skip) {
      if (!cells) return false;
      const block = new Set();
      ships.forEach((cs, i) => {
        if (!cs || i === skip) return;
        for (const x of cs) {
          const r = Math.floor(x / n), c = x % n;
          for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
            const rr = r + dr, cc = c + dc;
            if (rr >= 0 && rr < n && cc >= 0 && cc < n) block.add(rr * n + cc);
          }
        }
      });
      return cells.every((x) => !block.has(x));
    },
    navDir(cells, n) { return cells && cells.length > 1 && cells[1] - cells[0] === n ? 'v' : 'h'; },
    r1Moves,
    // Trilha steps: place / move / remove.
    trTargets(moves, sel) {
      if (!moves.length) return new Set();
      if (moves[0].type === 'place') return new Set(moves.map((m) => m.to));
      if (moves[0].type === 'remove') return new Set();
      return new Set(moves.filter((m) => m.from === sel).map((m) => m.to));
    },
    trSources(moves) { return new Set(moves.filter((m) => m.type === 'move').map((m) => m.from)); },
    trRemovable(moves) { return new Set(moves.filter((m) => m.type === 'remove').map((m) => m.at)); },
    // Resolve a tap on point i -> { send: move } or { sel: i | null }
    trTap(moves, sel, i) {
      const m0 = moves[0];
      if (!m0) return { sel: null };
      if (m0.type === 'place') return moves.some((m) => m.to === i) ? { send: { type: 'place', to: i } } : { sel: null };
      if (m0.type === 'remove') return moves.some((m) => m.at === i) ? { send: { type: 'remove', at: i } } : { sel: null };
      if (sel != null && moves.some((m) => m.from === sel && m.to === i)) return { send: { type: 'move', from: sel, to: i } };
      return { sel: moves.some((m) => m.from === i) && sel !== i ? i : null };
    },
    chessSources(moves) { return new Set(moves.map((m) => m.from)); },
    chessTargets(moves, from) { return new Set(moves.filter((m) => m.from === from).map((m) => m.to)); },
    needsPromo(moves, from, to) { return moves.some((m) => m.from === from && m.to === to && m.promo); },
    // Checkers: a move is a path; the player taps squares one by one. `prefix` = squares tapped so far.
    ckMatches(moves, prefix) { return moves.filter((m) => prefix.every((s, i) => m.path[i] === s)); },
    ckSources(moves) { return new Set(moves.map((m) => m.path[0])); },
    ckNext(moves, prefix) { return new Set(Pick.ckMatches(moves, prefix).filter((m) => m.path.length > prefix.length).map((m) => m.path[prefix.length])); },
    ckComplete(moves, prefix) { const ms = Pick.ckMatches(moves, prefix); return ms.length === 1 && ms[0].path.length === prefix.length ? ms[0] : null; },
    // Backgammon steps: { from, die, to }. Targets: to -> smallest die that gets there.
    bgSources(moves) { return new Set(moves.filter((m) => m.from !== undefined && m.type !== 'roll').map((m) => m.from)); },
    bgTargets(moves, from) {
      const map = new Map();
      for (const m of moves) if (m.from === from && (!map.has(m.to) || m.die < map.get(m.to))) map.set(m.to, m.die);
      return map;
    }
  };

  global.Boards = { sprite, pieceSvg, chess, checkers, trilha, navalGrid, shipIcon, minas, resta1, capturedRow, tile, dominoLine, die, backgammon, Pick, sqName, PIECE_NAMES };
})(typeof window !== 'undefined' ? window : globalThis);
