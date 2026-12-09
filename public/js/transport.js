// Triple-Resilient Transport Layer for Clássicos:
// 1. Shared Cloudflare Edge WebSocket Relay (wss://mimelol-relay.mytchelcosta.workers.dev):
//    hardened relay shared with MIMELOL (origin allowlist, room/seat validation, rate limits)
// 2. Local Home Wi-Fi Server (node server.js)
// 3. PeerJS WebRTC Fallback
(function (global) {
  const CLOUD_RELAYS = [
    'wss://mimelol-relay.mytchelcosta.workers.dev'
  ];
  let cloudRelayIdx = 0;
  function currentCloudRelay() {
    return CLOUD_RELAYS[cloudRelayIdx % CLOUD_RELAYS.length];
  }

  // Unambiguous alphabet (no 0/O, 1/I); cryptographically random so room codes can't be guessed
  function randomCode(len = 8) {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const bytes = new Uint32Array(len);
    if (global.crypto && global.crypto.getRandomValues) global.crypto.getRandomValues(bytes);
    else for (let i = 0; i < len; i++) bytes[i] = Math.floor(Math.random() * 2 ** 32);
    let s = '';
    for (let i = 0; i < len; i++) s += chars[bytes[i] % chars.length];
    return s;
  }

  class HostTransport {
    constructor({ onSeatMessage, onSeatStatus, onReady }) {
      this.onSeatMessage = onSeatMessage;
      this.onSeatStatus = onSeatStatus;
      this.onReady = onReady;

      // Codes only travel inside QR links, so they can be long (8 chars)
      const saved = sessionStorage.getItem('classicos_room_id');
      this.roomId = saved && saved.length >= 8 ? saved : randomCode(8);
      sessionStorage.setItem('classicos_room_id', this.roomId);

      this.peerSuffix = sessionStorage.getItem('classicos_peer_suffix') || randomCode(6).toLowerCase();
      sessionStorage.setItem('classicos_peer_suffix', this.peerSuffix);

      this.relayRoomId = `CLS-${this.roomId}`;
      this.hostPeerId = `classicos-${this.roomId.toLowerCase()}-${this.peerSuffix}`;

      // Per-seat keys (STANDARD.md §4): kept for this tab so QR codes survive a reload.
      let keys = {};
      try { keys = JSON.parse(sessionStorage.getItem('classicos_seat_keys') || '{}') || {}; } catch (_) {}
      this.seatKeys = keys;
      this.seatChannels = new Map();
      // Seats that have proven their key with a valid sealed message (STANDARD.md §4).
      this.verifiedSeats = new Set();
      this.baseOrigin = window.location.origin;
      this.basePath = window.location.pathname.replace(/\/[^\/]*$/, '');

      this.localRelayAvailable = false;
      this.cloudConnected = false;
      this.peerReady = false;

      this.cloudWs = null;
      this.cloudPing = null;
      this.wsSeats = new Set();

      this.peer = null;
      this.peerConns = new Map();
      this.sseSeats = new Set();
      this.sseSource = null;

      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            if (!this.cloudWs || this.cloudWs.readyState > 1) this.startCloudWS();
          }
        });
      }
    }

    async start() {
      if (window.location.protocol === 'http:') {
        try {
          const res = await fetch('/api/info', { cache: 'no-store' });
          if (res.ok) {
            const info = await res.json();
            if (info && info.localRelay) {
              this.localRelayAvailable = true;
              if (
                (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') &&
                info.lanOrigin
              ) {
                this.baseOrigin = info.lanOrigin;
              }
              this.startLocalSSE();
            }
          }
        } catch (_) {}
      }

      this.startCloudWS();
      this.startPeerJS();
      this.notifyReady();
    }

    notifyReady() {
      if (this.onReady) {
        this.onReady({
          roomId: this.roomId,
          hostPeerId: this.hostPeerId,
          localRelay: this.localRelayAvailable || this.cloudConnected,
          peerReady: this.peerReady || this.cloudConnected,
          baseOrigin: this.baseOrigin
        });
      }
    }

    getSeatUrl(seatId) {
      const params = new URLSearchParams({
        room: this.roomId,
        seat: seatId,
        peer: this.hostPeerId
      });
      const ch = this.channelFor(seatId);
      // The key rides in the #fragment, which browsers never send to any server.
      const frag = ch ? `#k=${this.seatKeys[seatId]}` : '';
      return `${this.baseOrigin}${this.basePath}/phone.html?${params.toString()}${frag}`;
    }

    channelFor(seatId) {
      if (typeof seatId !== 'string' || !/^p\d{1,2}$/.test(seatId)) return null;
      let ch = this.seatChannels.get(seatId);
      if (ch) return ch;
      if (!global.SeatCrypto.isValidKey(this.seatKeys[seatId])) {
        this.seatKeys[seatId] = global.SeatCrypto.newKey();
        try { sessionStorage.setItem('classicos_seat_keys', JSON.stringify(this.seatKeys)); } catch (_) {}
      }
      ch = global.SeatCrypto.createChannel({ key: this.seatKeys[seatId], room: this.relayRoomId, seat: seatId, role: 'host' });
      this.seatChannels.set(seatId, ch);
      return ch;
    }

    // Every seat message goes through here: anything not sealed with that seat's key is dropped.
    deliverFromSeat(seatId, envelope) {
      const ch = this.channelFor(seatId);
      if (!ch || !this.onSeatMessage) return;
      const payload = ch.open(envelope);
      if (!payload) return;
      if (!this.verifiedSeats.has(seatId)) {
        this.verifiedSeats.add(seatId);
        this.emitSeatPresence(seatId);
      }
      this.onSeatMessage(seatId, payload);
    }

    startCloudWS() {
      if (!global.WebSocket) return;
      try {
        if (this.cloudWs) {
          try { this.cloudWs.onclose = null; this.cloudWs.close(); } catch (_) {}
        }
        const wsUrl = `${currentCloudRelay()}/?room=${encodeURIComponent(this.relayRoomId)}&role=host`;
        const ws = new WebSocket(wsUrl);
        this.cloudWs = ws;

        ws.onopen = () => {
          this.cloudConnected = true;
          this.notifyReady();
          clearInterval(this.cloudPing);
          this.cloudPing = setInterval(() => {
            if (ws.readyState === WebSocket.OPEN) {
              try { ws.send('ping'); } catch (_) {}
            }
          }, 20000);
        };

        ws.onmessage = (ev) => {
          if (ev.data === 'pong') return;
          try {
            const msg = JSON.parse(ev.data);
            if (msg.event === 'peer_status' && msg.seatId) {
              if (msg.connected) this.wsSeats.add(msg.seatId);
              else { this.wsSeats.delete(msg.seatId); this.forgetIfUnlinked(msg.seatId); }
              this.emitSeatPresence(msg.seatId);
            } else if (msg.event === 'message' && msg.seatId) {
              this.deliverFromSeat(msg.seatId, msg.payload);
            }
          } catch (_) {}
        };

        ws.onclose = () => {
          const wasConnected = this.cloudConnected;
          this.cloudConnected = false;
          clearInterval(this.cloudPing);
          this.notifyReady();
          if (!wasConnected) cloudRelayIdx = (cloudRelayIdx + 1) % CLOUD_RELAYS.length;
          setTimeout(() => this.startCloudWS(), 1500);
        };

        ws.onerror = () => {};
      } catch (_) {}
    }

    startLocalSSE() {
      if (this.sseSource) this.sseSource.close();
      const es = new EventSource(`/api/events?room=${encodeURIComponent(this.relayRoomId)}&role=host`);
      this.sseSource = es;

      es.addEventListener('peer_status', (e) => {
        try {
          const { seatId, connected } = JSON.parse(e.data);
          if (connected) this.sseSeats.add(seatId);
          else { this.sseSeats.delete(seatId); this.forgetIfUnlinked(seatId); }
          this.emitSeatPresence(seatId);
        } catch (_) {}
      });

      es.addEventListener('message', (e) => {
        try {
          const { seatId, payload } = JSON.parse(e.data);
          this.deliverFromSeat(seatId, payload);
        } catch (_) {}
      });
    }

    startPeerJS() {
      if (!global.Peer) return;
      try {
        const peer = new global.Peer(this.hostPeerId, {
          debug: 0,
          pingInterval: 5000,
          config: {
            iceServers: [
              { urls: 'stun:stun.cloudflare.com:3478' },
              { urls: 'stun:stun.l.google.com:19302' },
              { urls: 'stun:stun1.l.google.com:19302' }
            ]
          }
        });
        this.peer = peer;

        peer.on('open', () => {
          this.peerReady = true;
          this.notifyReady();
        });

        peer.on('disconnected', () => {
          this.peerReady = false;
          setTimeout(() => {
            if (this.peer && !this.peer.destroyed && this.peer.disconnected) {
              try { this.peer.reconnect(); } catch (_) {}
            }
          }, 1000);
        });

        peer.on('connection', (conn) => {
          let boundSeat = (conn.metadata && conn.metadata.seatId) || null;
          const registerSeat = (seatId) => {
            if (!seatId) return;
            boundSeat = seatId;
            if (!this.peerConns.has(seatId)) this.peerConns.set(seatId, new Set());
            this.peerConns.get(seatId).add(conn);
            this.emitSeatPresence(seatId);
          };
          conn.on('open', () => {
            if (boundSeat) registerSeat(boundSeat);
          });
          conn.on('data', (msg) => {
            if (msg && msg.seatId && !boundSeat) registerSeat(msg.seatId);
            const sId = (msg && msg.seatId) || boundSeat;
            const payload = msg && msg.payload ? msg.payload : msg;
            if (sId) this.deliverFromSeat(sId, payload);
          });
          const cleanup = () => {
            if (boundSeat && this.peerConns.has(boundSeat)) {
              const set = this.peerConns.get(boundSeat);
              set.delete(conn);
              if (set.size === 0) { this.peerConns.delete(boundSeat); this.forgetIfUnlinked(boundSeat); }
              this.emitSeatPresence(boundSeat);
            }
          };
          conn.on('close', cleanup);
          conn.on('error', cleanup);
        });

        peer.on('error', (err) => {
          if (err && err.type === 'unavailable-id') {
            this.peerSuffix = randomCode(6).toLowerCase();
            sessionStorage.setItem('classicos_peer_suffix', this.peerSuffix);
            this.hostPeerId = `classicos-${this.roomId.toLowerCase()}-${this.peerSuffix}`;
            setTimeout(() => this.startPeerJS(), 500);
          }
        });
      } catch (_) {}
    }

    // Called on real unlink events only: once no path is left, the seat must prove its key again.
    forgetIfUnlinked(seatId) {
      const set = this.peerConns.get(seatId);
      const linked = this.wsSeats.has(seatId) || this.sseSeats.has(seatId) || Boolean(set && set.size > 0);
      if (!linked) this.verifiedSeats.delete(seatId);
    }

    isSeatConnected(seatId) {
      const viaCloud = this.wsSeats.has(seatId);
      const viaSSE = this.sseSeats.has(seatId);
      const set = this.peerConns.get(seatId);
      const viaPeer = Boolean(set && set.size > 0);
      const linked = viaCloud || viaSSE || viaPeer;
      // A socket alone proves nothing (anyone can open one as seat=pN); require the seat key too.
      return linked && this.verifiedSeats.has(seatId);
    }

    emitSeatPresence(seatId) {
      if (this.onSeatStatus) {
        this.onSeatStatus(seatId, this.isSeatConnected(seatId));
      }
    }

    sendToSeat(seatId, rawPayload) {
      const ch = this.channelFor(seatId);
      if (!ch) return;
      const payload = ch.seal(rawPayload);
      let delivered = false;

      if (this.cloudWs && this.cloudWs.readyState === WebSocket.OPEN && this.wsSeats.has(seatId)) {
        try {
          this.cloudWs.send(JSON.stringify({ toSeat: seatId, payload }));
          delivered = true;
        } catch (_) {}
      }

      if (!delivered) {
        const set = this.peerConns.get(seatId);
        if (set && set.size > 0) {
          for (const conn of set) {
            if (conn.open) {
              try {
                conn.send(payload);
                delivered = true;
              } catch (_) {}
            }
          }
        }
      }

      if (this.localRelayAvailable && !delivered) {
        fetch('/api/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            room: this.relayRoomId,
            from: 'host',
            toSeat: seatId,
            payload
          })
        }).catch(() => {});
      }
    }
  }

  class SeatTransport {
    constructor({ roomId, seatId, hostPeerId, seatKey, onHostMessage, onStatusChange }) {
      this.roomId = (roomId || '').toUpperCase();
      this.relayRoomId = `CLS-${this.roomId}`;
      this.seatId = seatId;
      // Without its seat key a phone can neither read nor send (STANDARD.md §4).
      this.channel = global.SeatCrypto.isValidKey(seatKey) && /^p\d{1,2}$/.test(seatId || '')
        ? global.SeatCrypto.createChannel({ key: seatKey, room: this.relayRoomId, seat: seatId, role: 'seat' })
        : null;
      this.hostPeerId = hostPeerId;
      this.onHostMessage = onHostMessage;
      this.onStatusChange = onStatusChange;

      this.cloudConnected = false;
      this.localConnected = false;
      this.peerConnected = false;

      this.cloudWs = null;
      this.cloudPing = null;
      this.peer = null;
      this.conn = null;
      this.sseSource = null;
      this.reconnectTimer = null;
      this.lastStateSeq = -1;

      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            if (!this.cloudWs || this.cloudWs.readyState > 1) {
              this.startCloudWS();
            } else {
              this.send({ type: 'HELLO' });
            }
          }
        });
      }
    }

    async start() {
      this.emitStatus();
      this.startCloudWS();

      if (window.location.protocol === 'http:') {
        try {
          const res = await fetch('/api/info', { cache: 'no-store' });
          if (res.ok) {
            const info = await res.json();
            if (info && info.localRelay) {
              this.startLocalSSE();
            }
          }
        } catch (_) {}
      }

      if (this.hostPeerId && global.Peer) {
        this.startPeerJS();
      }
    }

    isConnected() {
      return this.cloudConnected || this.localConnected || this.peerConnected;
    }

    emitStatus() {
      if (this.onStatusChange) {
        this.onStatusChange(this.isConnected());
      }
    }

    handleIncoming(envelope) {
      const payload = this.channel ? this.channel.open(envelope) : null;
      if (!payload) return;
      if (typeof payload.seq === 'number') {
        if (payload.seq < this.lastStateSeq) return;
        this.lastStateSeq = payload.seq;
      }
      if (this.onHostMessage) this.onHostMessage(payload);
    }

    startCloudWS() {
      if (!global.WebSocket || !this.roomId) return;
      try {
        if (this.cloudWs) {
          try { this.cloudWs.onclose = null; this.cloudWs.close(); } catch (_) {}
        }
        const wsUrl = `${currentCloudRelay()}/?room=${encodeURIComponent(this.relayRoomId)}&role=seat&seat=${encodeURIComponent(this.seatId)}`;
        const ws = new WebSocket(wsUrl);
        this.cloudWs = ws;

        ws.onopen = () => {
          this.cloudConnected = true;
          this.emitStatus();
          this.send({ type: 'HELLO' });
          clearInterval(this.cloudPing);
          this.cloudPing = setInterval(() => {
            if (ws.readyState === WebSocket.OPEN) {
              try { ws.send('ping'); } catch (_) {}
            }
          }, 20000);
        };

        ws.onmessage = (ev) => {
          if (ev.data === 'pong') return;
          try {
            const msg = JSON.parse(ev.data);
            if (msg.event === 'message' && msg.payload) {
              this.handleIncoming(msg.payload);
            }
          } catch (_) {}
        };

        ws.onclose = () => {
          const wasConnected = this.cloudConnected;
          this.cloudConnected = false;
          clearInterval(this.cloudPing);
          this.emitStatus();
          if (!wasConnected) cloudRelayIdx = (cloudRelayIdx + 1) % CLOUD_RELAYS.length;
          setTimeout(() => this.startCloudWS(), 1200);
        };

        ws.onerror = () => {};
      } catch (_) {}
    }

    startLocalSSE() {
      if (this.sseSource) this.sseSource.close();
      const url = `/api/events?room=${encodeURIComponent(this.relayRoomId)}&role=seat&seat=${encodeURIComponent(this.seatId)}`;
      const es = new EventSource(url);
      this.sseSource = es;

      es.onopen = () => {
        this.localConnected = true;
        this.emitStatus();
        this.send({ type: 'HELLO' });
      };

      es.addEventListener('message', (e) => {
        try {
          this.handleIncoming(JSON.parse(e.data));
        } catch (_) {}
      });

      es.onerror = () => {
        this.localConnected = false;
        this.emitStatus();
      };
    }

    startPeerJS() {
      try {
        clearTimeout(this.openWatchdog);
        if (this.peer) this.peer.destroy();
        const peer = new global.Peer({
          debug: 0,
          pingInterval: 5000,
          config: {
            iceServers: [
              { urls: 'stun:stun.cloudflare.com:3478' },
              { urls: 'stun:stun.l.google.com:19302' },
              { urls: 'stun:stun1.l.google.com:19302' }
            ]
          }
        });
        this.peer = peer;

        peer.on('open', () => this.connectToHostPeer());
        peer.on('disconnected', () => {
          if (this.peer && !this.peer.destroyed) {
            try { this.peer.reconnect(); } catch (_) {}
          }
        });
        peer.on('error', () => {
          this.peerConnected = false;
          this.emitStatus();
          this.schedulePeerReconnect();
        });
      } catch (_) {}
    }

    connectToHostPeer() {
      if (!this.peer || this.peer.destroyed) return;
      clearTimeout(this.openWatchdog);
      const conn = this.peer.connect(this.hostPeerId, {
        reliable: true,
        serialization: 'json',
        metadata: { seatId: this.seatId }
      });
      this.conn = conn;

      this.openWatchdog = setTimeout(() => {
        if (!this.peerConnected && !this.cloudConnected && !this.localConnected) {
          try { conn.close(); } catch (_) {}
          this.startPeerJS();
        }
      }, 6000);

      conn.on('open', () => {
        clearTimeout(this.openWatchdog);
        this.peerConnected = true;
        this.emitStatus();
        this.send({ type: 'HELLO' });
      });

      conn.on('data', (data) => this.handleIncoming(data));

      const onLost = () => {
        this.peerConnected = false;
        this.emitStatus();
        this.schedulePeerReconnect();
      };

      conn.on('close', onLost);
      conn.on('error', onLost);
    }

    schedulePeerReconnect() {
      if (this.cloudConnected || this.localConnected) return;
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = setTimeout(() => {
        if (!this.peer || this.peer.destroyed) this.startPeerJS();
        else this.connectToHostPeer();
      }, 3000);
    }

    send(rawPayload) {
      if (!this.channel) return;
      const payload = this.channel.seal(rawPayload);
      let sent = false;

      if (this.cloudWs && this.cloudWs.readyState === WebSocket.OPEN) {
        try {
          this.cloudWs.send(JSON.stringify({ payload }));
          sent = true;
        } catch (_) {}
      }

      if (!sent && this.conn && this.conn.open) {
        try {
          this.conn.send({ seatId: this.seatId, payload });
          sent = true;
        } catch (_) {}
      }

      if (!sent && this.localConnected) {
        fetch('/api/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            room: this.relayRoomId,
            from: 'seat',
            seatId: this.seatId,
            payload
          })
        }).catch(() => {});
      }
    }
  }

  global.HostTransport = HostTransport;
  global.SeatTransport = SeatTransport;
})(window);
