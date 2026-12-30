(function () {
  'use strict';
  const isNode = typeof module === 'object' && module.exports && typeof require === 'function';
  if (isNode) { require('./game.js'); require('./hud.js'); }
  const M = globalThis.Mobyard || (globalThis.Mobyard = {});

  // MY-101 to MY-103: run feedback. It listens and reads; it never writes to the game.
  const T = (s) => M.ticks(s);
  const TIME = Object.freeze({ edge: T(0.25), lost: T(0.15), heal: T(0.3), hold: T(0.3), shrink: T(0.4), float: T(0.8), refill: T(0.3), ready: T(0.3) });
  const LOOK = Object.freeze({ edge: 6, edgeAlpha: 0.35, hurt: '#ff5a4a', lost: '#ffffff', heal: '#aaf0a0', trail: '#fff4dc', low: '#ffc4b0', bar: '#aaf0a0', track: '#4a4258', ammo: '#ffd246',
    rise: 12, max: 3, gap: 10, side: 20, key: 11, dim: 0.4, keyFlash: '#3a2c14' });
  const BAR = Object.freeze({ x: 3, y: 25, w: 18, h: 2 });

  // An owned limited weapon's ammo, or null.
  function ammo(game, w) {
    const inv = game.inventory[w];
    if (!inv || !inv.owned || inv.ammo === Infinity) return null;
    const max = M.Weapons.maxAmmo(game, w), n = Math.max(0, inv.ammo), fill = max > 0 ? Math.min(1, n / max) : 0;
    const state = n <= 0 ? 'empty' : n <= Math.max(1, max * 0.25) ? 'low' : 'ok';
    return { n, max, fill, state, px: n > 0 ? Math.max(1, Math.round(BAR.w * fill)) : 0, color: state === 'low' ? LOOK.low : LOOK.bar };
  }
  function ammoLabel(game) {
    const a = ammo(game, game.hero.weapon);
    return a && a.state === 'low' ? { text: 'LOW ' + a.n, color: LOOK.low } : null;
  }
  function markers(game) {
    const D = M.ART.combo_a42.drop_marker, each = T(D.frame_durations_s[0]);
    return game.pickups.filter((p) => p.kind === 'weapon').map((p) => {
      const i = Math.floor(p.age / each) % D.frames.length;
      return { p, file: D.frames[i], anchor: D.anchor, dy: D.frame_offsets_y[i] - D.gap };
    });
  }
  // Where a floater sits: right of the hero, or left when that side is blocked.
  function floatAt(f, hx, hy, w, h, VW, VH, avoid) {
    const y = Math.max(M.Hud.BAND + 2, Math.min(VH - h - 2, hy - 14 - f.lane * LOOK.gap - f.rise));
    const right = hx + LOOK.side, left = hx - LOOK.side - w;
    const free = (x) => x >= 2 && x + w <= VW - 2 && !(avoid || []).some((r) => r && M.Hud.overlaps({ x, y, w, h }, r));
    return { x: free(right) || !free(left) ? Math.min(right, VW - w - 2) : left, y };
  }
  // MY-123: the whole stack moves as one, with room for its full rise. The oldest sits on top,
  // so it has always risen at least as far as the one below. list is oldest first.
  function stackAt(list, hx, hy, VW, VH, avoid) {
    const walls = (avoid || []).filter(Boolean), top = M.Hud.BAND + 2, edge = 2;
    for (let from = 0; from < list.length; from++) {
      const set = list.slice(from), n = set.length;
      const w = Math.max(...set.map((f) => f.w)), h = Math.max(...set.map((f) => f.h)), pitch = Math.max(LOOK.gap, h + 3);
      const H = (n - 1) * pitch + h + LOOK.rise;
      const clampY = (y) => Math.max(top, Math.min(VH - edge - H, y));
      const y0 = clampY(hy - 14 + h - H), sides = [hx + LOOK.side, hx - LOOK.side - w];
      const free = (x, y) => x >= edge && x + w <= VW - edge && y >= top && y + H <= VH - edge && !walls.some((r) => M.Hud.overlaps({ x: x - 1, y: y - 1, w: w + 2, h: H + 2 }, r));
      let spot = null;
      for (const x of sides) if (!spot && free(x, y0)) spot = { x, y: y0 };
      if (!spot) {
        const ys = walls.flatMap((r) => [r.y - H - 1, r.y + r.h + 1]).sort((a, b) => Math.abs(a - y0) - Math.abs(b - y0));
        for (const y of ys) { for (const x of sides) if (free(x, y)) { spot = { x, y }; break; } if (spot) break; }
      }
      if (spot) return { dropped: from, at: set.map((f, i) => ({ f, x: spot.x + w <= hx ? spot.x + w - f.w : spot.x, y: spot.y + LOOK.rise + i * pitch - f.rise, w: f.w, h: f.h })) };
    }
    return { dropped: list.length, at: [] };
  }
  const keyAt = (r) => ({ x: r.x + r.w - LOOK.key + 3, y: r.y - 3, w: LOOK.key, h: LOOK.key });

  // MY-107 and MY-108: combat feel.
  const FEEL = Object.freeze({ flash: T(0.08), flashAlpha: 0.6, flashes: 20, big: 2, bigTime: T(0.2), small: 1, smallTime: T(0.12), near: 160,
    bump: T(0.08), large: 10, drop: 4, dropTime: T(0.12), fade: T(0.15) });
  const JITTER = [[1, 0], [-1, 1], [0, -1], [1, 1], [-1, 0], [0, 1], [1, -1], [-1, -1]];
  let still = false;
  const reduceMotion = (on) => { still = !!on; return still; };
  function bannerEase(game) {
    const t = game.noticeTicks || 0, left = T(M.ENGINE.noticeTime) - t;
    return { dy: t < FEEL.dropTime ? -Math.round(FEEL.drop * (1 - t / FEEL.dropTime)) || 0 : 0, alpha: left < FEEL.fade ? Math.max(0, left / FEEL.fade) : 1 };
  }
  // MY-109: button feel on the plain menus.
  const MENUS = ['title', 'controls', 'pause', 'leave_confirm', 'upgrades', 'gameover', 'victory'];
  const BUTTON = Object.freeze({ primary: '#6ad06a', hint: 'ARROWS + ENTER, OR CLICK', hintGap: 10 });
  function button(app, it, focused) {
    const on = MENUS.includes(app.screen), toggle = !!(it.toggle || it.volume);
    const held = on && app.pressed ? app.pressed() : null;
    return { plain: on && focused && !toggle && !it.danger,
      border: on && !focused && ((app.screen === 'title' && it.id === 'play') || it.id === 'retry') ? BUTTON.primary : null,
      dip: held && (held.kind === 'item' || held.kind === 'list_back') && held.id === it.id ? 1 : 0 };
  }
  function burstAt(t) {
    const B = M.ART && M.ART.combo_a42 && M.ART.combo_a42.milestone_burst;
    if (!B) return null;
    for (let i = 0; i < B.frames.length; i++) { t -= T(B.frame_durations_s[i]); if (t < 0) return B.frames[i]; }
    return null;
  }
  function attach(game) {
    const h = game.hero, pearl = () => (game.variety && game.variety.pearl) || null;
    const stock = () => { const o = {}; for (const w of M.Weapons.limitedOwned(game)) o[w] = game.inventory[w].ammo; return o; };
    let hp = h.hp, ammoWas = stock(), charging = !!pearl() && pearl().cooldown > 0;
    let hit = -1e9, lost = null, heal = null, trail = null, ready = -1e9, floats = [], refills = {};
    const age = (t) => game.tick - t, live = (t, d) => age(t) < d;
    const flashes = new Map(), large = new WeakSet();
    let shakes = [], jitter = 0, bump = -1e9, bursts = [], earned = false, lastK = null;
    const shake = (amp, time) => {
      const s = { amp, time, t: game.tick, seed: jitter++ };
      shakes = shakes.filter((q) => q.amp !== amp && live(q.t, q.time)).concat([s]);
    };
    const cool = () => { for (const [id, t] of flashes) if (!live(t, FEEL.flash)) flashes.delete(id); };
    // The score event comes just before its kill points are pushed.
    const newest = () => game.killScores[game.killScores.length - 1] || null;
    const claim = () => { if (!earned) return; const k = newest(); if (k && k !== lastK) { large.add(k); earned = false; } };
    const shakeNow = () => shakes.reduce((a, q) => (live(q.t, q.time) && (!a || q.amp > a.amp) ? q : a), null);

    function gained() {
      if (h.hp > hp) heal = { from: heal && live(heal.t, TIME.heal) ? Math.min(heal.from, hp) : hp, to: h.hp, t: game.tick };
      hp = h.hp;
    }
    function float(text, color) {
      floats = floats.filter((f) => live(f.t, TIME.float));
      if (floats.length >= LOOK.max) floats.shift();
      let lane = 0;
      while (floats.some((f) => f.lane === lane)) lane++;
      floats.push({ text, color, lane, t: game.tick });
    }
    const trailNow = () => {
      if (!trail) return 0;
      const a = age(trail.t) - TIME.hold;
      return a <= 0 ? trail.from : a >= TIME.shrink ? trail.hp : trail.from + (trail.hp - trail.from) * (a / TIME.shrink);
    };
    const off = game.on((type, d) => {
      claim();
      if (type === 'mobHit') {
        if (d.source === 'fire' || d.source === 'poison') return;
        cool();
        if (flashes.has(d.id) || flashes.size < FEEL.flashes) flashes.set(d.id, game.tick);
      } else if (type === 'mobKilled') {
        flashes.delete(d.id); bump = game.tick;
        if (d.type === 'ravager') shake(FEEL.big, FEEL.bigTime);
      } else if (type === 'explosion') {
        if (Math.hypot(d.x - h.x, d.y - h.y) <= FEEL.near) shake(FEEL.big, FEEL.bigTime);
      } else if (type === 'score') { earned = !!game.features.hudFeedback && d.multiplier - M.TUNING.score.multiplierPerKill >= FEEL.large; lastK = newest(); }
      else if (type === 'milestone') bursts.push(game.tick);
      else if (type === 'heroHurt') {
        if (d.source !== 'fire' && d.source !== 'poison') {
          hit = game.tick;
          shake(FEEL.small, FEEL.smallTime);
          if (d.hp < hp) lost = { from: hp, to: d.hp, t: game.tick };
        }
        hp = d.hp;
      } else if (type === 'regen' || type === 'enchant') gained();
      else if (type === 'pickup') {
        const now = stock();
        if (d.kind === 'apple' || d.kind === 'chest') { if (h.hp > hp) float('+' + Math.round((h.hp - hp) * 10) / 10 + ' HP', LOOK.heal); }
        if (d.kind === 'ammo' || d.kind === 'chest') {
          const up = Object.keys(now).filter((w) => w in ammoWas && now[w] > ammoWas[w]);
          for (const w of up) refills[w] = game.tick;
          if (up.length) float('+AMMO', LOOK.ammo);
        }
        ammoWas = now;
        gained();
      } else if (type === 'shoot' || type === 'upgrade' || type === 'tntPlaced' || type === 'dispenserPlaced') ammoWas = stock();
    });
    function update() {
      claim(); earned = false; cool();
      bursts = bursts.filter((t) => burstAt(age(t)));
      gained();
      ammoWas = stock();
      const b = M.Hud.boss(game);
      if (!b) trail = null;
      else if (!trail || trail.id !== b.id || b.hp > trail.hp) trail = { id: b.id, hp: b.hp, from: b.hp, t: -1e9 };
      else if (b.hp < trail.hp) {
        const a = age(trail.t);
        // A hit while the segment holds adds to it; one while it shrinks starts over from where it is.
        trail = a < TIME.hold ? { id: b.id, hp: b.hp, from: trail.from, t: trail.t } : { id: b.id, hp: b.hp, from: Math.max(trailNow(), trail.hp), t: game.tick };
      }
      const p = pearl(), c = !!p && p.cooldown > 0;
      if (charging && !c && p) ready = game.tick;
      charging = c;
      floats = floats.filter((f) => live(f.t, TIME.float));
      for (const w in refills) if (!live(refills[w], TIME.refill)) delete refills[w];
      return fx;
    }
    const span = (s, d, k) => !!s && live(s.t, d) && s.to > k * 2 && s.from < k * 2 + 2;
    const fx = {
      game, update, detach: off,
      flashing: (m) => flashes.has(m.id) && live(flashes.get(m.id), FEEL.flash),
      flashCount: () => { cool(); return flashes.size; },
      shake: () => {
        const s = still || game.state !== 'playing' ? null : shakeNow();
        if (!s) return { x: 0, y: 0, amp: 0 };
        const [x, y] = JITTER[(s.seed + Math.floor(age(s.t) / 2)) % JITTER.length];
        return { x: x * s.amp, y: y * s.amp, amp: s.amp };
      },
      bump: () => (live(bump, FEEL.bump) ? 1 : 0),
      large: (k) => { claim(); return large.has(k); },
      bursts: () => bursts.map((t) => burstAt(age(t))).filter(Boolean),
      edge: () => (live(hit, TIME.edge) ? LOOK.edgeAlpha * (1 - age(hit) / TIME.edge) : 0),
      heart: (k) => (lost && span({ from: lost.to, to: lost.from, t: lost.t }, TIME.lost, k) ? LOOK.lost : span(heal, TIME.heal, k) ? LOOK.heal : null),
      trail: (b) => (trail && b && trail.id === b.id ? Math.max(b.hp, trailNow()) : b ? b.hp : 0),
      floats: () => floats.filter((f) => live(f.t, TIME.float)).map((f) => ({ text: f.text, color: f.color, lane: f.lane, rise: Math.round(LOOK.rise * age(f.t) / TIME.float) })),
      dropFloats: (n) => { floats = floats.filter((f) => live(f.t, TIME.float)).slice(n); },
      refilled: (w) => w in refills && live(refills[w], TIME.refill),
      pearl: () => { const p = pearl(); return p ? { key: 'K', ready: p.cooldown <= 0, alpha: p.cooldown > 0 ? LOOK.dim : 1, flash: p.cooldown <= 0 && live(ready, TIME.ready) } : null; },
    };
    return update();
  }
  const byGame = new WeakMap();
  function of(game) {
    let fx = byGame.get(game);
    if (!fx) { fx = attach(game); byGame.set(game, fx); }
    return fx;
  }
  M.Fx = { FEEL, BUTTON, reduceMotion, calm: () => still, bannerEase, button, TIME, LOOK, BAR, ammo, ammoLabel, markers, floatAt, stackAt, keyAt, attach, of };
  if (isNode) module.exports = M;
})();
