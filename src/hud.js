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
  // MY-85: share of the time left before the multiplier drops.
  function drainLeft(sc) {
    if (sc.multiplier <= M.TUNING.score.startMultiplier) return 0;
    return Math.max(0, Math.min(1, 1 - sc.drain / (M.Score.drainInterval(sc.multiplier) * (sc.drainScale || 1))));
  }
  function boss(game) { return game.mobs.find((m) => m.type === 'ravager' && !m.dead) || null; }
  function nextText(game) {
    const ms = M.Weapons.nextMilestone(game);
    return ms ? 'REACH x' + ms.at + ' COMBO FOR ' + M.Weapons.milestoneName(ms, game) : null;
  }
  // MY-81, MY-83, MY-84: combo tag, first-run prompt and banner lane.
  const LOOK = Object.freeze({ fill: '#16121c', edge: '#bfb4a0', shadow: '#0a080c', cream: '#fff4dc', body: '#ece2cc', gold: '#ffd246', salmon: '#ffc4b0',
    inner: '#5a3c10', track: '#2a2434', bar: '#aaf0a0', cap: '#2a2434', bevel: '#4a4258',
    mult: '#781820', multEdge: '#c0504a', multTrack: '#3a1418', low: '#ff5a4a', ink: '#100c12' });
  const pressW = (t) => String(t).length * 8, silkW = (t) => M.UI.silkWidth(t);
  function comboTag(game) {
    const W = M.Weapons, ms = game.features.hudFeedback ? W.nextMilestone(game) : null;
    if (!ms) return null;
    const i = W.MILESTONES.indexOf(ms), prev = i > 0 ? W.MILESTONES[i - 1].at : M.TUNING.score.startMultiplier;
    const combo = 'x' + ms.at + ' COMBO', name = W.milestoneName(ms, game);
    const fill = Math.max(0, Math.min(1, (game.score.multiplier - prev) / (ms.at - prev)));
    return { x: 6, y: BAND + 2, w: Math.max(140, Math.max(silkW('REACH ' + combo + ' FOR'), pressW(name)) + 12), h: 31, at: ms.at, prev, combo, name, fill };
  }
  const scoreText = (n) => String(Math.max(0, Math.round(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  // MY-85: the four panels in the top band.
  function topPanels(game, VW) {
    const cx = Math.floor(VW / 2), n = game.wave.number || game.wave.start, last = M.TUNING.progression.victory.wave;
    const value = String(n), total = game.features.progression1 && !(game.run && game.run.won) && n <= last ? '/' + last : '';
    const vx = 6 + silkW('WAVE') + 6, tx = vx + pressW(value) + 2;
    const wave = { x: 6, y: 4, w: Math.max(96, (total ? tx + silkW(total) : vx + pressW(value)) + 6), h: 21, value, total, vx, tx, text: 'WAVE ' + value + total };
    const s = scoreText(game.score.points), size = s.length * 16 > 160 ? 8 : 16, sw = s.length * size;
    const score = { x: cx - Math.floor(sw / 2), y: 6 + (16 - size) / 2, w: sw, h: size, text: s, size };
    const h = game.hero, low = h.hp <= 6;
    const hp = { x: VW - 6 - 165, y: 4, w: 165, h: 21, low, edge: low ? LOOK.low : LOOK.edge, color: low ? LOOK.salmon : LOOK.cream };
    const m = 'x' + game.score.multiplier, mw = Math.max(57, pressW(m) + 12);
    const mult = { x: Math.min(cx + 86, hp.x - 4 - mw), y: 4, w: mw, h: 21, text: m, left: drainLeft(game.score) };
    return { wave, score, mult, hp };
  }
  const BOSSES = ['RAVAGER', ...Object.values(M.TUNING.biomes.roster).map((r) => bossName(r.ravager))];
  function bannerLines(msg, game) {
    if (/^WAVE \d+$/.test(msg)) return [msg, game.arena.level.title.toUpperCase()];
    if (BOSSES.includes(msg)) return [msg, 'INCOMING'];
    const at = msg.indexOf(': ');
    if (at > 0 && msg.startsWith('NEW WEAPON DROPPED:')) return ['NEW WEAPON DROPPED', msg.slice(at + 2)];
    if (at > 0 && msg.startsWith('UPGRADE:')) return ['UNLOCKED', msg.slice(at + 2)];
    return [msg, null];
  }
  function banner(msg, game, VW, tag) {
    const [title, sub] = bannerLines(msg, game);
    const w = Math.max(160, Math.max(pressW(title), sub ? silkW(sub) : 0) + 24), h = sub ? 30 : 20;
    const x = Math.floor(VW / 2) - Math.floor(w / 2);
    let y = 33;
    if (tag && x < tag.x + tag.w + 6) y = tag.y + tag.h + 6;
    return { x, y, w, h, title, sub };
  }
  const PROMPT = [['WASD', 'MOVE'], ['SPACE / J', 'SHOOT'], ['1-6', 'WEAPON']];
  function prompt(VW, VH, panels) {
    let at = 8;
    const parts = PROMPT.map(([key, label]) => {
      const cap = silkW(key) + 8, p = { key, label, dx: at, cap, lx: at + cap + 4 };
      at = p.lx + silkW(label) + 12;
      return p;
    });
    const w = at - 12 + 8, r = { x: Math.floor(VW / 2) - Math.floor(w / 2), y: VH - 70, w, h: 22, parts };
    for (let moved = true; moved;) {
      moved = false;
      for (const p of panels || []) if (touches(r, p)) { r.y = p.y - r.h - 4; moved = true; }
    }
    return r;
  }
  // The bottom HUD panels the prompt must clear.
  function bottomPanels(VW, VH) {
    const A = M.ART;
    return [A.hud_edge.pieces.weapon, A.hud_a9.pieces.hotbar, A.pearl_a23.hud].map((p) => { const q = M.Surround.place(p, VW, VH); return { x: q.x, y: q.y, w: p.frame_size.w, h: p.frame_size.h }; });
  }
  function slotState(game, w) {
    const inv = game.inventory[w];
    if (!inv || !inv.owned) return 'locked';
    return game.hero.weapon === w ? 'selected' : 'normal';
  }
  const panelAlpha = (panel, hero) => (overlaps(panel, hero) ? 0.4 : 1);

  // Which §2.10 HUD items are on screen now.
  function items(game, app) {
    if (app && app.hudAlpha() <= 0) return [];
    const extras = !app || app.hudExtras();
    const out = ['top_band', 'wave', 'score', 'multiplier', 'hearts', 'weapon'];
    if (game.state === 'playing') out.push('hero_tag');
    if (extras && game.state === 'playing' && game.notices.length) out.push('notice');
    if (app && app.promptOn()) out.push('prompt');
    if (game.features.hudFeedback) {
      if (extras && nextText(game)) out.push('next_unlock');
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
      return Object.assign({}, art, { slot: i + 1, x: f.x, y: f.y, dx, dy, icon: Object.assign({}, art.icon, { x: art.icon.x + dx, y: art.icon.y + dy }), key: Object.assign({}, f.key) });
    });
  }
  M.Hud = { LOOK, scoreText, topPanels, BOSSES, comboTag, bannerLines, banner, prompt, bottomPanels, hotbarSlots, hearts, items, FEET, BAND, overlaps, tagPosition, tagSize, TAG, INFINITY, bossName, drainLeft, boss, nextText, slotState, panelAlpha };
  if (isNode) module.exports = M;
})();
