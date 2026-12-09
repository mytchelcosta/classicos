// Main screen (TV / tablet / computer): lobby, QR join, game view. Renders from engine state only.
(function () {
  const { t, escapeHtml: esc, getLang, setLang, getTheme, setTheme } = window.I18N;
  const app = document.getElementById('app');
  const tr = (k, v) => t(k, v, engine.state.settings.lang);

  const engine = new window.GameEngine({ onChange: () => { render(); syncSeats(); } });
  engine.state.settings.lang = setLang(getLang());
  setTheme(getTheme());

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

  // Bots act on a timer so the table can follow along.
  setInterval(() => engine.stepBot(), 1200);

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
  document.getElementById('btn-fx').addEventListener('click', () => {
    window.GameFX.setFxPref(window.GameFX.fxMode() === 'lite' ? 'full' : 'lite');
  });
  window.addEventListener('fx-change', () => render()); // keeps the lobby setting and the toggle in sync

  // ---------- Views ----------
  function seatCard(s) {
    const url = transport.getSeatUrl(s.id);
    const status = s.isBot ? '' : `<span class="badge ${s.connected ? 'on' : ''}">${tr(s.connected ? 'connected' : 'waitingPhone')}</span>`;
    return `
      <article class="seat ${s.connected ? 'connected' : ''}">
        <div class="seat-head">
          <input class="seat-name" data-name="${s.id}" value="${esc(s.name)}" maxlength="${window.GAME_LIMITS.NAME_MAX}" aria-label="${esc(s.name)}" />
          ${status}
        </div>
        ${s.isBot ? '' : `<div class="qr">${qrSvg(url)}</div><a class="small-link" href="${esc(url)}" target="_blank" rel="noopener">${tr('openOnDevice')}</a>`}
        <div class="seat-foot">
          <div class="seg" role="group">
            <button type="button" class="${s.isBot ? '' : 'active'}" data-type="${s.id}:player">${tr('typePlayer')}</button>
            <button type="button" class="${s.isBot ? 'active' : ''}" data-type="${s.id}:bot">${tr('typeBot')}</button>
          </div>
          ${engine.state.seats.length > 2 ? `<button type="button" class="icon-x" data-remove="${s.id}" aria-label="${tr('remove')}">✕</button>` : ''}
        </div>
      </article>`;
  }

  function renderLobby() {
    const fxPref = window.GameFX.getFxPref();
    const fxBtns = [['auto', 'fxAuto'], ['full', 'fxFull'], ['lite', 'fxLite']]
      .map(([v, k]) => `<button type="button" class="${fxPref === v ? 'active' : ''}" data-fx="${v}">${tr(k)}</button>`).join('');
    const fxNote = fxPref === 'auto' ? tr('fxAutoNote', { mode: tr(window.GameFX.fxMode() === 'lite' ? 'fxLite' : 'fxFull') }) : '';
    const full = engine.state.seats.length >= window.GAME_LIMITS.MAX_SEATS;
    app.innerHTML = `
      <section class="hero">
        <div class="hero-text">
          <h1 class="sr-only">Clássicos</h1>
          <p class="kicker">${tr('appTagline')}</p>
          <h2>${tr('lobbyTitle')}</h2>
          <p class="muted">${tr('lobbySub')}</p>
        </div>
        <button type="button" class="cta" id="btn-start">${tr('start')}</button>
      </section>
      <div class="lobby-grid">
        <section class="panel">
          <div class="panel-head">
            <h3>${tr('players')} <span class="muted">${engine.state.seats.length}/${window.GAME_LIMITS.MAX_SEATS}</span></h3>
            <div class="row">
              <button type="button" class="btn" id="btn-add-player" ${full ? 'disabled' : ''}>${tr('addPlayer')}</button>
              <button type="button" class="btn" id="btn-add-bot" ${full ? 'disabled' : ''}>${tr('addBot')}</button>
            </div>
          </div>
          <div class="seats">${engine.state.seats.map(seatCard).join('')}</div>
        </section>
        <section class="panel">
          <h3>${tr('settings')}</h3>
          <!-- GAME: game-specific settings (map, difficulty, mode...) go here -->
          <label class="field-label">${tr('effects')}</label>
          <div class="seg" id="seg-fx" role="group">${fxBtns}</div>
          <p class="muted small">${esc(fxNote)}</p>
        </section>
      </div>`;

    app.querySelector('#btn-start').onclick = () => { if (!engine.startGame()) alertBox(tr('needTwo')); };
    app.querySelector('#btn-add-player').onclick = () => engine.addSeat(false);
    app.querySelector('#btn-add-bot').onclick = () => engine.addSeat(true);
    app.querySelectorAll('[data-type]').forEach((b) => (b.onclick = () => {
      const [id, type] = b.dataset.type.split(':');
      engine.setSeatType(id, type === 'bot');
    }));
    app.querySelectorAll('[data-remove]').forEach((b) => (b.onclick = () => engine.removeSeat(b.dataset.remove)));
    app.querySelectorAll('[data-name]').forEach((inp) => (inp.onchange = () => engine.renameSeat(inp.dataset.name, inp.value)));
    app.querySelectorAll('#seg-fx [data-fx]').forEach((b) => (b.onclick = () => window.GameFX.setFxPref(b.dataset.fx)));
  }

  function renderGame() {
    const a = engine.activeSeat();
    app.innerHTML = `
      <section class="turn">
        <p class="kicker">${tr('round', { n: engine.state.round })}</p>
        <h2>${esc(tr('turnOf', { name: a ? a.name : '' }))}</h2>
        <!-- GAME: the board / main play area goes here -->
        ${a && !a.isBot ? `<button type="button" class="cta" id="btn-end">${tr('endTurn')}</button>` : ''}
      </section>
      <section class="panel">
        <h3>${tr('players')}</h3>
        <ul class="plist">${engine.state.seats.map((s) => `<li class="${a && a.id === s.id ? 'active' : ''}">${esc(s.name)}${s.isBot ? ` <span class="muted">· ${tr('typeBot')}</span>` : ''}</li>`).join('')}</ul>
        <button type="button" class="btn" id="btn-lobby">${tr('backToLobby')}</button>
      </section>`;
    const end = app.querySelector('#btn-end');
    if (end) end.onclick = () => engine.endTurn(a.id); // shared-screen play
    app.querySelector('#btn-lobby').onclick = () => engine.backToLobby();
  }

  function alertBox(msg) {
    const d = document.createElement('div');
    d.className = 'toast';
    d.textContent = msg;
    document.body.appendChild(d);
    setTimeout(() => d.remove(), 2600);
  }

  function render() {
    renderChrome();
    if (engine.state.phase === 'lobby') renderLobby();
    else renderGame();
  }

  render();
  transport.start();
  // Keep the TV awake during play; dim only when nothing important is on screen (STANDARD.md §2).
  window.KeepAwake.start({ canDim: () => engine.state.phase === 'lobby' }); // GAME: also allow dimming on results screens
})();
