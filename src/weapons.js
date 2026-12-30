(function () {
  'use strict';
  const isNode = typeof module === 'object' && module.exports && typeof require === 'function';
  if (isNode) { require('./tuning.js'); require('./features.js'); require('./arena.js'); require('./directions.js'); }
  const M = globalThis.Mobyard || (globalThis.Mobyard = {});

  const T = M.TUNING;
  const A = M.Arena;
  const X = T.expansion;
  const BASE = Object.assign({}, T.weapons);
  for (const w of Object.keys(X.weapons)) if (M.FEATURES[w]) BASE[w] = X.weapons[w];
  const base = (w) => BASE[w];
  // Variants keep their slot's key, so milestones, upgrades and enchantments carry over.
  const PV = (T.progression && T.progression.variants) || {};
  const VARIANTS = {};
  if (PV.mace) VARIANTS.mace = Object.assign({}, BASE.sword, PV.mace, { name: 'Mace', range: PV.mace.reach, variant: 'mace' });
  if (PV.trident) VARIANTS.trident = Object.assign({}, BASE.crossbow, PV.trident, { name: 'Trident', pierce: Infinity, variant: 'trident' });
  if (PV.windCharge && BASE.potion) VARIANTS.windCharge = Object.assign({}, BASE.potion, PV.windCharge, { name: 'Wind Charge', splash: PV.windCharge.radius, variant: 'windCharge' });
  const of = (game, w) => (game && game.variants && game.variants[w]) || BASE[w];
  const variantOf = (game, w) => (game && game.variants && game.variants[w] ? game.variants[w].variant : null);
  function variants(list) {
    const out = {};
    for (const id of list || []) { const v = VARIANTS[id]; if (v) out[ORDER[v.slot - 1]] = v; }
    return out;
  }
  const ORDER = Object.keys(BASE).sort((a, b) => BASE[a].slot - BASE[b].slot);
  // MY8 hotbar: display order follows unlock order; internal slot keys keep their meaning.
  const HOTBAR = Object.freeze(['bow', 'sword', 'potion', 'crossbow', 'dispenser', 'tnt']);
  const hotbarPos = (w) => HOTBAR.indexOf(w) + 1;
  // MY-136, MY-141 mouse wheel: one step per discrete notch and one per stream (a trackpad flick or a smooth-scroll burst).
  const WHEEL = Object.freeze({ mac: 4.000244140625, notch: 40, tickMin: 20, follow: 50, followMax: 200, step: 12, gap: 130,
    decay: 0.5, rise: 2, share: 0.35, floor: 2.5, small: 24, short: 16, pause: 50, pauseX: 3, pauseN: 6, frame: 25, spinMin: 8, creep: 3, creepStep: 20 });
  // Chrome divides wheel deltas by its page zoom.
  const ZOOMS = [0.8, 0.9, 1.1, 1.25, 1.5, 0.5, 0.67, 2 / 3, 0.75, 1.75, 2, 2.5, 3];
  const macStep = (a, zoomed) => {
    if (Number.isInteger(a)) return false;
    const n = Math.round(a / WHEEL.mac);
    if (n >= 1 && Math.abs(a - n * WHEEL.mac) < 0.0001 + a * 2e-6) return true;
    return zoomed && ZOOMS.some((z) => Math.abs(a - WHEEL.mac / z) < 0.00002);
  };
  function createWheel() {
    let last = -Infinity, notchAt = -Infinity, notchDir = 0, notchSize = 0, spin = false;
    let stream, dir, acc, locked, peak, low, back, hist, count, beat;
    const clear = () => { stream = false; dir = 0; acc = 0; locked = false; peak = 0; low = 0; back = 0; hist = []; count = 0; beat = 0; };
    clear();
    const lock = (s, a, top = a) => { dir = s; locked = true; peak = top; low = top; back = 0; hist = [a]; };
    const small = () => peak <= WHEEL.small && count <= WHEEL.short;
    function feed(d, mode, now, ticks, dpr) {
      if (!Number.isFinite(d) || d === 0) return 0;
      const s = Math.sign(d), a = Math.abs(d), since = now - last, after = now - notchAt;
      if (since > WHEEL.gap) clear();
      // A pause well beyond a short burst's own cadence ends that burst.
      else if (locked && (small() || (count <= WHEEL.short && hist[hist.length - 1] <= peak * WHEEL.decay)) && count >= WHEEL.pauseN && since >= WHEEL.pause && since >= beat * WHEEL.pauseX) clear();
      last = now;
      const t = Math.abs(ticks || 0);
      // macOS reports three ticks per pixel for mouse and trackpad alike, and a synthetic event one.
      // Automated input stamps 120 ticks on every event, so ticks alone don't make a small or mid-stream event a notch.
      const whole = t >= 120 && t % 120 === 0 && Math.abs(t - 3 * a) > 1 && Math.abs(t - a) > 1 && a >= WHEEL.tickMin;
      const mac = mode !== 1 && mode !== 2 && macStep(a, !stream);
      let discrete = mode === 1 || mode === 2 || mac;
      // Accelerated macOS deltas follow the slow notch's signature and are no fixed multiple of it.
      if (spin && after <= WHEEL.followMax && a >= WHEEL.spinMin) discrete = true;
      if (!discrete && !stream) {
        const big = a >= Math.max(24, Math.min(WHEEL.notch, 48 / (dpr > 1 ? dpr : 1)));
        // A run that opens under 40 px and changes size a frame later is a swipe, even on a high-density screen.
        const swipe = after < WHEEL.frame && s === notchDir && notchSize < WHEEL.notch && a !== notchSize && !whole;
        if (swipe) { stream = true; count = 2; beat = since; lock(s, a, Math.max(a, notchSize)); hist = [notchSize, a]; notchAt = -Infinity; return 0; }
        if (whole && (since >= WHEEL.follow || a === notchSize || a >= WHEEL.notch)) discrete = true;
        else if (big || (after <= WHEEL.followMax && since >= WHEEL.follow)) discrete = true;
        // Small deltas right behind a large one: that one opened a stream and has already stepped.
        else if (after <= WHEEL.gap && s === notchDir) { stream = true; count = 2; beat = since; lock(s, a, notchSize); hist = [notchSize, a]; return 0; }
      }
      if (discrete) { spin = mac || (spin && after <= WHEEL.followMax); clear(); notchAt = now; notchDir = s; notchSize = a; return s; }
      if (stream) beat = count > 1 ? beat * 0.7 + since * 0.3 : since;
      stream = true; notchAt = -Infinity; spin = false; count++;
      if (!locked) {
        if (s !== dir) { dir = s; acc = 0; peak = 0; }
        acc += a; peak = Math.max(peak, a);
        // A creep of 1-3 px events needs a little more travel.
        if (acc < (peak <= WHEEL.creep ? WHEEL.creepStep : WHEEL.step)) return 0;
        lock(s, a, peak);
        return s;
      }
      if (s !== dir) {
        back += a;
        if (back < WHEEL.step) return 0;
        lock(s, a); count = 1;
        return s;
      }
      back = 0;
      hist.push(a); if (hist.length > 3) hist.shift();
      const n = hist.length, b = hist[n - 2];
      // Judge levels held over several events, so one brief dip or spike changes nothing.
      const held = Math.min(a, b), mean = (a + b) / 2;
      if (low <= peak * WHEEL.decay && held >= Math.max(low * WHEEL.rise, peak * WHEEL.share, WHEEL.floor)) {
        lock(s, a, a); hist = [b, a]; count = 2;
        return s;
      }
      if (mean > peak) peak = low = mean;
      else {
        const dip = small() ? Math.max(a, b) : n > 2 ? Math.max(a, b, hist[0]) : Infinity;
        if (dip < low) low = dip;
      }
      return 0;
    }
    return {
      add(deltaY, mode, now) { return feed(deltaY, mode, now, 0, 1); },
      event(e, now) {
        if (e.ctrlKey) return 0;
        const x = e.deltaX || 0, y = e.deltaY || 0, wide = Math.abs(x) > Math.abs(y);
        if (wide && !e.shiftKey) return 0;
        return feed(wide ? x : y, e.deltaMode, now, wide ? e.wheelDeltaX : e.wheelDeltaY, e.devicePixelRatio || 1);
      },
      reset() { clear(); last = notchAt = -Infinity; notchDir = notchSize = 0; spin = false; },
    };
  }
  const UPGRADE_NAMES = { fasterFire: 'FASTER FIRE', moreDamage: 'MORE DAMAGE', moreAmmo: 'MORE AMMO', multishot: 'MULTISHOT', biggerBlast: 'BIGGER BLAST',
    lingeringSplash: 'LINGERING SPLASH', quickDispense: 'QUICK DISPENSE' };
  // §2.8 and §2.13 milestones as one ordered list.
  const MILESTONES = T.milestones.concat(X.milestones.filter((m) => (m.weapon ? [m.weapon] : m.weapons).every((w) => BASE[w])))
    .map((m) => {
      const more = m.upgrade && X.sharedUpgrades[m.upgrade];
      return more ? Object.assign({}, m, { weapons: m.weapons.concat(more.filter((w) => BASE[w])) }) : m;
    })
    .sort((a, b) => a.at - b.at);

  // Earliest distance along a unit ray where it enters a circle.
  function rayCircle(x, y, ux, uy, cx, cy, r) {
    const fx = cx - x, fy = cy - y;
    const t = fx * ux + fy * uy;
    const d2 = fx * fx + fy * fy - t * t;
    if (d2 > r * r) return Infinity;
    const off = Math.sqrt(r * r - d2);
    if (t + off < 0) return Infinity;
    return Math.max(0, t - off);
  }

  const up = (game, name, w) => { const u = game.upgrades[name]; return u && u.weapons.includes(w) ? u : null; };
  function stats(game, w) {
    const b = of(game, w);
    const ff = up(game, 'fasterFire', w), md = up(game, 'moreDamage', w);
    const s = Object.assign({}, b, {
      cooldown: b.cooldown * (ff ? ff.cooldownScale : 1) * (game.variety ? M.Variety.cooldown(game) : 1),
      damage: b.damage === null ? null : b.damage * (md ? md.damageScale : 1),
    });
    const ls = up(game, 'lingeringSplash', w), qd = up(game, 'quickDispense', w);
    if (ls) s.splash = b.splash * ls.splashScale;
    if (qd) { s.fireInterval = b.fireInterval * qd.fireIntervalScale; s.lifetime = b.lifetime * qd.lifetimeScale; }
    return s;
  }
  function maxAmmo(game, w) {
    const ma = up(game, 'moreAmmo', w);
    const a = of(game, w).ammo;
    return ma ? Math.ceil(a * ma.ammoScale - 1e-9) : a;
  }
  const usable = (game, w) => !!(game.inventory[w] && game.inventory[w].owned && game.inventory[w].ammo > 0);
  const limitedOwned = (game) => ORDER.filter((w) => w !== 'bow' && game.inventory[w] && game.inventory[w].owned);

  function createInventory() {
    const inv = {};
    for (const w of ORDER) inv[w] = { owned: w === 'bow', ammo: w === 'bow' ? Infinity : 0, order: w === 'bow' ? 0 : -1 };
    return inv;
  }

  function grant(game, w) {
    const inv = game.inventory[w];
    inv.owned = true;
    inv.ammo = maxAmmo(game, w);
    inv.order = ++game.collectedCount;
    game.hero.weapon = w;
  }

  function select(game, w) {
    if (!usable(game, w)) return false;
    if (game.hero.weapon !== w) {
      game.hero.weapon = w;
      game.emit('weaponSelected', { weapon: w });
    }
    return true;
  }

  function cycle(game, step) {
    const list = HOTBAR.filter((w) => usable(game, w));
    const i = list.indexOf(game.hero.weapon);
    return select(game, list[(i + step + list.length) % list.length]);
  }

  function useAmmo(game, w, n) {
    const inv = game.inventory[w];
    if (inv.ammo === Infinity) return;
    inv.ammo = Math.max(0, inv.ammo - n);
    if (inv.ammo === 0 && game.hero.weapon === w) game.hero.weapon = 'bow';
  }

  function applyUpgrade(game, ms) {
    game.upgrades[ms.upgrade] = ms;
    if (ms.refill) for (const w of ms.weapons) if (game.inventory[w].owned) game.inventory[w].ammo = maxAmmo(game, w);
    game.notice('UPGRADE: ' + UPGRADE_NAMES[ms.upgrade]);
    game.emit('upgrade', { upgrade: ms.upgrade });
  }

  function shoot(game, hero, w, kind, angles) {
    const s = stats(game, w);
    const d = M.DIRS[hero.facing];
    const base = Math.atan2(d.y, d.x);
    for (const deg of angles) {
      const a = base + deg * Math.PI / 180;
      const ux = deg === 0 ? d.x : Math.cos(a), uy = deg === 0 ? d.y : Math.sin(a);
      game.projectiles.push({
        id: game.nextId++, kind, owner: 'hero', weapon: w,
        x: hero.x, y: hero.y, dir: M.nearestDir(ux, uy), ux, uy,
        speed: s.speed, damage: s.damage, left: s.range, pierce: s.pierce, hit: [],
      });
    }
  }

  function inArc(hero, x, y, range, arc) {
    const dx = x - hero.x, dy = y - hero.y, L = Math.hypot(dx, dy);
    if (L > range) return false;
    if (L < 1e-6) return true;
    const d = M.DIRS[hero.facing];
    return (dx * d.x + dy * d.y) / L >= Math.cos(arc / 2 * Math.PI / 180) - 1e-9;
  }

  const WEAPONS = {
    bow: {
      fire(game, hero) { shoot(game, hero, 'bow', 'arrow', [0]); return true; },
    },
    sword: {
      fire(game, hero) {
        const s = stats(game, 'sword');
        for (const m of game.mobs) {
          if (m.dead || !inArc(hero, m.x, m.y, s.range, s.arc)) continue;
          if (!A.lineClear(game.arena, hero.x, hero.y, m.x, m.y)) continue;
          const dx = m.x - hero.x, dy = m.y - hero.y, L = Math.hypot(dx, dy) || 1;
          game.damageMob(m, s.damage, 'sword');
          if (game.variety) M.Variety.onHit(game, m, 'sword', dx / L, dy / L);
          if (!m.dead && m.type !== 'ravager') A.moveActor(game.arena, m, dx / L * s.knockback, dy / L * s.knockback, m.inGate);
        }
        for (const t of game.tnt) {
          if (inArc(hero, t.x, t.y, s.range, s.arc) && M.Tnt.reachableLine(game, hero.x, hero.y, t)) M.Tnt.light(game, t, false);
        }
        if (s.variant === 'mace') game.effects.push({ kind: 'maceSwing', x: hero.x, y: hero.y, dir: hero.facing, age: 0, life: M.ticks(0.15) });
        useAmmo(game, 'sword', 1);
        return true;
      },
    },
    crossbow: {
      fire(game, hero) {
        const ms = up(game, 'multishot', 'crossbow');
        const trident = variantOf(game, 'crossbow') === 'trident', from = game.projectiles.length;
        shoot(game, hero, 'crossbow', trident ? 'trident' : 'bolt', ms ? ms.angles : [0]);
        if (trident) for (let i = from; i < game.projectiles.length; i++) game.projectiles[i].back = false;
        useAmmo(game, 'crossbow', ms ? ms.ammoCost : 1);
        return true;
      },
    },
    tnt: {
      fire(game) { return M.Tnt.place(game); },
    },
    potion: {
      fire(game) { return M.Gadgets.throwPotion(game); },
    },
    dispenser: {
      fire(game) { return M.Gadgets.placeDispenser(game); },
    },
  };

  // Out to its range or cover, then straight back to the hero. Each mob is hit once each way.
  function updateTrident(game, p, dt, r) {
    const h = game.hero;
    let step = p.speed * dt;
    if (p.back) {
      const dx = h.x - p.x, dy = h.y - p.y, L = Math.hypot(dx, dy);
      if (L <= step) { p.x = h.x; p.y = h.y; game.emit('projectileStop', { x: p.x, y: p.y, reason: 'caught' }); return false; }
      p.ux = dx / L; p.uy = dy / L; p.dir = M.nearestDir(p.ux, p.uy);
    } else step = Math.min(step, p.left);
    const wall = p.back ? Infinity : A.rayBlock(game.arena, p.x, p.y, p.ux, p.uy, step);
    const reach = Math.min(step, wall);
    const hits = [];
    for (const m of game.mobs) {
      if (m.dead || p.hit.includes(m.id)) continue;
      const t = rayCircle(p.x, p.y, p.ux, p.uy, m.x, m.y, r);
      if (t <= reach && t < wall) hits.push([t, m]);
    }
    hits.sort((a, b) => a[0] - b[0] || a[1].id - b[1].id);
    for (const [, m] of hits) {
      p.hit.push(m.id);
      game.damageMob(m, p.damage, p.weapon);
      if (game.variety) M.Variety.onHit(game, m, p.weapon, p.ux, p.uy);
    }
    p.x += p.ux * reach; p.y += p.uy * reach;
    if (p.back) return true;
    p.left -= reach;
    if (wall <= step) {
      if (game.tnt.length) {
        let tnt = M.Tnt.at(game, A.toCell(p.x + p.ux * 0.01), A.toCell(p.y + p.uy * 0.01));
        if (!tnt) for (const ox of [-0.01, 0.01]) for (const oy of [-0.01, 0.01]) tnt = tnt || M.Tnt.at(game, A.toCell(p.x + ox), A.toCell(p.y + oy));
        if (tnt) M.Tnt.light(game, tnt, false);
      }
    }
    if (wall <= step || p.left <= 1e-9) {
      p.back = true; p.hit = [];
      p.ux = -p.ux; p.uy = -p.uy; p.dir = M.nearestDir(p.ux, p.uy);
      game.emit('tridentReturn', { id: p.id, x: p.x, y: p.y, reason: wall <= step ? 'block' : 'range' });
    }
    return true;
  }

  function updateProjectiles(game) {
    const dt = 1 / M.ENGINE.tickHz;
    const r = M.ENGINE.actorRadius;
    const keep = [];
    for (const p of game.projectiles) {
      if (p.kind === 'trident') { if (updateTrident(game, p, dt, r)) keep.push(p); continue; }
      const step = Math.min(p.speed * dt, p.left);
      const wall = A.rayBlock(game.arena, p.x, p.y, p.ux, p.uy, step);
      const reach = Math.min(step, wall);
      if (p.owner === 'mob') {
        const h = game.hero;
        const t = rayCircle(p.x, p.y, p.ux, p.uy, h.x, h.y, r);
        if (t <= reach && t < wall) {
          if (game.damageHero(p.damage, p.weapon) && p.venom) M.Variety.venom(game);
          if (game.state !== 'playing') return;
          if (p.kind === 'skull') M.Hazards.impact(game, p.x + p.ux * t, p.y + p.uy * t);
          continue;
        }
        if (wall <= step) {
          if (p.kind === 'skull') M.Hazards.impact(game, p.x + p.ux * wall, p.y + p.uy * wall);
          continue;
        }
        p.x += p.ux * step; p.y += p.uy * step;
        p.left -= step;
        if (p.left > 1e-9) keep.push(p);
        else if (p.kind === 'skull') M.Hazards.impact(game, p.x, p.y);
        continue;
      }
      const hits = [];
      for (const m of game.mobs) {
        if (m.dead || p.hit.includes(m.id)) continue;
        const t = rayCircle(p.x, p.y, p.ux, p.uy, m.x, m.y, r);
        if (t <= reach && t < wall) hits.push([t, m]);
      }
      hits.sort((a, b) => a[0] - b[0] || a[1].id - b[1].id);
      let done = false;
      for (const [t, m] of hits) {
        p.hit.push(m.id);
        game.damageMob(m, p.damage, p.weapon);
        if (game.variety) M.Variety.onHit(game, m, p.weapon, p.ux, p.uy);
        if (p.hit.length >= p.pierce) {
          p.x += p.ux * t; p.y += p.uy * t;
          done = true;
          break;
        }
      }
      if (done) continue;
      if (wall <= step) {
        p.x += p.ux * wall; p.y += p.uy * wall;
        if (game.tnt.length && p.weapon !== 'dispenser') {
          const ex = p.x + p.ux * 0.01, ey = p.y + p.uy * 0.01;
          const cx = A.toCell(ex), cy = A.toCell(ey);
          let tnt = M.Tnt.at(game, cx, cy);
          if (!tnt) {
            // Corner contact: check the cells touching the stop point.
            for (const ox of [-0.01, 0.01]) for (const oy of [-0.01, 0.01]) tnt = tnt || M.Tnt.at(game, A.toCell(p.x + ox), A.toCell(p.y + oy));
          }
          if (tnt) M.Tnt.light(game, tnt, false);
        }
        game.emit('projectileStop', { x: p.x, y: p.y, reason: 'block' });
        continue;
      }
      p.x += p.ux * step; p.y += p.uy * step;
      p.left -= step;
      if (p.left <= 1e-9) {
        game.emit('projectileStop', { x: p.x, y: p.y, reason: 'range' });
        continue;
      }
      keep.push(p);
    }
    game.projectiles = keep;
  }

  const milestoneName = (ms, game) => (ms.weapon ? of(game, ms.weapon).name.toUpperCase() : UPGRADE_NAMES[ms.upgrade]);
  const nextMilestone = (game) => MILESTONES.find((ms) => !game.score.reached.includes(ms.at)) || null;
  M.Weapons = { HOTBAR, hotbarPos, createWheel, VARIANTS, of, variantOf, variants, WEAPONS, ORDER, base, MILESTONES, milestoneName, nextMilestone, updateProjectiles, rayCircle, stats, maxAmmo, usable, limitedOwned, createInventory,
    grant, select, cycle, useAmmo, applyUpgrade, inArc };

  if (isNode) module.exports = M;
})();
