// Batalha naval fleet editor, shared by the phone and the main screen (pass-and-play).
// Drag ships from the tray or the sea, tap a ship to select it, rotate or remove it, tap water to place.
// The engine validates every op; this only mirrors its rules (Boards.Pick) for the live preview.
//   const ed = FleetEditor({ root, get, send, tr, rerender });
//   get()  -> { n, fleet: [lengths], ships: [cells | null], ready } or null when not editing
//   send(op) with op = { op: 'place'|'remove'|'random'|'clear'|'ready'|'unready', ship?, cell?, dir? }
//   ed.html() inside root's markup; root re-rendered by rerender().
(function (global) {
  'use strict';
  function FleetEditor(o) {
    const B = global.Boards, P = B.Pick;
    const st = { sel: null, dir: 'h' };
    const drag = { on: false, moved: false, ship: null, grab: 0, dir: 'h', x: 0, y: 0, anchor: null, ok: false, startCell: null, justDropped: false };
    const tr = o.tr;

    function html() {
      const g = o.get();
      if (!g) return '';
      const I = global.Icons.icon;
      const { n, fleet, ships, ready } = g;
      if (st.sel != null && st.sel >= fleet.length) st.sel = null;
      if (st.sel == null && !ready) { const free = ships.findIndex((x) => !x); st.sel = free >= 0 ? free : null; }
      const sel = st.sel, selPlaced = sel != null && sel >= 0 && ships[sel];
      const chips = fleet.map((len, i) => `<button type="button" class="btn ship-chip ${sel === i ? 'on' : ''} ${ships[i] ? 'done' : ''}" data-fe-ship="${i}" ${ready ? 'disabled' : ''} aria-label="${tr('shipLen', { n: len })}">${B.shipIcon(len)}</button>`).join('');
      const all = ships.every(Boolean);
      const tools = ready ? '' : selPlaced
        ? `<div class="ship-tools"><span class="muted small">${tr('shipLen', { n: fleet[sel] })}</span><button type="button" class="btn" data-fe="rotate">${I('rotate')} ${tr('shipRotate')}</button><button type="button" class="btn danger" data-fe="remove">${I('trash')} ${tr('shipRemove')}</button><button type="button" class="btn" data-fe="done">${tr('shipDone')}</button></div>`
        : `<div class="row"><button type="button" class="btn" data-fe="dir">${I('rotate')} ${tr(st.dir === 'h' ? 'horizontal' : 'vertical')}</button><button type="button" class="btn" data-fe="random">${tr('fleetRandom')}</button><button type="button" class="btn" data-fe="clear">${tr('fleetClear')}</button></div>`;
      return `<div class="fleet-ed">${B.navalGrid(n, { ships, interactive: !ready, setup: !ready, selShip: selPlaced ? sel : -1 })}
        ${ready ? '' : `<div class="ship-chips">${chips}</div>${tools}`}
        ${ready ? `<button type="button" class="btn wide" data-fe="unready">${tr('fleetEdit')}</button>` : `<button type="button" class="cta wide" data-fe="ready" ${all ? '' : 'disabled'}>${tr('fleetReady')}</button>`}</div>`;
    }

    function seaCellAt(x, y) {
      const sea = o.root.querySelector('.fleet-ed .sea.setup .sea-in');
      const g = o.get();
      if (!sea || !g) return null;
      const r = sea.getBoundingClientRect(), n = g.n;
      if (x < r.left || y < r.top || x >= r.right || y >= r.bottom) return null;
      return Math.floor(((y - r.top) / r.height) * n) * n + Math.floor(((x - r.left) / r.width) * n);
    }
    function showPreview(cells, ok) {
      o.root.querySelectorAll('.fleet-ed .nc.pv').forEach((el) => el.classList.remove('pv', 'bad'));
      if (!cells) return;
      const grid = o.root.querySelectorAll('.fleet-ed .sea.setup .nc');
      for (const c of cells) if (grid[c]) { grid[c].classList.add('pv'); if (!ok) grid[c].classList.add('bad'); }
    }
    function flash(msg) {
      if (o.flash) { o.flash(msg); return; }
      const d = document.createElement('div');
      d.className = 'p-toast';
      d.textContent = msg;
      document.body.appendChild(d);
      setTimeout(() => d.remove(), 1800);
    }
    function rotateSelected() {
      const g = o.get();
      if (!g) return;
      const { n, ships } = g, k = st.sel;
      if (k == null || k < 0 || !ships[k]) return;
      const len = ships[k].length, dir = P.navDir(ships[k], n) === 'h' ? 'v' : 'h';
      const r0 = Math.floor(ships[k][0] / n), c0 = ships[k][0] % n;
      for (let back = 0; back < len; back++) {
        for (const side of [0, 1]) {
          const off = side ? -back : back;
          const r = dir === 'v' ? r0 - off : r0, c = dir === 'v' ? c0 : c0 - off;
          if (r < 0 || c < 0) continue;
          const cells = P.navCells(n, r * n + c, len, dir);
          if (P.navFits(n, ships, cells, k)) { o.send({ op: 'place', ship: k, cell: r * n + c, dir }); return; }
        }
      }
      flash(tr('noFit'));
    }

    // Buttons and chips (click), drags and taps on the sea (pointer events).
    o.root.addEventListener('click', (e) => {
      if (!o.get()) return;
      const chip = e.target.closest('[data-fe-ship]');
      const btn = e.target.closest('[data-fe]');
      if (chip) { if (drag.justDropped) return; st.sel = Number(chip.dataset.feShip); o.rerender(); return; }
      if (!btn) return;
      switch (btn.dataset.fe) {
        case 'rotate': rotateSelected(); break;
        case 'remove': if (st.sel != null && st.sel >= 0) o.send({ op: 'remove', ship: st.sel }); break;
        case 'done': st.sel = -1; o.rerender(); break;
        case 'dir': st.dir = st.dir === 'h' ? 'v' : 'h'; o.rerender(); break;
        case 'random': st.sel = null; o.send({ op: 'random' }); break;
        case 'clear': st.sel = null; o.send({ op: 'clear' }); break;
        case 'ready': o.send({ op: 'ready' }); break;
        case 'unready': o.send({ op: 'unready' }); break;
        default:
      }
    });
    o.root.addEventListener('pointerdown', (e) => {
      const g = o.get();
      if (!g || g.ready || !e.target.closest('.fleet-ed')) return;
      const { n, ships } = g;
      const chip = e.target.closest('[data-fe-ship]');
      const cell = seaCellAt(e.clientX, e.clientY);
      let ship = null, grab = 0, dir = st.dir;
      if (cell != null) {
        const k = ships.findIndex((cs) => cs && cs.includes(cell));
        if (k >= 0) { ship = k; grab = ships[k].indexOf(cell); dir = P.navDir(ships[k], n); }
      } else if (chip) { ship = Number(chip.dataset.feShip); grab = 0; dir = ships[ship] ? P.navDir(ships[ship], n) : st.dir; }
      else return;
      Object.assign(drag, { on: true, moved: false, ship, grab, dir, x: e.clientX, y: e.clientY, anchor: null, ok: false, startCell: cell, justDropped: false });
    });
    global.addEventListener('pointermove', (e) => {
      if (!drag.on || drag.ship == null) return;
      if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 8) return;
      const g = o.get();
      if (!g) { drag.on = false; return; }
      if (!drag.moved) {
        drag.moved = true;
        const art = o.root.querySelector(`.fleet-ed [data-ship-art="${drag.ship}"]`);
        if (art) art.classList.add('dragging');
      }
      e.preventDefault();
      const n = g.n, cell = seaCellAt(e.clientX, e.clientY);
      if (cell == null) { drag.anchor = null; showPreview(null); return; }
      const r = Math.floor(cell / n), c = cell % n;
      drag.anchor = drag.dir === 'v' ? Math.max(0, r - drag.grab) * n + c : r * n + Math.max(0, c - drag.grab);
      const cells = P.navCells(n, drag.anchor, g.fleet[drag.ship], drag.dir);
      drag.ok = P.navFits(n, g.ships, cells, drag.ship);
      showPreview(cells, drag.ok);
    }, { passive: false });
    global.addEventListener('pointerup', () => {
      if (!drag.on) return;
      drag.on = false;
      const g = o.get();
      if (!g) return;
      if (drag.moved) {
        drag.justDropped = true;
        setTimeout(() => { drag.justDropped = false; }, 50);
        if (drag.anchor != null && drag.ok) {
          st.sel = g.ships[drag.ship] ? drag.ship : null;
          o.send({ op: 'place', ship: drag.ship, cell: drag.anchor, dir: drag.dir });
        } else o.rerender();
        return;
      }
      // A tap: on a ship selects it; on open water places (or moves) the selected ship there.
      const { n, ships } = g, cell = drag.startCell;
      if (cell == null) return;
      const k = ships.findIndex((cs) => cs && cs.includes(cell));
      if (k >= 0) { st.sel = k; o.rerender(); return; }
      if (st.sel == null || st.sel < 0) return;
      const dir = ships[st.sel] ? P.navDir(ships[st.sel], n) : st.dir;
      const cells = P.navCells(n, cell, g.fleet[st.sel], dir);
      if (!P.navFits(n, ships, cells, st.sel)) { flash(tr('noFit')); return; }
      const wasPlaced = Boolean(ships[st.sel]);
      o.send({ op: 'place', ship: st.sel, cell, dir });
      if (!wasPlaced) st.sel = null; // the next unplaced ship gets picked after the update
    });

    return { html, reset() { st.sel = null; } };
  }
  global.FleetEditor = FleetEditor;
})(typeof window !== 'undefined' ? window : globalThis);
