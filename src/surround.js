(function () {
  'use strict';
  const isNode = typeof module === 'object' && module.exports && typeof require === 'function';
  if (isNode) { require('./features.js'); }
  const M = globalThis.Mobyard || (globalThis.Mobyard = {});

  // MY-A4 variant selection: depends only on the tile coordinates.
  function variantIndex(tx, ty, n) {
    let h = ((tx * 73856093) ^ (ty * 19349663)) >>> 0;
    h = (h ^ (h >>> 13)) >>> 0;
    h = Math.imul(h, 0x5BD1E995) >>> 0;
    h = (h ^ (h >>> 15)) >>> 0;
    return h % n;
  }

  // Tile placements covering the viewport, aligned to the arena frame's grid.
  function tiles(conv, L, n) {
    const tw = conv.tile_size.w, th = conv.tile_size.h;
    const ox = L.arenaX + conv.offset.x, oy = L.arenaY + conv.offset.y;
    const out = [];
    for (let ty = Math.floor(-oy / th); ty <= Math.floor((L.viewH - oy) / th); ty++) {
      for (let tx = Math.floor(-ox / tw); tx <= Math.floor((L.viewW - ox) / tw); tx++) {
        out.push({ tx, ty, x: ox + tx * tw, y: oy + ty * th, v: variantIndex(tx, ty, n) });
      }
    }
    return out;
  }

  const set = (art, arena) => (art.surrounds[arena] ? art.surrounds : art.surrounds_a12);
  function draw(b, art, images, L, arena = 'open') {
    const all = set(art, arena), S = all[arena];
    for (const t of tiles(all.convention, L, S.variants.length)) b.drawImage(images[S.variants[t.v]], t.x, t.y);
    b.drawImage(images[S.near.file], L.arenaX + S.near.position.x, L.arenaY + S.near.position.y);
  }

  function overlay(art, images, arena = 'open') {
    const e = set(art, arena)[arena].edge_overlay;
    return { img: images[e.file], x: e.position.x, y: e.position.y };
  }

  // Top-left of an MY-A4 edge HUD piece on the viewport.
  function place(p, vw, vh, hero) {
    const o = p.offset, fs = p.frame_size || { w: 0, h: 0 };
    switch (p.edge) {
      case 'top-left': return { x: o.x, y: o.y };
      case 'top-center': return { x: Math.floor(vw / 2) + o.x, y: o.y };
      case 'top-right': return { x: vw + o.x - fs.w, y: o.y };
      case 'bottom-left': return { x: o.x, y: vh + o.y - fs.h };
      case 'bottom-right': return { x: vw + o.x - fs.w, y: vh + o.y - fs.h };
      case 'bottom-center': return { x: Math.floor(vw / 2) + o.x - Math.floor(fs.w / 2), y: vh + o.y - fs.h };
      default: return { x: hero.x + o.x, y: hero.y + o.y };
    }
  }

  M.Surround = { set, variantIndex, tiles, draw, overlay, place };
  if (isNode) module.exports = M;
})();
