// Authoritative simulation. Only the host calls step(). Team 0 attacks right, team 1 left.
(function (root) {
  const C = typeof module !== 'undefined' ? require('./config.js') : root.CONFIG;
  const F = C.FIELD, P = C.PLAYER, B = C.BALL;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const top = (F.h - F.goal) / 2, bottom = top + F.goal;
  const posts = [[0, top], [0, bottom], [F.w, top], [F.w, bottom]]
    .map(([x, y]) => ({ x, y, vx: 0, vy: 0, r: F.post, invMass: 0 }));

  function createWorld(minutes = C.MATCH.minutes) {
    const w = { players: [], ball: { r: B.r, invMass: B.invMass }, score: [0, 0],
      time: minutes * 60, phase: 'kickoff', wait: C.MATCH.kickoff, kickTeam: 0 };
    reset(w);
    return w;
  }
  function addPlayer(w, id, team) {
    const p = { id, team, r: P.r, invMass: P.invMass, x: 0, y: 0, vx: 0, vy: 0, cool: 0, armed: true };
    w.players.push(p);
    place(w, p);
    return p;
  }
  function removePlayer(w, id) { w.players = w.players.filter(p => p.id !== id); }
  function place(w, p) {
    const mates = w.players.filter(q => q.team === p.team), i = mates.indexOf(p);
    p.x = F.w * (p.team ? 0.75 : 0.25);
    p.y = F.h * (i + 1) / (mates.length + 1);
    p.vx = p.vy = p.cool = 0;
  }
  function reset(w) {
    Object.assign(w.ball, { x: F.w / 2, y: F.h / 2, vx: 0, vy: 0 });
    w.players.forEach(p => place(w, p));
  }

  function collide(a, b, e) {
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), min = a.r + b.r;
    const inv = a.invMass + b.invMass;
    if (d >= min || !inv) return false;
    const nx = d ? dx / d : 1, ny = d ? dy / d : 0, push = (min - d) / inv;
    a.x -= nx * push * a.invMass; a.y -= ny * push * a.invMass;
    b.x += nx * push * b.invMass; b.y += ny * push * b.invMass;
    const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
    if (rel < 0) {
      const j = -(1 + e) * rel / inv;
      a.vx -= j * nx * a.invMass; a.vy -= j * ny * a.invMass;
      b.vx += j * nx * b.invMass; b.vy += j * ny * b.invMass;
    }
    return true;
  }
  function move(o, damping, max, dt) {
    const k = Math.exp(-damping * dt);
    o.vx *= k; o.vy *= k;
    const s = Math.hypot(o.vx, o.vy);
    if (s > max) { o.vx *= max / s; o.vy *= max / s; }
    o.x += o.vx * dt; o.y += o.vy * dt;
  }
  function walls(b) {
    const e = B.bounce;
    if (b.y < b.r) { b.y = b.r; b.vy = Math.abs(b.vy) * e; }
    if (b.y > F.h - b.r) { b.y = F.h - b.r; b.vy = -Math.abs(b.vy) * e; }
    const mouth = b.y > top && b.y < bottom;
    if (!mouth && b.x < b.r) { b.x = b.r; b.vx = Math.abs(b.vx) * e; }
    if (!mouth && b.x > F.w - b.r) { b.x = F.w - b.r; b.vx = -Math.abs(b.vx) * e; }
    if (b.x < 0 || b.x > F.w) { // inside a net
      b.y = clamp(b.y, top + b.r, bottom - b.r);
      const x = clamp(b.x, -F.depth + b.r, F.w + F.depth - b.r);
      if (x !== b.x) { b.x = x; b.vx = 0; }
    }
  }

  // inputs: { id: {x, y, k} }. Untrusted values are sanitised here.
  function step(w, inputs, dt = C.DT) {
    const events = [], b = w.ball;
    if (w.phase === 'over') return events;
    if (w.phase === 'goal' && (w.wait -= dt) <= 0) {
      if (w.time <= 0 && w.score[0] !== w.score[1]) { w.phase = 'over'; return ['end']; }
      w.phase = 'kickoff'; w.wait = C.MATCH.kickoff; reset(w);
    }
    if (w.phase === 'kickoff' && w.wait > 0) { w.wait -= dt; return events; }

    for (const p of w.players) {
      const i = inputs[p.id] || {};
      let x = Number.isFinite(i.x) ? clamp(i.x, -1, 1) : 0;
      let y = Number.isFinite(i.y) ? clamp(i.y, -1, 1) : 0;
      const len = Math.hypot(x, y);
      if (len > 1) { x /= len; y /= len; }
      p.vx += x * P.accel * dt; p.vy += y * P.accel * dt;
      move(p, P.damping, P.max, dt);
      p.cool = Math.max(0, p.cool - dt);
      if (!i.k) p.armed = true;
      const dx = b.x - p.x, dy = b.y - p.y, d = Math.hypot(dx, dy);
      if (i.k && p.armed && !p.cool && d && d <= p.r + b.r + C.KICK.reach) {
        b.vx += dx / d * C.KICK.power; b.vy += dy / d * C.KICK.power;
        p.armed = false; p.cool = C.KICK.cooldown; events.push('kick');
      }
    }
    move(b, B.damping, B.max, dt);
    for (let i = 0; i < w.players.length; i++) {
      const p = w.players[i];
      for (let j = i + 1; j < w.players.length; j++) collide(p, w.players[j], 0.2);
      if (collide(p, b, 0.3) && Math.hypot(b.vx - p.vx, b.vy - p.vy) > 40) events.push('touch');
    }
    walls(b);
    for (const post of posts) { collide(post, b, B.bounce); w.players.forEach(p => collide(post, p, 0.2)); }
    for (const p of w.players) {
      p.x = clamp(p.x, -F.margin, F.w + F.margin);
      p.y = clamp(p.y, -F.margin, F.h + F.margin);
      if (w.phase === 'kickoff' && p.team !== w.kickTeam) {
        p.x = p.team ? Math.max(p.x, F.w / 2 + p.r) : Math.min(p.x, F.w / 2 - p.r);
        const dx = p.x - F.w / 2, dy = p.y - F.h / 2, d = Math.hypot(dx, dy), min = F.circle + p.r;
        if (d < min) { p.x = F.w / 2 + dx / d * min; p.y = F.h / 2 + dy / d * min; }
      }
    }
    if (w.phase === 'kickoff' && Math.hypot(b.vx, b.vy) > 1) w.phase = 'play';
    if (w.phase === 'play') {
      w.time = Math.max(0, w.time - dt);
      const scorer = b.x < -b.r ? 1 : b.x > F.w + b.r ? 0 : -1;
      if (scorer >= 0) {
        w.score[scorer]++; w.kickTeam = 1 - scorer;
        w.phase = 'goal'; w.wait = C.MATCH.goalPause; events.push('goal');
      } else if (!w.time) { w.phase = 'over'; events.push('end'); }
    }
    return events;
  }
  const api = { createWorld, addPlayer, removePlayer, step };
  if (typeof module !== 'undefined') module.exports = api; else root.Physics = api;
})(this);
