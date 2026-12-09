// Keep the main screen awake during play, without burn-in (STANDARD.md §2).
// - Screen Wake Lock where supported; otherwise a tiny muted looping video (smart-TV browsers
//   such as LG webOS / Samsung Tizen stay awake while video plays).
// - Lets the screen sleep again after `idleMinutes` with no activity (taps, keys, phone actions).
// - OLED care: shifts static UI by a few pixels every `shiftMinutes`, and dims the screen when idle
//   for `dimMinutes` while `canDim()` says it's safe (lobby / results). Any activity restores it.
// Written in ES5 on purpose: old TV browsers must be able to parse it.
(function (global) {
  var doc = global.document;
  var cfg = { idleMinutes: 30, dimMinutes: 5, shiftMinutes: 2, shiftPx: 3, canDim: function () { return true; }, video: 'assets/media/keepawake.mp4' };
  var lastActivity = Date.now();
  var lock = null;
  var video = null;
  var awake = false;
  var dimmed = false;
  var started = false;

  function useWakeLock() { return Boolean(global.navigator && global.navigator.wakeLock && global.isSecureContext); }

  function requestLock() {
    if (!useWakeLock()) return startVideo();
    global.navigator.wakeLock.request('screen').then(function (l) {
      lock = l;
      l.addEventListener('release', function () { lock = null; });
    }).catch(function () { startVideo(); }); // denied or unsupported here: fall back to video
  }

  function startVideo() {
    if (!video) {
      video = doc.createElement('video');
      video.setAttribute('muted', '');
      video.setAttribute('playsinline', '');
      video.setAttribute('loop', '');
      video.setAttribute('aria-hidden', 'true');
      video.muted = true;
      video.src = cfg.video;
      video.style.cssText = 'position:fixed;right:0;bottom:0;width:2px;height:2px;opacity:0.01;pointer-events:none;z-index:-1';
      doc.body.appendChild(video);
    }
    var p = video.play();
    if (p && p.catch) p.catch(function () { /* autoplay blocked until the first tap; retried on activity */ });
  }

  function acquire() {
    if (awake) return;
    awake = true;
    requestLock();
  }

  function release() {
    if (!awake) return;
    awake = false;
    if (lock) { try { lock.release(); } catch (e) {} lock = null; }
    if (video) { try { video.pause(); } catch (e) {} }
  }

  function setDim(on) {
    if (dimmed === on) return;
    dimmed = on;
    doc.documentElement.classList.toggle('ka-dim', on);
  }

  function activity() {
    lastActivity = Date.now();
    setDim(false);
    if (!awake) acquire();
    else if (video && video.paused && !lock) startVideo(); // first tap unblocks autoplay
  }

  function tick() {
    var idle = (Date.now() - lastActivity) / 60000;
    if (idle >= cfg.idleMinutes) { release(); setDim(true); return; }
    setDim(idle >= cfg.dimMinutes && cfg.canDim());
  }

  function shift() {
    var px = cfg.shiftPx;
    var x = Math.round(Math.random() * 2 * px - px);
    var y = Math.round(Math.random() * 2 * px - px);
    doc.documentElement.style.setProperty('--ka-x', x + 'px');
    doc.documentElement.style.setProperty('--ka-y', y + 'px');
  }

  function start(options) {
    if (started) return;
    started = true;
    for (var k in options || {}) if (Object.prototype.hasOwnProperty.call(options, k)) cfg[k] = options[k];
    ['pointerdown', 'keydown', 'touchstart'].forEach(function (ev) { doc.addEventListener(ev, activity, { passive: true }); });
    doc.addEventListener('visibilitychange', function () {
      if (doc.visibilityState === 'visible' && awake) { awake = false; acquire(); } // browsers drop the lock when hidden
    });
    setInterval(tick, 15000);
    setInterval(shift, cfg.shiftMinutes * 60000);
    acquire();
  }

  global.KeepAwake = { start: start, activity: activity, isAwake: function () { return awake; }, isDimmed: function () { return dimmed; } };
})(window);
