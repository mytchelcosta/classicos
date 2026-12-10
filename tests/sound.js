// Sound: every event the engine or main screen emits has a recipe, recipes run, muted = silent.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

let nodes = 0;
const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {} });
const node = () => { nodes++; return { connect() {}, disconnect() {}, start() {}, stop() {}, gain: param(), frequency: param(), Q: param(), threshold: param(), ratio: param(), type: '', buffer: null }; };
class FakeCtx {
  constructor() { this.currentTime = 0; this.sampleRate = 8000; this.state = 'running'; this.destination = {}; }
  createGain() { return node(); } createOscillator() { return node(); } createBiquadFilter() { return node(); }
  createBufferSource() { return node(); } createDynamicsCompressor() { return node(); }
  createBuffer(c, len) { return { getChannelData: () => new Float32Array(len) }; }
  resume() { return Promise.resolve(); }
}
const store = {};
const sb = { Math, JSON, Number, String, Object, Array, Promise, Float32Array,
  localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } } };
sb.window = sb; sb.AudioContext = FakeCtx;
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'sound.js'), 'utf8'), sb);
const S = sb.Sound, R = new Set(sb.SOUND_RECIPES);

// Every name the engine emits, plus the main screen's own cues.
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'game-engine.js'), 'utf8');
const names = new Set(['turn', 'tick', 'ui']);
for (const m of src.matchAll(/emit\('([a-zA-Z]+)'/g)) names.add(m[1]);
for (const m of src.matchAll(/'(splash|boom|sunk|fleetOut|win|lose|draw|start|shuffle|ready|remove|place|move|drawTile|knock|clack|hit|bearOff|checker|solved|stuck|peg)'/g)) names.add(m[1]);
for (const n of names) assert(R.has(n), `no sound recipe for "${n}"`);

for (const n of R) { nodes = 0; assert.strictEqual(S.play(n, 3), true, `${n} plays`); assert(nodes > 0, `${n} makes sound`); }
S.toggleMute();
nodes = 0;
for (const n of R) assert.strictEqual(S.play(n), false, 'muted plays nothing');
assert.strictEqual(nodes, 0, 'muted creates no audio nodes');
assert.strictEqual(store.classicos_muted, '1', 'mute is remembered');
S.toggleMute(); S.setVolume(0.3);
assert.strictEqual(store.classicos_volume, '0.3');
console.log(`✔ Sound: ${R.size} recipes, every engine event covered, muted is silent.`);
