// Motion: animate what just happened, FLIP-style, on the main screen and the phones.
//   const snap = Motion.capture(root, Motion.specs(kind, prevView, view));  // before re-render
//   root.innerHTML = ...;                                                    // re-render
//   Motion.play(root, snap);                                                 // after
// Transforms and opacity only (no filters). Off in Lite mode and with prefers-reduced-motion:
// the move highlight still shows the last move.
(function (global) {
  'use strict';
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  function enabled() {
    try {
      if (global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
      return global.document.documentElement.dataset.fx !== 'lite';
    } catch (_) { return false; }
  }

  // What changed from prev to next, as animation specs. `pre` scopes selectors to one board.
  // Spec types: move {from, to, via?, arc?}, ghost {sel, into, how}, pop {to}, tumble {all},
  // ripple {cells, origin}, shake {to}.
  function specs(kind, prev, next, pre) {
    pre = pre || '';
    if (!prev || !next) return [];
    const out = [];
    const S = (x) => `${pre}${x}`;
    switch (kind) {
      case 'chess': {
        const l = next.last;
        if (!l || same(l, prev.last)) break;
        out.push({ type: 'move', from: S(`[data-s="${l.from}"] .pc`), to: S(`[data-s="${l.to}"] .pc`) });
        if (l.flag === 'O-O') out.push({ type: 'move', from: S(`[data-s="${l.to + 1}"] .pc`), to: S(`[data-s="${l.to - 1}"] .pc`) });
        if (l.flag === 'O-O-O') out.push({ type: 'move', from: S(`[data-s="${l.to - 2}"] .pc`), to: S(`[data-s="${l.to + 1}"] .pc`) });
        if (l.capture) {
          const cap = l.flag === 'ep' ? l.to + (next.turn === 'b' ? -8 : 8) : l.to;
          out.unshift({ type: 'ghost', sel: S(`[data-s="${cap}"] .pc`), into: S(`[data-s="${cap}"]`), how: 'fade' });
        }
        break;
      }
      case 'checkers': {
        const l = next.last;
        if (!l || same(l, prev.last)) break;
        const p = l.path;
        for (const c of l.caps) out.push({ type: 'ghost', sel: S(`[data-s="${c}"] .ck`), into: S(`[data-s="${c}"]`), how: 'fade', delay: 120 });
        out.push({ type: 'move', from: S(`[data-s="${p[0]}"] .ck`), to: S(`[data-s="${p[p.length - 1]}"] .ck`), via: p.slice(1, -1).map((s) => S(`[data-s="${s}"]`)) });
        break;
      }
      case 'trilha': {
        const l = next.last;
        if (!l || same(l, prev.last)) break;
        if (l.type === 'place') out.push({ type: 'pop', to: S(`[data-p="${l.to}"]`) });
        if (l.type === 'move') out.push({ type: 'move', from: S(`[data-p="${l.from}"]`), to: S(`[data-p="${l.to}"]`) });
        if (l.type === 'remove') out.push({ type: 'ghost', sel: S(`[data-p="${l.at}"]`), into: S('.tr-board'), how: 'shrink' });
        break;
      }
      case 'dominoes':
        if (next.last && next.last.type === 'play' && !same(next.last, prev.last)) out.push({ type: 'pop', to: S('.dline .dm.just'), from: 'above' });
        break;
      case 'backgammon': {
        const steps = next.steps && next.steps.length ? next.steps : (next.last && next.last.steps) || [];
        const before = prev.steps && prev.steps.length ? prev.steps : (prev.last && prev.last.steps) || [];
        if (steps.length && !same(steps, before)) {
          const st = steps[steps.length - 1];
          if (st.to === 'off') out.push({ type: 'ghost', sel: S(`[data-top="${st.from}"]`), into: S('.bg-board'), how: 'fade' });
          else out.push({ type: 'move', from: S(`[data-top="${st.from}"]`), to: S(`[data-top="${st.to}"]`), arc: true });
        }
        if (next.rolled && next.rolled.length && !same(next.rolled, prev.rolled)) out.push({ type: 'tumble', all: S('.bg-board g.die') });
        break;
      }
      case 'minas': case 'resta1': {
        (next.boards || []).forEach((b, i) => {
          const a = (prev.boards || [])[i];
          if (!a) return;
          const p = next.boards.length > 1 && pre === '' ? `[data-board="${i}"] ` : pre;
          if (kind === 'minas' && a.cells !== b.cells) {
            const opened = [];
            for (let k = 0; k < b.cells.length; k++) if (a.cells[k] === '#' && b.cells[k] !== '#' && b.cells[k] !== 'F') opened.push(k);
            const origin = next.last && next.last.move ? next.last.move.cell : opened[0];
            if (opened.length) out.push({ type: 'ripple', cells: opened.map((k) => ({ sel: `${p}[data-ci="${k}"]`, d: dist(k, origin, b.cols) })) });
            if (b.cells.includes('*') && !a.cells.includes('*')) out.push({ type: 'shake', to: `${p}.mfield` });
          }
          if (kind === 'resta1' && b.last && !same(b.last, a.last)) {
            out.push({ type: 'ghost', sel: `${p}[data-h="${b.last.over}"] .pg`, into: `${p}[data-h="${b.last.over}"]`, how: 'sink' });
            out.push({ type: 'move', from: `${p}[data-h="${b.last.from}"] .pg`, to: `${p}[data-h="${b.last.to}"] .pg`, arc: true });
          }
        });
        break;
      }
      default:
    }
    return out;
  }
  function dist(a, b, cols) {
    if (b == null) return 0;
    return Math.max(Math.abs(Math.floor(a / cols) - Math.floor(b / cols)), Math.abs((a % cols) - (b % cols)));
  }

  // Before the re-render: where things were, and copies of what is about to disappear.
  function capture(root, list) {
    if (!list || !list.length || !enabled()) return null;
    return list.map((sp) => {
      const s = Object.assign({}, sp);
      if (sp.type === 'move') { const el = root.querySelector(sp.from); s.rect = el && el.getBoundingClientRect(); }
      if (sp.type === 'ghost') { const el = root.querySelector(sp.sel); if (el) { s.clone = el.cloneNode(true); s.rect = el.getBoundingClientRect(); } }
      return s;
    });
  }

  // SVG children move in user units: convert a screen-pixel offset.
  function units(el, dx, dy) {
    if (el instanceof global.SVGElement && el.ownerSVGElement) {
      const m = el.ownerSVGElement.getScreenCTM();
      if (m && m.a && m.d) return [dx / m.a, dy / m.d];
    }
    return [dx, dy];
  }
  function lift(el) {
    const sq = el.closest('.sq, .r1, .nc');
    if (sq) { sq.style.zIndex = '4'; setTimeout(() => { sq.style.zIndex = ''; }, 700); }
    if (el instanceof global.SVGElement && el.parentNode) el.parentNode.appendChild(el); // paint on top
  }

  function play(root, snap) {
    if (!snap) return;
    for (const s of snap) {
      try {
        if (s.type === 'move' && s.rect) {
          const el = root.querySelector(s.to);
          if (!el) continue;
          const r = el.getBoundingClientRect();
          const [dx, dy] = units(el, s.rect.left - r.left, s.rect.top - r.top);
          const frames = [{ transform: `translate(${dx}px, ${dy}px)` }];
          (s.via || []).forEach((sel) => {
            const v = root.querySelector(sel);
            if (!v) return;
            const vr = v.getBoundingClientRect();
            const [vx, vy] = units(el, vr.left + vr.width / 2 - (r.left + r.width / 2), vr.top + vr.height / 2 - (r.top + r.height / 2));
            frames.push({ transform: `translate(${vx}px, ${vy}px) scale(1.08)` });
          });
          if (s.arc && !(s.via || []).length) {
            const [, lift2] = units(el, 0, -Math.min(60, Math.hypot(dx, dy) * 0.35));
            frames.push({ transform: `translate(${dx / 2}px, ${dy / 2 + lift2}px) scale(1.12)`, offset: 0.5 });
          }
          frames.push({ transform: 'translate(0, 0)' });
          lift(el);
          el.animate(frames, { duration: 240 + 160 * (s.via ? s.via.length : 0), easing: 'cubic-bezier(.3,.7,.3,1)' });
        } else if (s.type === 'ghost' && s.clone) {
          const box = root.querySelector(s.into);
          if (!box) continue;
          const g = s.clone;
          if (!(g instanceof global.SVGElement)) {
            const b = box.getBoundingClientRect();
            Object.assign(g.style, { position: 'absolute', left: `${s.rect.left - b.left}px`, top: `${s.rect.top - b.top}px`, width: `${s.rect.width}px`, height: `${s.rect.height}px`, margin: '0', zIndex: '3', pointerEvents: 'none' });
          }
          box.appendChild(g);
          const end = s.how === 'shrink' ? { opacity: 0, transform: 'scale(.3)' } : s.how === 'sink' ? { opacity: 0, transform: 'scale(.5) translateY(8%)' } : { opacity: 0, transform: 'scale(1.25)' };
          if (g instanceof global.SVGElement) g.style.transformBox = 'fill-box', g.style.transformOrigin = 'center';
          const a = g.animate([{ opacity: 1, transform: 'none' }, end], { duration: 360, delay: s.delay || 0, easing: 'ease-in', fill: 'forwards' });
          a.onfinish = () => g.remove();
          setTimeout(() => g.remove(), 1200);
        } else if (s.type === 'pop') {
          const el = root.querySelector(s.to);
          if (!el) continue;
          if (el instanceof global.SVGElement) { el.style.transformBox = 'fill-box'; el.style.transformOrigin = 'center'; }
          const start = s.from === 'above' ? 'translateY(-40%) scale(.7)' : 'scale(.4)';
          el.animate([{ opacity: 0, transform: start }, { opacity: 1, transform: 'scale(1.08)', offset: .7 }, { opacity: 1, transform: 'none' }], { duration: 300, easing: 'ease-out' });
        } else if (s.type === 'tumble') {
          root.querySelectorAll(s.all).forEach((d, i) => {
            d.style.transformBox = 'fill-box';
            d.style.transformOrigin = 'center';
            d.animate([{ transform: 'rotate(-200deg) scale(.4)', opacity: 0 }, { transform: 'rotate(20deg) scale(1.1)', opacity: 1, offset: .75 }, { transform: 'none' }], { duration: 520 + i * 80, easing: 'ease-out' });
          });
        } else if (s.type === 'ripple') {
          for (const c of s.cells) {
            const el = root.querySelector(c.sel);
            if (el) el.animate([{ transform: 'scale(.55)', opacity: .2 }, { transform: 'none', opacity: 1 }], { duration: 200, delay: Math.min(420, c.d * 30), easing: 'ease-out', fill: 'backwards' });
          }
        } else if (s.type === 'shake') {
          const el = root.querySelector(s.to);
          if (el) el.animate([{ transform: 'none' }, { transform: 'translateX(-8px)' }, { transform: 'translateX(7px)' }, { transform: 'translateX(-5px)' }, { transform: 'translateX(3px)' }, { transform: 'none' }], { duration: 420 });
        }
      } catch (_) { /* animation is decoration: never break a render */ }
    }
  }

  global.Motion = { enabled, specs, capture, play };
})(typeof window !== 'undefined' ? window : globalThis);
