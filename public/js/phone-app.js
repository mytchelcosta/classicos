// Phone controller: shows only this seat's private state and sends whitelisted actions.
(function () {
  const { t, escapeHtml: esc, getLang, setLang, getTheme, setTheme } = window.I18N;
  setTheme(getTheme());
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
      if (payload.lang) setLang(payload.lang);
      render();
    }
  });

  function render() {
    if (!state || !state.me) return;
    document.getElementById('p-name').textContent = state.me.name;
    if (state.phase === 'lobby') {
      root.innerHTML = `<div class="card center"><h2>${esc(state.me.name)}</h2><p class="muted">${tr('connected')}</p></div>`;
      return;
    }
    // GAME: phone UI for the real mechanics goes here.
    root.innerHTML = `
      <div class="card ${state.isMyTurn ? 'mine' : ''}">
        <p class="kicker">${tr('round', { n: state.round })}</p>
        <h2>${state.isMyTurn ? tr('yourTurn') : esc(tr('turnOf', { name: state.activeName }))}</h2>
        ${state.isMyTurn ? `<button type="button" class="cta" id="p-end">${tr('endTurn')}</button>` : `<p class="muted">${tr('waitTurn')}</p>`}
      </div>
      <div class="card">
        <p class="kicker">${tr('yourSecret')}</p>
        <p class="secret">${esc(state.secret || '')}</p>
        <p class="muted small">${tr('secretHint')}</p>
      </div>`;
    const end = document.getElementById('p-end');
    if (end) end.addEventListener('click', () => transport.send({ type: 'END_TURN' }));
  }

  if (!transport.channel) {
    // Old QR or a link without its #k= key: it can never connect, so say so plainly.
    document.getElementById('p-title').textContent = tr('seatKeyMissingTitle');
    document.getElementById('p-sub').textContent = tr('seatKeyMissingSub');
  } else {
    transport.start();
  }
})();
