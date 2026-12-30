(function () {
  'use strict';
  const isNode = typeof module === 'object' && module.exports && typeof require === 'function';
  if (isNode) { require('./tuning.js'); require('./features.js'); require('./arena.js'); require('./directions.js'); }
  const M = globalThis.Mobyard || (globalThis.Mobyard = {});

  const A = M.Arena;
  const P = M.TUNING.progression;
  const HZ = P.hazards, BO = P.bosses;
  const dt = 1 / M.ENGINE.tickHz;

  // Baked from hazards_a28: [cell_x, cell_y, type, variant, phase].
  const CELLS = {
    open: [],
    rooms: [[7,4,"cobweb",0,0],[8,4,"cobweb",2,0],[8,5,"cobweb",3,0],[9,5,"cobweb",2,0],[9,6,"cobweb",1,0],[10,6,"cobweb",0,0],[30,7,"cobweb",3,0],[31,7,"cobweb",0,0],[31,8,"cobweb",0,0],[32,8,"cobweb",1,0],[32,9,"cobweb",2,0],[33,8,"cobweb",3,0],[21,7,"cobweb",2,0],[22,7,"cobweb",3,0],[22,8,"cobweb",3,0],[23,8,"cobweb",1,0],[23,9,"cobweb",2,0],[24,8,"cobweb",2,0],[6,15,"cobweb",3,0],[7,15,"cobweb",2,0],[7,16,"cobweb",3,0],[8,16,"cobweb",3,0],[8,17,"cobweb",0,0],[7,17,"cobweb",0,0],[31,16,"cobweb",2,0],[32,16,"cobweb",2,0],[32,17,"cobweb",3,0],[33,17,"cobweb",3,0],[33,18,"cobweb",1,0],[31,17,"cobweb",2,0],[8,24,"cobweb",2,0],[9,24,"cobweb",0,0],[9,25,"cobweb",2,0],[10,25,"cobweb",1,0],[10,26,"cobweb",0,0],[9,26,"cobweb",1,0],[16,25,"cobweb",3,0],[17,25,"cobweb",2,0],[17,26,"cobweb",3,0],[18,26,"cobweb",3,0],[18,27,"cobweb",0,0],[17,27,"cobweb",0,0]],
    heavy: [],
    nether: [[12,5,"soulSand",3,0],[13,5,"soulSand",2,0],[13,6,"soulSand",0,0],[14,6,"soulSand",0,0],[12,6,"soulSand",0,0],[11,6,"soulSand",0,0],[24,8,"magma",2,0],[25,8,"magma",3,1],[25,9,"magma",2,2],[23,9,"magma",2,0],[24,9,"magma",0,1],[23,14,"soulSand",1,0],[24,14,"soulSand",3,0],[24,15,"soulSand",1,0],[25,15,"soulSand",0,0],[25,14,"soulSand",1,0],[26,15,"soulSand",3,0],[10,18,"magma",0,0],[11,18,"magma",2,1],[11,19,"magma",2,2],[12,19,"magma",0,3],[12,18,"magma",3,2],[21,26,"soulSand",2,0],[22,26,"soulSand",2,0],[22,27,"soulSand",3,0],[23,27,"soulSand",3,0],[21,27,"soulSand",2,0],[23,26,"soulSand",2,0],[27,22,"magma",3,1],[28,22,"magma",3,2],[27,23,"magma",3,2],[28,23,"magma",1,3],[26,23,"magma",2,1],[12,24,"soulSand",3,0],[13,24,"soulSand",1,0],[13,25,"soulSand",2,0],[14,25,"soulSand",1,0],[12,25,"soulSand",3,0],[34,5,"magma",1,3],[35,5,"magma",0,0],[34,6,"magma",0,0],[35,6,"magma",3,1]],
    end: [[8,10,"chorus",2,0],[9,10,"chorus",1,0],[9,11,"chorus",0,0],[10,11,"chorus",3,0],[10,12,"chorus",2,0],[9,12,"chorus",2,0],[19,9,"chorus",1,0],[20,9,"chorus",3,0],[20,10,"chorus",2,0],[21,10,"chorus",1,0],[19,10,"chorus",3,0],[30,11,"chorus",3,0],[31,11,"chorus",3,0],[31,12,"chorus",3,0],[32,12,"chorus",0,0],[30,12,"chorus",2,0],[32,11,"chorus",3,0],[8,19,"chorus",3,0],[9,19,"chorus",1,0],[9,20,"chorus",3,0],[10,20,"chorus",2,0],[8,20,"chorus",0,0],[28,19,"chorus",3,0],[29,19,"chorus",1,0],[29,20,"chorus",3,0],[30,20,"chorus",2,0],[30,21,"chorus",1,0],[29,21,"chorus",2,0],[19,22,"chorus",2,0],[20,22,"chorus",2,0],[20,23,"chorus",1,0],[21,23,"chorus",3,0],[19,23,"chorus",0,0],[27,26,"chorus",1,0],[28,26,"chorus",1,0],[28,27,"chorus",2,0],[29,27,"chorus",3,0],[27,27,"chorus",2,0],[13,9,"chorus",0,0],[14,9,"chorus",2,0],[14,10,"chorus",0,0],[13,10,"chorus",1,0]],
    underwater: [[14,6,"kelp",0,0],[15,6,"kelp",3,0],[15,7,"kelp",2,0],[16,7,"kelp",3,0],[16,8,"kelp",3,0],[15,8,"kelp",1,0],[23,6,"kelp",2,0],[24,6,"kelp",2,0],[24,7,"kelp",0,0],[23,7,"kelp",3,0],[22,7,"kelp",3,0],[24,8,"kelp",2,0],[4,10,"kelp",2,0],[5,10,"kelp",1,0],[5,11,"kelp",0,0],[6,11,"kelp",0,0],[4,11,"kelp",1,0],[33,10,"kelp",1,0],[34,10,"kelp",0,0],[34,11,"kelp",3,0],[35,11,"kelp",2,0],[33,11,"kelp",3,0],[22,18,"kelp",1,0],[23,18,"kelp",3,0],[23,19,"kelp",0,0],[22,19,"kelp",2,0],[23,20,"kelp",1,0],[12,23,"kelp",2,0],[13,23,"kelp",0,0],[13,24,"kelp",1,0],[14,24,"kelp",3,0],[14,25,"kelp",1,0],[12,24,"kelp",3,0],[25,24,"kelp",3,0],[26,24,"kelp",2,0],[26,25,"kelp",1,0],[27,25,"kelp",0,0],[25,25,"kelp",2,0],[7,15,"kelp",2,0],[8,15,"kelp",1,0],[8,16,"kelp",3,0],[7,16,"kelp",3,0]],
  };
  const EFFECT = Object.freeze({ cobweb: 'slow', soulSand: 'slow', magma: 'fire', kelp: 'slow', chorus: 'slow' });
  const PATTERNS = Object.freeze({ wither: 'wither', elder_guardian: 'elder', ender_dragon: 'dragon' });
  const ARENAS = Object.freeze(Object.keys(CELLS).filter((a) => CELLS[a].length));

  function create(arena) {
    const cells = (CELLS[arena.id] || []).map(([cx, cy, type, variant, phase]) => ({ cx, cy, type, variant, phase }));
    const grid = new Array(A.W * A.H).fill(null);
    for (const c of cells) grid[c.cy * A.W + c.cx] = c;
    return { cells, grid, beams: [], motes: [], particles: [], emitters: new Map(), seq: 0 };
  }
  function at(game, x, y) {
    const h = game.hazards;
    if (!h) return null;
    const cx = A.toCell(x), cy = A.toCell(y);
    if (cx < 0 || cy < 0 || cx >= A.W || cy >= A.H) return null;
    return h.grid[cy * A.W + cx];
  }
  const speed = (game, a) => { const c = at(game, a.x, a.y); return c && EFFECT[c.type] === 'slow' ? HZ.slow : 1; };
  function burn(game, a) {
    const c = at(game, a.x, a.y);
    if (c && EFFECT[c.type] === 'fire') M.Variety.apply(game, a, 'fire');
  }
  function update(game) {
    const h = game.hazards;
    if (h.cells.length) {
      burn(game, game.hero);
      for (const m of game.mobs) if (!m.dead) burn(game, m);
    }
    for (const b of h.beams) b.age++;
    h.beams = h.beams.filter((b) => b.age < b.life);
    for (const o of h.motes) o.age++;
    h.motes = h.motes.filter((o) => o.age < o.life);
  }

  const patternOf = (game, m) => (game.hazards && m.type === 'ravager' ? PATTERNS[m.kind] || null : null);
  const clip = (game, x, y, ux, uy, max) => Math.min(max, A.rayBlock(game.arena, x, y, ux, uy, max));
  function aim(game, m, max) {
    const h = game.hero, dx = h.x - m.x, dy = h.y - m.y, L = Math.hypot(dx, dy), f = M.DIRS[m.facing];
    const ux = L > 1e-6 ? dx / L : f.x, uy = L > 1e-6 ? dy / L : f.y;
    m.facing = M.nearestDir(ux, uy);
    return { x0: m.x, y0: m.y, ux, uy, len: max ? clip(game, m.x, m.y, ux, uy, max) : 0 };
  }
  function skulls(game, m) {
    const W = BO.wither, a = aim(game, m, 0), base = Math.atan2(a.uy, a.ux);
    for (let i = 0; i < W.skulls; i++) {
      const ang = base + (i - (W.skulls - 1) / 2) * W.spread * Math.PI / 180, ux = Math.cos(ang), uy = Math.sin(ang);
      game.projectiles.push({ id: game.nextId++, kind: 'skull', owner: 'mob', weapon: 'wither', from: m.id, x0: m.x, y0: m.y,
        x: m.x, y: m.y, dir: M.nearestDir(ux, uy), ux, uy, speed: W.speed, damage: W.damage, left: 1000, pierce: 1, hit: [] });
    }
    m.attackAnim = M.ticks(M.ENGINE.attackFrame);
    m.aimHold = m.attackAnim; m.aimDir = m.facing;
    game.emit('bossAttack', { id: m.id, pattern: 'wither' });
  }
  const impact = (game, x, y) => { game.effects.push({ kind: 'skullImpact', x, y, age: 0, life: M.ticks(0.3) }); };
  function beam(game, m) {
    const E = BO.elder, p = m.pattern, h = game.hero;
    const len = clip(game, p.x0, p.y0, p.ux, p.uy, E.range);
    game.hazards.beams.push({ x0: p.x0, y0: p.y0, x1: p.x0 + p.ux * len, y1: p.y0 + p.uy * len, age: 0, life: M.ticks(0.3) });
    m.attackAnim = M.ticks(0.3);
    m.aimHold = M.ticks(0.3); m.aimDir = m.facing;
    game.emit('bossAttack', { id: m.id, pattern: 'elder', length: len });
    const t = M.Weapons.rayCircle(p.x0, p.y0, p.ux, p.uy, h.x, h.y, M.ENGINE.actorRadius);
    if (t <= len) {
      if (game.damageHero(E.damage, 'elder_guardian') && game.state === 'playing') M.Variety.apply(game, h, 'slowness');
    }
  }
  function trailOf(m) {
    const p = m.pattern, gone = Math.hypot(m.x - p.x0, m.y - p.y0), l = Math.min(64, gone);
    return { x0: m.x - p.ux * l, y0: m.y - p.uy * l, ux: p.ux, uy: p.uy, len: l };
  }
  // Runs a biome boss's pattern. True when the pattern used this tick.
  function boss(game, m) {
    const kind = patternOf(game, m), h = game.hero, s = M.Mobs.stats('ravager');
    if (m.mode === 'windup') {
      m.trying = false;
      m.chargeTimer--;
      if (--m.windup > 0) return true;
      if (kind === 'elder') { m.mode = 'chase'; beam(game, m); m.pattern = null; return true; }
      const p = m.pattern;
      m.chargeX = p.ux; m.chargeY = p.uy; m.chargeLeft = p.len; m.chargeHit = false;
      m.mode = 'charge';
      game.emit('bossAttack', { id: m.id, pattern: 'dragon', length: p.len });
      return true;
    }
    if (m.mode === 'charge') {
      const D = BO.dragon, p = m.pattern;
      m.trying = false;
      m.chargeTimer--;
      const step = Math.min(D.speed * dt * speed(game, m) * (game.variety ? M.Variety.speed(game, m) : 1), m.chargeLeft);
      const wall = A.rayBlock(game.arena, m.x, m.y, m.chargeX, m.chargeY, step + M.ENGINE.actorRadius);
      const go = Math.max(0, Math.min(step, wall - M.ENGINE.actorRadius));
      const x0 = m.x, y0 = m.y;
      if (go > 0) A.moveActor(game.arena, m, m.chargeX * go, m.chargeY * go, false);
      const moved = Math.hypot(m.x - x0, m.y - y0);
      m.moving = moved > 1e-3;
      m.chargeLeft -= step;
      if (game.tick % M.ticks(0.05) === 0) {
        const off = (((game.tick * 7) % 49) - 24);
        game.hazards.motes.push({ x: m.x - p.uy * off, y: m.y + p.ux * off, age: 0, life: M.ticks(0.3) });
      }
      if (!m.chargeHit && Math.hypot(h.x - m.x, h.y - m.y) <= s.range) {
        m.chargeHit = true;
        m.cooldown = M.ticks(s.cooldown);
        if (game.damageHero(D.damage, 'ender_dragon') && game.variety) M.Variety.thorns(game, m);
      }
      if (go < step - 1e-6 || moved < go * 0.5 || m.chargeLeft <= 1e-6) {
        const tr = trailOf(m);
        if (tr.len > 0) game.effects.push(Object.assign({ kind: 'dragonTrail', x: tr.x0, y: tr.y0, age: 0, life: M.ticks(0.25) }, tr));
        m.mode = 'chase'; m.chargeLeft = 0; m.pattern = null;
        game.emit('swoopEnd', { id: m.id, blocked: go < step - 1e-6 || moved < go * 0.5 });
      }
      return true;
    }
    if (m.aimHold > 0) m.aimHold--;
    if (m.chargeTimer > 0) m.chargeTimer--;
    if (m.chargeTimer > 0 || !A.lineClear(game.arena, m.x, m.y, h.x, h.y)) return false;
    m.chargeTimer = M.ticks(BO.every);
    if (kind === 'wither') { skulls(game, m); return false; }
    const B = BO[kind];
    m.pattern = aim(game, m, kind === 'elder' ? B.range : B.length);
    m.mode = 'windup';
    m.windup = M.ticks(B.windup);
    m.pattern.total = m.windup;
    m.trying = false;
    game.emit('bossWindup', { id: m.id, pattern: kind });
    return true;
  }

  M.Hazards = { CELLS, EFFECT, PATTERNS, ARENAS, create, at, speed, update, patternOf, clip, boss, trailOf, impact };
  if (isNode) module.exports = M;
})();
