(function () {
  'use strict';
  const isNode = typeof module === 'object' && module.exports && typeof require === 'function';
  if (isNode) { require('./game.js'); require('./scaling.js'); require('./surround.js'); }
  const M = globalThis.Mobyard || (globalThis.Mobyard = {});

  const BAND = 29; // y 0-27 band plus its edge line at 28
  const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

  // The hero's feet reach at most 6 px below the ground anchor in any facing.
  const FEET = 6;
  const touches = (a, b) => a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h;
  // Crisp 11 × 5 px infinity glyph for the bow's ammo.
  const INFINITY = Object.freeze([
    '.###...###.',
    '#...#.#...#',
    '#....#....#',
    '#...#.#...#',
    '.###...###.',
  ]);
  const TAG = Object.freeze({ above: 32, bar: 12, glyph: 5, text: '#fff4dc', ink: '#100c12', fill: '#46d250', empty: '#781820' });
  // Tag size including its 1 px outline, for a count whose glyphs are gw × gh.
  function tagSize(gw, gh = TAG.glyph) {
    return { w: Math.max(gw, TAG.bar) + 2, h: gh + 5 };
  }
  // Hero tag top-left: bottom edge 32 px above the hero's ground point, or 4 px below
  // the hero's feet when that spot would touch the top band or Next unlock.
  // A tag that would overlap a HUD panel moves the shortest way clear of all of them.
  function tagPosition(hx, hy, w, h, next, panels, own) {
    const x = hx - Math.floor(w / 2);
    let y = hy - (own ? own.above : TAG.above) - h;
    if (y <= BAND || (next && touches({ x, y, w, h }, next))) y = hy + (own ? own.feet : FEET) + 4;
    const list = panels || [];
    const clear = (px, py) => !list.some((p) => overlaps({ x: px, y: py, w, h }, p));
    if (clear(x, y)) return { x, y };
    const xs = [x], ys = [y];
    for (const p of list) { xs.push(p.x - w, p.x + p.w); ys.push(p.y - h); }
    let best = null, cost = Infinity;
    for (const px of xs) for (const py of ys) {
      const c = Math.abs(px - x) + Math.abs(py - y);
      if (c < cost && clear(px, py)) { best = { x: px, y: py }; cost = c; }
    }
    return best || { x, y };
  }
  const bossName = (b) => (b.name ? b.name.toUpperCase() : 'RAVAGER');
  function drainAlpha(sc) {
    if (sc.multiplier <= M.TUNING.score.startMultiplier) return 1;
    const k = Math.min(1, sc.drain / (M.Score.drainInterval(sc.multiplier) * (sc.drainScale || 1)));
    return 1 - 0.5 * k;
  }
  function boss(game) { return game.mobs.find((m) => m.type === 'ravager' && !m.dead) || null; }
  function nextText(game) {
    const ms = M.Weapons.nextMilestone(game);
    return ms ? 'NEXT x' + ms.at + ' ' + M.Weapons.milestoneName(ms, game) : null;
  }
  function slotState(game, w) {
    const inv = game.inventory[w];
    if (!inv || !inv.owned) return 'locked';
    return game.hero.weapon === w ? 'selected' : 'normal';
  }
  const panelAlpha = (panel, hero) => (overlaps(panel, hero) ? 0.4 : 1);

  // Which §2.10 HUD items are on screen now.
  function items(game) {
    const out = ['top_band', 'wave', 'score', 'multiplier', 'hearts', 'weapon'];
    if (game.state === 'playing') out.push('hero_tag');
    if (game.state === 'playing' && game.notices.length) out.push('notice');
    if (game.features.hudFeedback) {
      if (nextText(game)) out.push('next_unlock');
      out.push('hotbar');
      if (boss(game)) out.push('boss_bar');
      if (game.killScores.length) out.push('kill_score');
    }
    return out;
  }

  // One heart per 2 max HP, spaced to stay inside the Hearts panel.
  function hearts(maxHp, p) {
    const hs = p.hearts, count = Math.ceil(maxHp / 2);
    const room = (hs.count - 1) * hs.spacing + 4;
    const spacing = count > hs.count ? Math.min(hs.spacing, Math.floor(room / (count - 1))) : hs.spacing;
    return { count, spacing };
  }

  // The art's six hotbar frames, filled in MY8 unlock order.
  function hotbarSlots(p) {
    const frames = p.slots.slice().sort((a, b) => a.x - b.x);
    return M.Weapons.HOTBAR.map((w, i) => {
      const f = frames[i], art = p.slots.find((s) => s.weapon === w), dx = f.x - art.x, dy = f.y - art.y;
      return Object.assign({}, art, { slot: i + 1, x: f.x, y: f.y, icon: Object.assign({}, art.icon, { x: art.icon.x + dx, y: art.icon.y + dy }), key: Object.assign({}, f.key) });
    });
  }
  M.Hud = { hotbarSlots, hearts, items, FEET, BAND, overlaps, tagPosition, tagSize, TAG, INFINITY, bossName, drainAlpha, boss, nextText, slotState, panelAlpha };
  if (isNode) module.exports = M;
})();
