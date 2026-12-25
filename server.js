// Signaling only: no gameplay data ever passes through here.
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const { Server } = require('socket.io');
const PORT = process.env.PORT || 3000, MAX = 8;
const FILES = ['index.html','style.css','config.js','physics.js','network.js','input.js','audio.js','ui.js','game.js'];
const TYPES = { '.html':'text/html', '.css':'text/css', '.js':'text/javascript' };
const list = v => (v || '').split(',').map(s => s.trim()).filter(Boolean);

function iceServers() {
  const out = [{ urls: list(process.env.STUN_URLS || 'stun:stun.l.google.com:19302') }];
  const { TURN_URLS, TURN_USERNAME: username, TURN_CREDENTIAL: credential } = process.env;
  if (TURN_URLS && username && credential) out.push({ urls: list(TURN_URLS), username, credential });
  return out;
}

const server = http.createServer((req, res) => {
  const name = req.url.split('?')[0].slice(1) || 'index.html';
  if (!FILES.includes(name)) { res.writeHead(404); return res.end('Not found'); }
  fs.readFile(path.join(__dirname, name), (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(name)] });
    res.end(data);
  });
});

const origin = list(process.env.ALLOWED_ORIGIN);
const io = new Server(server, { maxHttpBufferSize: 32768, cors: origin.length ? { origin } : undefined });
const rooms = new Map(); // code -> { host, members: Map(socketId -> clientId), max }

function newCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let c;
  do c = Array.from({ length: 6 }, () => A[crypto.randomInt(A.length)]).join('');
  while (rooms.has(c));
  return c;
}

function leave(socket) {
  const code = socket.data.code, room = rooms.get(code);
  socket.data.code = null;
  if (!room) return;
  socket.leave(code);
  room.members.delete(socket.id);
  if (room.host === socket.id) {
    rooms.delete(code);
    io.to(code).emit('host-left');
    for (const id of room.members.keys()) {
      const s = io.sockets.sockets.get(id);
      if (s) { s.data.code = null; s.leave(code); }
    }
  } else io.to(room.host).emit('peer-left', { id: socket.id });
}

io.on('connection', socket => {
  let count = 0, since = Date.now();
  socket.use((_, next) => {
    if (Date.now() - since > 10000) { since = Date.now(); count = 0; }
    if (++count <= 300) next(); // excess messages are dropped
  });
  const valid = id => typeof id === 'string' && /^[\w-]{8,40}$/.test(id);
  const reply = (cb, v) => typeof cb === 'function' && cb(v);

  socket.on('create', (msg, cb) => {
    if (!valid(msg?.clientId)) return reply(cb, { error: 'Bad request' });
    if (rooms.size >= 500) return reply(cb, { error: 'Server is busy' });
    leave(socket);
    const code = newCode();
    const max = Math.min(MAX, Math.max(2, msg.max | 0 || MAX));
    rooms.set(code, { host: socket.id, members: new Map([[socket.id, msg.clientId]]), max });
    socket.join(code);
    socket.data.code = code;
    reply(cb, { code, id: socket.id, iceServers: iceServers() });
  });

  socket.on('join', (msg, cb) => {
    if (!valid(msg?.clientId)) return reply(cb, { error: 'Bad request' });
    const code = String(msg.code || '').toUpperCase(), room = rooms.get(code);
    if (!room) return reply(cb, { error: 'Room not found. Check the code.' });
    if ([...room.members.values()].includes(msg.clientId)) return reply(cb, { error: 'You are already in this room' });
    if (room.members.size >= room.max) return reply(cb, { error: 'Room is full' });
    leave(socket);
    room.members.set(socket.id, msg.clientId);
    socket.join(code);
    socket.data.code = code;
    reply(cb, { code, id: socket.id, hostId: room.host, iceServers: iceServers() });
    io.to(room.host).emit('peer-joined', { id: socket.id });
  });

  // Relay offer/answer/ICE, strictly between the host and one of its guests.
  socket.on('signal', msg => {
    const room = rooms.get(socket.data.code);
    if (!room || !msg || !room.members.has(msg.to) || !msg.data) return;
    if (socket.id !== room.host && msg.to !== room.host) return;
    io.to(msg.to).emit('signal', { from: socket.id, data: msg.data });
  });

  socket.on('leave', () => leave(socket));
  socket.on('disconnect', () => leave(socket));
});

server.listen(PORT, () => console.log('Circle League signaling on port ' + PORT));
