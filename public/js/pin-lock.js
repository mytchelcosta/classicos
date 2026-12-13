// Optional per-seat PIN for players who share the main screen (STANDARD rule 7).
// PINs live only in this object, in the host page's memory: never in engine state,
// seat payloads or localStorage, so a reload clears them.
(function (root) {
  const MAX_TRIES = 3, LOCK_MS = 5000;
  function PinLock(now) {
    const clock = now || (() => Date.now());
    const pins = new Map(); // seatId -> { pin, fails, until }
    return {
      // A 4-digit PIN sets it; blank (or anything else) clears it.
      set(id, pin) {
        if (/^\d{4}$/.test(String(pin || ''))) pins.set(id, { pin: String(pin), fails: 0, until: 0 });
        else pins.delete(id);
      },
      has: (id) => pins.has(id),
      // Seconds left before this seat may try again (0 = may try now).
      wait(id) { const p = pins.get(id); return p ? Math.max(0, Math.ceil((p.until - clock()) / 1000)) : 0; },
      // 'ok', 'wrong' or 'locked'. Every 3rd wrong try in a row locks for 5 s.
      check(id, pin) {
        const p = pins.get(id);
        if (!p) return 'ok';
        if (clock() < p.until) return 'locked';
        if (String(pin) === p.pin) { p.fails = 0; return 'ok'; }
        p.fails += 1;
        if (p.fails % MAX_TRIES === 0) p.until = clock() + LOCK_MS;
        return 'wrong';
      },
      forget(keep) { [...pins.keys()].forEach((id) => { if (!keep.includes(id)) pins.delete(id); }); },
    };
  }
  PinLock.MAX_TRIES = MAX_TRIES; PinLock.LOCK_MS = LOCK_MS;
  root.PinLock = PinLock;
})(typeof window !== 'undefined' ? window : globalThis);
