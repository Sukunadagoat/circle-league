(function () {
  let ac, note = 0, lastTouch = 0;
  const unlock = () => { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); };
  addEventListener('pointerdown', unlock); addEventListener('keydown', unlock);
  function tone(f, len, vol, type = 'sine', delay = 0) {
    if (!ac || vol <= 0) return;
    const t = ac.currentTime + delay, o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(vol * 0.3, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
    o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + len);
  }
  const fx = { kick: [[140, .12]], touch: [[260, .05]], goal: [[523, .2], [659, .2], [784, .4]], start: [[660, .1], [880, .2]],
    end: [[784, .2], [523, .5]], join: [[500, .08], [750, .12]], leave: [[500, .08], [330, .12]] };
  setInterval(() => { if (!document.hidden) tone([196, 247, 294, 247, 220, 262, 330, 262][note++ % 8], .35, UI.settings.music * .5, 'triangle'); }, 400);
  window.Sound = { play(name) {
    if (name === 'touch') { if (Date.now() - lastTouch < 120) return; lastTouch = Date.now(); }
    (fx[name] || []).forEach(([f, len], i) => tone(f, len, UI.settings.sfx, 'square', i * .1));
  } };
})();
