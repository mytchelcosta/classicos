// Unit tests for the per-seat sealed channel (public/js/seat-crypto.js).
const assert = require('assert');
const SC = require('../public/js/seat-crypto.js');

const room = 'WAR-ABCDEFGH';
const k1 = SC.newKey();
const k2 = SC.newKey();
assert(SC.isValidKey(k1) && SC.isValidKey(k2) && k1 !== k2, 'keys are valid and distinct');
assert(!SC.isValidKey('') && !SC.isValidKey('short') && !SC.isValidKey(null) && !SC.isValidKey('a+b/c='), 'bad keys rejected');
assert.throws(() => SC.createChannel({ key: 'nope', room, seat: 'p1', role: 'seat' }));

const pair = (key, seat = 'p1', r = room) => ({
  host: SC.createChannel({ key, room: r, seat, role: 'host' }),
  phone: SC.createChannel({ key, room: r, seat, role: 'seat' })
});

// 1. Round trip both ways, including unicode and a large payload
{
  const { host, phone } = pair(k1);
  const big = { seq: 7, seat: { objectiveId: 'secret-obj', cards: Array.from({ length: 500 }, (_, i) => ({ id: i, name: 'Território ' + i })) } };
  assert.deepStrictEqual(phone.open(host.seal(big)), big, 'host -> phone round trip');
  assert.deepStrictEqual(host.open(phone.seal({ type: 'END_TURN', note: 'olá ✓' })), { type: 'END_TURN', note: 'olá ✓' }, 'phone -> host round trip');
}

// 2. Ciphertext never contains the plaintext
{
  const { host } = pair(k1);
  const env = JSON.stringify(host.seal({ objectiveId: 'conquer-asia-and-africa' }));
  assert(!env.includes('conquer') && !env.includes('objectiveId'), 'payload is not readable in transit');
}

// 3. Seat swap: someone with seat p2's link (key k2) can't read p1's messages or act as p1
{
  const p1 = pair(k1, 'p1');
  const evil = SC.createChannel({ key: k2, room, seat: 'p1', role: 'seat' });
  assert.strictEqual(evil.open(p1.host.seal({ secret: 1 })), null, 'other seat key cannot read');
  assert.strictEqual(p1.host.open(evil.seal({ type: 'END_TURN' })), null, 'other seat key cannot act as p1');
}

// 4. Same key reused for another seat or room, or the wrong direction: rejected
{
  const p1 = pair(k1, 'p1');
  const asP2 = SC.createChannel({ key: k1, room, seat: 'p2', role: 'host' });
  assert.strictEqual(asP2.open(p1.phone.seal({ x: 1 })), null, 'message bound to its seat');
  const otherRoom = SC.createChannel({ key: k1, room: 'WAR-ZZZZZZZZ', seat: 'p1', role: 'host' });
  assert.strictEqual(otherRoom.open(p1.phone.seal({ x: 1 })), null, 'message bound to its room');
  const hostEnv = p1.host.seal({ x: 1 });
  assert.strictEqual(SC.createChannel({ key: k1, room, seat: 'p1', role: 'host' }).open(hostEnv), null, 'host cannot be fed its own direction');
}

// 5. Replays and duplicates are dropped; fresh messages still pass
{
  const { host, phone } = pair(k1);
  const e1 = phone.seal({ n: 1 });
  assert.deepStrictEqual(host.open(e1), { n: 1 });
  assert.strictEqual(host.open(e1), null, 'exact duplicate dropped');
  const e2 = phone.seal({ n: 2 });
  const e3 = phone.seal({ n: 3 });
  assert.deepStrictEqual(host.open(e3), { n: 3 });
  assert.deepStrictEqual(host.open(e2), { n: 2 }, 'slightly out-of-order message within the window is accepted');
  assert.strictEqual(host.open(e2), null);
}

// 6. Messages older than the replay window are dropped
{
  const { host, phone } = pair(k1);
  const realNow = Date.now;
  try {
    const old = phone.seal({ n: 'old' });
    Date.now = () => realNow() + SC.REPLAY_WINDOW_US / 1000 + 5000;
    assert.deepStrictEqual(host.open(phone.seal({ n: 'new' })), { n: 'new' });
    assert.strictEqual(host.open(old), null, 'message older than the window dropped');
  } finally {
    Date.now = realNow;
  }
}

// 7. Tampering with any byte fails
{
  const { host, phone } = pair(k1);
  const env = host.seal({ ok: true });
  const flip = (s, i) => s.slice(0, i) + (s[i] === 'A' ? 'B' : 'A') + s.slice(i + 1);
  for (let i = 0; i < env.c.length; i += 7) assert.strictEqual(phone.open({ ...env, c: flip(env.c, i) }), null, 'tampered ciphertext');
  for (let i = 0; i < env.n.length; i += 5) assert.strictEqual(phone.open({ ...env, n: flip(env.n, i) }), null, 'tampered nonce');
}

// 8. Garbage never throws and never opens
{
  const { host } = pair(k1);
  const junk = [null, undefined, 0, 'x', [], {}, { sv: 1 }, { sv: 2, n: 'a', c: 'b' }, { sv: 1, n: '!!', c: '??' },
    { sv: 1, n: 'A'.repeat(32), c: 'B'.repeat(64) }, { sv: 1, n: 123, c: {} }, { type: 'END_TURN' }, { payload: { type: 'END_TURN' } }];
  for (const j of junk) assert.strictEqual(host.open(j), null, `junk ${JSON.stringify(j)}`);
  const rnd = () => Math.random().toString(36).slice(2);
  for (let i = 0; i < 2000; i++) assert.strictEqual(host.open({ sv: 1, n: rnd() + rnd(), c: rnd().repeat(1 + (i % 9)) }), null);
}

console.log('✔ Seat crypto: round trip, seat-swap blocked, room/seat/direction binding, replay window, tamper and junk rejection.');
