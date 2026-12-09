// Per-seat sealed channel (Party Games STANDARD.md §4, "seat keys").
//
// Each seat gets a random 32-byte key that travels only in the QR link's #fragment, which
// browsers never send to a server, so the relay, the local Wi-Fi server and PeerJS never see it.
// Every host<->seat payload is sealed with that key (NaCl secretbox: XSalsa20-Poly1305), so:
//   - a player who edits `seat=` in their link can't read another seat's private payload;
//   - nobody can send actions as a seat, or as the host, without that seat's key.
// The plaintext also carries room, seat and direction (checked on open) and a counter
// (replays older than REPLAY_WINDOW_US, or exact duplicates, are dropped).
//
// Uses tweetnacl (vendor/nacl-fast.min.js), which works on plain http:// LAN pages where
// crypto.subtle is unavailable. Works in browsers and in Node (tests).
(function (global) {
  const nacl = global.nacl || (typeof require === 'function' ? require('../vendor/nacl-fast.min.js') : null);
  const REPLAY_WINDOW_US = 30 * 1000 * 1000; // 30 s
  const KEY_BYTES = 32;
  const enc = new TextEncoder();
  const dec = new TextDecoder();

  function toB64url(bytes) {
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    const b64 = typeof btoa === 'function' ? btoa(bin) : Buffer.from(bin, 'binary').toString('base64');
    return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function fromB64url(str) {
    if (typeof str !== 'string' || !/^[A-Za-z0-9_-]*$/.test(str)) return null;
    const b64 = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
    try {
      const bin = typeof atob === 'function' ? atob(b64) : Buffer.from(b64, 'base64').toString('binary');
      const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    } catch (_) {
      return null;
    }
  }

  function newKey() {
    return toB64url(nacl.randomBytes(KEY_BYTES));
  }

  function isValidKey(key) {
    const k = fromB64url(key);
    return Boolean(k && k.length === KEY_BYTES);
  }

  // One channel per (room, seat). `role` is 'host' or 'seat'; it decides which direction
  // this side seals ('h2s' for the host) and which it accepts.
  function createChannel({ key, room, seat, role }) {
    const k = fromB64url(key);
    if (!k || k.length !== KEY_BYTES) throw new Error('Invalid seat key');
    const outDir = role === 'host' ? 'h2s' : 's2h';
    const inDir = role === 'host' ? 's2h' : 'h2s';
    let lastSent = 0;
    let highest = 0;
    const seen = new Set();

    function seal(payload) {
      lastSent = Math.max(Date.now() * 1000, lastSent + 1);
      const plain = enc.encode(JSON.stringify({ r: room, s: seat, d: outDir, t: lastSent, p: payload }));
      const nonce = nacl.randomBytes(nacl.secretbox.nonceLength);
      const box = nacl.secretbox(plain, nonce, k);
      return { sv: 1, n: toB64url(nonce), c: toB64url(box) };
    }

    // Returns the payload, or null for anything forged, misrouted, malformed or replayed.
    function open(envelope) {
      if (!envelope || typeof envelope !== 'object' || envelope.sv !== 1) return null;
      const nonce = fromB64url(envelope.n);
      const box = fromB64url(envelope.c);
      if (!nonce || nonce.length !== nacl.secretbox.nonceLength || !box) return null;
      const plain = nacl.secretbox.open(box, nonce, k);
      if (!plain) return null;
      let msg;
      try {
        msg = JSON.parse(dec.decode(plain));
      } catch (_) {
        return null;
      }
      if (!msg || msg.r !== room || msg.s !== seat || msg.d !== inDir || !Number.isFinite(msg.t)) return null;
      if (msg.t <= highest - REPLAY_WINDOW_US || seen.has(msg.t)) return null;
      seen.add(msg.t);
      if (msg.t > highest) {
        highest = msg.t;
        for (const t of seen) if (t <= highest - REPLAY_WINDOW_US) seen.delete(t);
      }
      return msg.p;
    }

    return { seal, open };
  }

  const api = { newKey, isValidKey, createChannel, REPLAY_WINDOW_US };
  global.SeatCrypto = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
