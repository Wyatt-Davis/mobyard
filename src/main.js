(function () {
  'use strict';
  const M = globalThis.Mobyard;
  const E = M.ENGINE;
  const params = new URLSearchParams(location.search);
  const qa = params.get('qa') === '1';
  const seedParam = params.get('seed');
  const seed = qa
    ? (seedParam !== null && Number.isFinite(Number(seedParam)) ? Number(seedParam) : 1)
    : (Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0;

  const canvas = document.getElementById('game');
  const view = canvas.getContext('2d');
  const mid = M.Render.makeCanvas(1, 1);
  const midCtx = mid.getContext('2d');
  let layout, renderer;

  function resize() {
    layout = M.computeLayout(window.innerWidth, window.innerHeight, window.devicePixelRatio || 1);
    canvas.width = layout.pixelW;
    canvas.height = layout.pixelH;
    canvas.style.width = layout.cssW + 'px';
    canvas.style.height = layout.cssH + 'px';
    if (layout.smooth) { mid.width = layout.viewW * layout.factor; mid.height = layout.viewH * layout.factor; }
    if (renderer) renderer.resize(layout);
  }
  window.addEventListener('resize', resize);
  resize();

  function present(frame) {
    if (!layout.smooth) {
      view.imageSmoothingEnabled = false;
      view.drawImage(frame, 0, 0, layout.drawW, layout.drawH);
    } else {
      midCtx.imageSmoothingEnabled = false;
      midCtx.drawImage(frame, 0, 0, mid.width, mid.height);
      view.imageSmoothingEnabled = true;
      view.imageSmoothingQuality = 'high';
      view.drawImage(mid, 0, 0, layout.drawW, layout.drawH);
    }
  }

  const input = M.Input.createInput();
  let app = null;
  const sound = M.Sound.createSound();

  function toggleFullscreen() {
    try {
      const p = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
      if (p && p.catch) p.catch(() => {});
    } catch (e) { /* fullscreen unavailable */ }
  }
  function pauseNow() { input.clear(); if (app) app.pause(); }

  sound.listen(window, document);
  window.addEventListener('keydown', (e) => {
    sound.wake(document);
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const act = M.Input.KEYMAP[e.code];
    if (!act && !(M.Input.MENU_KEYS.has(e.code) && app && app.screen === 'home_base')) return;
    e.preventDefault();
    if (e.repeat) return;
    // Fullscreen needs the key event's user gesture.
    if (act === 'fullscreen') { toggleFullscreen(); return; }
    if (app && app.screen === 'home_base' && app.settings) {
      const it = app.items()[app.sel];
      if (it && it.id === 'fullscreen' && (M.Input.CONFIRM.has(e.code) || act === 'left' || act === 'right')) { app.sound('toggle'); toggleFullscreen(); return; }
    }
    input.keyDown(e.code);
  });
  window.addEventListener('keyup', (e) => { if (input.keyUp(e.code)) e.preventDefault(); });
  window.addEventListener('pointerdown', () => sound.wake(document));
  // MY8 mouse wheel: down = next, up = previous, one slot per notch; only during play.
  const wheel = M.Weapons.createWheel(), listWheel = M.FilterList.createWheel();
  window.addEventListener('wheel', (e) => {
    if (app && (app.screen === 'gameover' || app.screen === 'victory')) { e.preventDefault(); wheel.reset(); app.wheel(listWheel(e.deltaY, e.deltaMode)); return; }
    if (app && (app.screen === 'home_base' || app.screen === 'reset_confirm')) {
      e.preventDefault(); wheel.reset();
      if (app.wheel(listWheel(e.deltaY, e.deltaMode))) { const on = app.onSound; app.onSound = null; app.hoverAt(target(e)); app.onSound = on; }
      return;
    }
    const g = app && app.game();
    const live = app && app.screen === 'playing' && g && g.state === 'playing';
    if (live || e.target === canvas) e.preventDefault();
    if (!live) { wheel.reset(); return; }
    // MY-136: deltaMode first, or Firefox reports pixels.
    const mode = e.deltaMode;
    const step = wheel.event({ deltaMode: mode, deltaX: e.deltaX, deltaY: e.deltaY, shiftKey: e.shiftKey, ctrlKey: e.ctrlKey,
      wheelDeltaX: e.wheelDeltaX, wheelDeltaY: e.wheelDeltaY, devicePixelRatio: window.devicePixelRatio || 1 }, e.timeStamp || performance.now());
    if (step) g.cycleWeapon(step);
  }, { passive: false });
  const target = (e) => {
    if (!app) return null;
    const r = canvas.getBoundingClientRect();
    const p = M.UI.toView(layout, e.clientX - r.left, e.clientY - r.top);
    return M.UI.hit(app, layout, p.x, p.y);
  };
  canvas.addEventListener('mousemove', (e) => {
    if (!app) return;
    const t = target(e);
    app.hoverAt(t);
    const g = app.game();
    const on = t && (t.kind !== 'close' || t.id === 'settings') && (t.kind !== 'slot' || (g && M.Weapons.usable(g, t.id)));
    canvas.style.cursor = on ? 'pointer' : 'default';
  });
  canvas.addEventListener('mouseleave', () => { if (app) app.hoverAt(null); });
  const pointerAt = (e) => {
    const r = canvas.getBoundingClientRect();
    return M.UI.toView(layout, e.clientX - r.left, e.clientY - r.top);
  };
  canvas.addEventListener('mousedown', (e) => {
    if (!app || e.button !== 0) return;
    const p = pointerAt(e);
    app.press(M.UI.hit(app, layout, p.x, p.y), e.clientX, e.clientY, e.timeStamp, e.detail);
  });
  window.addEventListener('mouseup', (e) => {
    if (!app || e.button !== 0) return;
    if (e.target !== canvas) { app.cancelPress(); return; }
    const p = pointerAt(e);
    const before = app.screen;
    app.release(M.UI.hit(app, layout, p.x, p.y), e.clientX, e.clientY, e.timeStamp);
    if (app.screen !== before) canvas.style.cursor = 'default';
  });
  window.addEventListener('blur', () => { if (app) app.cancelPress(); });
  window.addEventListener('blur', pauseNow);
  document.addEventListener('visibilitychange', () => { if (document.hidden) pauseNow(); });
  document.addEventListener('fullscreenchange', () => {
    const on = !!document.fullscreenElement;
    if (app) { app.fullscreen = on; if (!on) pauseNow(); }
    resize();
  });

  function deepFreeze(o) {
    if (o && typeof o === 'object') { for (const k of Object.keys(o)) deepFreeze(o[k]); Object.freeze(o); }
    return o;
  }

  M.Render.loadArt().then((images) => {
    renderer = M.Render.createRenderer(images);
    const calm = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    if (calm) {
      M.Fx.reduceMotion(calm.matches);
      if (calm.addEventListener) calm.addEventListener('change', (e) => M.Fx.reduceMotion(e.matches));
    }
    renderer.resize(layout);
    app = M.createApp({
      seed, fixedSeed: qa, qa, onFullscreen: toggleFullscreen,
      start: qa && params.get('start') === '1',
      progress: qa ? params.get('progress') : null,
      prompt: qa && params.get('prompt') === '1',
      arena: qa ? params.get('arena') : null, difficulty: qa ? params.get('difficulty') : null,
      onSound: sound.ui, onRun: sound.attach, onMute: sound.setMuted, onVolume: sound.setVolume,
    });
    sound.setMuted(app.save.muted);
    sound.setVolume(app.heardVolume());
    // Audio loads after the first frame and never blocks start.
    // Browsers refuse fetch from file:// pages, so an opened index.html keeps the synthesized sounds.
    if (location.protocol !== 'file:') setTimeout(() => { sound.load().catch((e) => console.warn('Mobyard audio:', e && e.message)); }, 0);
    app.fullscreen = !!document.fullscreenElement;
    if (qa) {
      const api = Object.freeze({
        seed,
        getState: () => deepFreeze(Object.assign(app.snapshot(), { layout: Object.assign({}, layout), held: Array.from(input.held), sound: sound.snapshot() })),
        getGrid: () => (app.game() ? app.game().arena.grid : M.Arena.GRID),
      });
      Object.defineProperty(window, 'mobyardQA', { value: api, enumerable: true, configurable: false, writable: false });
    }
    const stepMs = 1000 / E.tickHz;
    let last = performance.now();
    let acc = 0;
    function loop(now) {
      acc += Math.min(250, Math.max(0, now - last));
      last = now;
      while (acc >= stepMs) {
        if (app.step(input.poll()) === 'clear') input.clear();
        if (app.game()) M.Fx.of(app.game()).update();
        acc -= stepMs;
      }
      sound.follow(app);
      present(renderer.draw(app));
      requestAnimationFrame(loop);
    }
    document.body.classList.add('ready');
    requestAnimationFrame(loop);
  }).catch((err) => {
    console.error(err);
    const msg = document.getElementById('error');
    msg.textContent = 'Mobyard could not start: ' + err.message;
    msg.hidden = false;
  });
})();
