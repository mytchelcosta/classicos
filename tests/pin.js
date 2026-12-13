// Optional seat PIN: set / clear, 4 digits only, 5 s wait after 3 wrong tries, never stored.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', 'public', 'js', f), 'utf8');
require('../public/js/pin-lock.js');
let t = 0;
const L = globalThis.PinLock(() => t);
assert.strictEqual(L.check('p1', ''), 'ok', 'no PIN set: opens');
L.set('p1', '12a4'); assert(!L.has('p1'), 'only 4 digits');
L.set('p1', '123'); assert(!L.has('p1'), 'only 4 digits');
L.set('p1', '4321'); assert(L.has('p1'));
assert.strictEqual(L.check('p1', '1111'), 'wrong');
assert.strictEqual(L.check('p1', '2222'), 'wrong');
assert.strictEqual(L.check('p1', '3333'), 'wrong');
assert.strictEqual(L.check('p1', '4321'), 'locked', '3 wrong tries lock even the right PIN');
assert.strictEqual(L.wait('p1'), 5);
t += 4999; assert.strictEqual(L.check('p1', '4321'), 'locked');
t += 1; assert.strictEqual(L.wait('p1'), 0); assert.strictEqual(L.check('p1', '4321'), 'ok');
assert.strictEqual(L.check('p1', '0000'), 'wrong', 'a success resets the count');
assert.strictEqual(L.check('p1', '4321'), 'ok');
L.set('p1', ''); assert(!L.has('p1'), 'blank clears');
L.set('p2', '9999'); L.forget(['p3']); assert(!L.has('p2'), 'removed seats lose their PIN');
// Host memory only: the PIN never reaches engine state, payloads or storage.
assert(!/\bpins?\b/i.test(read('game-engine.js')), 'engine knows nothing about PINs');
assert(!/localStorage|sessionStorage|store\./.test(read('pin-lock.js').replace(/\/\/.*$/gm, '')), 'PIN module never stores');
const tv = read('tv-app.js');
assert(!/store\.set\([^)]*pin/i.test(tv) && !/engine\.[a-zA-Z]+\([^)]*pin/i.test(tv), 'TV never hands the PIN to storage or the engine');
console.log('✔ Seat PIN: 4 digits, blank clears, 5 s wait after 3 wrong tries, host memory only.');
