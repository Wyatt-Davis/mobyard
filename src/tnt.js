(function () {
  'use strict';
  const isNode = typeof module === 'object' && module.exports && typeof require === 'function';
  if (isNode) { require('./tuning.js'); require('./features.js'); require('./arena.js'); require('./directions.js'); }
  const M = globalThis.Mobyard || (globalThis.Mobyard = {});

  const T = M.TUNING;
  const A = M.Arena;
  const B = M.ENGINE.block;

  const radius = (game) => game.upgrades.biggerBlast ? T.tnt.radius * game.upgrades.biggerBlast.radiusScale : T.tnt.radius;

  function at(game, cx, cy) { return game.tnt.find((t) => t.cx === cx && t.cy === cy) || null; }

  function add(game, cx, cy, fixed) {
    const t = { id: game.nextId++, cx, cy, x: A.center(cx), y: A.center(cy), fixed: !!fixed, lit: false, fuse: 0, litAge: 0 };
    game.tnt.push(t);
    game.arena.setExtra(cx, cy, true);
    return t;
  }

  function init(game) {
    for (const [cx, cy] of game.arena.fixedTnt) add(game, cx, cy, true);
  }

  function cellOccupied(game, cx, cy) {
    const r = M.ENGINE.actorRadius;
    const bx = cx * B, by = cy * B;
    const touches = (a) => {
      const px = Math.max(bx, Math.min(a.x, bx + B)), py = Math.max(by, Math.min(a.y, by + B));
      return Math.hypot(a.x - px, a.y - py) < r;
    };
    if (touches(game.hero)) return true;
    if (game.mobs.some((m) => !m.dead && touches(m))) return true;
    return game.pickups.some((p) => A.toCell(p.x) === cx && A.toCell(p.y) === cy);
  }

  function light(game, t, chain) {
    if (!t || t.lit) return false;
    t.lit = true;
    t.fuse = M.ticks(chain ? T.tnt.chainFuse : T.tnt.fuse);
    t.litAge = 0;
    game.emit('tntLit', { id: t.id, cx: t.cx, cy: t.cy, chain: !!chain });
    return true;
  }

  function lightInRadius(game, x, y, r) {
    for (const t of game.tnt) if (Math.hypot(t.x - x, t.y - y) <= r) light(game, t, true);
  }

  // Shared blast: damages mobs and the hero and lights TNT in range.
  function blast(game, x, y, r, mobDamage, heroDamage, source, skip) {
    game.effects.push({ kind: 'explosion', x, y, age: 0, life: M.ticks(M.ENGINE.explosionTime), radius: r });
    game.emit('explosion', { x, y, radius: r, source });
    if (game.scorches && game.features.hudFeedback) {
      game.scorches.push({ x, y, age: 0, life: M.ticks(M.ENGINE.scorchTime) });
      if (game.scorches.length > M.ENGINE.maxScorch) game.scorches.shift();
    }
    const before = game.kills;
    for (const m of game.mobs) {
      if (m.dead || m === skip) continue;
      if (Math.hypot(m.x - x, m.y - y) <= r) game.damageMob(m, mobDamage, source);
    }
    if (source === 'tnt' && game.run) game.run.tntBlast = Math.max(game.run.tntBlast, game.kills - before);
    lightInRadius(game, x, y, r);
    if (Math.hypot(game.hero.x - x, game.hero.y - y) <= r) return game.damageHero(game.variety ? heroDamage * M.Variety.blast(game) : heroDamage, source);
    return false;
  }

  function update(game) {
    const boom = [];
    for (const t of game.tnt) {
      if (!t.lit) continue;
      t.litAge++;
      if (--t.fuse <= 0) boom.push(t);
    }
    for (const t of boom) {
      game.tnt = game.tnt.filter((o) => o !== t);
      game.arena.setExtra(t.cx, t.cy, false);
      blast(game, t.x, t.y, radius(game), T.tnt.mobDamage, T.tnt.heroDamage, 'tnt');
      if (game.state !== 'playing') return;
    }
  }

  function refill(game) {
    for (const [cx, cy] of game.arena.fixedTnt) {
      if (at(game, cx, cy) || game.arena.blocked(cx, cy) || game.tnt.length >= T.maxTnt || cellOccupied(game, cx, cy)) continue;
      add(game, cx, cy, true);
    }
  }

  function frontCell(hero) {
    const d = M.DIRS[hero.facing];
    return { cx: A.toCell(hero.x) + Math.sign(d.x), cy: A.toCell(hero.y) + Math.sign(d.y) };
  }

  function place(game) {
    const inv = game.inventory.tnt;
    if (!inv || !inv.owned || inv.ammo <= 0) return false;
    if (game.tnt.length >= T.maxTnt) return false;
    const { cx, cy } = frontCell(game.hero);
    if (!game.arena.isFloor(cx, cy) || game.arena.blocked(cx, cy)) return false;
    const inCell = (a) => A.toCell(a.x) === cx && A.toCell(a.y) === cy;
    const actors = [game.hero, ...game.mobs.filter((m) => !m.dead)];
    if (actors.some(inCell) || game.pickups.some(inCell)) return false;
    const t = add(game, cx, cy, false);
    // Actors whose circle only grazes the new block are pushed out of it.
    for (const a of actors) A.resolve(game.arena, a, !!a.inGate);
    game.emit('tntPlaced', { id: t.id, cx, cy });
    M.Weapons.useAmmo(game, 'tnt', 1);
    return true;
  }

  // True when nothing else blocks the line from (x, y) to this TNT block.
  function reachableLine(game, x, y, t) {
    const dx = t.x - x, dy = t.y - y, L = Math.hypot(dx, dy);
    if (L < 1e-9) return true;
    const ux = dx / L, uy = dy / L;
    const hit = A.rayBlock(game.arena, x, y, ux, uy, L);
    if (hit === Infinity) return true;
    const hx = x + ux * hit, hy = y + uy * hit;
    const ex = hx + ux * 0.01, ey = hy + uy * 0.01;
    if (A.toCell(ex) !== t.cx || A.toCell(ey) !== t.cy) return false;
    // Exactly on a corner, a neighbouring blocker also stops the line.
    const bx = A.toCell(hx - ux * 0.01), by = A.toCell(hy - uy * 0.01);
    if (bx !== t.cx && by !== t.cy) {
      if (!game.arena.walkable(t.cx, by, false) || !game.arena.walkable(bx, t.cy, false)) return false;
    }
    return true;
  }

  M.Tnt = { reachableLine, init, add, at, light, blast, update, refill, place, frontCell, cellOccupied, radius, lightInRadius };

  if (isNode) module.exports = M;
})();
