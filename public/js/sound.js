// Clássicos — synthesized sound effects (Web Audio, no files), following Pista's sound.js:
// effects bus -> master -> compressor -> speakers; mute and volume saved per device.
// Sound.play(name) plays one of RECIPES; unknown names are ignored. Muted = silent.
(function (global) {
  'use strict';
  function readStore(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (_) { return d; } }
  function writeStore(k, v) { try { localStorage.setItem(k, String(v)); } catch (_) {} }

  class SoundFX {
    constructor() {
      this.ctx = null;
      this.muted = readStore('classicos_muted', '0') === '1';
      const v = Number(readStore('classicos_volume', '0.8'));
      this.volume = Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0.8;
      this.noiseBuf = null;
      this.played = []; // names actually started (tests and debugging)
    }

    init() {
      if (!this.ctx && typeof window !== 'undefined') {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        const ctx = new AC();
        this.ctx = ctx;
        this.comp = ctx.createDynamicsCompressor();
        this.comp.threshold.value = -14;
        this.comp.ratio.value = 4;
        this.master = ctx.createGain();
        this.sfx = ctx.createGain();
        this.sfx.connect(this.master);
        this.master.connect(this.comp);
        this.comp.connect(ctx.destination);
        this.applyLevels();
      }
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    }
    applyLevels() {
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      this.master.gain.setTargetAtTime(this.muted ? 0 : 1, t, 0.02);
      this.sfx.gain.setTargetAtTime(this.volume, t, 0.02);
    }
    toggleMute() {
      this.muted = !this.muted;
      writeStore('classicos_muted', this.muted ? '1' : '0');
      this.init();
      this.applyLevels();
      if (!this.muted) this.play('ui');
      return this.muted;
    }
    setVolume(v) {
      this.volume = Math.max(0, Math.min(1, Number(v) || 0));
      writeStore('classicos_volume', this.volume);
      this.init();
      this.applyLevels();
    }

    // ---------- building blocks ----------
    ready() { if (this.muted) return false; this.init(); return Boolean(this.ctx); }
    noise() {
      if (!this.noiseBuf) {
        const len = this.ctx.sampleRate;
        const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        this.noiseBuf = buf;
      }
      return this.noiseBuf;
    }
    env(node, at, peak, attack, decay) {
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, at);
      g.gain.linearRampToValueAtTime(peak, at + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
      node.connect(g);
      g.connect(this.sfx);
      return g;
    }
    tone(freq, dur, type = 'sine', gain = 0.14, delay = 0, slideTo = null) {
      const at = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, at);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(25, slideTo), at + dur);
      this.env(osc, at, gain, 0.008, dur);
      osc.start(at);
      osc.stop(at + dur + 0.05);
    }
    burst({ delay = 0, dur = 0.08, gain = 0.2, type = 'bandpass', freq = 2000, q = 1, sweepTo = null, attack = 0.003 } = {}) {
      const at = this.ctx.currentTime + delay;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noise();
      const f = this.ctx.createBiquadFilter();
      f.type = type;
      f.frequency.setValueAtTime(freq, at);
      if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, at + dur);
      f.Q.value = q;
      src.connect(f);
      this.env(f, at, gain, attack, dur);
      src.start(at, Math.random() * 0.5);
      src.stop(at + attack + dur + 0.05);
    }
    bell(freq, delay = 0, gain = 0.08, len = 1.1) {
      [[1, 1], [2.76, 0.4], [5.4, 0.18], [8.93, 0.08]].forEach(([m, g]) => this.tone(freq * m, len / m ** 0.3, 'sine', gain * g, delay));
    }
    // Wooden piece set down: low thump + short click.
    tock(delay = 0, pitch = 1, gain = 1) {
      this.tone(190 * pitch, 0.09, 'sine', 0.22 * gain, delay, 120 * pitch);
      this.burst({ delay, dur: 0.025, gain: 0.25 * gain, freq: 2400 * pitch, q: 4 });
    }
    // Hard stone / marble click.
    click(delay = 0, pitch = 1, gain = 1) {
      this.tone(1100 * pitch, 0.04, 'triangle', 0.1 * gain, delay, 700 * pitch);
      this.burst({ delay, dur: 0.02, gain: 0.22 * gain, type: 'highpass', freq: 3500, q: 1 });
    }
    play(name, arg) {
      const r = RECIPES[name];
      if (!r || !this.ready()) return false;
      try { r.call(this, arg); this.played.push(name); } catch (_) { return false; }
      return true;
    }
  }

  // ---------- recipes (name -> sound) ----------
  const notes = (s, list, gap, kind = 'triangle', gain = 0.11, len = 0.35) => list.forEach((f, i) => s.tone(f, len, kind, gain, i * gap));
  const RECIPES = {
    ui() { this.tone(520, 0.06, 'triangle', 0.08, 0, 680); },
    start() { notes(this, [392, 523, 659, 784], 0.09); this.bell(1046, 0.36, 0.05); },
    turn() { this.bell(659, 0, 0.06, 0.6); this.bell(988, 0.12, 0.05, 0.7); },
    tick() { this.tone(1500, 0.03, 'square', 0.04); },
    timeout() { this.tone(180, 0.32, 'square', 0.07, 0, 120); this.burst({ dur: 0.25, gain: 0.08, type: 'lowpass', freq: 600 }); },
    pause() { notes(this, [523, 392], 0.1, 'sine', 0.08, 0.25); },
    resume() { notes(this, [392, 523], 0.1, 'sine', 0.08, 0.25); },
    win() { notes(this, [523, 659, 784, 1046], 0.12, 'triangle', 0.12, 0.5); this.bell(1318, 0.5, 0.07, 1.6); this.bell(784, 0.5, 0.06, 1.6); },
    draw() { notes(this, [523, 523], 0.22, 'sine', 0.09, 0.4); },
    lose() { notes(this, [392, 349, 311, 262], 0.16, 'sine', 0.1, 0.5); },
    // Chess
    move() { this.tock(); },
    capture() { this.tock(0, 0.85, 1.2); this.tock(0.06, 1.15, 0.7); },
    castle() { this.tock(); this.tock(0.13, 1.1); },
    check() { this.tock(); this.bell(880, 0.05, 0.07, 0.9); },
    promote() { this.tock(); notes(this, [784, 988, 1318], 0.07, 'sine', 0.07, 0.4); },
    // Checkers and peg solitaire
    stone() { this.click(); },
    jump(n) { const k = Math.max(1, Math.min(6, n || 1)); for (let i = 0; i < k; i++) { this.click(i * 0.14); this.burst({ delay: i * 0.14 + 0.05, dur: 0.05, gain: 0.12, freq: 900, q: 2 }); } },
    crown() { this.click(); notes(this, [1046, 1318, 1568], 0.06, 'sine', 0.07, 0.5); this.bell(2093, 0.2, 0.03, 0.8); },
    // Trilha
    place() { this.tock(0, 1.1); },
    mill() { this.tock(); notes(this, [523, 659, 784], 0.1, 'triangle', 0.11, 0.35); },
    remove() { this.tone(110, 0.2, 'sine', 0.2, 0, 60); this.burst({ dur: 0.12, gain: 0.12, type: 'lowpass', freq: 500 }); },
    // Dominoes
    clack() { this.burst({ dur: 0.03, gain: 0.3, freq: 3200, q: 5 }); this.burst({ delay: 0.012, dur: 0.05, gain: 0.2, freq: 1300, q: 3 }); this.tone(420, 0.05, 'triangle', 0.06); },
    drawTile() { this.burst({ dur: 0.12, gain: 0.12, freq: 1800, q: 1.5, sweepTo: 900 }); this.click(0.1, 0.8, 0.6); },
    knock() { [0, 0.16].forEach((d) => { this.tone(120, 0.1, 'sine', 0.25, d, 80); this.burst({ delay: d, dur: 0.03, gain: 0.15, type: 'lowpass', freq: 700 }); }); },
    shuffle() { for (let i = 0; i < 10; i++) this.burst({ delay: i * 0.05 + Math.random() * 0.02, dur: 0.04, gain: 0.12, freq: 2200 + Math.random() * 1500, q: 4 }); },
    round() { notes(this, [659, 784, 988], 0.11, 'triangle', 0.1, 0.45); },
    // Backgammon
    dice() {
      for (let i = 0; i < 9; i++) this.burst({ delay: i * 0.045 + Math.random() * 0.02, dur: 0.03, gain: 0.22, freq: 2200 + Math.random() * 1800, q: 6 });
      [0.46, 0.56].forEach((d, i) => { this.burst({ delay: d, dur: 0.06, gain: 0.28, freq: 900 + i * 200, q: 3 }); this.tone(150 + i * 10, 0.08, 'sine', 0.16, d, 95); });
    },
    checker() { this.click(0, 0.6, 1.1); this.tock(0.01, 1.3, 0.5); },
    hit() { this.click(0, 0.7, 1.4); this.tone(260, 0.12, 'square', 0.06, 0.03, 140); },
    bearOff() { this.tock(0, 0.8); this.burst({ delay: 0.06, dur: 0.15, gain: 0.1, type: 'lowpass', freq: 900, sweepTo: 300 }); },
    noMoves() { notes(this, [330, 294], 0.14, 'sine', 0.08, 0.3); },
    // Naval battle
    fire() { this.burst({ dur: 0.35, gain: 0.14, freq: 2400, q: 1, sweepTo: 600 }); },
    splash() {
      this.burst({ delay: 0.32, dur: 0.6, gain: 0.3, type: 'lowpass', freq: 3200, sweepTo: 250, attack: 0.01 });
      this.tone(320, 0.15, 'sine', 0.1, 0.32, 140);
    },
    boom() {
      this.burst({ delay: 0.32, dur: 0.9, gain: 0.45, type: 'lowpass', freq: 900, sweepTo: 60, attack: 0.005 });
      this.tone(80, 0.6, 'sine', 0.3, 0.32, 35);
    },
    sunk() { RECIPES.boom.call(this); this.tone(55, 1.6, 'sine', 0.22, 0.9, 30); this.burst({ delay: 1.0, dur: 1.4, gain: 0.12, type: 'lowpass', freq: 300 }); },
    fleetOut() { RECIPES.sunk.call(this); this.tone(110, 0.9, 'sawtooth', 0.05, 1.3, 98); this.tone(82, 0.9, 'sawtooth', 0.05, 1.3, 73); },
    ready() { this.bell(784, 0, 0.06, 0.6); },
    // Minefield
    dig(n) { const big = Math.min(1, (n || 1) / 20); this.burst({ dur: 0.05 + big * 0.2, gain: 0.16 + big * 0.1, freq: 700 + big * 900, q: 2, sweepTo: 400 }); if (n > 6) notes(this, [523, 659, 784].slice(0, 1 + Math.floor(big * 2)), 0.05, 'sine', 0.05, 0.25); },
    flag() { this.burst({ dur: 0.02, gain: 0.2, type: 'highpass', freq: 3000 }); this.tone(1200, 0.06, 'triangle', 0.07, 0.01, 1600); },
    explode() {
      this.burst({ dur: 1.2, gain: 0.5, type: 'lowpass', freq: 1400, sweepTo: 50, attack: 0.002 });
      this.tone(70, 0.9, 'sine', 0.35, 0, 30);
      this.burst({ delay: 0.05, dur: 0.4, gain: 0.2, freq: 3000, q: 0.7, sweepTo: 800 });
    },
    cleared() { notes(this, [523, 659, 784, 1046, 1318], 0.08, 'triangle', 0.1, 0.4); this.bell(1568, 0.42, 0.05, 1.4); },
    // Peg solitaire
    peg() { this.click(0, 0.9); this.tone(700, 0.05, 'sine', 0.06, 0.06, 350); },
    solved() { notes(this, [523, 659, 784, 1046, 1318, 1568], 0.07, 'sine', 0.09, 0.5); this.bell(2093, 0.45, 0.04, 1.6); },
    stuck() { notes(this, [392, 330], 0.18, 'sine', 0.08, 0.4); }
  };

  global.Sound = new SoundFX();
  global.SOUND_RECIPES = Object.keys(RECIPES);
})(typeof window !== 'undefined' ? window : globalThis);
