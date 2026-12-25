(function () {
  const $ = UI.$, cv = $('pitch'), g = cv.getContext('2d'), F = CONFIG.FIELD, DT = CONFIG.DT;
  let world, mode = 'menu', paused = false, last = 0, acc = 0, W, H;
  function resize() {
    const d = Math.min(devicePixelRatio || 1, UI.settings.quality === 'low' ? 1 : 2);
    W = innerWidth; H = innerHeight; cv.width = W * d; cv.height = H * d; g.setTransform(d, 0, 0, d, 0, 0);
  }
  addEventListener('resize', resize); resize();
  function demo() { world = Physics.createWorld(); world.phase = 'play'; world.wait = 0; world.ball.vx = 420; world.ball.vy = 260; }
  let net = null, roster = [], myId = 0, nextId = 1, started = false, snaps = [], offset = Infinity, lastSent = 0, lastKey = '', seq = 0, snapAt = 0;
  const clean = n => String(n || '').trim().slice(0, 14) || 'Player';
  function enter() { paused = false; acc = 0; Input.clear(); document.activeElement.blur(); UI.screen('game'); }
  function start() { mode = 'practice'; myId = 0; roster = [{ id: 0, name: clean($('name').value) }]; world = Physics.createWorld(); Physics.addPlayer(world, 0, 0); enter(); }
  function menu(message) {
    net?.close(); net = null; UI.host = false; mode = 'menu'; paused = false; demo(); UI.screen('menu');
    $('msg').textContent = typeof message === 'string' ? message : '';
  }
  const cfg = { min: 5, max: 8, pick: 1, late: 1 }, banned = new Set();
  let count = 0, warned = false, canPick = true;
  function setTeam(p, team) { if (p && !started && roster.filter(q => q.team === team).length < 4) { p.team = team; share(); } }
  function refuse(key, why) { net.send(key, 'ctrl', { t: 'no', why }); }
  function remove(p) { roster = roster.filter(q => q !== p); if (started) Physics.removePlayer(world, p.id); share(); }
  function emit(ev) { ev.forEach(e => Sound.play(e)); if (mode === 'host' && ev.length) net.broadcast('ctrl', { t: 'ev', e: ev }); }
  function lobby() {
    if (count && roster.length !== count) Sound.play(roster.length > count ? 'join' : 'leave');
    count = roster.length;
    const me = roster.find(m => m.id === myId);
    $('ready').hidden = mode === 'host'; $('ready').textContent = me?.ready ? 'Not ready' : 'Ready';
    $('team').disabled = mode !== 'host' && !canPick; $('hostopts').hidden = mode !== 'host';
    $('players').replaceChildren(...roster.map(m => {
      const li = document.createElement('li'), text = document.createElement('span');
      text.textContent = `${m.team ? '🔵' : '🔴'} ${clean(m.name)} ${m.id === 0 ? '(host)' : (m.ready ? '✓ ' : '… ') + (m.ping | 0) + ' ms'}`;
      li.append(text);
      if (mode === 'host' && m.id) for (const [label, act] of [['Team', () => setTeam(m, 1 - m.team)], ['Kick', () => { banned.add(m.key); refuse(m.key, 'The host removed you from the room.'); remove(m); }]]) {
        const btn = document.createElement('button'); btn.textContent = label; btn.onclick = act; li.append(btn);
      }
      return li;
    }));
  }
  function share() {
    if (mode !== 'host') return;
    roster.forEach(m => { if (m.key) m.ping = net.ping(m.key); });
    const list = roster.map(({ id, name, team, ping, ready }) => ({ id, name, team, ping, ready }));
    roster.forEach(m => { if (m.key) net.send(m.key, 'ctrl', { t: 'roster', you: m.id, started, pick: cfg.pick, list }); });
    lobby();
  }
  setInterval(share, 2000);
  function match() {
    snaps = []; world = Physics.createWorld(cfg.min); roster.forEach(m => Physics.addPlayer(world, m.id, m.team));
    started = true; UI.overlay(); enter(); share(); emit(['start']);
  }
  function connect(isHost) {
    const code = $('code').value.trim().toUpperCase();
    if (!isHost && !/^[A-Z0-9]{6}$/.test(code)) { $('msg').textContent = 'Enter the 6-character room code.'; return; }
    mode = isHost ? 'host' : 'guest'; UI.host = isHost; started = false; count = 0; canPick = true; banned.clear(); snaps = []; offset = Infinity; nextId = 1; seq = 0;
    document.querySelectorAll('[data-c]').forEach(el => cfg[el.dataset.c] = +el.value);
    roster = isHost ? [{ id: 0, name: clean($('name').value), team: 0 }] : [];
    myId = 0; UI.screen('lobby'); lobby();
    $('room').textContent = 'Connecting…'; $('status').textContent = ''; $('start').hidden = !isHost;
    net = Net.open(isHost, code, {
      onRoom(c) { $('room').textContent = c; $('status').textContent = isHost ? 'Share the code with friends' : 'Connecting to host…'; },
      onOpen(key) { if (!isHost) { $('status').textContent = 'Connected. Waiting for the host.'; net.send(key, 'ctrl', { t: 'hello', name: $('name').value }); } },
      onMessage(key, m) {
        if (isHost) {
          let p = roster.find(q => q.key === key);
          if (banned.has(key)) return;
          if (m.t === 'hello' && !p) {
            if (roster.length >= cfg.max) return refuse(key, 'Room is full');
            if (started && !cfg.late) return refuse(key, 'A match is in progress and joining is blocked.');
            const red = roster.filter(q => !q.team).length;
            p = { id: nextId++, key, name: clean(m.name), team: red > roster.length - red ? 1 : 0, n: 0 };
            roster.push(p);
            if (started) Physics.addPlayer(world, p.id, p.team);
            share();
          } else if (m.t === 'team' && p && cfg.pick) {
            setTeam(p, 1 - p.team);
          } else if (m.t === 'ready' && p) {
            p.ready = m.v === true; share();
          } else if (m.t === 'i' && p && m.n > p.n) {
            Object.assign(p, { n: m.n, x: +m.x, y: +m.y, k: m.k === true });
            if (p.k) p.hit = true;
          }
        } else if (m.t === 'no') {
          menu(String(m.why).slice(0, 80));
        } else if (m.t === 'ev' && Array.isArray(m.e)) {
          m.e.slice(0, 8).forEach(e => Sound.play(e));
        } else if (m.t === 'roster' && Array.isArray(m.list)) {
          canPick = !!m.pick;
          if (!m.started && started) { started = false; snaps = []; paused = false; UI.overlay(); UI.screen('lobby'); }
          roster = m.list.slice(0, 8); myId = m.you; lobby();
          if (m.started && !started) { started = true; enter(); world = { players: [], ball: { x: F.w / 2, y: F.h / 2, r: CONFIG.BALL.r }, score: [0, 0], time: 0 }; }
        } else if (m.t === 's' && Array.isArray(m.p) && Array.isArray(m.b) && Number.isFinite(m.ts)) {
          if (snaps.length && m.ts <= snaps[snaps.length - 1].ts) return;
          offset = Math.min(offset + 0.1, performance.now() - m.ts);
          snaps.push(m); if (snaps.length > 30) snaps.shift();
        }
      },
      onClose(key) { const p = roster.find(q => q.key === key); if (!p) return; remove(p); },
      onFail: menu
    });
  }
  function interpolate() {
    if (!snaps.length || !started) return;
    const t = performance.now() - offset - CONFIG.INTERP_MS;
    while (snaps.length > 2 && snaps[1].ts <= t) snaps.shift();
    const a = snaps[0], b = snaps[1] || a, f = b.ts > a.ts ? Math.max(0, Math.min(1, (t - a.ts) / (b.ts - a.ts))) : 1;
    const mix = (x, y) => Math.abs(y - x) > 100 ? y : x + (y - x) * f;
    world = { phase: b.w[0], time: b.w[1], score: [b.w[2], b.w[3]],
      ball: { r: CONFIG.BALL.r, x: mix(a.b[0], b.b[0]), y: mix(a.b[1], b.b[1]) },
      players: b.p.map(([id, x, y]) => { const o = a.p.find(q => q[0] === id) || [id, x, y];
        return { id, r: CONFIG.PLAYER.r, team: roster.find(m => m.id === id)?.team || 0, x: mix(o[1], x), y: mix(o[2], y) }; }) };
    if (world.phase === 'over') UI.overlay(`Full time ${world.score.join(' - ')}. Waiting for host.`);
    else if (!paused) UI.overlay();
  }
  function pause(on) {
    if (mode === 'menu' || $('hud').hidden || world.phase === 'over') return;
    paused = on; Input.clear(); UI.overlay(on && (mode === 'practice' ? 'Paused' : 'Match is still running'), 'Resume');
  }
  $('play').onclick = start; $('quit').onclick = $('leave').onclick = () => menu();
  $('create').onclick = () => connect(true); $('join').onclick = () => connect(false);
  $('start').onclick = () => {
    if (!warned && roster.some(m => m.id && !m.ready)) { warned = true; $('status').textContent = 'Not everyone is ready. Tap Start again to start anyway.'; return; }
    warned = false; match();
  };
  $('team').onclick = () => mode === 'host' ? setTeam(roster[0], 1 - roster[0].team) : net.broadcast('ctrl', { t: 'team' });
  $('ready').onclick = () => net.broadcast('ctrl', { t: 'ready', v: !roster.find(m => m.id === myId)?.ready });
  document.querySelectorAll('[data-c]').forEach(el => el.onchange = () => { cfg[el.dataset.c] = +el.value; share(); });
  $('back').onclick = () => { started = false; paused = false; UI.overlay(); UI.screen('lobby'); share(); };
  $('copy').onclick = () => navigator.clipboard?.writeText($('room').textContent).then(() => { $('status').textContent = 'Copied'; }, () => {});
  $('pause').onclick = () => pause(!paused);
  $('resume').onclick = () => world.phase !== 'over' ? pause(false) : mode === 'host' ? match() : start();
  addEventListener('keydown', e => { if (e.code === 'Escape') pause(!paused); });
  addEventListener('pagehide', () => net?.close());
  document.addEventListener('visibilitychange', () => { if (document.hidden) { Input.clear(); if (mode === 'practice') pause(true); } });

  const circle = (x, y, r, fill, stroke) => {
    g.beginPath(); g.arc(x, y, r, 0, 7);
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.strokeStyle = stroke; g.stroke(); }
  };
  function draw() {
    g.clearRect(0, 0, W, H);
    const side = !$('hud').hidden && UI.touch && W > H ? 118 * UI.settings.size : 0, head = !$('hud').hidden ? 48 : 0;
    const s = Math.min((W - side * 2) / (F.w + 100), (H - head) / (F.h + 70));
    g.save(); g.translate(W / 2 - F.w * s / 2, head + (H - head) / 2 - F.h * s / 2); g.scale(s, s);
    for (let i = 0; i < 10; i++) { g.fillStyle = i % 2 && UI.settings.quality !== 'low' ? '#24704a' : '#28794f'; g.fillRect(i * F.w / 10, 0, F.w / 10, F.h); }
    const top = (F.h - F.goal) / 2;
    g.lineWidth = 3; g.strokeStyle = '#dff5e8';
    g.strokeRect(0, 0, F.w, F.h);
    g.beginPath(); g.moveTo(F.w / 2, 0); g.lineTo(F.w / 2, F.h); g.stroke();
    circle(F.w / 2, F.h / 2, F.circle, null, '#dff5e8');
    g.strokeRect(0, top - 40, 90, F.goal + 80); g.strokeRect(F.w - 90, top - 40, 90, F.goal + 80);
    [[-F.depth, 0, '#ff6b5e'], [F.w, F.w, '#4cb5ff']].forEach(([x, post, c]) => {
      g.strokeStyle = c; g.strokeRect(x, top, F.depth, F.goal);
      circle(post, top, F.post, c); circle(post, top + F.goal, F.post, c);
    });
    g.textAlign = 'center'; g.font = '12px system-ui';
    for (const p of world.players) {
      g.strokeStyle = '#111'; circle(p.x, p.y, p.r, p.team ? '#4cb5ff' : '#ff6b5e', '#111');
      g.fillStyle = '#fff'; g.fillText((p.id === myId && mode !== 'menu' ? '▸ ' : '') + (roster.find(m => m.id === p.id)?.name || ''), p.x, p.y + p.r + 14);
    }
    circle(world.ball.x, world.ball.y, world.ball.r, '#fff', '#111');
    g.restore();
  }
  function tick() {
    const now = performance.now();
    acc += Math.min((now - last) / 1000, 0.25); last = now;
    if (mode === 'guest') {
      acc = 0;
      if (!started) return;
      const i = Input.read(), key = `${i.x},${i.y},${i.k}`;
      if (key !== lastKey || now - lastSent >= 1000 / CONFIG.INPUT_HZ) { lastKey = key; lastSent = now; net.broadcast('state', { t: 'i', n: ++seq, ...i }); }
      return;
    }
    if ((mode === 'host' && !started) || (mode === 'practice' && paused)) { acc = 0; return; }
    for (; acc >= DT; acc -= DT) {
      const inputs = {};
      if (mode !== 'menu') for (const m of roster) { inputs[m.id] = m.id === 0 ? Input.read() : { x: m.x, y: m.y, k: m.k || m.hit }; m.hit = false; }
      const ev = Physics.step(world, inputs);
      if (mode !== 'menu') emit(ev);
      if (ev.includes('end')) UI.overlay('Full time ' + world.score.join(' - '), 'Rematch');
      if (mode === 'menu' && (world.phase !== 'play' || Math.hypot(world.ball.vx, world.ball.vy) < 40)) demo();
    }
    if (mode === 'host' && now - snapAt >= 1000 / CONFIG.SNAPSHOT_HZ - 4) {
      snapAt = now;
      const r = v => Math.round(v * 10) / 10;
      net.broadcast('state', { t: 's', ts: Math.round(now), w: [world.phase, r(world.time), ...world.score], b: [r(world.ball.x), r(world.ball.y)], p: world.players.map(p => [p.id, r(p.x), r(p.y)]) });
    }
  }
  function frame() {
    if (mode === 'guest') interpolate();
    if (mode !== 'menu' && !$('hud').hidden) UI.hud(world);
    draw(); requestAnimationFrame(frame);
  }
  demo(); last = performance.now();
  // A worker timer keeps the host simulating when its tab is not in front.
  try { new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),16)']))).onmessage = tick; }
  catch { setInterval(tick, 16); }
  frame();
})();
