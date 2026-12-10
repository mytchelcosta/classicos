// Phone controller: shows only this seat's private state and sends whitelisted actions.
// Tap-to-select / tap-to-move on your own board view; your domino hand lives only here.
(function () {
  const { t, escapeHtml: esc, getLang, setLang, getTheme, setTheme } = window.I18N;
  const B = window.Boards;
  setTheme(getTheme());
  document.body.insertAdjacentHTML('afterbegin', B.sprite());
  const params = new URLSearchParams(window.location.search);
  const roomId = (params.get('room') || '').toUpperCase();
  const seatId = params.get('seat') || '';
  const hostPeerId = params.get('peer') || '';

  // Seat key from the QR link's #fragment (never sent to a server). Keep it for reloads,
  // then strip it from the address bar so it doesn't end up in screenshots or shared links.
  const KEY_STORE = `classicos_seat_key:${roomId}:${seatId}`;
  let seatKey = new URLSearchParams(window.location.hash.slice(1)).get('k') || '';
  try {
    if (seatKey) sessionStorage.setItem(KEY_STORE, seatKey);
    else seatKey = sessionStorage.getItem(KEY_STORE) || '';
  } catch (_) {}
  if (window.location.hash) {
    try { history.replaceState(null, '', window.location.pathname + window.location.search); } catch (_) {}
  }

  const root = document.getElementById('p-root');
  const dot = document.getElementById('p-dot');
  let state = null;
  const ui = { seq: -1, sel: null, path: [], promo: null, tileSel: null, armed: null, ship: null, dir: 'h', target: null, aim: null, win: { x: 0, y: 0 }, flag: false };
  let timerEnd = null;
  const tr = (k, v) => t(k, v, (state && state.lang) || getLang());

  document.getElementById('p-reload').addEventListener('click', () => window.location.reload());
  document.getElementById('p-title').textContent = tr('connecting');
  document.getElementById('p-sub').textContent = tr('connectingSub');
  document.getElementById('p-reload').textContent = tr('reconnect');

  const transport = new window.SeatTransport({
    roomId,
    seatId,
    hostPeerId,
    seatKey,
    onStatusChange: (on) => dot.classList.toggle('on', on),
    onHostMessage: (payload) => {
      state = payload;
      timerEnd = payload.timer && payload.timer.leftMs != null && !payload.paused ? Date.now() + payload.timer.leftMs : null;
      if (payload.lang) setLang(payload.lang);
      if (payload.seq !== ui.seq) { ui.seq = payload.seq; ui.sel = null; ui.path = []; ui.promo = null; ui.tileSel = null; ui.armed = null; ui.aim = null; if (!(payload.kind === 'naval' && payload.view && payload.view.phase === 'setup')) ui.ship = null; }
      render();
    }
  });
  const send = (msg) => transport.send(msg);
  const GAME_KEYS = { chess: 'gChess', checkers: 'gCheckers', trilha: 'gTrilha', dominoes: 'gDominoes', backgammon: 'gBackgammon', naval: 'gNaval', minas: 'gMinas', resta1: 'gResta1' };
  const PUZZLE = (k) => k === 'minas' || k === 'resta1';
  const MODE_KEYS = { coop: 'modeCoop', race: 'modeRace', turns: 'modeTurns' };

  // ---------- Pieces of the view ----------
  function headCard() {
    const s = state;
    let title, sub = '';
    if (s.phase === 'over' && PUZZLE(s.kind) && s.result && (s.result.team || s.result.ranking)) {
      const r = s.result;
      if (r.team) {
        title = tr(r.reason === 'cleared' || r.reason === 'solved' ? 'teamWin' : 'teamLose');
        sub = tr(r.reason) + (r.left != null ? ` · ${tr('pegsLeft', { n: r.left })}` : '');
      } else {
        const w = s.players[r.winner];
        title = w.id === s.me.id ? tr('wins', { name: tr('you') }) : tr('wins', { name: w.name });
        const k = r.ranking.findIndex((x) => x.seat === s.mySide);
        sub = `${k + 1}º · ${s.kind === 'minas' ? tr('cellsOpen', { n: r.ranking[k].score, t: s.view.boards[0].safe }) : tr('pegsLeft', { n: r.ranking[k].score })}`;
      }
    } else if (s.phase === 'over') {
      const r = s.result;
      const w = r && r.winner != null ? s.players[r.winner] : null;
      title = w ? (w.id === s.me.id ? tr('wins', { name: tr('you') }) : tr('wins', { name: w.name })) : tr('draw');
      sub = r ? (r.reason === 'resign' ? tr('resigned', { name: s.players[1 - r.winner].name }) : tr(r.reason === 'target' ? 'gameOver' : r.reason)) : '';
      if (s.kind === 'backgammon' && r && r.points) sub += ` · ${r.points === 1 ? tr('pointsOne') : tr('points', { n: r.points })}`;
    } else if (s.kind === 'dominoes' && s.view.roundResult) {
      const r = s.view.roundResult;
      title = r.winner != null ? tr('roundWon', { name: s.players[r.winner].name, n: r.points }) : tr('roundTie');
      sub = tr(r.blocked ? 'roundBlocked' : 'roundOver');
    } else {
      title = s.isMyTurn ? tr('yourTurn') : tr('turnOf', { name: s.activeName });
      if (s.kind === 'chess' && s.view.check) sub = tr('check');
      else if (s.kind === 'checkers' && ui.path.length > 1) sub = tr('continueCapture');
      else if (PUZZLE(s.kind) && s.view.mode !== 'turns') {
        const b = s.view.boards[s.view.mode === 'race' ? s.mySide : 0];
        title = b.done ? tr(b.done) : tr(MODE_KEYS[s.view.mode]);
        sub = s.kind === 'minas' ? tr('minesN', { n: b.count }) : tr('pegsLeft', { n: b.left });
      }
      else if (s.kind === 'minas' && s.view.out[s.mySide]) sub = tr('out');
      else if (s.kind === 'naval' && s.view.phase === 'setup') { title = tr('fleetSetup'); sub = s.view.ready[s.mySide] ? tr('waitingFleets', { n: s.view.ready.filter((x) => !x).length }) : tr('fleetHint'); }
      else if (s.kind === 'naval' && !s.view.alive[s.mySide]) sub = tr('out');
      else if (s.kind === 'trilha' && s.view.remove) sub = s.isMyTurn ? tr('removePiece') : tr('removing', { name: s.activeName });
      else if (s.kind === 'trilha' && s.isMyTurn && s.moves[0] && s.moves[0].type === 'place') sub = tr('placePiece');
      else if (s.isMyTurn && s.kind === 'dominoes' && s.moves[0] && s.moves[0].type !== 'play') sub = tr(s.moves[0].type === 'draw' ? 'mustDraw' : 'mustPass');
      else if (s.kind === 'backgammon' && s.view.noMoves && s.view.last) sub = tr('noMoves', { dice: s.view.last.rolled.join('-') });
      else if (s.isMyTurn && s.kind === 'naval') sub = tr('aimHint');
      else if (s.isMyTurn && s.kind !== 'dominoes' && s.kind !== 'backgammon') sub = tr(ui.sel == null && !ui.path.length ? 'selectPiece' : 'selectTarget');
    }
    const I = window.Icons.icon;
    const mineTimer = s.timer && s.timer.seat === s.mySide && s.phase === 'playing';
    const pausedBox = s.paused ? `<p class="paused-note">${I('pause')} ${tr('pausedPhone')}</p>` : '';
    return `<div class="card head ${s.isMyTurn ? 'mine' : ''}">
      <div class="head-row"><p class="kicker">${tr(GAME_KEYS[s.kind])}${sideChip()}</p>
      ${mineTimer ? `<span class="p-tmr" id="p-tmr">${I('clock')}<b></b></span>` : ''}
      <button type="button" class="help-btn" data-act="rules" aria-label="${tr('btnRules')}">${I('help')}</button></div>
      <h2>${esc(title)}</h2>${sub ? `<p class="muted">${esc(sub)}</p>` : ''}${pausedBox}</div>`;
  }
  function sideChip() {
    if (state.kind === 'dominoes' || state.kind === 'naval' || PUZZLE(state.kind) || state.mySide < 0) return '';
    return ` · ${tr(state.mySide === 0 ? 'white' : 'black')}`;
  }

  function drawOfferCard() {
    const s = state;
    if (s.drawOffer == null || s.phase !== 'playing' || !['chess', 'checkers', 'trilha'].includes(s.kind)) return '';
    if (s.drawOffer === s.mySide) return `<div class="card"><p class="muted">${tr('drawPending')}</p></div>`;
    return `<div class="card offer"><p>${esc(tr('drawOffered', { name: s.players[s.drawOffer].name }))}</p>
      <div class="row"><button type="button" class="btn" data-act="accept">${tr('accept')}</button><button type="button" class="btn" data-act="decline">${tr('decline')}</button></div></div>`;
  }

  function actionsCard() {
    const s = state;
    if (s.phase !== 'playing' || s.kind === 'dominoes' || s.kind === 'naval' || PUZZLE(s.kind) || s.mySide > 1) return '';
    const armed = ui.armed === 'resign';
    return `<div class="row actions">
      ${['chess', 'checkers', 'trilha'].includes(s.kind) && s.drawOffer == null ? `<button type="button" class="btn" data-act="offer">${tr('offerDraw')}</button>` : ''}
      <button type="button" class="btn danger ${armed ? 'armed' : ''}" data-act="resign">${armed ? tr('tapAgain') : tr('resign')}</button></div>`;
  }

  function boardChess() {
    const s = state, v = s.view;
    const o = { flip: s.mySide === 1, interactive: s.isMyTurn };
    if (s.isMyTurn) {
      if (ui.sel == null) o.hints = B.Pick.chessSources(s.moves);
      else { o.sel = ui.sel; o.targets = B.Pick.chessTargets(s.moves, ui.sel); }
    }
    const mine = s.mySide === 1 ? 'b' : 'w', theirs = mine === 'w' ? 'b' : 'w';
    let promo = '';
    if (ui.promo) {
      const white = mine === 'w';
      promo = `<div class="card"><p class="kicker">${tr('promoteTo')}</p><div class="promo">${['q', 'r', 'b', 'n'].map((p) => `<button type="button" class="promo-btn" data-promo="${p}">${B.pieceSvg(white ? p.toUpperCase() : p)}</button>`).join('')}</div></div>`;
    }
    return `<div class="caps">${B.capturedRow(v.captured[theirs])}</div>${B.chess(v, o)}<div class="caps">${B.capturedRow(v.captured[mine])}</div>${promo}`;
  }

  function boardCheckers() {
    const s = state, v = s.view;
    const o = { flip: s.mySide === 1, interactive: s.isMyTurn };
    if (s.isMyTurn) {
      if (!ui.path.length) o.hints = B.Pick.ckSources(s.moves);
      else {
        o.sel = ui.path[ui.path.length - 1];
        o.targets = B.Pick.ckNext(s.moves, ui.path);
        const m = B.Pick.ckMatches(s.moves, ui.path)[0];
        if (m) o.dead = new Set(m.caps.slice(0, ui.path.length - 1));
        o.last = ui.path.slice(0, -1);
      }
    }
    return B.checkers(v, o);
  }

  function boardTrilha() {
    const s = state, v = s.view;
    const o = { interactive: s.isMyTurn, sel: ui.sel };
    if (s.isMyTurn) {
      o.removable = B.Pick.trRemovable(s.moves);
      o.targets = B.Pick.trTargets(s.moves, ui.sel);
      if (ui.sel == null) o.sources = B.Pick.trSources(s.moves);
    }
    const me = s.mySide === 1 ? 'b' : 'w', op = me === 'w' ? 'b' : 'w';
    const cnt = (c) => v.board.filter((x) => x === c).length;
    return `${B.trilha(v, o)}<p class="muted small center">${tr('you')}: ${cnt(me)}${v.hand[me] ? ` · ${tr('toPlace', { n: v.hand[me] })}` : ''} — ${esc(s.players[s.mySide === 1 ? 0 : 1].name)}: ${cnt(op)}${v.hand[op] ? ` · ${tr('toPlace', { n: v.hand[op] })}` : ''}</p>`;
  }

  function boardNaval() {
    const s = state, v = s.view, n = v.size, me = s.mySide;
    const myShips = (s.fleet || []).map((x) => (x ? x.cells : null));
    if (v.phase === 'setup') {
      const ready = v.ready[me];
      if (ui.ship != null && ui.ship >= v.fleet.length) ui.ship = null;
      if (ui.ship == null && !ready) { const free = myShips.findIndex((x) => !x); ui.ship = free >= 0 ? free : null; }
      const sel = ui.ship, selPlaced = sel != null && myShips[sel];
      const chips = v.fleet.map((len, i) => `<button type="button" class="btn ship-chip ${sel === i ? 'on' : ''} ${myShips[i] ? 'done' : ''}" data-ship="${i}" ${ready ? 'disabled' : ''} aria-label="${tr('shipLen', { n: len })}">${B.shipIcon(len)}</button>`).join('');
      const all = myShips.every(Boolean);
      const I = window.Icons.icon;
      const tools = ready ? '' : selPlaced
        ? `<div class="ship-tools"><span class="muted small">${tr('shipLen', { n: v.fleet[sel] })}</span><button type="button" class="btn" data-act="srotate">${I('rotate')} ${tr('shipRotate')}</button><button type="button" class="btn danger" data-act="sremove">${I('trash')} ${tr('shipRemove')}</button><button type="button" class="btn" data-act="sdone">${tr('shipDone')}</button></div>`
        : `<div class="row"><button type="button" class="btn" data-act="rotate">${I('rotate')} ${tr(ui.dir === 'h' ? 'horizontal' : 'vertical')}</button><button type="button" class="btn" data-act="frandom">${tr('fleetRandom')}</button><button type="button" class="btn" data-act="fclear">${tr('fleetClear')}</button></div>`;
      return `${B.navalGrid(n, { ships: myShips, interactive: !ready, setup: !ready, selShip: selPlaced ? sel : -1 })}
        ${ready ? '' : `<div class="ship-chips">${chips}</div>${tools}`}
        ${ready ? `<button type="button" class="btn wide" data-act="funready">${tr('fleetEdit')}</button>` : `<button type="button" class="cta wide" data-act="fready" ${all ? '' : 'disabled'}>${tr('fleetReady')}</button>`}`;
    }
    const opps = s.players.map((p, i) => i).filter((i) => i !== me && v.alive[i]);
    if (ui.target == null || !opps.includes(ui.target)) ui.target = opps[0];
    const t = ui.target;
    const W = Math.min(n, 12);
    ui.win.x = Math.max(0, Math.min(ui.win.x, n - W)); ui.win.y = Math.max(0, Math.min(ui.win.y, n - W));
    const tabs = opps.length > 1 ? `<div class="seg wrap">${opps.map((i) => `<button type="button" class="${i === t ? 'active' : ''}" data-tgt="${i}">${esc(s.players[i].name)}</button>`).join('')}</div>` : `<p class="kicker">${esc(tr('fireAt', { name: s.players[t] ? s.players[t].name : '' }))}</p>`;
    const pan = n > W ? `<div class="pan"><button type="button" class="btn" data-pan="-1,0">←</button><button type="button" class="btn" data-pan="0,-1">↑</button><span class="muted small">${ui.win.x + 1}–${ui.win.x + W} · ${ui.win.y + 1}–${ui.win.y + W}</span><button type="button" class="btn" data-pan="0,1">↓</button><button type="button" class="btn" data-pan="1,0">→</button></div>` : '';
    const canFire = s.isMyTurn && t != null;
    const grid = t != null ? B.navalGrid(n, { shots: v.shots[t], sunk: v.sunk[t], last: ui.aim != null ? ui.aim : (v.last && v.last.target === t ? v.last.cell : -1), interactive: canFire, target: t, win: n > W ? { x: ui.win.x, y: ui.win.y, w: W } : null }) : '';
    const fire = canFire ? `<button type="button" class="cta wide" data-act="fire" ${ui.aim != null ? '' : 'disabled'}>${tr('fireAt', { name: s.players[t].name })}</button>` : '';
    return `${tabs}${grid}${pan}${fire}
      <div class="card"><p class="kicker">${tr('yourFleet')}</p><div class="mini-sea">${B.navalGrid(n, { shots: v.shots[me], ships: myShips, sunk: v.sunk[me] })}</div></div>`;
  }

  function boardPuzzle() {
    const s = state, v = s.view, me = s.mySide;
    const b = v.boards[v.mode === 'race' ? me : 0];
    const live = s.isMyTurn;
    let html;
    if (s.kind === 'minas') {
      const W = Math.min(b.cols, 10);
      ui.win.x = Math.max(0, Math.min(ui.win.x, b.cols - W)); ui.win.y = Math.max(0, Math.min(ui.win.y, b.rows - W));
      const big = b.cols > W;
      html = B.minas(b, { interactive: live, win: big ? { x: ui.win.x, y: ui.win.y, w: W } : null, last: v.last && v.last.move ? v.last.move.cell : -1 });
      if (big) html += `<div class="pan"><button type="button" class="btn" data-pan="-1,0">←</button><button type="button" class="btn" data-pan="0,-1">↑</button><span class="muted small">${ui.win.x + 1}–${ui.win.x + W} · ${ui.win.y + 1}–${ui.win.y + W}</span><button type="button" class="btn" data-pan="0,1">↓</button><button type="button" class="btn" data-pan="1,0">→</button></div>`;
      if (live) html += `<div class="seg wide-seg"><button type="button" class="${ui.flag ? '' : 'active'}" data-act="dig">${tr('digMode')}</button><button type="button" class="${ui.flag ? 'active' : ''}" data-act="flag">${tr('flagMode')}</button></div>`;
    } else {
      const ms = live ? B.Pick.r1Moves(b.pegs) : [];
      const o = { interactive: live, sel: ui.sel };
      if (live) { if (ui.sel == null) o.sources = new Set(ms.map((m) => m.from)); else o.targets = new Set(ms.filter((m) => m.from === ui.sel).map((m) => m.to)); }
      html = B.resta1(b, o);
    }
    if (v.mode !== 'coop' && s.players.length > 1) {
      const rows = s.players.map((p, i) => {
        const pb = v.boards[v.mode === 'race' ? i : 0];
        const val = v.mode === 'race' ? (s.kind === 'minas' ? tr('cellsOpen', { n: pb.revealed, t: pb.safe }) : tr('pegsLeft', { n: pb.left })) : (s.kind === 'minas' ? tr('cellsOpen', { n: v.score[i], t: pb.safe }) : '');
        return `<li class="${p.id === s.me.id ? 'me' : ''}"><span>${esc(p.name)}</span><span class="muted small">${v.out[i] ? tr('out') : val}</span></li>`;
      }).join('');
      html += `<div class="card"><p class="kicker">${tr('progress')}</p><ul class="scores">${rows}</ul></div>`;
    }
    return html;
  }

  function boardBackgammon() {
    const s = state, v = s.view;
    const rolling = s.isMyTurn && s.moves[0] && s.moves[0].type === 'roll';
    const o = { flip: s.mySide === 1, interactive: s.isMyTurn && !rolling };
    if (o.interactive) {
      if (ui.sel == null) o.sources = B.Pick.bgSources(s.moves);
      else { o.sel = ui.sel; o.targets = B.Pick.bgTargets(s.moves, ui.sel); }
    }
    const me = s.mySide === 1 ? 'b' : 'w', op = me === 'w' ? 'b' : 'w';
    // Points are narrow on a phone, so the same picks are also offered as big buttons.
    const label = (p) => (p === 'bar' ? tr('bar') : p === 'off' ? tr('bearOff') : String(me === 'w' ? p + 1 : 24 - p));
    let pick = '';
    if (o.interactive) {
      const srcs = [...B.Pick.bgSources(s.moves)];
      pick = `<div class="bg-pick">${srcs.map((p) => `<button type="button" class="btn ${ui.sel === p ? 'on' : ''}" data-pt="${p}">${label(p)}</button>`).join('')}</div>`;
      if (ui.sel != null) {
        const tg = B.Pick.bgTargets(s.moves, ui.sel);
        pick += `<div class="bg-pick">${[...tg.entries()].map(([to, d]) => `<button type="button" class="cta" data-pt="${to}">${label(ui.sel)} → ${label(to)} · ${d}</button>`).join('')}</div>`;
      }
    }
    return `${B.backgammon(v, o)}${pick}
      <p class="muted small center">${tr('pip')}: ${v.pip[me]} / ${v.pip[op]} · ${tr('bearOff')}: ${v.off[me]}/15</p>
      ${rolling ? `<button type="button" class="cta wide" data-act="roll">${tr('roll')}</button>` : ''}`;
  }

  function boardDominoes() {
    const s = state, v = s.view;
    const ends = v.line.length ? [v.line[0], v.line[v.line.length - 1]] : null;
    const table = ends
      ? `<div class="ends"><div class="end"><span class="muted small">${tr('leftEnd')}</span>${B.tile(ends[0][0], ends[0][1], { cls: 'end-tile' })}<b>${ends[0][0]}</b></div>
         <span class="muted small">${tr('tiles', { n: v.line.length })}</span>
         <div class="end"><span class="muted small">${tr('rightEnd')}</span>${B.tile(ends[1][0], ends[1][1], { cls: 'end-tile' })}<b>${ends[1][1]}</b></div></div>`
      : `<p class="muted center">${tr('emptyLine')}</p>`;
    const playable = new Set(s.isMyTurn ? s.moves.filter((m) => m.type === 'play').map((m) => m.tile) : []);
    const hand = (s.hand || []).map((tl) => {
      const k = `${tl[0]}-${tl[1]}`;
      const cls = ui.tileSel === k ? 'sel' : playable.has(k) ? 'can' : s.isMyTurn ? 'no' : '';
      return `<button type="button" class="tile-btn" data-tile="${k}" ${playable.has(k) ? '' : 'disabled'}>${B.tile(tl[0], tl[1], { vertical: true, cls })}</button>`;
    }).join('');
    let sides = '';
    if (ui.tileSel) {
      const opts = s.moves.filter((m) => m.type === 'play' && m.tile === ui.tileSel);
      sides = `<div class="row">${opts.map((m) => `<button type="button" class="cta" data-side="${m.side}">${tr(m.side === 'L' ? 'playLeft' : 'playRight')}</button>`).join('')}</div>`;
    }
    const m0 = s.isMyTurn && s.moves[0];
    const extra = m0 && m0.type === 'draw' ? `<button type="button" class="cta wide" data-act="drawtile">${tr('drawTile')} (${v.boneyard})</button>`
      : m0 && m0.type === 'pass' ? `<button type="button" class="cta wide" data-act="pass">${tr('pass')}</button>` : '';
    const scores = s.players.map((p, i) => `<li class="${p.id === s.me.id ? 'me' : ''}"><span>${esc(p.name)}</span><span class="muted small">${tr('tiles', { n: v.handCounts[i] })}</span><b>${v.scores[i]}</b></li>`).join('');
    const next = v.roundResult && s.phase === 'playing' ? `<button type="button" class="btn wide" data-act="next">${tr('nextRound')}</button>` : '';
    return `<div class="card felt dom-phone">${table}</div>
      <div class="card"><p class="kicker">${tr('yourHand')}</p><div class="hand">${hand}</div>${sides}${extra}</div>
      ${next}
      <div class="card"><p class="kicker">${tr('scoreTo', { n: v.target })} · ${tr('boneyard')}: ${v.boneyard}</p><ul class="scores">${scores}</ul></div>`;
  }

  function render() {
    if (!state || !state.me) return;
    document.getElementById('p-name').textContent = state.me.name;
    if (state.phase === 'lobby' || !state.view) {
      root.innerHTML = `<div class="card center"><h2>${esc(state.me.name)}</h2><p class="muted">${tr('connected')}</p><p class="kicker">${tr(GAME_KEYS[state.kind])}</p></div>`;
      return;
    }
    const board = { chess: boardChess, checkers: boardCheckers, trilha: boardTrilha, naval: boardNaval, minas: boardPuzzle, resta1: boardPuzzle, backgammon: boardBackgammon, dominoes: boardDominoes }[state.kind]();
    root.innerHTML = `${headCard()}${drawOfferCard()}<div class="pboard pboard-${state.kind}${state.paused ? ' is-paused' : ''}">${board}</div>${actionsCard()}`;
    updateTimer();
  }

  // ---------- Input ----------
  root.addEventListener('click', (e) => {
    if (!state || !state.view) return;
    const s = state;
    const act = e.target.closest('[data-act]');
    if (act) { onAct(act.dataset.act); return; }
    if (s.kind === 'naval') { onNaval(e); return; }
    if (PUZZLE(s.kind)) { onPuzzle(e); return; }
    if (!s.isMyTurn) return;
    const sqEl = e.target.closest('[data-sq]');
    const ptEl = e.target.closest('[data-pt]');
    const tileEl = e.target.closest('[data-tile]');
    const sideEl = e.target.closest('[data-side]');
    const promoEl = e.target.closest('[data-promo]');
    const moves = s.moves;
    if (promoEl && ui.promo) {
      send({ type: 'MOVE', move: { from: ui.promo.from, to: ui.promo.to, promo: promoEl.dataset.promo } });
      ui.promo = null;
    } else if (sqEl && s.kind === 'trilha') {
      const r = B.Pick.trTap(moves, ui.sel, Number(sqEl.dataset.sq));
      if (r.send) { send({ type: 'MOVE', move: r.send }); ui.sel = null; } else ui.sel = r.sel;
    } else if (sqEl && s.kind === 'chess') {
      const q = Number(sqEl.dataset.sq);
      if (ui.sel != null && B.Pick.chessTargets(moves, ui.sel).has(q)) {
        if (B.Pick.needsPromo(moves, ui.sel, q)) ui.promo = { from: ui.sel, to: q };
        else { send({ type: 'MOVE', move: { from: ui.sel, to: q } }); ui.sel = null; }
      } else ui.sel = B.Pick.chessSources(moves).has(q) && ui.sel !== q ? q : null;
    } else if (sqEl && s.kind === 'checkers') {
      const q = Number(sqEl.dataset.sq);
      if (ui.path.length && B.Pick.ckNext(moves, ui.path).has(q)) {
        ui.path.push(q);
        const done = B.Pick.ckComplete(moves, ui.path);
        if (done) { send({ type: 'MOVE', move: { path: done.path } }); ui.path = []; }
      } else ui.path = B.Pick.ckSources(moves).has(q) && ui.path[0] !== q ? [q] : [];
    } else if (ptEl && s.kind === 'backgammon') {
      const raw = ptEl.dataset.pt;
      const p = raw === 'bar' || raw === 'off' ? raw : Number(raw);
      const tg = ui.sel != null ? B.Pick.bgTargets(moves, ui.sel) : null;
      if (tg && tg.has(p)) { send({ type: 'MOVE', move: { from: ui.sel, die: tg.get(p) } }); ui.sel = null; }
      else ui.sel = B.Pick.bgSources(moves).has(p) && ui.sel !== p ? p : null;
    } else if (tileEl && s.kind === 'dominoes') {
      const k = tileEl.dataset.tile;
      const opts = moves.filter((m) => m.type === 'play' && m.tile === k);
      if (opts.length === 1) { send({ type: 'MOVE', move: { tile: k, side: opts[0].side } }); ui.tileSel = null; }
      else ui.tileSel = opts.length && ui.tileSel !== k ? k : null;
    } else if (sideEl && s.kind === 'dominoes' && ui.tileSel) {
      send({ type: 'MOVE', move: { tile: ui.tileSel, side: sideEl.dataset.side } });
      ui.tileSel = null;
    } else return;
    render();
  });

  function onPuzzle(e) {
    const s = state, v = s.view;
    const pan = e.target.closest('[data-pan]');
    if (pan) { const [dx, dy] = pan.dataset.pan.split(',').map(Number); ui.win.x += dx * 5; ui.win.y += dy * 5; render(); return; }
    if (!s.isMyTurn) return;
    const cell = e.target.closest('[data-cell]');
    const hole = e.target.closest('[data-hole]');
    if (cell) { send({ type: 'MOVE', move: { type: ui.flag ? 'flag' : 'reveal', cell: Number(cell.dataset.cell) } }); return; }
    if (!hole) return;
    const h = Number(hole.dataset.hole);
    const ms = B.Pick.r1Moves(v.boards[v.mode === 'race' ? s.mySide : 0].pegs);
    if (ui.sel != null && ms.some((m) => m.from === ui.sel && m.to === h)) { send({ type: 'MOVE', move: { from: ui.sel, to: h } }); ui.sel = null; }
    else ui.sel = ms.some((m) => m.from === h) && ui.sel !== h ? h : null;
    render();
  }

  // ---------- Fleet editor: drag ships from the tray or the sea, tap to select / place ----------
  const drag = { on: false, moved: false, ship: null, grab: 0, dir: 'h', x: 0, y: 0, anchor: null, ok: false, justDropped: false };
  const myShips = () => (state && state.fleet ? state.fleet.map((x) => (x ? x.cells : null)) : []);
  function seaCellAt(x, y) {
    const sea = root.querySelector('.sea.setup .sea-in');
    if (!sea) return null;
    const r = sea.getBoundingClientRect(), n = state.view.size;
    if (x < r.left || y < r.top || x >= r.right || y >= r.bottom) return null;
    return Math.floor(((y - r.top) / r.height) * n) * n + Math.floor(((x - r.left) / r.width) * n);
  }
  function showPreview(cells, ok) {
    root.querySelectorAll('.sea.setup .nc.pv').forEach((el) => el.classList.remove('pv', 'bad'));
    if (!cells) return;
    const grid = root.querySelectorAll('.sea.setup .nc');
    for (const c of cells) if (grid[c]) { grid[c].classList.add('pv'); if (!ok) grid[c].classList.add('bad'); }
  }
  function anchorFor(cell, n) {
    const r = Math.floor(cell / n), c = cell % n;
    return drag.dir === 'v' ? Math.max(0, r - drag.grab) * n + c : r * n + Math.max(0, c - drag.grab);
  }
  root.addEventListener('pointerdown', (e) => {
    if (!state || state.kind !== 'naval' || !state.view || state.view.phase !== 'setup' || state.view.ready[state.mySide]) return;
    const n = state.view.size, ships = myShips();
    const chip = e.target.closest('[data-ship]');
    const cell = seaCellAt(e.clientX, e.clientY);
    let ship = null, grab = 0, dir = ui.dir;
    if (cell != null) {
      const k = ships.findIndex((cs) => cs && cs.includes(cell));
      if (k >= 0) { ship = k; grab = ships[k].indexOf(cell); dir = B.Pick.navDir(ships[k], n); }
    } else if (chip) { ship = Number(chip.dataset.ship); grab = 0; dir = ships[ship] ? B.Pick.navDir(ships[ship], n) : ui.dir; }
    Object.assign(drag, { on: true, moved: false, ship, grab, dir, x: e.clientX, y: e.clientY, anchor: null, ok: false, startCell: cell, justDropped: false });
  });
  window.addEventListener('pointermove', (e) => {
    if (!drag.on || drag.ship == null) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 8) return;
    if (!drag.moved) {
      drag.moved = true;
      const art = root.querySelector(`[data-ship-art="${drag.ship}"]`);
      if (art) art.classList.add('dragging');
    }
    e.preventDefault();
    const n = state.view.size, cell = seaCellAt(e.clientX, e.clientY);
    if (cell == null) { drag.anchor = null; showPreview(null); return; }
    drag.anchor = anchorFor(cell, n);
    const cells = B.Pick.navCells(n, drag.anchor, state.view.fleet[drag.ship], drag.dir);
    drag.ok = B.Pick.navFits(n, myShips(), cells, drag.ship);
    showPreview(cells, drag.ok);
  }, { passive: false });
  window.addEventListener('pointerup', (e) => {
    if (!drag.on) return;
    drag.on = false;
    if (drag.moved) {
      drag.justDropped = true;
      setTimeout(() => { drag.justDropped = false; }, 50);
      if (drag.anchor != null && drag.ok) { const wasPlaced = Boolean(myShips()[drag.ship]); ui.ship = wasPlaced ? drag.ship : null; send({ type: 'FLEET', op: 'place', ship: drag.ship, cell: drag.anchor, dir: drag.dir }); }
      else render();
      return;
    }
    // A tap: on a ship selects it; on open water places (or moves) the selected ship there.
    const n = state && state.view ? state.view.size : 0, cell = drag.startCell;
    if (cell == null || !state || state.view.phase !== 'setup') return;
    const ships = myShips(), k = ships.findIndex((cs) => cs && cs.includes(cell));
    if (k >= 0) { ui.ship = k; render(); return; }
    if (ui.ship == null || ui.ship < 0) return;
    const dir = ships[ui.ship] ? B.Pick.navDir(ships[ui.ship], n) : ui.dir;
    const cells = B.Pick.navCells(n, cell, state.view.fleet[ui.ship], dir);
    if (!B.Pick.navFits(n, ships, cells, ui.ship)) { flash(tr('noFit')); return; }
    send({ type: 'FLEET', op: 'place', ship: ui.ship, cell, dir });
    if (!ships[ui.ship]) ui.ship = null; // next unplaced ship gets picked after the update
  });
  // Rotate a placed ship around its first cell, sliding it back onto the board if needed.
  function rotateSelected() {
    const n = state.view.size, ships = myShips(), k = ui.ship;
    if (k == null || k < 0 || !ships[k]) return;
    const len = ships[k].length, dir = B.Pick.navDir(ships[k], n) === 'h' ? 'v' : 'h';
    const r0 = Math.floor(ships[k][0] / n), c0 = ships[k][0] % n;
    for (let back = 0; back < len; back++) {
      for (const side of [0, 1]) {
        const off = side ? -back : back;
        const r = dir === 'v' ? r0 - off : r0, c = dir === 'v' ? c0 : c0 - off;
        if (r < 0 || c < 0) continue;
        const cells = B.Pick.navCells(n, r * n + c, len, dir);
        if (B.Pick.navFits(n, ships, cells, k)) { send({ type: 'FLEET', op: 'place', ship: k, cell: r * n + c, dir }); return; }
      }
    }
    flash(tr('noFit'));
  }
  function flash(msg) {
    const d = document.createElement('div');
    d.className = 'p-toast';
    d.textContent = msg;
    document.body.appendChild(d);
    setTimeout(() => d.remove(), 1800);
  }

  function onNaval(e) {
    const s = state, v = s.view;
    const chip = e.target.closest('[data-ship]');
    const cell = e.target.closest('[data-cell]');
    const tgt = e.target.closest('[data-tgt]');
    const pan = e.target.closest('[data-pan]');
    if (chip) { if (drag.justDropped) return; ui.ship = Number(chip.dataset.ship); }
    else if (cell && v.phase === 'setup') return; // handled by the fleet editor's pointer logic
    else if (cell && v.phase === 'battle' && s.isMyTurn) {
      const c = Number(cell.dataset.cell);
      if (ui.aim === c) { send({ type: 'MOVE', move: { target: ui.target, cell: c } }); ui.aim = null; } else ui.aim = c;
    } else if (tgt) { ui.target = Number(tgt.dataset.tgt); ui.aim = null; }
    else if (pan) { const [dx, dy] = pan.dataset.pan.split(',').map(Number); ui.win.x += dx * 6; ui.win.y += dy * 6; }
    else return;
    render();
  }

  function updateTimer() {
    const el = document.getElementById('p-tmr');
    if (!el || timerEnd == null) return;
    const secs = Math.max(0, Math.ceil((timerEnd - Date.now()) / 1000));
    el.querySelector('b').textContent = `${secs}s`;
    el.classList.toggle('urgent', secs <= 10);
  }
  setInterval(updateTimer, 1000);

  function openRules() {
    const items = tr(`rules_${state.kind}`).split('|').map((x) => `<li>${esc(x)}</li>`).join('');
    const m = document.createElement('div');
    m.className = 'sheet';
    m.innerHTML = `<div class="sheet-card" role="dialog" aria-modal="true"><div class="head-row"><h2>${tr('btnRules')}: ${tr(GAME_KEYS[state.kind])}</h2><button type="button" class="help-btn" data-close aria-label="${tr('close')}">${window.Icons.icon('close')}</button></div><ol class="rules-list">${items}</ol></div>`;
    m.addEventListener('click', (e) => { if (e.target === m || e.target.closest('[data-close]')) m.remove(); });
    document.body.appendChild(m);
  }

  function onAct(cmd) {
    switch (cmd) {
      case 'rules': openRules(); return;
      case 'roll': send({ type: 'ROLL' }); break;
      case 'dig': ui.flag = false; render(); break;
      case 'flag': ui.flag = true; render(); break;
      case 'rotate': ui.dir = ui.dir === 'h' ? 'v' : 'h'; render(); break;
      case 'frandom': ui.ship = null; send({ type: 'FLEET', op: 'random' }); break;
      case 'srotate': rotateSelected(); break;
      case 'sremove': if (ui.ship != null) send({ type: 'FLEET', op: 'remove', ship: ui.ship }); break;
      case 'sdone': ui.ship = -1; render(); break;
      case 'fclear': send({ type: 'FLEET', op: 'clear' }); break;
      case 'fready': send({ type: 'FLEET', op: 'ready' }); break;
      case 'funready': send({ type: 'FLEET', op: 'unready' }); break;
      case 'fire': if (ui.aim != null) { send({ type: 'MOVE', move: { target: ui.target, cell: ui.aim } }); ui.aim = null; } break;
      case 'drawtile': send({ type: 'DRAW_TILE' }); break;
      case 'pass': send({ type: 'PASS' }); break;
      case 'next': send({ type: 'NEXT_ROUND' }); break;
      case 'offer': send({ type: 'OFFER_DRAW' }); break;
      case 'accept': send({ type: 'ANSWER_DRAW', accept: true }); break;
      case 'decline': send({ type: 'ANSWER_DRAW', accept: false }); break;
      case 'resign':
        if (ui.armed === 'resign') { send({ type: 'RESIGN' }); ui.armed = null; }
        else { ui.armed = 'resign'; setTimeout(() => { if (ui.armed === 'resign') { ui.armed = null; render(); } }, 3000); }
        render();
        break;
      default:
    }
  }

  if (!transport.channel) {
    // Old QR or a link without its #k= key: it can never connect, so say so plainly.
    document.getElementById('p-title').textContent = tr('seatKeyMissingTitle');
    document.getElementById('p-sub').textContent = tr('seatKeyMissingSub');
  } else {
    transport.start();
  }
})();
