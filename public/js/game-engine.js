// Game engine: ALL rules and state live here (STANDARD.md §2). No DOM, so it runs in Node tests.
//
// The classicos ships a minimal loop that proves the plumbing end to end:
//   lobby -> seats take turns -> each seat holds a private secret only its phone sees.
// Replace the parts marked GAME: with the real mechanics. Keep the guard rails:
//   - every phone action goes through handleSeatAction(), whitelisted by type and gated by actor/phase;
//   - buildSeatPayload() sends a seat ONLY its own private data;
//   - the fuzz test (tests/fuzz-actions.js) must keep passing.
(function (global) {
  const MAX_SEATS = 8;
  const NAME_MAX = 18;
  // GAME: example private data, one per seat. Replace with hands, roles, objectives...
  const SECRETS = ['Lantern', 'Compass', 'Raven', 'Anchor', 'Ember', 'Harbour', 'Cipher', 'Orchid', 'Falcon', 'Atlas'];

  class GameEngine {
    constructor({ onChange, random } = {}) {
      this.onChange = onChange || (() => {});
      this.random = random || Math.random;
      this.seq = 0;
      this.state = {
        phase: 'lobby', // 'lobby' | 'playing'
        seats: [this.makeSeat(1, false), this.makeSeat(2, false)],
        settings: { lang: 'pt' },
        turnIndex: 0,
        round: 1,
        secrets: {}, // seatId -> private value (never broadcast)
        log: []
      };
    }

    makeSeat(n, isBot) {
      return { id: `p${n}`, name: `${isBot ? 'Bot' : 'Jogador'} ${n}`, isBot, connected: false };
    }

    changed() {
      this.seq += 1;
      this.onChange(this.state);
    }

    getSeat(id) {
      return this.state.seats.find((s) => s.id === id) || null;
    }

    activeSeat() {
      return this.state.phase === 'playing' ? this.state.seats[this.state.turnIndex] || null : null;
    }

    isActorsTurn(seatId) {
      const a = this.activeSeat();
      return Boolean(a && a.id === seatId);
    }

    // ---------- Lobby (main screen only; phones can't call these) ----------
    addSeat(isBot) {
      if (this.state.phase !== 'lobby' || this.state.seats.length >= MAX_SEATS) return false;
      let n = 1;
      while (this.getSeat(`p${n}`)) n += 1;
      this.state.seats.push(this.makeSeat(n, Boolean(isBot)));
      this.changed();
      return true;
    }

    removeSeat(seatId) {
      if (this.state.phase !== 'lobby' || this.state.seats.length <= 2) return false;
      const before = this.state.seats.length;
      this.state.seats = this.state.seats.filter((s) => s.id !== seatId);
      if (this.state.seats.length !== before) this.changed();
      return this.state.seats.length !== before;
    }

    setSeatType(seatId, isBot) {
      const s = this.getSeat(seatId);
      if (!s || this.state.phase !== 'lobby') return false;
      s.isBot = Boolean(isBot);
      this.changed();
      return true;
    }

    renameSeat(seatId, name) {
      const s = this.getSeat(seatId);
      if (!s || this.state.phase !== 'lobby' || typeof name !== 'string') return false;
      const clean = name.replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
      if (!clean) return false;
      s.name = clean;
      this.changed();
      return true;
    }

    setSeatConnected(seatId, connected) {
      const s = this.getSeat(seatId);
      if (!s || s.connected === Boolean(connected)) return;
      s.connected = Boolean(connected);
      this.changed();
    }

    updateSettings(patch) {
      if (patch && (patch.lang === 'pt' || patch.lang === 'en')) this.state.settings.lang = patch.lang;
      this.changed();
    }

    // ---------- Game loop ----------
    startGame() {
      if (this.state.phase !== 'lobby' || this.state.seats.length < 2) return false;
      // GAME: deal / set up here.
      const pool = SECRETS.slice();
      this.state.secrets = {};
      for (const s of this.state.seats) {
        const i = Math.floor(this.random() * pool.length);
        this.state.secrets[s.id] = pool.splice(i, 1)[0];
      }
      this.state.turnIndex = Math.floor(this.random() * this.state.seats.length);
      this.state.round = 1;
      this.state.phase = 'playing';
      this.state.log = [];
      this.changed();
      return true;
    }

    endTurn(seatId) {
      if (!this.isActorsTurn(seatId)) return false;
      // GAME: resolve the turn here.
      this.state.log.unshift({ round: this.state.round, seatId });
      this.state.log = this.state.log.slice(0, 20);
      this.state.turnIndex = (this.state.turnIndex + 1) % this.state.seats.length;
      if (this.state.turnIndex === 0) this.state.round += 1;
      this.changed();
      return true;
    }

    backToLobby() {
      this.state.phase = 'lobby';
      this.state.secrets = {};
      this.changed();
    }

    // Bots: called by the main screen on a timer. GAME: replace with real decisions.
    stepBot() {
      const a = this.activeSeat();
      if (a && a.isBot) return this.endTurn(a.id);
      return false;
    }

    // ---------- Phone -> engine (the ONLY entry point for phones) ----------
    handleSeatAction(seatId, msg) {
      if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return false;
      const seat = this.getSeat(seatId);
      if (!seat || seat.isBot) return false;
      switch (msg.type) {
        case 'HELLO':
          this.setSeatConnected(seatId, true);
          return true;
        case 'SET_NAME':
          return this.state.phase === 'lobby' ? this.renameSeat(seatId, msg.name) : false;
        case 'END_TURN':
          return this.endTurn(seatId);
        // GAME: add new action types here, each gated by isActorsTurn()/phase and validated.
        default:
          return false;
      }
    }

    // ---------- Engine -> one phone: its own private data only ----------
    buildSeatPayload(seatId) {
      const seat = this.getSeat(seatId);
      const active = this.activeSeat();
      return {
        seq: this.seq,
        phase: this.state.phase,
        lang: this.state.settings.lang,
        round: this.state.round,
        me: seat ? { id: seat.id, name: seat.name } : null,
        isMyTurn: Boolean(active && seat && active.id === seat.id),
        activeName: active ? active.name : '',
        secret: (seat && this.state.secrets[seat.id]) || null, // ONLY this seat's secret
        players: this.state.seats.map((s) => ({ id: s.id, name: s.name, isBot: s.isBot, connected: s.connected }))
      };
    }
  }

  global.GameEngine = GameEngine;
  global.GAME_LIMITS = { MAX_SEATS, NAME_MAX };
})(typeof window !== 'undefined' ? window : globalThis);
