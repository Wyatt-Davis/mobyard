(function () {
  'use strict';
  const isNode = typeof module === 'object' && module.exports && typeof require === 'function';
  if (isNode) { require('./tuning.js'); require('./features.js'); require('./arena.js'); }
  const M = globalThis.Mobyard || (globalThis.Mobyard = {});

  const T = M.TUNING;
  const P = T.pickups;
  const A = M.Arena;
  const B = M.ENGINE.block;

  const open = (game, cx, cy) => game.arena.isFloor(cx, cy) && !game.arena.blocked(cx, cy);
  const taken = (game, cx, cy) => game.pickups.some((p) => A.toCell(p.x) === cx && A.toCell(p.y) === cy);

  function gateDistance(cx, cy, gates = A.LAYOUT.gates) {
    let best = Infinity;
    for (const g of gates) {
      const dx = Math.max(g.x0 - cx, 0, cx - g.x1), dy = Math.max(g.y0 - cy, 0, cy - g.y1);
      best = Math.min(best, Math.hypot(dx, dy));
    }
    return best;
  }

  function reachableCells(game) {
    const h = game.hero;
    const seen = A.reachable(game.arena, A.toCell(h.x), A.toCell(h.y));
    const out = [];
    for (let cy = 0; cy < A.H; cy++) for (let cx = 0; cx < A.W; cx++) {
      if (seen[cy * A.W + cx] && open(game, cx, cy)) out.push({ cx, cy, d: Math.hypot(A.center(cx) - h.x, A.center(cy) - h.y) / B });
    }
    return out;
  }

  function weaponCandidates(game) {
    const W = P.weapon;
    return reachableCells(game).filter((c) => c.d >= W.minBlocks && c.d <= W.maxBlocks && gateDistance(c.cx, c.cy, game.arena.gates) >= W.gateBlocks && !taken(game, c.cx, c.cy));
  }

  function weaponCell(game) {
    const cands = weaponCandidates(game);
    let cell;
    if (cands.length) cell = cands[game.rng.int(cands.length)];
    else {
      const all = reachableCells(game).filter((c) => !taken(game, c.cx, c.cy));
      const pool = all.length ? all : reachableCells(game);
      cell = pool.sort((a, b) => a.d - b.d)[0];
    }
    return cell;
  }

  function dropWeapon(game, weapon) {
    const cell = weaponCell(game);
    const p = { id: game.nextId++, kind: 'weapon', weapon, x: A.center(cell.cx), y: A.center(cell.cy), age: 0, life: Infinity };
    game.pickups.push(p);
    game.notice('NEW WEAPON DROPPED: ' + M.Weapons.of(game, weapon).name.toUpperCase() + ' (' + M.Weapons.hotbarPos(weapon) + ')');
    game.emit('weaponDropped', { weapon, x: p.x, y: p.y });
    return p;
  }

  function nearestOpen(game, x, y) {
    const cx = A.toCell(x), cy = A.toCell(y);
    if (open(game, cx, cy)) return { x, y };
    let best = null, bd = Infinity;
    for (let j = 0; j < A.H; j++) for (let i = 0; i < A.W; i++) {
      if (!open(game, i, j)) continue;
      const d = Math.hypot(A.center(i) - x, A.center(j) - y);
      if (d < bd) { bd = d; best = { x: A.center(i), y: A.center(j) }; }
    }
    return best;
  }

  const C = T.expansion.chest;
  function spawnChest(game, x, y) {
    let pos;
    if (x === undefined) { const c = weaponCell(game); pos = { x: A.center(c.cx), y: A.center(c.cy) }; }
    else pos = nearestOpen(game, x, y);
    const p = { id: game.nextId++, kind: 'chest', x: pos.x, y: pos.y, age: 0, life: M.ticks(C.lifetime) };
    game.pickups.push(p);
    game.emit('chestSpawned', { id: p.id, x: p.x, y: p.y });
    return p;
  }

  const dropCount = (game) => game.pickups.filter((p) => p.kind !== 'weapon' && p.kind !== 'chest').length;

  function spawnDrop(game, kind, x, y) {
    if (dropCount(game) >= P.maxOnFloor) return null;
    const pos = nearestOpen(game, x, y);
    const p = { id: game.nextId++, kind, x: pos.x, y: pos.y, age: 0, life: M.ticks(P[kind].lifetime) };
    game.pickups.push(p);
    game.emit('drop', { kind, x: p.x, y: p.y });
    return p;
  }

  function onKill(game, x, y) {
    const roll = game.rng.next();
    const ownsLimited = M.Weapons.limitedOwned(game).length > 0;
    const k = (game.variety ? M.Variety.drops(game) : 1) * (game.curses && game.curses.includes('famine') ? T.progression.curses.famine.drops : 1);
    if (roll < P.ammo.chance * k) {
      if (ownsLimited) return spawnDrop(game, 'ammo', x, y);
      return null;
    }
    if (roll < (P.ammo.chance + P.apple.chance) * k) return spawnDrop(game, 'apple', x, y);
    return null;
  }

  function collect(game, p) {
    const h = game.hero;
    if (p.kind === 'weapon') {
      M.Weapons.grant(game, p.weapon);
      game.emit('weaponCollected', { weapon: p.weapon });
    } else if (p.kind === 'ammo') {
      for (const w of M.Weapons.limitedOwned(game)) {
        const max = M.Weapons.maxAmmo(game, w);
        const inv = game.inventory[w];
        inv.ammo = Math.min(max, inv.ammo + Math.ceil(max * P.ammo.refill - 1e-9));
      }
    } else if (p.kind === 'chest') {
      for (const w of M.Weapons.limitedOwned(game)) game.inventory[w].ammo = M.Weapons.maxAmmo(game, w);
      h.hp = Math.min(M.Progression.cap(game, C.healCap), h.hp + (game.heroKind && game.heroKind.chestHeal || C.heal));
      if (game.run) game.run.chests++;
      game.emit('chest', { hp: h.hp });
    } else if (p.kind === 'apple') {
      if (h.hp >= h.maxHp) return false;
      h.hp = Math.min(M.Progression.cap(game, P.apple.healCap), h.hp + P.apple.heal);
    }
    game.emit('pickup', { kind: p.kind, weapon: p.weapon });
    return true;
  }

  function update(game) {
    const h = game.hero;
    const keep = [];
    for (const p of game.pickups) {
      p.age++;
      if (p.age >= p.life) continue;
      if (Math.hypot(p.x - h.x, p.y - h.y) <= (game.mods ? game.mods.radius : P.radius) && collect(game, p)) continue;
      keep.push(p);
    }
    game.pickups = keep;
  }

  const blinking = (p) => p.kind !== 'weapon' && p.life - p.age <= M.ticks((p.kind === 'chest' ? C : P[p.kind]).blink);

  // Drop bob (§2.11): sine ±3 px over 2 s; drawing only, never position or hitbox.
  const BOB = Object.freeze({ amp: 3, period: 2 });
  const bob = (t, phase) => BOB.amp * Math.sin(2 * Math.PI * t / BOB.period + phase);
  M.Pickups = { BOB, bob, spawnChest, dropWeapon, weaponCandidates, reachableCells, gateDistance, spawnDrop, onKill, update, collect, nearestOpen, blinking, dropCount };

  if (isNode) module.exports = M;
})();
