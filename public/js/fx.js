// Visual effects level: Auto / Full / Lite (STANDARD.md §2). Reference: war-times js/fx.js.
// Lite drops CSS filters, which is what makes smart-TV browsers and weak GPUs lag.
(function (global) {
  const FX_KEY = 'classicos_fx';
  const TV_UA = /Web0S|webOS|NetCast|SmartTV|SMART-TV|Tizen|HbbTV|BRAVIA|VIDAA|Android TV|GoogleTV|AFT[A-Z]|CrKey/i;
  const root = global.document.documentElement;
  let fxPref = 'auto';
  let autoLite = false;
  try {
    const q = new URLSearchParams(global.location.search).get('fx');
    if (q === 'lite' || q === 'full' || q === 'auto') global.localStorage.setItem(FX_KEY, q);
    const saved = global.localStorage.getItem(FX_KEY);
    if (saved === 'lite' || saved === 'full') fxPref = saved;
  } catch (_) { /* storage blocked: stay on auto */ }
  try {
    if (TV_UA.test(global.navigator.userAgent || '')) autoLite = true;
    if (global.navigator.deviceMemory && global.navigator.deviceMemory <= 2) autoLite = true;
  } catch (_) {}

  const fxMode = () => (fxPref === 'auto' ? (autoLite ? 'lite' : 'full') : fxPref);
  function applyFx() {
    root.dataset.fx = fxMode();
    global.dispatchEvent(new CustomEvent('fx-change', { detail: { pref: fxPref, mode: fxMode() } }));
  }
  function setFxPref(v) {
    fxPref = v === 'lite' || v === 'full' ? v : 'auto';
    try { global.localStorage.setItem(FX_KEY, fxPref); } catch (_) {}
    applyFx();
  }
  root.dataset.fx = fxMode();

  // Auto watchdog: 2 consecutive 3 s windows with median frame time > 34 ms -> lite (up to 2 min).
  (function watchFrames() {
    if (fxPref !== 'auto' || autoLite || !global.requestAnimationFrame) return;
    let slow = 0, windows = 0, times = [], last = 0, winStart = 0;
    const tick = (now) => {
      if (fxPref !== 'auto' || autoLite) return;
      if (global.document.hidden) { last = 0; global.requestAnimationFrame(tick); return; }
      if (last) times.push(now - last);
      last = now;
      if (!winStart) winStart = now;
      if (now - winStart >= 3000) {
        times.sort((a, b) => a - b);
        slow = (times[times.length >> 1] || 0) > 34 ? slow + 1 : 0;
        windows += 1;
        times = []; winStart = now;
        if (slow >= 2) { autoLite = true; applyFx(); return; }
        if (windows >= 40) return;
      }
      global.requestAnimationFrame(tick);
    };
    setTimeout(() => global.requestAnimationFrame(tick), 1500);
  })();

  global.GameFX = { fxMode, getFxPref: () => fxPref, setFxPref };
})(window);
