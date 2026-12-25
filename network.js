// WebRTC star topology. PeerJS's public broker handles signaling only; no own server needed.
(function () {
  const PREFIX = 'circleleague-v1-', LIB = 'https://cdnjs.cloudflare.com/ajax/libs/peerjs/1.5.4/peerjs.min.js';
  const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), b => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32]).join('');
  const load = () => window.Peer ? Promise.resolve() : new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = LIB; s.onload = ok; s.onerror = () => { s.remove(); no(); };
    document.head.append(s);
  });
  function open(isHost, code, h) {
    let peer, dead = false, beat, rtt = 0, joinTimer;
    const links = new Map(); // peer id -> { ch: {}, open, seen }
    function close() {
      links.forEach((p, k) => send(k, 'ctrl', { t: 'bye' }));
      dead = true; clearInterval(beat); clearTimeout(joinTimer); links.clear();
      setTimeout(() => peer?.destroy(), 150);
    }
    const fail = why => { if (!dead) { close(); h.onFail(why); } };
    function drop(k, why) {
      const p = links.get(k);
      if (dead || !p) return;
      links.delete(k); clearTimeout(p.timer); Object.values(p.ch).forEach(c => c.close());
      isHost ? h.onClose(k, why) : fail(why);
    }
    function send(k, label, msg) {
      const c = links.get(k)?.ch[label];
      if (c?.open && !(c.dataChannel?.bufferedAmount > 65536)) c.send(JSON.stringify(msg));
    }
    function receive(k, raw) {
      const p = links.get(k), now = performance.now();
      if (dead || !p || typeof raw !== 'string' || raw.length > CONFIG.MAX_MESSAGE_BYTES) return;
      if (now - p.since > 1000) { p.since = now; p.count = 0; }
      if (++p.count > 200) return;
      let m;
      try { m = JSON.parse(raw); } catch { return; }
      if (!m || typeof m !== 'object') return;
      p.seen = now;
      if (m.t === 'bye') return drop(k, 'The host left. The match has ended.');
      if (m.t === 'ping') { p.rtt = Math.min(9999, m.rtt | 0); return send(k, 'ctrl', { t: 'pong', ts: m.ts }); }
      if (m.t === 'pong') { rtt = Math.round(now - m.ts) || 0; return; }
      h.onMessage(k, m);
    }
    function wire(c) {
      const k = c.peer;
      let p = links.get(k);
      if (!p) {
        if (links.size >= 7) return c.close();
        p = { ch: {}, since: 0, count: 0, seen: 0, rtt: 0 };
        p.timer = setTimeout(() => drop(k, 'Could not connect. Try another network.'), CONFIG.CONNECT_TIMEOUT_MS);
        links.set(k, p);
      }
      if (!['ctrl', 'state'].includes(c.label) || p.ch[c.label]) return c.close();
      p.ch[c.label] = c;
      const ready = () => {
        if (p.open || !p.ch.ctrl?.open || !p.ch.state?.open) return;
        p.open = true; p.seen = performance.now(); clearTimeout(p.timer); clearTimeout(joinTimer); h.onOpen(k);
      };
      c.on('open', ready);
      c.on('data', d => receive(k, d));
      const lost = () => drop(k, 'Lost connection to the host. The match has ended.');
      c.on('close', lost); c.on('error', lost);
    }
    function start() {
      if (dead) return;
      const room = isHost ? newCode() : code;
      peer = isHost ? new Peer(PREFIX + room) : new Peer();
      let registered = false;
      peer.on('open', () => {
        if (registered) return;
        registered = true; h.onRoom(room);
        if (isHost) return;
        joinTimer = setTimeout(() => fail('Connection timed out. Try another network.'), CONFIG.CONNECT_TIMEOUT_MS);
        wire(peer.connect(PREFIX + room, { label: 'ctrl', reliable: true, serialization: 'raw' }));
        wire(peer.connect(PREFIX + room, { label: 'state', reliable: false, serialization: 'raw' }));
      });
      if (isHost) peer.on('connection', wire);
      peer.on('disconnected', () => { if (!dead && registered) setTimeout(() => { if (!dead && !peer.destroyed && peer.disconnected) peer.reconnect(); }, 1500); });
      peer.on('error', e => {
        if (e.type === 'unavailable-id' && !registered) { peer.destroy(); return start(); }
        if (e.type === 'peer-unavailable') return fail('Room not found. Check the code.');
        if (![...links.values()].some(p => p.open) && !(isHost && registered)) fail('Cannot reach the matchmaking service. Try again.');
      });
    }
    load().then(start, () => fail('Could not load the networking library. Check your internet.'));
    beat = setInterval(() => links.forEach((p, k) => {
      if (!p.open) return;
      if (performance.now() - p.seen > 10000) return drop(k, 'The host stopped responding. The match has ended.');
      if (!isHost) send(k, 'ctrl', { t: 'ping', ts: performance.now(), rtt });
    }), 2000);
    return { send, close, broadcast: (label, m) => links.forEach((p, k) => send(k, label, m)),
      ping: k => links.get(k)?.rtt || 0, get rtt() { return rtt; } };
  }
  window.Net = { open };
})();
