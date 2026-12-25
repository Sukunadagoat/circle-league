// WebRTC star topology. Socket.IO carries signaling only.
(function () {
  const C = CONFIG;
  const clientId = Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('');
  function loadIO() {
    if (window.io) return Promise.resolve();
    return new Promise((ok, no) => {
      const s = document.createElement('script');
      s.src = C.SIGNALING_URL + '/socket.io/socket.io.js';
      s.onload = ok;
      s.onerror = () => { s.remove(); no(); };
      document.head.append(s);
    });
  }
  // h: onRoom(code), onOpen(key), onMessage(key, msg), onClose(key, why), onFail(why)
  function open(isHost, code, h) {
    let sock, ice, hostKey, dead = false, beat, rtt = 0;
    const peers = new Map();
    function close() {
      peers.forEach(p => send(p.key, 'ctrl', { t: 'bye' }));
      dead = true; clearInterval(beat);
      const old = [...peers.values()];
      peers.clear();
      setTimeout(() => old.forEach(p => p.pc.close()), 100);
      sock?.disconnect();
    }
    const fail = why => { if (!dead) { close(); h.onFail(why); } };
    function drop(p, why) {
      if (dead || peers.get(p.key) !== p) return;
      peers.delete(p.key); clearTimeout(p.timer); p.pc.close();
      isHost ? h.onClose(p.key, why) : fail(why);
    }
    function send(key, label, msg) {
      const ch = peers.get(key)?.ch[label];
      if (ch?.readyState === 'open' && ch.bufferedAmount < 65536) ch.send(JSON.stringify(msg));
    }
    function receive(p, raw) {
      const now = performance.now();
      if (dead || typeof raw !== 'string' || raw.length > C.MAX_MESSAGE_BYTES) return;
      if (now - p.since > 1000) { p.since = now; p.count = 0; }
      if (++p.count > 200) return;
      let m;
      try { m = JSON.parse(raw); } catch { return; }
      if (!m || typeof m !== 'object') return;
      p.seen = now;
      if (m.t === 'bye') return drop(p, isHost ? 'Left' : 'The host left. The match has ended.');
      if (m.t === 'ping') { p.rtt = Math.min(9999, m.rtt | 0); return send(p.key, 'ctrl', { t: 'pong', ts: m.ts }); }
      if (m.t === 'pong') { rtt = Math.round(now - m.ts) || 0; return; }
      h.onMessage(p.key, m);
    }
    function wire(p, ch) {
      p.ch[ch.label] = ch;
      ch.onopen = () => {
        if (p.open || p.ch.ctrl?.readyState !== 'open' || p.ch.state?.readyState !== 'open') return;
        p.open = true; p.seen = performance.now(); clearTimeout(p.timer); h.onOpen(p.key);
      };
      ch.onclose = () => drop(p, isHost ? 'Disconnected' : 'Lost connection to the host. The match has ended.');
      ch.onmessage = e => receive(p, e.data);
    }
    function makePeer(key) {
      const pc = new RTCPeerConnection({ iceServers: ice });
      const p = { key, pc, ch: {}, queue: [], chain: Promise.resolve(), since: 0, count: 0, rtt: 0, seen: 0 };
      const why = 'Could not connect. This network may need a TURN server.';
      p.timer = setTimeout(() => drop(p, why), C.CONNECT_TIMEOUT_MS);
      pc.onicecandidate = e => e.candidate && sock.emit('signal', { to: key, data: { candidate: e.candidate } });
      pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') drop(p, why); };
      pc.ondatachannel = e => wire(p, e.channel);
      peers.set(key, p);
      return p;
    }
    function onSignal({ from, data }) {
      const p = peers.get(from) || (!isHost && from === hostKey ? makePeer(from) : null);
      if (!p) return;
      p.chain = p.chain.then(async () => {
        if (data.sdp) {
          await p.pc.setRemoteDescription(data.sdp);
          for (const c of p.queue.splice(0)) await p.pc.addIceCandidate(c);
          if (data.sdp.type === 'offer') {
            await p.pc.setLocalDescription();
            sock.emit('signal', { to: from, data: { sdp: p.pc.localDescription } });
          }
        } else if (data.candidate) {
          if (p.pc.remoteDescription) await p.pc.addIceCandidate(data.candidate); else p.queue.push(data.candidate);
        }
      }).catch(() => drop(p, 'Connection setup failed'));
    }
    loadIO().then(() => {
      if (dead) return;
      sock = io(C.SIGNALING_URL || undefined, { reconnection: false, timeout: C.CONNECT_TIMEOUT_MS });
      sock.on('connect_error', () => fail('Cannot reach the signaling server.'));
      sock.on('signal', onSignal);
      sock.on('host-left', () => { if (![...peers.values()].some(p => p.open)) fail('The host left the room.'); });
      sock.on('peer-joined', async ({ id }) => {
        if (peers.has(id) || peers.size >= 7) return;
        const p = makePeer(id);
        wire(p, p.pc.createDataChannel('ctrl'));
        wire(p, p.pc.createDataChannel('state', { ordered: false, maxRetransmits: 0 }));
        await p.pc.setLocalDescription();
        sock.emit('signal', { to: id, data: { sdp: p.pc.localDescription } });
      });
      sock.on('connect', () => sock.emit(isHost ? 'create' : 'join', { clientId, code }, res => {
        if (res.error) return fail(res.error);
        ice = res.iceServers; hostKey = res.hostId;
        h.onRoom(res.code);
        if (!isHost) setTimeout(() => { if (!peers.get(hostKey)?.open) fail('Connection timed out. The network may need a TURN server.'); }, C.CONNECT_TIMEOUT_MS);
      }));
    }, () => fail('Signaling server not found. Open the game from the server address.'));
    beat = setInterval(() => peers.forEach(p => {
      if (!p.open) return;
      if (performance.now() - p.seen > 10000) return drop(p, isHost ? 'Timed out' : 'The host stopped responding. The match has ended.');
      if (!isHost) send(p.key, 'ctrl', { t: 'ping', ts: performance.now(), rtt });
    }), 2000);
    return { send, close, broadcast: (label, m) => peers.forEach((p, k) => send(k, label, m)),
      ping: key => peers.get(key)?.rtt || 0, get rtt() { return rtt; } };
  }
  window.Net = { open };
})();
