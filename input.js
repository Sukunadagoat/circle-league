(function () { // needs UI at event time
  const keys = new Set(), touch = { x: 0, y: 0, k: false };
  const $ = id => document.getElementById(id), stick = $('stick'), knob = stick.firstElementChild, kick = $('kick');
  const used = ['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'];
  addEventListener('keydown', e => { if (used.includes(e.code) && e.target.tagName !== 'INPUT') { e.preventDefault(); keys.add(e.code); } });
  addEventListener('keyup', e => keys.delete(e.code));
  let sid = null;
  function drag(e) {
    if (e.pointerId !== sid) return;
    const r = stick.getBoundingClientRect();
    let x = (e.clientX - r.left - r.width / 2) / 40 * UI.settings.sens, y = (e.clientY - r.top - r.height / 2) / 40 * UI.settings.sens;
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    touch.x = x; touch.y = y; knob.style.transform = `translate(${x * 32}px,${y * 32}px)`;
  }
  const end = e => { if (e.pointerId !== sid) return; sid = null; touch.x = touch.y = 0; knob.style.transform = ''; };
  stick.onpointerdown = e => { sid = e.pointerId; stick.setPointerCapture(sid); drag(e); };
  stick.onpointermove = drag; stick.onpointerup = stick.onpointercancel = end;
  kick.onpointerdown = e => { kick.setPointerCapture(e.pointerId); touch.k = true; };
  kick.onpointerup = kick.onpointercancel = () => { touch.k = false; };
  kick.oncontextmenu = stick.oncontextmenu = e => e.preventDefault();
  function clear() { keys.clear(); sid = null; touch.x = touch.y = 0; touch.k = false; knob.style.transform = ''; }
  addEventListener('blur', clear);
  const has = (...c) => c.some(k => keys.has(k));
  window.Input = {
    clear,
    read: () => ({
      x: touch.x || has('KeyD','ArrowRight') - has('KeyA','ArrowLeft'),
      y: touch.y || has('KeyS','ArrowDown') - has('KeyW','ArrowUp'),
      k: touch.k || keys.has('Space')
    })
  };
})();
