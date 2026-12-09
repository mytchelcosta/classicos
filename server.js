const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const PORT = process.env.PORT || 3100;
const PUBLIC_DIR = path.join(__dirname, 'public');

// Lightweight in-memory local Wi-Fi relay (SSE + HTTP POST)
// Allows Tablet/TV <-> Phones communication on local Wi-Fi even with zero internet,
// while public/ also works purely statically (Cloudflare Pages / Netlify Drop) via Cloud WS + PeerJS.
const rooms = new Map();

// Same limits and formats as the shared cloud relay (gametable STANDARD.md §4).
const MAX_ROOMS = 50;
const MAX_STREAMS_PER_ROOM = 24;
const MAX_BODY_BYTES = 64 * 1024;
const ROOM_RE = /^[A-Z0-9][A-Z0-9-]{3,23}$/;
const SEAT_RE = /^p\d{1,2}$/;

// Security headers: kept in sync with public/_headers (which Cloudflare Pages serves).
const SECURITY_HEADERS = (() => {
  const headers = {};
  try {
    const lines = fs.readFileSync(path.join(PUBLIC_DIR, '_headers'), 'utf8').split('\n');
    for (const line of lines) {
      const m = line.match(/^\s+([A-Za-z-]+):\s*(.+)$/);
      if (m) headers[m[1]] = m[2].trim();
    }
  } catch (_) {}
  return headers;
})();

function streamCount(room) {
  let n = room.hostStreams.size;
  for (const set of room.seatStreams.values()) n += set.size;
  return n;
}

// Only pages served by this server may use the relay API: blocks other websites
// open on a player's device from reading or injecting game messages.
function isSameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true; // same-origin GET/EventSource requests may omit it
  try {
    return new URL(origin).host === req.headers.host;
  } catch (_) {
    return false;
  }
}

function getRoom(roomId) {
  if (!rooms.has(roomId)) {
    if (rooms.size >= MAX_ROOMS) {
      // Drop the oldest empty room; refuse if every room is in use.
      for (const [id, r] of rooms) {
        if (streamCount(r) === 0) { rooms.delete(id); break; }
      }
      if (rooms.size >= MAX_ROOMS) return null;
    }
    rooms.set(roomId, {
      hostStreams: new Set(),
      seatStreams: new Map(),
      connectedSeats: new Set()
    });
  }
  return rooms.get(roomId);
}

function sendSSE(res, event, data) {
  try {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  } catch (_) {}
}

function getLocalIPs() {
  const nets = os.networkInterfaces();
  const ips = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name]) {
      if (net.family === 'IPv4' && !net.internal) {
        ips.push({ name, address: net.address });
      }
    }
  }
  ips.sort((a, b) => {
    const score = (ip) => (ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : 2);
    return score(a.address) - score(b.address);
  });
  return ips;
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2'
};

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

  for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, v);

  if (url.pathname.startsWith('/api/') && !isSameOrigin(req)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  if (url.pathname === '/api/info') {
    const ips = getLocalIPs();
    const primaryIp = ips.length > 0 ? ips[0].address : 'localhost';
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({
      localRelay: true,
      port: PORT,
      primaryIp,
      allIps: ips,
      lanOrigin: `http://${primaryIp}:${PORT}`
    }));
    return;
  }

  if (url.pathname === '/api/events') {
    const roomId = (url.searchParams.get('room') || '').toUpperCase();
    const role = url.searchParams.get('role');
    const seatId = url.searchParams.get('seat') || '';

    if (!ROOM_RE.test(roomId) || !['host', 'seat'].includes(role) || (role === 'seat' && !SEAT_RE.test(seatId))) {
      res.writeHead(400);
      res.end('Bad room, role or seat');
      return;
    }
    const room = getRoom(roomId);
    if (!room || streamCount(room) >= MAX_STREAMS_PER_ROOM) {
      res.writeHead(429);
      res.end('Too many connections');
      return;
    }

    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no'
    });
    res.write(': connected\n\n');

    const heartbeat = setInterval(() => {
      try { res.write(': ping\n\n'); } catch (_) {}
    }, 15000);

    if (role === 'host') {
      room.hostStreams.add(res);
      for (const sId of room.connectedSeats) {
        sendSSE(res, 'peer_status', { seatId: sId, connected: true });
      }
      req.on('close', () => {
        clearInterval(heartbeat);
        room.hostStreams.delete(res);
      });
    } else if (role === 'seat' && seatId) {
      if (!room.seatStreams.has(seatId)) {
        room.seatStreams.set(seatId, new Set());
      }
      room.seatStreams.get(seatId).add(res);
      room.connectedSeats.add(seatId);

      for (const hRes of room.hostStreams) {
        sendSSE(hRes, 'peer_status', { seatId, connected: true });
      }

      req.on('close', () => {
        clearInterval(heartbeat);
        const set = room.seatStreams.get(seatId);
        if (set) {
          set.delete(res);
          if (set.size === 0) {
            room.seatStreams.delete(seatId);
            room.connectedSeats.delete(seatId);
            for (const hRes of room.hostStreams) {
              sendSSE(hRes, 'peer_status', { seatId, connected: false });
            }
          }
        }
      });
    }
    return;
  }

  if (url.pathname === '/api/send' && req.method === 'POST') {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > MAX_BODY_BYTES) req.destroy();
    });
    req.on('end', () => {
      try {
        const msg = JSON.parse(body);
        const roomId = String(msg.room || '').toUpperCase();
        const room = ROOM_RE.test(roomId) ? rooms.get(roomId) : null;
        if (!room) throw new Error('Unknown room');

        if (msg.from === 'host') {
          if (msg.toSeat != null && !SEAT_RE.test(String(msg.toSeat))) throw new Error('Bad seat');
          if (msg.toSeat) {
            const set = room.seatStreams.get(msg.toSeat);
            if (set) {
              for (const sRes of set) sendSSE(sRes, 'message', msg.payload);
            }
          } else {
            for (const set of room.seatStreams.values()) {
              for (const sRes of set) sendSSE(sRes, 'message', msg.payload);
            }
          }
        } else if (msg.from === 'seat' && SEAT_RE.test(String(msg.seatId))) {
          for (const hRes of room.hostStreams) {
            sendSSE(hRes, 'message', { seatId: msg.seatId, payload: msg.payload });
          }
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end('{"ok":true}');
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
      }
    });
    return;
  }

  let reqPath = url.pathname === '/' ? '/index.html' : url.pathname;
  const safePath = path.normalize(reqPath).replace(/^(\.\.[\/\\])+/, '');
  const fullPath = path.join(PUBLIC_DIR, safePath);

  if (!fullPath.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.stat(fullPath, (err, stats) => {
    if (err || !stats.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('404 Not Found');
      return;
    }
    const ext = path.extname(fullPath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache'
    });
    fs.createReadStream(fullPath).pipe(res);
  });
});

if (require.main === module) {
  server.listen(PORT, '0.0.0.0', () => {
    const ips = getLocalIPs();
    const lanIp = ips.length > 0 ? ips[0].address : 'localhost';
    console.log('\n======================================================');
    console.log(' Clássicos — local Wi-Fi server ready');
    console.log('======================================================');
    console.log(` 📺 Tablet / TV Host: http://${lanIp}:${PORT}`);
    console.log(` 💻 Local PC:         http://localhost:${PORT}`);
    console.log(' 📱 Each player scans their own QR code on the main screen.');
    console.log('======================================================\n');
  });
}

module.exports = { server, getLocalIPs };
