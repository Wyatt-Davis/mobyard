(function () {
  'use strict';
  const isNode = typeof module === 'object' && module.exports && typeof require === 'function';
  if (isNode) { require('./features.js'); }
  const M = globalThis.Mobyard || (globalThis.Mobyard = {});

  // §2.11 full-window view.
  function computeLayout(winW, winH, dpr = 1) {
    const W = M.ENGINE.viewW, H = M.ENGINE.viewH;
    const s = Math.min(winW / W, winH / H);
    const viewW = Math.ceil(winW / s - 1e-9), viewH = Math.ceil(winH / s - 1e-9);
    const pixelW = Math.max(1, Math.round(winW * dpr)), pixelH = Math.max(1, Math.round(winH * dpr));
    const f = s * dpr;
    const whole = Math.abs(f - Math.round(f)) < 1e-6;
    const factor = whole ? Math.round(f) : Math.ceil(f);
    return {
      mode: whole ? 'integer' : 'smooth', scale: s, dpr, factor,
      cssW: winW, cssH: winH, pixelW, pixelH, viewW, viewH,
      arenaX: Math.floor((viewW - W) / 2), arenaY: Math.floor((viewH - H) / 2),
      drawW: viewW * f, drawH: viewH * f, smooth: !whole,
    };
  }
  M.computeLayout = computeLayout;

  if (isNode) module.exports = M;
})();
