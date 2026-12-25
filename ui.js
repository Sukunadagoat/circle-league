(function () {
  const $ = id => document.getElementById(id);
  let isTouch = matchMedia('(pointer: coarse)').matches, playing = false;
  let saved = '';
  try { saved = localStorage.getItem('cl-name') || ''; } catch {}
  $('name').value = saved || 'Player' + Math.floor(100 + Math.random() * 900);
  $('name').onchange = () => { try { localStorage.setItem('cl-name', $('name').value.trim().slice(0, 14)); } catch {} };
  const pads = () => { $('touch').hidden = !(playing && isTouch); };
  addEventListener('pointerdown', e => { if (e.pointerType === 'touch') { isTouch = true; pads(); } });
  addEventListener('keydown', () => { isTouch = false; pads(); });
  const settings = { sfx: .6, music: 0, sens: 1, size: 1, quality: 'high' };
  try { Object.assign(settings, JSON.parse(localStorage.getItem('cl-set'))); } catch {}
  const apply = () => document.documentElement.style.setProperty('--pad', settings.size);
  document.querySelectorAll('[data-s]').forEach(el => {
    el.value = settings[el.dataset.s];
    el.oninput = () => { settings[el.dataset.s] = el.type === 'range' ? +el.value : el.value; apply(); dispatchEvent(new Event('resize')); try { localStorage.setItem('cl-set', JSON.stringify(settings)); } catch {} };
  });
  apply();
  $('opts').onclick = () => { $('menu').hidden = true; $('settings').hidden = false; };
  $('done').onclick = () => { $('settings').hidden = true; $('menu').hidden = false; };
  $('full').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.().then(() => screen.orientation?.lock?.('landscape')).catch(() => {});
  window.UI = {
    settings,
    $, get touch() { return isTouch; },
    screen(name) { const inGame = name === 'game'; playing = inGame; $('menu').hidden = name !== 'menu'; $('lobby').hidden = name !== 'lobby'; $('hud').hidden = !inGame; $('overlay').hidden = $('banner').hidden = true; pads(); },
    overlay(title, button) { $('back').hidden = !this.host; $('overlay').hidden = !title; if (title) { $('title').textContent = title; $('resume').textContent = button || ''; $('resume').hidden = !button; } },
    hud(w) {
      const t = Math.ceil(w.time);
      $('s0').textContent = w.score[0]; $('s1').textContent = w.score[1];
      $('clock').textContent = Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
      $('banner').hidden = w.phase !== 'goal';
    }
  };
})();
