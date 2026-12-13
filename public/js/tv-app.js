// Main screen (TV / tablet / computer): lobby, QR join, the four tables. Renders from engine state only.
// Shared-screen play: when the side to move is a human seat, the board here is tappable too.
(function () {
  const { t, escapeHtml: esc, getLang, setLang, getTheme, setTheme, store } = window.I18N;
  const B = window.Boards;
  const app = document.getElementById('app');
  document.body.insertAdjacentHTML('afterbegin', B.sprite());

  const engine = new window.GameEngine({ onChange: () => { onEngineChange(); render(); syncSeats(); } });
  const tr = (k, v) => t(k, v, engine.state.settings.lang);
  engine.state.settings.lang = setLang(getLang());
  engine.state.seats.forEach((s) => { if (engine.isDefaultName(s.name)) s.name = engine.defaultName(Number(s.id.slice(1)), s.isBot); });
  setTheme(getTheme());
  const saved = store.get('classicos_game');
  if (window.GAME_LIMITS.GAMES.includes(saved)) engine.state.settings.game = saved; // before any render; seats start at 2

  // UI-only selection state for shared-screen play.
  const ui = { sel: null, path: [], promo: null, reveal: false, tileSel: null, armed: null, nextAt: 0, lastSeq: -1, flag: false, pinFor: null, pinBuf: '', pinMsg: '', pinTimer: 0 };
  function clearSel() { ui.sel = null; ui.path = []; ui.promo = null; ui.tileSel = null; }
  // Every new game (start or rematch) locks the shield again: keys like hand:p1:1:0:0 repeat across games.
  const startGame = engine.startGame.bind(engine);
  engine.startGame = (...a) => { ui.shieldKey = null; ui.pinFor = null; ui.pinBuf = ''; ui.pinMsg = ''; return startGame(...a); };
  // Optional 4-digit PINs for phoneless seats in hidden-info games. Host memory only.
  const pins = window.PinLock();
  const PIN_GAMES = ['dominoes', 'naval'];
  const keypad = (act, off) => `<div class="pin-pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button type="button" class="pin-key" data-${act}="${n}" ${off ? 'disabled' : ''}>${n}</button>`).join('')}<button type="button" class="pin-key fn" data-${act}="bk" aria-label="${tr('pinBack')}" ${off ? 'disabled' : ''}>${window.Icons.icon('back')}</button><button type="button" class="pin-key" data-${act}="0" ${off ? 'disabled' : ''}>0</button><span></span></div>`;
  const pinDots = (n, cls) => `<div class="pin-dots ${cls || ''}">${[0, 1, 2, 3].map((i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</div>`;
  function openPinSetup(id) {
    const s = engine.state.seats.find((x) => x.id === id);
    if (!s) return;
    let buf = '';
    const draw = () => {
      const m = document.querySelector('#modal .modal-body');
      if (!m) return;
      m.innerHTML = `<p class="muted">${tr('pinSetupDesc')}</p>${pinDots(buf.length)}${keypad('pset')}
        <div class="row center"><button type="button" class="cta" data-pin-save ${buf.length === 4 || buf.length === 0 ? '' : 'disabled'}>${tr(buf.length ? 'pinSave' : 'pinNone')}</button></div>`;
    };
    openModal(tr('pinTitle', { name: s.name }), '');
    const m = document.getElementById('modal');
    m.addEventListener('click', (e) => {
      const k = e.target.closest('[data-pset]');
      if (k) { buf = k.dataset.pset === 'bk' ? buf.slice(0, -1) : (buf + k.dataset.pset).slice(0, 4); draw(); return; }
      if (e.target.closest('[data-pin-save]')) { pins.set(id, buf); closeModal(); renderLobby(); }
    });
    draw();
  }

  // ---------- QR codes ----------
  const qrCache = new Map();
  function qrSvg(url) {
    if (qrCache.has(url)) return qrCache.get(url);
    if (!window.qrcode) return '';
    const qr = window.qrcode(0, 'M');
    qr.addData(url);
    qr.make();
    const svg = qr.createSvgTag({ cellSize: 4, margin: 1, scalable: true });
    qrCache.set(url, svg);
    return svg;
  }

  // ---------- Transport: phones send actions, receive their own sealed payload ----------
  const transport = new window.HostTransport({
    onReady: (info) => {
      document.getElementById('room-pill').textContent = info.roomId;
      qrCache.clear();
      render();
      syncSeats();
    },
    onSeatStatus: (seatId, connected) => engine.setSeatConnected(seatId, connected),
    onSeatMessage: (seatId, payload) => {
      window.KeepAwake.activity(); // a phone action counts as activity
      engine.handleSeatAction(seatId, payload);
    }
  });

  function syncSeats() {
    for (const s of engine.state.seats) if (!s.isBot) transport.sendToSeat(s.id, engine.buildSeatPayload(s.id));
  }

  // Bots act on a timer so the table can follow along; dominoes rounds advance on their own.
  setInterval(() => {
    engine.tick();
    const left = engine.state.phase === 'playing' && !engine.state.paused ? engine.timeLeftMs() : null;
    if (left != null && left > 0 && left <= 5000) window.Sound.play('tick');
    playEvents();
    updateTimer();
    engine.stepBot();
    const g = engine.state.game;
    if (engine.kind === 'dominoes' && g && g.roundResult && engine.state.phase === 'playing') {
      if (ui.nextAt && Date.now() >= ui.nextAt) { ui.nextAt = 0; engine.nextRound(); }
      else if (ui.nextAt) renderCountdown();
    }
  }, 1000);

  // Sounds: the engine says what happened; a chime when the turn passes to a person.
  let soundTurnKey = null;
  function playEvents() {
    const evs = engine.drainEvents();
    evs.forEach((ev, i) => setTimeout(() => window.Sound.play(ev.name, ev.arg), i * 110));
    const a = engine.activeSeat();
    const key = a && engine.state.phase === 'playing' && !engine.state.paused ? `${a.id}:${engine.activeIndex()}` : null;
    if (key && key !== soundTurnKey && !a.isBot && evs.every((e) => e.name !== 'start' && e.name !== 'shuffle')) {
      setTimeout(() => window.Sound.play('turn'), evs.length * 110 + 250);
    }
    soundTurnKey = key;
  }

  function onEngineChange() {
    playEvents();
    if (engine.seq === ui.lastSeq) return;
    ui.lastSeq = engine.seq;
    clearSel();
    ui.armed = null;
    if (engine.state.phase !== 'over') ui.ovMin = false;
    if (engine.state.lastTimeout != null) {
      const s = engine.state.seats[engine.state.lastTimeout];
      engine.state.lastTimeout = null;
      if (s) toast(tr('timeUp', { name: s.name }));
    }
    const g = engine.state.game;
    if (engine.kind === 'dominoes' && g && g.roundResult && engine.state.phase === 'playing') {
      if (!ui.nextAt) ui.nextAt = Date.now() + 12000;
    } else ui.nextAt = 0;
    const a = engine.activeSeat();
    if (!a || a.isBot) ui.reveal = false;
  }

  // ---------- Chrome ----------
  function renderChrome() {
    const lang = engine.state.settings.lang;
    const more = document.getElementById('lnk-more');
    more.textContent = tr('moreGames');
    more.href = `https://gametable.pages.dev/?lang=${lang}`;
    document.getElementById('lnk-notices').textContent = tr('licenses');
    document.querySelectorAll('#seg-lang button').forEach((b) => b.classList.toggle('active', b.dataset.lang === lang));
    const theme = getTheme();
    const btn = document.getElementById('btn-theme');
    btn.textContent = theme === 'dark' ? tr('themeDark') : tr('themeLight');
    // In-match effects toggle (STANDARD.md §2): shows the current mode, one tap switches it.
    const fxLite = window.GameFX.fxMode() === 'lite';
    const fx = document.getElementById('btn-fx');
    fx.textContent = tr(fxLite ? 'fxLite' : 'fxFull');
    fx.classList.toggle('is-lite', fxLite);
    fx.title = `${tr('effects')}: ${tr(fxLite ? 'fxLite' : 'fxFull')}`;
    fx.setAttribute('aria-label', fx.title);
  }

  document.getElementById('seg-lang').addEventListener('click', (e) => {
    const l = e.target.closest('button[data-lang]');
    if (!l) return;
    engine.updateSettings({ lang: setLang(l.dataset.lang) });
  });
  document.getElementById('btn-theme').addEventListener('click', () => {
    setTheme(getTheme() === 'dark' ? 'light' : 'dark');
    renderChrome();
  });
  // Header tools shared with the other Gametable games: rules, QR codes, pause, lobby, fullscreen.
  const I = (n) => window.Icons.icon(n);
  function setTool(id, icon, label, show) {
    const b = document.getElementById(id);
    b.innerHTML = I(icon);
    b.title = label;
    b.setAttribute('aria-label', label);
    if (show !== undefined) b.classList.toggle('hidden', !show);
  }
  function renderTools() {
    const inGame = engine.state.phase !== 'lobby';
    setTool('btn-rules', 'rules', tr('btnRules'));
    setTool('btn-qr', 'qr', tr('btnQr'), engine.state.seats.some((s) => !s.isBot));
    setTool('btn-pause', engine.state.paused ? 'play' : 'pause', tr(engine.state.paused ? 'btnResume' : 'btnPause'), engine.state.phase === 'playing');
    setTool('btn-lobby', 'home', tr('btnLobby'), inGame);
    setTool('btn-fullscreen', 'fullscreen', tr('btnFullscreen'), Boolean(document.documentElement.requestFullscreen));
    setTool('btn-sound', window.Sound.muted ? 'volumeOff' : 'volumeOn', tr('soundTitle'));
    const th = document.getElementById('btn-theme');
    th.innerHTML = I(getTheme() === 'dark' ? 'moon' : 'sun');
    th.title = `${tr('theme')}: ${tr(getTheme() === 'dark' ? 'themeDark' : 'themeLight')}`;
    th.setAttribute('aria-label', th.title);
  }
  // Sound panel (like Pista): mute toggle and effects volume.
  let soundPanel = null;
  function renderSoundPanel() {
    if (!soundPanel) return;
    const S = window.Sound;
    soundPanel.innerHTML = `<p class="kicker">${tr('soundTitle')}</p>
      <button type="button" class="btn wide" data-sound="mute">${I(S.muted ? 'volumeOff' : 'volumeOn')} ${tr(S.muted ? 'soundOn' : 'soundOff')}</button>
      <label class="field-label" for="vol-sfx">${tr('soundVolume')}</label>
      <input id="vol-sfx" type="range" min="0" max="100" value="${Math.round(S.volume * 100)}" ${S.muted ? 'disabled' : ''} />`;
  }
  document.getElementById('btn-sound').addEventListener('click', (e) => {
    e.stopPropagation();
    if (soundPanel) { soundPanel.remove(); soundPanel = null; return; }
    soundPanel = document.createElement('div');
    soundPanel.className = 'sound-panel';
    soundPanel.setAttribute('role', 'dialog');
    soundPanel.setAttribute('aria-label', tr('soundTitle'));
    document.body.appendChild(soundPanel);
    renderSoundPanel();
    const r = e.currentTarget.getBoundingClientRect();
    soundPanel.style.top = `${Math.round(r.bottom + 8)}px`;
    soundPanel.style.left = `${Math.round(Math.max(12, Math.min(window.innerWidth - soundPanel.offsetWidth - 12, r.right - soundPanel.offsetWidth)))}px`;
  });
  document.addEventListener('click', (e) => {
    const m = e.target.closest('[data-sound="mute"]');
    if (m) { window.Sound.toggleMute(); renderSoundPanel(); renderTools(); return; }
    if (soundPanel && !e.target.closest('.sound-panel')) { soundPanel.remove(); soundPanel = null; }
  });
  document.addEventListener('input', (e) => { if (e.target.id === 'vol-sfx') window.Sound.setVolume(e.target.value / 100); });
  document.addEventListener('change', (e) => { if (e.target.id === 'vol-sfx') window.Sound.play('move'); });
  // Browsers only start audio after a gesture: unlock on the first tap or key.
  ['pointerdown', 'keydown'].forEach((t) => document.addEventListener(t, () => window.Sound.init(), { once: true }));

  document.getElementById('btn-rules').addEventListener('click', () => openRules());
  document.getElementById('btn-qr').addEventListener('click', () => openQr());
  document.getElementById('btn-pause').addEventListener('click', () => (engine.state.paused ? engine.resume() : engine.pause()));
  document.getElementById('btn-lobby').addEventListener('click', () => engine.backToLobby());
  document.getElementById('btn-fullscreen').addEventListener('click', () => {
    try { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen(); } catch (_) {}
  });

  // ---------- Modals (rules, QR codes) ----------
  function openModal(title, body, wide) {
    closeModal();
    const m = document.createElement('div');
    m.className = 'modal';
    m.id = 'modal';
    m.innerHTML = `<div class="modal-card ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="modal-head"><h2>${esc(title)}</h2><button type="button" class="tool icon-tool" data-close aria-label="${tr('close')}">${I('close')}</button></div><div class="modal-body">${body}</div></div>`;
    m.addEventListener('click', (e) => { if (e.target === m || e.target.closest('[data-close]')) closeModal(); });
    document.body.appendChild(m);
    const c = m.querySelector('[data-close]'); if (c) c.focus();
  }
  function closeModal() { const m = document.getElementById('modal'); if (m) m.remove(); }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });
  function openRules() {
    const k = engine.kind;
    const items = tr(`rules_${k}`).split('|').map((x) => `<li>${esc(x)}</li>`).join('');
    openModal(`${tr('btnRules')}: ${tr(GAME_KEYS[k])}`, `<ol class="rules-list">${items}</ol><p class="muted small">${tr('sharedNote')}</p><p class="muted small">${tr('timerHint')}</p>`);
  }
  function openQr() {
    const humans = engine.state.seats.filter((s) => !s.isBot);
    const cards = humans.map((s) => {
      const url = transport.getSeatUrl(s.id);
      return `<div class="qr-card"><span class="pc-name">${esc(s.name)}</span><div class="qr">${qrSvg(url)}</div><span class="badge ${s.connected ? 'on' : ''}">${tr(s.connected ? 'connected' : 'waitingPhone')}</span></div>`;
    }).join('');
    openModal(tr('qrTitle'), humans.length ? `<p class="muted">${tr('qrHint')}</p><div class="qr-grid">${cards}</div>` : `<p class="muted">${tr('qrNone')}</p>`, humans.length > 1);
  }

  document.getElementById('btn-fx').addEventListener('click', () => {
    window.GameFX.setFxPref(window.GameFX.fxMode() === 'lite' ? 'full' : 'lite');
  });
  window.addEventListener('fx-change', () => render()); // keeps the lobby setting and the toggle in sync

  // ---------- Lobby ----------
  const GAME_KEYS = { chess: 'gChess', checkers: 'gCheckers', trilha: 'gTrilha', dominoes: 'gDominoes', backgammon: 'gBackgammon', naval: 'gNaval', minas: 'gMinas', resta1: 'gResta1' };
  const PUZZLE = (k) => k === 'minas' || k === 'resta1';
  const MODE_KEYS = { coop: 'modeCoop', race: 'modeRace', turns: 'modeTurns' };
  const LEVEL_KEYS = { easy: 'lvEasy', medium: 'lvMedium', hard: 'lvHard' };
  const CROWN = '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M8 27l3-13 6 7 3-10 3 10 6-7 3 13z"/></svg>';
  function gameArt(kind) {
    switch (kind) {
      case 'chess': return `<div class="art art-chess">${B.pieceSvg('n')}${B.pieceSvg('K')}</div>`;
      case 'checkers': return `<div class="art art-checkers"><span class="ck ck-b"></span><span class="ck ck-w ck-k">${CROWN}</span></div>`;
      case 'trilha': return `<div class="art art-trilha">${B.trilha({ board: ['w', '', 'b', '', 'w', '', '', 'b', '', 'w', '', '', '', 'b', '', '', 'w', '', '', '', '', '', 'b', ''] })}</div>`;
      case 'dominoes': return `<div class="art art-dominoes">${B.tile(6, 6, { vertical: true })}${B.tile(6, 3, { vertical: true })}</div>`;
      case 'minas': return `<div class="art art-minas">${B.minas({ rows: 4, cols: 4, cells: '01##12F#2*##1###' })}</div>`;
      case 'resta1': return `<div class="art art-resta1">${B.resta1({ pegs: Array.from({ length: 49 }, (_, i) => (i % 3 ? 1 : 0)) })}</div>`;
      case 'naval': return `<div class="art art-naval">${B.navalGrid(6, { ships: [[7, 8, 9], [27, 33]], shots: '.'.repeat(8) + 'x' + '.'.repeat(11) + 'o' + '.'.repeat(6) + 'x' + '.'.repeat(5) + 'x' + '.'.repeat(2) })}</div>`;
      case 'backgammon': return `<div class="art art-backgammon">${B.die(5)}${B.die(3, { cls: 'db' })}</div>`;
      default: return '';
    }
  }
  function sideLabel(i) {
    if (!engine.twoPlayer()) return '';
    return `<span class="chip ${i === 0 ? 'chip-w' : 'chip-b'}">${tr(i === 0 ? 'white' : 'black')}${i === 0 && engine.kind !== 'backgammon' ? ` · ${tr('startsFirst')}` : ''}</span>`;
  }

  function seatCard(s, i) {
    const url = transport.getSeatUrl(s.id);
    const status = s.isBot ? '' : `<span class="badge ${s.connected ? 'on' : ''}">${tr(s.connected ? 'connected' : 'waitingPhone')}</span>`;
    const [min] = window.GAME_LIMITS.SEATS[engine.kind];
    return `
      <article class="seat ${s.connected ? 'connected' : ''}">
        <div class="seat-head">
          ${sideLabel(i)}
          <input class="seat-name" data-name="${s.id}" value="${esc(s.name)}" maxlength="${window.GAME_LIMITS.NAME_MAX}" aria-label="${esc(s.name)}" />
          ${status}
        </div>
        ${s.isBot ? '' : `<div class="qr">${qrSvg(url)}</div><a class="small-link" href="${esc(url)}" target="_blank" rel="noopener">${tr('openOnDevice')}</a>`}
        ${!s.isBot && PIN_GAMES.includes(engine.kind) ? `<button type="button" class="btn small pin-btn ${pins.has(s.id) ? 'on' : ''}" data-pin="${s.id}">${window.Icons.icon('lock')} ${tr(pins.has(s.id) ? 'pinActive' : 'pinSet')}</button>` : ''}
        <div class="seat-foot">
          <div class="seg" role="group">
            <button type="button" class="${s.isBot ? '' : 'active'}" data-type="${s.id}:player">${tr('typePlayer')}</button>
            <button type="button" class="${s.isBot ? 'active' : ''}" data-type="${s.id}:bot">${tr('typeBot')}</button>
          </div>
          ${engine.state.seats.length > min || !s.isBot ? `<button type="button" class="icon-x" data-remove="${s.id}" aria-label="${tr('remove')}">✕</button>` : ''}
        </div>
      </article>`;
  }

  // What kind of table this is, from the seats: solo, you vs the computer, people only, or a bot demo.
  function setupLabel() {
    const seats = engine.state.seats, people = seats.filter((s) => !s.isBot).length, bots = seats.length - people;
    if (!people) return tr('setupBots');
    if (people === 1 && !bots) return tr('setupSolo');
    if (people === 1) return tr(bots === 1 ? 'setupVsBot' : 'setupVsBots', { n: bots });
    return bots ? tr('setupMixed', { n: people, b: bots }) : tr('setupPeople', { n: people });
  }

  function renderLobby() {
    ui.prevView = null;
    pins.forget(engine.state.seats.filter((s) => !s.isBot).map((s) => s.id));
    const fxPref = window.GameFX.getFxPref();
    const fxBtns = [['auto', 'fxAuto'], ['full', 'fxFull'], ['lite', 'fxLite']]
      .map(([v, k]) => `<button type="button" class="${fxPref === v ? 'active' : ''}" data-fx="${v}">${tr(k)}</button>`).join('');
    const fxNote = fxPref === 'auto' ? tr('fxAutoNote', { mode: tr(window.GameFX.fxMode() === 'lite' ? 'fxLite' : 'fxFull') }) : '';
    const kind = engine.kind;
    const [min, max] = window.GAME_LIMITS.SEATS[kind];
    const n = engine.state.seats.length;
    const games = window.GAME_LIMITS.GAMES.map((g) => `
      <button type="button" class="game-card ${g === kind ? 'active' : ''}" data-game="${g}" aria-pressed="${g === kind}">
        ${gameArt(g)}
        <span class="gc-name">${tr(GAME_KEYS[g])}</span>
        <span class="gc-sub">${tr(`${GAME_KEYS[g]}Sub`)}</span>
      </button>`).join('');
    const targets = window.GAME_LIMITS.TARGETS.map((v) => `<button type="button" class="${engine.state.settings.target === v ? 'active' : ''}" data-target="${v}">${v}</button>`).join('');
    app.innerHTML = `
      <section class="hero">
        <div class="hero-text">
          <h1 class="sr-only">Clássicos</h1>
          <img class="hero-logo" src="assets/brand/logo-${engine.state.settings.lang === 'en' ? 'en' : 'pt'}.svg" alt="" width="1000" height="360" />
          <h2>${tr('lobbyTitle')}</h2>
          <p class="muted">${tr('lobbySub')}</p>
        </div>
        <button type="button" class="cta" id="btn-start">${tr('start')}</button>
      </section>
      <section class="games" aria-label="${tr('chooseGame')}">${games}</section>
      <div class="lobby-grid">
        <section class="panel">
          <div class="panel-head">
            <h3>${tr('players')} <span class="muted small">${min === max ? tr('seats2') : tr('seatsHint', { min, max })}</span></h3>
            <p class="setup-label">${setupLabel()}</p>
            <div class="row">
              ${n < max ? `<button type="button" class="btn" id="btn-add-player">${tr('addPlayer')}</button>
              <button type="button" class="btn" id="btn-add-bot">${tr('addBot')}</button>` : ''}
              ${max === 2 && n === 2 ? `<button type="button" class="btn" id="btn-swap">${tr('swapSides')}</button>` : ''}
            </div>
          </div>
          <div class="seats">${engine.state.seats.map(seatCard).join('')}</div>
        </section>
        <section class="panel">
          <h3>${tr('settings')}</h3>
          ${kind === 'dominoes' ? `<label class="field-label">${tr('target')}</label><div class="seg" id="seg-target" role="group">${targets}</div>` : ''}
          ${PUZZLE(kind) ? `<label class="field-label">${tr('mode')}</label><div class="seg wrap" id="seg-mode" role="group">${window.GAME_LIMITS.MODES.map((m) => `<button type="button" class="${engine.state.settings.mode === m ? 'active' : ''}" data-mode="${m}" ${m !== 'coop' && n < 2 ? 'disabled' : ''}>${tr(MODE_KEYS[m])}</button>`).join('')}</div>` : ''}
          ${kind === 'minas' ? `<label class="field-label">${tr('level')}</label><div class="seg wrap" id="seg-level" role="group">${window.GAME_LIMITS.LEVELS.map((m) => `<button type="button" class="${engine.state.settings.level === m ? 'active' : ''}" data-level="${m}">${tr(LEVEL_KEYS[m])}</button>`).join('')}</div>` : ''}
          ${kind === 'naval' ? `<label class="field-label">${tr('boardSize')}</label><div class="seg wrap" id="seg-size" role="group">${window.ClassicRules.Naval.SIZES.map((v) => `<button type="button" class="${engine.state.settings.navalSize === v ? 'active' : ''}" data-size="${v}">${v}×${v}</button>`).join('')}</div>` : ''}
          <label class="field-label">${tr('turnTimer')}</label>
          <div class="seg wrap" id="seg-timer" role="group">${window.GAME_LIMITS.TIMER_OPTIONS.map((v) => `<button type="button" class="${engine.turnSeconds === v ? 'active' : ''}" data-timer="${v}">${v === 0 ? tr('timerOff') : v === 120 ? tr('timer2m') : tr('timerS', { n: v })}</button>`).join('')}</div>
          <p class="muted small">${tr('timerHint')}</p>
          <label class="field-label">${tr('effects')}</label>
          <div class="seg" id="seg-fx" role="group">${fxBtns}</div>
          <p class="muted small">${esc(fxNote)}</p>
        </section>
      </div>`;

    app.querySelector('#btn-start').onclick = () => { if (!engine.startGame()) toast(tr(PUZZLE(kind) && engine.state.settings.mode === 'turns' ? 'needTwoTurns' : 'needTwo')); };
    const ap = app.querySelector('#btn-add-player'); if (ap) ap.onclick = () => engine.addSeat(false);
    const ab = app.querySelector('#btn-add-bot'); if (ab) ab.onclick = () => engine.addSeat(true);
    const sw = app.querySelector('#btn-swap'); if (sw) sw.onclick = () => engine.swapSides();
    app.querySelectorAll('[data-game]').forEach((b) => (b.onclick = () => { engine.setGame(b.dataset.game); store.set('classicos_game', b.dataset.game); }));
    app.querySelectorAll('[data-type]').forEach((b) => (b.onclick = () => {
      const [id, type] = b.dataset.type.split(':');
      engine.setSeatType(id, type === 'bot');
    }));
    app.querySelectorAll('[data-pin]').forEach((b) => (b.onclick = () => openPinSetup(b.dataset.pin)));
    app.querySelectorAll('[data-remove]').forEach((b) => (b.onclick = () => engine.removeSeat(b.dataset.remove)));
    app.querySelectorAll('[data-name]').forEach((inp) => (inp.onchange = () => engine.renameSeat(inp.dataset.name, inp.value)));
    app.querySelectorAll('#seg-fx [data-fx]').forEach((b) => (b.onclick = () => window.GameFX.setFxPref(b.dataset.fx)));
    app.querySelectorAll('#seg-timer [data-timer]').forEach((b) => (b.onclick = () => engine.updateSettings({ turnSeconds: Number(b.dataset.timer) })));
    app.querySelectorAll('#seg-mode [data-mode]').forEach((b) => (b.onclick = () => engine.updateSettings({ mode: b.dataset.mode })));
    app.querySelectorAll('#seg-level [data-level]').forEach((b) => (b.onclick = () => engine.updateSettings({ level: b.dataset.level })));
    app.querySelectorAll('#seg-size [data-size]').forEach((b) => (b.onclick = () => engine.updateSettings({ navalSize: Number(b.dataset.size) })));
    app.querySelectorAll('#seg-target [data-target]').forEach((b) => (b.onclick = () => engine.updateSettings({ target: Number(b.dataset.target) })));
  }

  // ---------- Game ----------
  // Human seat that may act from this screen right now (shared-screen play), else null.
  function localActor() {
    const a = engine.activeSeat();
    return a && !a.isBot ? a : null;
  }
  // Flip 2-player boards when only the second seat is human, so that player sits at the bottom.
  function flipped() {
    const s = engine.state.seats;
    return engine.twoPlayer() && s[0].isBot && !s[1].isBot;
  }

  // The big "what to do now" line for the side to act, per game and step.
  function coachText() {
    const st = engine.state, g = st.game, a = engine.activeSeat();
    if (st.phase !== 'playing') return '';
    if (a && a.isBot) return tr('coachBot', { name: a.name });
    const name = a ? a.name : '';
    switch (engine.kind) {
      case 'chess': return tr('coachChess', { name });
      case 'checkers': return tr('coachCheckers', { name });
      case 'trilha': return g.remove ? tr('coachTrilhaRemove', { name }) : g.hand[g.turn] ? tr('coachTrilhaPlace', { name, n: g.hand[g.turn] }) : tr('coachTrilhaMove', { name });
      case 'dominoes': return a ? tr('coachDominoes', { name }) : '';
      case 'backgammon': return g.dice.length ? tr('coachBgMove', { name, dice: g.dice.join(' · ') }) : tr('coachBgRoll', { name });
      case 'naval': return g.phase === 'setup' ? tr('coachNavalSetup') : tr('coachNavalFire', { name });
      case 'minas': return tr('coachMinas');
      case 'resta1': return tr('coachResta1');
      default: return '';
    }
  }
  function coachBox() {
    const txt = coachText();
    if (!txt) return '';
    const a = engine.activeSeat();
    return `<div class="coach">${window.Icons.icon('tap')}<div><p class="coach-main">${esc(txt)}</p>${a && a.isBot ? '' : `<p class="coach-sub">${tr('coachWhere')}</p>`}</div><button type="button" class="help-btn" data-act="rules" aria-label="${tr('btnRules')}">${window.Icons.icon('help')}</button></div>`;
  }
  function timerRing() {
    const t = engine.state.phase === 'playing' && engine.turnSeconds && engine.state.clock.seat >= 0;
    return t ? '<div class="tmr" id="tmr"><svg viewBox="0 0 44 44" aria-hidden="true"><circle class="tmr-bg" cx="22" cy="22" r="19"/><circle class="tmr-fg" id="tmr-fg" cx="22" cy="22" r="19"/></svg><span id="tmr-n"></span></div>' : '';
  }
  function updateTimer() {
    const el = document.getElementById('tmr');
    if (!el) return;
    const left = engine.timeLeftMs(), total = engine.turnSeconds * 1000;
    if (left == null) return;
    const secs = Math.ceil(left / 1000);
    document.getElementById('tmr-n').textContent = secs;
    const fg = document.getElementById('tmr-fg');
    const c = 2 * Math.PI * 19;
    fg.style.strokeDasharray = `${c}`;
    fg.style.strokeDashoffset = `${c * (1 - left / total)}`;
    el.classList.toggle('urgent', secs <= 10);
  }
  function pauseOverlay() {
    if (!engine.state.paused) return '';
    return `<div class="overlay paused"><div class="ov-card"><p class="kicker">${window.Icons.icon('pause')}</p><h2>${tr('pausedTitle')}</h2><p class="muted">${tr('pausedSub')}</p><div class="row center"><button type="button" class="cta" data-act="resume">${window.Icons.icon('play')} ${tr('btnResume')}</button></div></div></div>`;
  }

  function statusLine() {
    const st = engine.state, g = st.game, a = engine.activeSeat();
    if (st.phase === 'over') return '';
    if (engine.kind === 'chess' && g.last && g.last.check) return `<p class="status warn">${tr('check')}</p>`;
    if (engine.kind === 'backgammon' && g.noMoves && g.last) {
      return `<p class="status">${esc(tr('noMoves', { dice: g.last.rolled.join('-') }))}</p>`;
    }
    if (engine.kind === 'dominoes' && a && !g.roundResult && !a.isBot) {
      const ms = engine.legalMoves();
      if (ms[0] && ms[0].type === 'draw') return `<p class="status">${tr('mustDraw')}</p>`;
      if (ms[0] && ms[0].type === 'pass') return `<p class="status">${tr('mustPass')}</p>`;
    }
    if (PUZZLE(engine.kind) && g.mode !== 'turns') {
      const b = engine.publicView().boards[0];
      if (g.mode === 'coop') return `<p class="status muted">${engine.kind === 'minas' ? tr('minesN', { n: b.count }) : tr('pegsLeft', { n: b.left })}</p>`;
      return '';
    }
    if (engine.kind === 'naval') {
      if (g.phase === 'setup') return `<p class="status">${tr('waitingFleets', { n: g.ready.filter((x) => !x).length })}</p>`;
      if (g.last) {
        const L = g.last, who = st.seats[L.seat].name, tgt = st.seats[L.target].name;
        const k = { miss: 'shotMiss', hit: 'shotHit', sunk: 'shotSunk', out: 'shotOut' }[L.result];
        return `<p class="status ${L.result === 'miss' ? 'muted' : 'warn'}">${esc(tr(k, { name: who, target: tgt, n: L.len }))}</p>`;
      }
    }
    if (engine.kind === 'trilha' && g.remove && a) return `<p class="status warn">${esc(a.isBot ? tr('removing', { name: a.name }) : tr('removePiece'))}</p>`;
    if (a && engine.kind === 'checkers' && ui.path.length > 1) return `<p class="status">${tr('continueCapture')}</p>`;
    return '';
  }

  function playerCard(s, i) {
    const st = engine.state, g = st.game, a = engine.activeSeat();
    const active = a && a.id === s.id;
    let extra = '', chip = '';
    switch (engine.kind) {
      case 'chess':
        chip = `<span class="chip ${i === 0 ? 'chip-w' : 'chip-b'}">${tr(i === 0 ? 'white' : 'black')}</span>`;
        extra = `<div class="caps">${B.capturedRow(g.captured[i === 0 ? 'w' : 'b'])}</div>`;
        break;
      case 'checkers': {
        chip = `<span class="chip ${i === 0 ? 'chip-w' : 'chip-b'}">${tr(i === 0 ? 'whiteCk' : 'blackCk')}</span>`;
        const mine = g.board.filter((p) => p && p.toLowerCase() === (i === 0 ? 'w' : 'b'));
        const kings = mine.filter((p) => p === p.toUpperCase()).length;
        extra = `<p class="meta"><span class="ck-dot ${i === 0 ? 'ck-w' : 'ck-b'}"></span> ${mine.length - kings}${kings ? ` <span class="crown">${CROWN}</span> ${kings}` : ''}</p>`;
        break;
      }
      case 'trilha': {
        const c = i === 0 ? 'w' : 'b';
        chip = `<span class="chip ${i === 0 ? 'chip-w' : 'chip-b'}">${tr(i === 0 ? 'white' : 'black')}</span>`;
        extra = `<p class="meta">${g.board.filter((x) => x === c).length}${g.hand[c] ? ` · ${tr('toPlace', { n: g.hand[c] })}` : ''}</p>`;
        break;
      }
      case 'backgammon': {
        const c = i === 0 ? 'w' : 'b';
        chip = `<span class="chip ${i === 0 ? 'chip-w' : 'chip-b'}">${tr(i === 0 ? 'white' : 'black')}</span>`;
        extra = `<p class="meta">${tr('pip')} ${window.ClassicRules.Backgammon.pip(g, c)} · ${tr('bearOff')} ${g.off[c]}/15</p>`;
        break;
      }
      case 'minas': case 'resta1': {
        const pz = engine.publicView();
        if (g.mode === 'race') {
          const b = pz.boards[i];
          extra = `<p class="meta">${engine.kind === 'minas' ? tr('cellsOpen', { n: b.revealed, t: b.safe }) : tr('pegsLeft', { n: b.left })}${g.times[i] != null ? ` · ${tr('secs', { n: Math.round(g.times[i] / 1000) })}` : ''}</p>`;
          if (b.done) chip = `<span class="badge ${b.done === 'cleared' || b.done === 'solved' ? 'on' : ''}">${tr(b.done)}</span>`;
        } else if (g.mode === 'turns') {
          if (engine.kind === 'minas') extra = `<p class="meta">${tr('cellsOpen', { n: g.score[i], t: pz.boards[0].safe })}</p>`;
          if (g.out[i]) chip = `<span class="badge">${tr('out')}</span>`;
        }
        break;
      }
      case 'naval': {
        const sunkN = g.phase === 'battle' ? window.ClassicRules.Naval.sunkShips(g, i).length : 0;
        chip = g.phase === 'setup' ? `<span class="badge ${g.ready[i] ? 'on' : ''}">${tr(g.ready[i] ? 'readyMark' : 'placing')}</span>`
          : !g.alive[i] ? `<span class="badge">${tr('out')}</span>` : '';
        extra = g.phase === 'battle' ? `<p class="meta">${g.fleet.length - sunkN}/${g.fleet.length}</p>` : '';
        if (g.phase === 'setup' && !s.isBot && !g.ready[i]) extra += `<div class="pc-actions"><button type="button" class="btn sm" data-act="navrand:${s.id}">${tr('randomReady')}</button></div>`;
        break;
      }
      case 'dominoes': {
        const cnt = g.hands[i].length;
        extra = `<div class="mini-hand">${Array.from({ length: Math.min(cnt, 12) }, () => B.tile(0, 0, { vertical: true, back: true })).join('')}<span class="muted small">${tr('tiles', { n: cnt })}</span></div>`;
        chip = `<span class="score">${g.scores[i]}</span>`;
        break;
      }
      default:
    }
    let actions = '';
    if (!s.isBot && st.phase === 'playing' && engine.twoPlayer()) {
      const armed = ui.armed === `resign:${s.id}`;
      actions = `<div class="pc-actions">
        ${['chess', 'checkers', 'trilha'].includes(engine.kind) && st.drawOffer == null ? `<button type="button" class="btn sm" data-act="offer:${s.id}">${tr('offerDraw')}</button>` : ''}
        <button type="button" class="btn sm danger ${armed ? 'armed' : ''}" data-act="resign:${s.id}">${armed ? tr('tapAgain') : tr('resign')}</button>
      </div>`;
    }
    const initials = s.name.split(/\s+/).map((w) => w[0] || '').join('').slice(0, 2).toUpperCase();
    const avCls = engine.twoPlayer() ? (i === 0 ? 'av-w' : 'av-b') : `av-${i}`;
    return `<article class="pcard ${active ? 'active' : ''}">
      <div class="pc-head"><span class="avatar ${avCls}">${esc(initials)}</span><span class="pc-name">${esc(s.name)}</span>${active && st.phase === 'playing' ? `<span class="turn-pill">${tr(s.isBot ? 'typeBot' : 'yourTurn')}</span>` : ''}${s.isBot ? `<span class="muted small">${tr('typeBot')}</span>` : `<span class="dot ${s.connected ? 'on' : ''}"></span>`}${chip}</div>
      ${extra}${actions}
    </article>`;
  }

  function drawOfferBox() {
    const st = engine.state;
    if (st.drawOffer == null || st.phase !== 'playing') return '';
    const from = st.seats[st.drawOffer], to = st.seats[1 - st.drawOffer];
    return `<div class="offer"><p>${esc(tr('drawOffered', { name: from.name }))}</p>
      ${to && !to.isBot ? `<div class="row"><button type="button" class="btn" data-act="accept:${to.id}">${tr('accept')}</button><button type="button" class="btn" data-act="decline:${to.id}">${tr('decline')}</button></div>` : ''}</div>`;
  }

  function resultText() {
    const r = engine.state.result;
    if (!r) return { title: '', sub: '' };
    if (r.team) {
      const good = r.reason === 'cleared' || r.reason === 'solved';
      let sub = tr(r.reason);
      if (r.left != null) sub += ` · ${tr('pegsLeft', { n: r.left })}`;
      if (r.time != null) sub += ` · ${tr('secs', { n: Math.round(r.time / 1000) })}`;
      return { title: tr(good ? 'teamWin' : 'teamLose'), sub };
    }
    if (r.ranking) {
      const seats = engine.state.seats;
      const sub = r.ranking.map((x, k) => `${k + 1}. ${seats[x.seat].name}: ${engine.kind === 'minas' ? tr('cellsOpen', { n: x.score, t: engine.publicView().boards[0].safe }) : tr('pegsLeft', { n: x.score })}${x.time != null ? ` (${tr('secs', { n: Math.round(x.time / 1000) })})` : ''}`).join(' · ');
      return { title: tr('wins', { name: seats[r.winner].name }), sub };
    }
    const seats = engine.state.seats;
    const winner = r.winner != null ? seats[r.winner] : null;
    const title = winner ? tr(engine.kind === 'dominoes' ? 'matchOver' : 'wins', { name: winner.name }) : tr('draw');
    let sub = r.reason === 'resign' ? tr('resigned', { name: seats[1 - r.winner].name }) : tr(r.reason === 'target' ? 'gameOver' : r.reason);
    if (engine.kind === 'backgammon' && r.points) sub += ` · ${r.points === 1 ? tr('pointsOne') : tr('points', { n: r.points })}`;
    return { title, sub };
  }

  function overOverlay() {
    if (engine.state.phase !== 'over') return '';
    const { title, sub } = resultText();
    const again = `<button type="button" class="cta" data-act="rematch">${tr(engine.kind === 'dominoes' ? 'newMatch' : 'rematch')}</button>`;
    // A compact sheet at the bottom of the board; it folds into a bar so the final position stays visible.
    if (ui.ovMin) {
      return `<div class="ov-bar"><span class="ov-title">${esc(title)}</span>${again}<button type="button" class="btn sm" data-act="ovmax">${tr('showResult')}</button></div>`;
    }
    return `<div class="overlay result"><div class="ov-card">
      <p class="kicker">${tr('gameOver')}</p><h2>${esc(title)}</h2><p class="muted">${esc(sub)}</p>
      <div class="row center">${again}<button type="button" class="btn" data-act="lobby">${tr('backToLobby')}</button>
      <button type="button" class="btn" data-act="ovmin">${tr('showBoard')}</button></div></div></div>`;
  }

  function stageChess() {
    const v = engine.publicView();
    const actor = localActor();
    const moves = actor ? engine.legalMoves() : [];
    const o = { flip: flipped(), interactive: Boolean(actor) };
    if (actor) {
      if (ui.sel == null) o.hints = B.Pick.chessSources(moves);
      else { o.sel = ui.sel; o.targets = B.Pick.chessTargets(moves, ui.sel); }
    }
    let promo = '';
    if (ui.promo) {
      const white = v.turn === 'w';
      promo = `<div class="overlay"><div class="ov-card"><p class="kicker">${tr('promoteTo')}</p><div class="promo">${['q', 'r', 'b', 'n'].map((p) => `<button type="button" class="promo-btn" data-promo="${p}">${B.pieceSvg(white ? p.toUpperCase() : p)}</button>`).join('')}</div></div></div>`;
    }
    return `<div class="board-wrap">${B.chess(v, o)}${promo}</div>`;
  }

  function stageCheckers() {
    const v = engine.publicView();
    const actor = localActor();
    const moves = actor ? engine.legalMoves() : [];
    const o = { flip: flipped(), interactive: Boolean(actor) };
    if (actor) {
      if (!ui.path.length) o.hints = B.Pick.ckSources(moves);
      else {
        o.sel = ui.path[ui.path.length - 1];
        o.targets = B.Pick.ckNext(moves, ui.path);
        const m = B.Pick.ckMatches(moves, ui.path)[0];
        if (m) o.dead = new Set(m.caps.slice(0, ui.path.length - 1));
        o.last = ui.path.slice(0, -1);
      }
    }
    return `<div class="board-wrap">${B.checkers(v, o)}</div>`;
  }

  function stageTrilha() {
    const v = engine.publicView();
    const actor = localActor();
    const moves = actor ? engine.legalMoves() : [];
    const o = { interactive: Boolean(actor), sel: ui.sel };
    if (actor) {
      o.removable = B.Pick.trRemovable(moves);
      o.targets = B.Pick.trTargets(moves, ui.sel);
      if (ui.sel == null) o.sources = B.Pick.trSources(moves);
    }
    return `<div class="board-wrap">${B.trilha(v, o)}</div>`;
  }

  function stageNaval() {
    const g = engine.state.game, v = engine.publicView(), st = engine.state;
    const actor = localActor();
    const me = actor ? engine.seatIndex(actor.id) : -1;
    const seas = st.seats.map((s, i) => {
      const live = v.phase === 'battle' && me >= 0 && i !== me && v.alive[i];
      const label = v.phase === 'setup' ? tr(v.ready[i] ? 'readyMark' : 'placing') : !v.alive[i] ? tr('out') : live ? tr('fireAt', { name: s.name }) : '';
      const last = v.last && v.last.target === i ? v.last.cell : -1;
      return `<div class="sea-box ${v.turn === i && v.phase === 'battle' ? 'turn' : ''} ${v.alive[i] ? '' : 'dead'}"><div class="sea-head"><span class="pc-name">${esc(tr('fleetOf', { name: s.name }))}</span><span class="muted small">${esc(label)}</span></div>
        ${B.navalGrid(v.size, { shots: v.shots[i], sunk: v.sunk[i], last, interactive: live, target: i })}</div>`;
    }).join('');
    return `<div class="seas seas-${st.seats.length}">${seas}</div>`;
  }

  // Who acts from this screen in a puzzle: turns -> the human to move; co-op -> the first human; race -> a lone human.
  function puzzleActor() {
    const st = engine.state, g = st.game;
    if (g.mode === 'turns') return localActor();
    if (g.mode === 'coop') return st.seats.find((s) => !s.isBot) || null;
    return st.seats.length === 1 && !st.seats[0].isBot ? st.seats[0] : null;
  }
  function stagePuzzle() {
    const st = engine.state, g = st.game, v = engine.publicView();
    const actor = puzzleActor();
    const can = actor && engine.canActPuzzle(engine.seatIndex(actor.id));
    const one = (b, live) => {
      if (engine.kind === 'minas') return B.minas(b, { interactive: live, last: g.last && g.last.move ? g.last.move.cell : -1 });
      const ms = live ? B.Pick.r1Moves(b.pegs) : [];
      const o = { interactive: live, sel: ui.sel };
      if (live) { if (ui.sel == null) o.sources = new Set(ms.map((m) => m.from)); else o.targets = new Set(ms.filter((m) => m.from === ui.sel).map((m) => m.to)); }
      return B.resta1(b, o);
    };
    const flagBtn = engine.kind === 'minas' && can ? `<div class="row center"><div class="seg"><button type="button" class="${ui.flag ? '' : 'active'}" data-act="dig">${tr('digMode')}</button><button type="button" class="${ui.flag ? 'active' : ''}" data-act="flag">${tr('flagMode')}</button></div></div>` : '';
    if (g.mode === 'race' && st.seats.length > 1) {
      const raceFlag = engine.kind === 'minas' && st.seats.some((s, i) => !s.isBot && !s.connected && !v.boards[i].done)
        ? `<div class="row center"><div class="seg"><button type="button" class="${ui.flag ? '' : 'active'}" data-act="dig">${tr('digMode')}</button><button type="button" class="${ui.flag ? 'active' : ''}" data-act="flag">${tr('flagMode')}</button></div></div>` : '';
      return `<div class="seas seas-${st.seats.length}">${v.boards.map((b, i) => {
        const s = st.seats[i], live = !s.isBot && !s.connected && !b.done; // phoneless players race right here
        return `<div class="sea-box ${live ? 'turn' : ''}" data-seat="${s.id}" data-board="${i}"><div class="sea-head"><span class="pc-name">${esc(s.name)}</span><span class="muted small">${b.done ? tr(b.done) : ''}</span></div>${one(b, live)}</div>`;
      }).join('')}</div>${raceFlag}`;
    }
    return `<div class="board-wrap ${engine.kind}">${one(v.boards[0], Boolean(can))}${flagBtn}</div>`;
  }

  // ---------- Pass-and-play privacy shield (house pattern from Pista) ----------
  // Private info for a human seat with no phone connected shows only after that player
  // takes the screen ("Sou X"); everyone else looks away. Phones never need it.
  function shieldTarget() {
    const st = engine.state, g = st.game;
    if (st.phase !== 'playing' || st.paused || !g) return null;
    if (engine.kind === 'naval' && g.phase === 'setup') {
      const i = st.seats.findIndex((s, k) => !s.isBot && !s.connected && !g.ready[k]);
      return i >= 0 ? { kind: 'fleet', seat: st.seats[i], idx: i, key: `fleet:${st.seats[i].id}` } : null;
    }
    if (engine.kind === 'dominoes' && !g.roundResult) {
      const a = engine.activeSeat();
      if (a && !a.isBot && !a.connected) return { kind: 'hand', seat: a, idx: engine.seatIndex(a.id), key: `hand:${a.id}:${g.round}:${g.line.length}:${g.passes}` };
    }
    return null;
  }
  function shieldHtml() {
    const sh = shieldTarget();
    if (!sh) return '';
    const I = window.Icons.icon, name = sh.seat.name;
    if (ui.shieldKey !== sh.key && ui.pinFor === sh.key) {
      // PIN step: nothing private is rendered until the right PIN is entered.
      const wait = pins.wait(sh.seat.id);
      if (wait && !ui.pinTimer) ui.pinTimer = setTimeout(() => { ui.pinTimer = 0; render(); }, 1000);
      const msg = wait ? tr('pinWait', { n: wait }) : ui.pinMsg ? tr(ui.pinMsg) : tr('pinEnterDesc');
      return `<div class="shield"><div class="shield-card pin-card">${I('lock')}<h2>${esc(tr('pinEnter', { name }))}</h2>${pinDots(ui.pinBuf.length, ui.pinMsg && !wait ? 'shake' : '')}<p class="muted pin-msg">${msg}</p>
        ${keypad('punlock', wait > 0)}<button type="button" class="btn" data-act="pin-cancel">${tr('cancel')}</button></div></div>`;
    }
    if (ui.shieldKey !== sh.key) {
      return `<div class="shield"><div class="shield-card">${I('eye')}<h2>${esc(tr('shieldPassTo', { name }))}</h2><p class="muted">${tr('shieldLookAway')}</p>
        <button type="button" class="cta" data-act="shield-open">${esc(tr('shieldIAm', { name }))}</button></div></div>`;
    }
    let body = '';
    if (sh.kind === 'fleet') body = `<h2>${esc(tr('shieldFleetTitle', { name }))}</h2><p class="muted">${tr('fleetHint')}</p>${tvFleet.html()}`;
    else {
      const g = engine.state.game, ms = engine.legalMoves();
      const playable = new Set(ms.filter((m) => m.type === 'play').map((m) => m.tile));
      const tiles = g.hands[sh.idx].map((tl) => {
        const k = `${tl[0]}-${tl[1]}`;
        const cls = ui.tileSel === k ? 'sel' : playable.has(k) ? 'can' : 'no';
        return `<button type="button" class="tile-btn" data-tile="${k}" ${playable.has(k) ? '' : 'disabled'}>${B.tile(tl[0], tl[1], { vertical: true, cls })}</button>`;
      }).join('');
      let sides = '';
      if (ui.tileSel) {
        const opts = ms.filter((m) => m.type === 'play' && m.tile === ui.tileSel);
        sides = `<div class="row center">${opts.map((m) => `<button type="button" class="btn" data-side="${m.side}">${tr(m.side === 'L' ? 'playLeft' : 'playRight')}</button>`).join('')}</div>`;
      }
      const ends = g.line.length ? `<p class="muted">${tr('leftEnd')}: <b>${g.line[0][0]}</b> · ${tr('rightEnd')}: <b>${g.line[g.line.length - 1][1]}</b></p>` : '';
      body = `<h2>${esc(tr('handOf', { name }))}</h2>${ends}<div class="hand">${tiles}</div>${sides}
        <div class="row center">${ms[0] && ms[0].type === 'draw' ? `<button type="button" class="cta" data-act="drawtile">${tr('drawTile')}</button>` : ''}${ms[0] && ms[0].type === 'pass' ? `<button type="button" class="cta" data-act="pass">${tr('pass')}</button>` : ''}</div>`;
    }
    return `<div class="shield open"><div class="shield-card wide">${body}<button type="button" class="cta wide" data-act="shield-hide">${tr('shieldHide')}</button></div></div>`;
  }
  // A keypad tap on the PIN step. Four digits are checked at once; a wrong PIN shows nothing.
  function pinKey(k) {
    const sh = shieldTarget();
    if (!sh || ui.pinFor !== sh.key || pins.wait(sh.seat.id)) return;
    ui.pinMsg = '';
    ui.pinBuf = k === 'bk' ? ui.pinBuf.slice(0, -1) : (ui.pinBuf + k).slice(0, 4);
    if (ui.pinBuf.length === 4) {
      const r = pins.check(sh.seat.id, ui.pinBuf);
      ui.pinBuf = '';
      if (r === 'ok') { ui.pinFor = null; ui.shieldKey = sh.key; } else ui.pinMsg = 'pinWrong';
    }
    render();
  }
  document.addEventListener('keydown', (e) => {
    if (!ui.pinFor || document.getElementById('modal')) return;
    if (/^[0-9]$/.test(e.key)) pinKey(e.key);
    else if (e.key === 'Backspace') pinKey('bk');
  });
  // The main screen's own fleet editor, for whoever holds the shield.
  const tvFleet = window.FleetEditor({
    root: app,
    tr,
    get: () => {
      const sh = shieldTarget();
      if (!sh || sh.kind !== 'fleet' || ui.shieldKey !== sh.key) return null;
      const g = engine.state.game;
      return { n: g.size, fleet: g.fleet, ships: g.layouts[sh.idx].map((x) => (x ? x.cells : null)), ready: g.ready[sh.idx] };
    },
    send: (op) => { const sh = shieldTarget(); if (sh) engine.fleet(sh.seat.id, op); },
    rerender: () => render(),
    flash: (m) => toast(m)
  });

  function stageBackgammon() {
    const v = engine.publicView();
    const actor = localActor();
    const moves = actor ? engine.legalMoves() : [];
    const o = { flip: flipped(), interactive: Boolean(actor && moves.length && moves[0].type !== 'roll') };
    if (o.interactive) {
      if (ui.sel == null) o.sources = B.Pick.bgSources(moves);
      else { o.sel = ui.sel; o.targets = B.Pick.bgTargets(moves, ui.sel); }
    }
    const roll = actor && moves[0] && moves[0].type === 'roll'
      ? `<div class="board-cta"><button type="button" class="cta" data-act="roll">${tr('roll')}</button></div>` : '';
    return `<div class="board-wrap wide">${B.backgammon(v, o)}${roll}</div>`;
  }

  function stageDominoes() {
    const g = engine.state.game;
    const v = engine.publicView();
    const actor = localActor();
    const lastIdx = g.last && g.last.type === 'play' ? (g.last.side === 'L' ? 0 : g.line.length - 1) : -1;
    const line = g.line.length ? B.dominoLine(g.line, { units: window.innerWidth < 600 ? 12 : 20, lastIdx }) : `<p class="empty">${tr('emptyLine')}</p>`;
    const hand = '';
    let round = '';
    if (g.roundResult && engine.state.phase === 'playing') {
      const r = g.roundResult, seats = engine.state.seats;
      const head = r.winner != null ? tr('roundWon', { name: seats[r.winner].name, n: r.points }) : tr('roundTie');
      round = `<div class="overlay"><div class="ov-card wide">
        <p class="kicker">${tr(r.blocked ? 'roundBlocked' : 'roundOver')}</p><h2>${esc(head)}</h2>
        <div class="reveal">${seats.map((s, i) => `<div class="rv"><span class="pc-name">${esc(s.name)}</span><span class="muted small">${r.totals[i]}</span><div class="rv-tiles">${r.hands[i].map((tl) => B.tile(tl[0], tl[1], { vertical: true })).join('')}</div></div>`).join('')}</div>
        <div class="row center"><button type="button" class="cta" data-act="next">${tr('nextRound')}</button><span class="muted small" id="next-in"></span></div></div></div>`;
    }
    return `<div class="dom-table felt">
      <div class="dom-top"><span class="pill subtle">${tr('round', { n: v.round })}</span><span class="pill subtle">${tr('boneyard')}: ${v.boneyard}</span><span class="pill subtle">${tr('scoreTo', { n: v.target })}</span></div>
      <div class="dom-line">${line}</div>${hand}${round}</div>`;
  }

  function renderGame() {
    const st = engine.state;
    const a = engine.activeSeat();
    const stage = { chess: stageChess, checkers: stageCheckers, trilha: stageTrilha, naval: stageNaval, minas: stagePuzzle, resta1: stagePuzzle, backgammon: stageBackgammon, dominoes: stageDominoes }[engine.kind]();
    const near = flipped() ? 1 : 0; // the seat at the bottom of the board
    const cards = !engine.twoPlayer() ? st.seats.map((s, i) => playerCard(s, i)).join('')
      : [1 - near, near].map((i) => playerCard(st.seats[i], i)).join(''); // far side first, like the board
    // Motion: compare with the last rendered view, remember where things were, animate after.
    const view = engine.publicView();
    const motion = ui.prevKind === engine.kind ? window.Motion.specs(engine.kind, ui.prevView, view) : [];
    ui.prevView = view ? JSON.parse(JSON.stringify(view)) : null;
    ui.prevKind = engine.kind;
    const snap = window.Motion.capture(app, motion);
    app.innerHTML = `
      <section class="table table-${engine.kind}">
        <div class="stage">${stage}${overOverlay()}${pauseOverlay()}</div>${shieldHtml()}
        <aside class="side">
          <p class="kicker">${tr(GAME_KEYS[engine.kind])}</p>
          <div class="turn-row"><h2 class="turn-h">${st.phase === 'over' ? tr('gameOver') : a ? esc(tr('turnOf', { name: a.name })) : PUZZLE(engine.kind) ? tr(MODE_KEYS[st.game.mode]) : tr('roundOver')}</h2>${timerRing()}</div>
          ${coachBox()}
          ${statusLine()}
          ${drawOfferBox()}
          <div class="pcards">${cards}</div>
        </aside>
      </section>`;
    window.Motion.play(app, snap);
    renderCountdown();
    updateTimer();
  }

  function renderCountdown() {
    const el = document.getElementById('next-in');
    if (el && ui.nextAt) el.textContent = tr('nextIn', { n: Math.max(0, Math.ceil((ui.nextAt - Date.now()) / 1000)) });
  }

  // ---------- Shared-screen input ----------
  app.addEventListener('click', (e) => {
    if (engine.state.phase === 'lobby') return;
    window.KeepAwake.activity();
    const actor = localActor();
    const act = e.target.closest('[data-act]');
    if (act) { onAct(act.dataset.act, actor); return; }
    const pk = e.target.closest('[data-punlock]');
    if (pk) { pinKey(pk.dataset.punlock); return; }
    if (PUZZLE(engine.kind)) { onPuzzleTap(e); return; }
    if (!actor) return;
    const moves = engine.legalMoves();
    const sqEl = e.target.closest('[data-sq]');
    const ptEl = e.target.closest('[data-pt]');
    const tileEl = e.target.closest('[data-tile]');
    const sideEl = e.target.closest('[data-side]');
    const promoEl = e.target.closest('[data-promo]');
    const cellEl = e.target.closest('[data-cell]');
    const holeEl = e.target.closest('[data-hole]');
    if (cellEl && engine.kind === 'naval') {
      engine.act(actor.id, { type: 'shot', target: Number(cellEl.dataset.target), cell: Number(cellEl.dataset.cell) });
    } else if (promoEl && ui.promo) {
      engine.act(actor.id, { from: ui.promo.from, to: ui.promo.to, promo: promoEl.dataset.promo });
    } else if (sqEl && engine.kind === 'trilha') {
      const r = B.Pick.trTap(moves, ui.sel, Number(sqEl.dataset.sq));
      if (r.send) { engine.act(actor.id, r.send); return; }
      ui.sel = r.sel;
      render();
    } else if (sqEl && engine.kind === 'chess') {
      const s = Number(sqEl.dataset.sq);
      if (ui.sel != null && B.Pick.chessTargets(moves, ui.sel).has(s)) {
        if (B.Pick.needsPromo(moves, ui.sel, s)) { ui.promo = { from: ui.sel, to: s }; render(); return; }
        engine.act(actor.id, { from: ui.sel, to: s });
        return;
      }
      ui.sel = B.Pick.chessSources(moves).has(s) && ui.sel !== s ? s : null;
      render();
    } else if (sqEl && engine.kind === 'checkers') {
      const s = Number(sqEl.dataset.sq);
      if (ui.path.length && B.Pick.ckNext(moves, ui.path).has(s)) {
        ui.path.push(s);
        const done = B.Pick.ckComplete(moves, ui.path);
        if (done) { engine.act(actor.id, { path: done.path }); return; }
      } else ui.path = B.Pick.ckSources(moves).has(s) && ui.path[0] !== s ? [s] : [];
      render();
    } else if (ptEl && engine.kind === 'backgammon') {
      const raw = ptEl.dataset.pt;
      const p = raw === 'bar' || raw === 'off' ? raw : Number(raw);
      if (ui.sel != null) {
        const tg = B.Pick.bgTargets(moves, ui.sel);
        if (tg.has(p)) { engine.act(actor.id, { type: 'move', from: ui.sel, die: tg.get(p) }); return; }
      }
      ui.sel = B.Pick.bgSources(moves).has(p) && ui.sel !== p ? p : null;
      render();
    } else if (tileEl && engine.kind === 'dominoes') {
      const k = tileEl.dataset.tile;
      const opts = moves.filter((m) => m.type === 'play' && m.tile === k);
      if (opts.length === 1) { engine.act(actor.id, opts[0]); return; }
      ui.tileSel = opts.length ? k : null;
      render();
    } else if (sideEl && engine.kind === 'dominoes' && ui.tileSel) {
      engine.act(actor.id, { type: 'play', tile: ui.tileSel, side: sideEl.dataset.side });
    }
  });

  function onPuzzleTap(e) {
    const cellEl = e.target.closest('[data-cell]');
    const holeEl = e.target.closest('[data-hole]');
    if (cellEl || holeEl) {
      const box = (cellEl || holeEl).closest('[data-seat]');
      const who = box ? engine.getSeat(box.dataset.seat) : puzzleActor();
      if (!who) return;
      if (cellEl) { engine.act(who.id, { type: ui.flag ? 'flag' : 'reveal', cell: Number(cellEl.dataset.cell) }); return; }
      const h = Number(holeEl.dataset.hole);
      const b = engine.publicView().boards[engine.state.game.mode === 'race' ? engine.seatIndex(who.id) : 0];
      if (box && ui.selSeat !== who.id) { ui.selSeat = who.id; ui.sel = null; }
      const ms = B.Pick.r1Moves(b.pegs);
      if (ui.sel != null && ms.some((m) => m.from === ui.sel && m.to === h)) { engine.act(who.id, { from: ui.sel, to: h }); return; }
      ui.sel = ms.some((m) => m.from === h) && ui.sel !== h ? h : null;
      render();
      return;
    }
  }

  function onAct(cmd, actor) {
    const [what, seatId] = cmd.split(':');
    switch (what) {
      case 'lobby': engine.backToLobby(); break;
      case 'ovmin': ui.ovMin = true; render(); break;
      case 'rules': openRules(); break;
      case 'shield-open': {
        const sh = shieldTarget();
        if (sh && pins.has(sh.seat.id)) { ui.pinFor = sh.key; ui.pinBuf = ''; ui.pinMsg = ''; } else ui.shieldKey = sh ? sh.key : null;
        render(); break;
      }
      case 'pin-cancel': ui.pinFor = null; ui.pinBuf = ''; render(); break;
      case 'shield-hide': ui.shieldKey = null; ui.tileSel = null; render(); break;
      case 'resume': engine.resume(); break;
      case 'ovmax': ui.ovMin = false; render(); break;
      case 'rematch': engine.rematch(); break;
      case 'next': ui.nextAt = 0; engine.nextRound(); break;
      case 'roll': if (actor) engine.act(actor.id, { type: 'roll' }); break;
      case 'drawtile': if (actor) engine.act(actor.id, { type: 'draw' }); break;
      case 'pass': if (actor) engine.act(actor.id, { type: 'pass' }); break;
      case 'reveal': ui.reveal = true; render(); break;
      case 'hide': ui.reveal = false; ui.tileSel = null; render(); break;
      case 'offer': engine.offerDraw(seatId); break;
      case 'dig': ui.flag = false; render(); break;
      case 'flag': ui.flag = true; render(); break;
      case 'navrand': engine.fleet(seatId, { op: 'random' }); engine.fleet(seatId, { op: 'ready' }); break;
      case 'accept': engine.answerDraw(seatId, true); break;
      case 'decline': engine.answerDraw(seatId, false); break;
      case 'resign':
        if (ui.armed === cmd) engine.resign(seatId);
        else { ui.armed = cmd; render(); setTimeout(() => { if (ui.armed === cmd) { ui.armed = null; render(); } }, 3000); }
        break;
      default:
    }
  }

  function toast(msg) {
    const d = document.createElement('div');
    d.className = 'toast';
    d.textContent = msg;
    document.body.appendChild(d);
    setTimeout(() => d.remove(), 2600);
  }

  function render() {
    renderChrome();
    renderTools();
    document.body.dataset.phase = engine.state.phase;
    if (engine.state.phase === 'lobby') renderLobby();
    else renderGame();
  }

  render();
  transport.start();
  // Keep the TV awake during play; dim only when nothing important is on screen (STANDARD.md §2).
  window.KeepAwake.start({ canDim: () => engine.state.phase !== 'playing' });
})();
