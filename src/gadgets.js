(function () {
  'use strict';
  const isNode = typeof module === 'object' && module.exports && typeof require === 'function';
  if (isNode) { require('./tuning.js'); require('./features.js'); require('./arena.js'); require('./directions.js'); require('./weapons.js'); require('./tnt.js'); require('./pickups.js'); }
  const M = globalThis.Mobyard || (globalThis.Mobyard = {});

  const T = M.TUNING;
  const A = M.Arena;
  const B = M.ENGINE.block;

  // Splash Potion: flies over cover and lands range ahead after flight seconds.
  function throwPotion(game) {
    const inv = game.inventory.potion;
    if (!inv || !inv.owned || inv.ammo <= 0) return false;
    const h = game.hero, s = M.Weapons.stats(game, 'potion'), d = M.DIRS[h.facing];
    const land = M.Pickups.nearestOpen(game, h.x + d.x * s.range, h.y + d.y * s.range);
    const p = { id: game.nextId++, x0: h.x, y0: h.y, x1: land.x, y1: land.y, x: h.x, y: h.y, age: 0, life: M.ticks(s.flight), damage: s.damage, radius: s.splash };
    if (s.variant === 'windCharge') p.knockback = s.knockback;
    game.potions.push(p);
    game.emit('potionThrown', { id: p.id, x: p.x1, y: p.y1 });
    M.Weapons.useAmmo(game, 'potion', 1);
    return true;
  }

  function splash(game, p) {
    const land = M.Pickups.nearestOpen(game, p.x1, p.y1);
    if (p.knockback) {
      game.effects.push({ kind: 'splash', wind: true, x: land.x, y: land.y, age: 0, life: M.ticks(0.4), radius: p.radius });
      game.emit('potionSplash', { x: land.x, y: land.y, radius: p.radius });
      for (const m of game.mobs) {
        const dx = m.x - land.x, dy = m.y - land.y, d = Math.hypot(dx, dy);
        if (m.dead || d > p.radius) continue;
        const L = d || 1, ux = d > 1e-6 ? dx / L : M.DIRS[game.hero.facing].x, uy = d > 1e-6 ? dy / L : M.DIRS[game.hero.facing].y;
        game.damageMob(m, p.damage, 'potion');
        if (!m.dead && m.type !== 'ravager') A.moveActor(game.arena, m, ux * p.knockback, uy * p.knockback, m.inGate);
      }
      return;
    }
    game.effects.push({ kind: 'splash', x: land.x, y: land.y, age: 0, life: M.ticks(M.ENGINE.explosionTime), radius: p.radius });
    game.emit('potionSplash', { x: land.x, y: land.y, radius: p.radius });
    for (const m of game.mobs) if (!m.dead && Math.hypot(m.x - land.x, m.y - land.y) <= p.radius) game.damageMob(m, p.damage, 'potion');
    for (const t of game.tnt) if (Math.hypot(t.x - land.x, t.y - land.y) <= p.radius) M.Tnt.light(game, t, false);
  }

  function placeDispenser(game) {
    const inv = game.inventory.dispenser;
    if (!inv || !inv.owned || inv.ammo <= 0) return false;
    const s = M.Weapons.stats(game, 'dispenser');
    if (game.dispensers.length >= s.maxActive) return false;
    const { cx, cy } = M.Tnt.frontCell(game.hero);
    if (!game.arena.isFloor(cx, cy) || game.arena.blocked(cx, cy)) return false;
    const inCell = (a) => A.toCell(a.x) === cx && A.toCell(a.y) === cy;
    const actors = [game.hero, ...game.mobs.filter((m) => !m.dead)];
    if (actors.some(inCell) || game.pickups.some(inCell)) return false;
    const d = { id: game.nextId++, cx, cy, x: A.center(cx), y: A.center(cy), hp: s.hp, maxHp: s.hp, age: 0, arrows: 0, timer: 0, facing: game.hero.facing, flash: 0 };
    game.dispensers.push(d);
    game.arena.setExtra(cx, cy, true);
    for (const a of actors) A.resolve(game.arena, a, !!a.inGate);
    game.emit('dispenserPlaced', { id: d.id, cx, cy });
    M.Weapons.useAmmo(game, 'dispenser', 1);
    return true;
  }

  // Point just outside the dispenser's own cell along a unit direction.
  function muzzle(d, ux, uy) {
    const t = (B / 2) / Math.max(Math.abs(ux), Math.abs(uy)) + 0.05;
    return { x: d.x + ux * t, y: d.y + uy * t, t };
  }

  function findTarget(game, d, range) {
    let best = null, bd = range;
    for (const m of game.mobs) {
      if (m.dead) continue;
      const dx = m.x - d.x, dy = m.y - d.y, L = Math.hypot(dx, dy);
      if (L > bd || L < 1e-6) continue;
      const ux = dx / L, uy = dy / L, o = muzzle(d, ux, uy);
      if (o.t >= L) continue;
      if (!A.lineClear(game.arena, o.x, o.y, m.x, m.y)) continue;
      bd = L; best = { m, ux, uy, o };
    }
    return best;
  }

  // A melee mob within meleeRange hits the dispenser at its normal cooldown.
  function meleeHits(game, d, s) {
    for (const m of game.mobs) {
      if (m.dead || m.inGate || m.stagger > 0 || m.cooldown > 0 || m.mode === 'windup' || m.mode === 'charge') continue;
      const ms = M.Mobs.stats(m.type);
      if (ms.attack !== 'melee') continue;
      const dx = d.x - m.x, dy = d.y - m.y;
      if (Math.hypot(dx, dy) > s.meleeRange) continue;
      if (!M.Tnt.reachableLine(game, m.x, m.y, d)) continue;
      m.cooldown = M.ticks(ms.cooldown);
      m.attackAnim = M.ticks(M.ENGINE.attackFrame);
      m.facing = M.nearestDir(dx, dy);
      d.hp = Math.max(0, d.hp - ms.damage);
      game.emit('dispenserHit', { id: d.id, hp: d.hp });
      if (d.hp <= 0) return;
    }
  }

  function update(game) {
    if (game.potions.length) {
      const keep = [];
      for (const p of game.potions) {
        p.age++;
        const k = Math.min(1, p.age / p.life);
        p.x = p.x0 + (p.x1 - p.x0) * k; p.y = p.y0 + (p.y1 - p.y0) * k;
        if (p.age >= p.life) splash(game, p); else keep.push(p);
      }
      game.potions = keep;
    }
    if (!game.dispensers.length) return;
    const s = M.Weapons.stats(game, 'dispenser');
    const keep = [];
    for (const d of game.dispensers) {
      d.age++;
      if (d.flash > 0) d.flash--;
      if (d.timer > 0) d.timer--;
      meleeHits(game, d, s);
      if (d.hp > 0 && d.timer <= 0 && d.arrows < s.maxArrows) {
        const tg = findTarget(game, d, s.range);
        if (tg) {
          const dir = M.nearestDir(tg.ux, tg.uy);
          d.facing = dir;
          d.flash = M.ticks(M.ENGINE.attackFrame);
          game.projectiles.push({
            id: game.nextId++, kind: 'arrow', owner: 'hero', weapon: 'dispenser',
            x: tg.o.x, y: tg.o.y, dir, ux: tg.ux, uy: tg.uy,
            speed: T.weapons.bow.speed, damage: s.damage, left: T.weapons.bow.range, pierce: 1, hit: [],
          });
          d.arrows++;
          d.timer = M.ticks(s.fireInterval);
          game.emit('dispenserShot', { id: d.id, target: tg.m.id });
        }
      }
      if (d.hp <= 0 || d.arrows >= s.maxArrows || d.age >= M.ticks(s.lifetime)) {
        game.arena.setExtra(d.cx, d.cy, false);
        game.effects.push({ kind: 'poof', x: d.x, y: d.y, age: 0, life: M.ticks(M.ENGINE.poofTime) });
        game.emit('dispenserRemoved', { id: d.id });
        continue;
      }
      keep.push(d);
    }
    game.dispensers = keep;
  }

  M.Gadgets = { throwPotion, placeDispenser, update, findTarget, muzzle };
  if (isNode) module.exports = M;
})();
