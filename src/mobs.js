(function () {
  'use strict';
  const isNode = typeof module === 'object' && module.exports && typeof require === 'function';
  if (isNode) { require('./tuning.js'); require('./features.js'); require('./arena.js'); require('./flowfield.js'); require('./directions.js'); }
  const M = globalThis.Mobyard || (globalThis.Mobyard = {});

  const A = M.Arena;
  const T = M.TUNING;
  const R = T.mobRules;
  const dt = 1 / M.ENGINE.tickHz;
  const QUEUE_RADIUS = 64;

  const stats = (type) => T.mobs[type] || T.expansion.mobs[type];
  function hpFor(type, wave) {
    const s = stats(type);
    if (type !== 'ravager') return s.hp;
    const n = Math.max(s.hpStepWaves, wave || s.hpStepWaves);
    return s.hp + s.hpPerStep * (Math.floor(n / s.hpStepWaves) - 1);
  }

  function createMob(game, type, x, y, speedScale, gate) {
    const s = stats(type);
    const hp = hpFor(type, game.wave.number);
    const roster = game.features.biomes && T.biomes.roster[game.arenaId];
    const kind = roster ? roster[type] : null;
    return {
      id: game.nextId++, type, x, y, hp, maxHp: hp,
      kind: kind ? kind.id : type, name: kind ? kind.name : null,
      teleportTimer: kind && kind.id === T.biomes.teleport.mob ? M.ticks(T.biomes.teleport.every) : 0,
      chargeTimer: type === 'ravager' ? M.ticks(game.hazards && kind && M.Hazards.PATTERNS[kind.id] ? T.progression.bosses.every : s.chargeEvery) : 0, chargeLeft: 0, chargeX: 0, chargeY: 0, chargeHit: false,
      speed: s.speed * speedScale,
      facing: gate !== null && gate !== undefined ? M.nearestDir(game.arena.gates[gate].exit.x, game.arena.gates[gate].exit.y) : M.dirIndex('E'),
      inGate: gate !== null && gate !== undefined,
      gate: gate === undefined ? null : gate,
      cooldown: 0, stagger: 0, staggerImmune: 0, attackAnim: 0,
      dead: false, moving: false, trying: false,
      stuckTicks: 0, stuckX: x, stuckY: y, recover: 0, recoverX: 0, recoverY: 0,
      recoveries: 0, clearPath: false, born: game.tick,
      windup: 0, fuse: 0, los: false, mode: 'chase',
    };
  }

  function leaveGateCheck(game, m) {
    if (!m.inGate) return;
    const r = M.ENGINE.actorRadius;
    const g = game.arena.gates[m.gate];
    const e = g.exit;
    const v = e.x ? m.x : m.y, s = e.x || e.y;
    if ((v - g.line) * s - r >= -1e-6) m.inGate = false;
  }

  // Straight out of the gate, or around a block that closes this lane.
  function gateExit(game, m) {
    const arena = game.arena, g = arena.gates[m.gate], e = g.exit;
    const straight = { x: m.x + e.x * 32, y: m.y + e.y * 32 };
    const horiz = e.x !== 0, r = M.ENGINE.actorRadius;
    const s = horiz ? e.x : e.y;
    const mouth = A.toCell(g.line + s * 8); // the floor row or column just past the gate
    const lo = horiz ? g.y0 : g.x0, hi = horiz ? g.y1 : g.x1;
    const open = (lane) => (horiz ? arena.walkable(mouth, lane, false) : arena.walkable(lane, mouth, false));
    const v = horiz ? m.y : m.x;
    const a = A.toCell(v - r + 1e-6), b = A.toCell(v + r - 1e-6);
    let clear = true;
    for (let l = a; l <= b; l++) if (!open(l)) clear = false;
    if (clear) return straight;
    // Nearest open lane across the gate mouth; ties go to the shorter path to the hero.
    let best = -1, bd = Infinity, bf = Infinity;
    for (let l = lo; l <= hi; l++) {
      if (!open(l)) continue;
      const d = Math.abs(A.center(l) - v);
      const f = game.flow.dist[horiz ? l * A.W + mouth : mouth * A.W + l];
      if (d < bd - 1e-6 || (Math.abs(d - bd) <= 1e-6 && f < bf)) { best = l; bd = d; bf = f; }
    }
    if (best < 0) {
      const n = game.flow.nextCell(A.toCell(m.x), A.toCell(m.y));
      return n ? { x: A.center(n.x), y: A.center(n.y) } : straight;
    }
    const lane = A.center(best);
    // Step sideways inside the gate, then out through the open lane.
    const along = horiz ? m.x : m.y;
    const hold = s > 0 ? Math.min(along, g.line - r) : Math.max(along, g.line + r);
    return horiz ? { x: hold, y: lane } : { x: lane, y: hold };
  }

  function targetFor(game, m) {
    const h = game.hero;
    const cx = A.toCell(m.x), cy = A.toCell(m.y);
    if (m.inGate) return gateExit(game, m);
    if ((game.tick + m.id) % 6 === 0 || m.clearPath === undefined) {
      m.clearPath = A.corridorClear(game.arena, m.x, m.y, h.x, h.y);
    }
    if (m.clearPath) return { x: h.x, y: h.y };
    const n = game.flow.nextCell(cx, cy);
    if (!n) return { x: h.x, y: h.y };
    return { x: A.center(n.x), y: A.center(n.y) };
  }

  function nextCellCenter(game, m) {
    if (m.inGate) return gateExit(game, m);
    const cx = A.toCell(m.x), cy = A.toCell(m.y);
    const n = game.flow.nextCell(cx, cy);
    if (n) return { x: A.center(n.x), y: A.center(n.y) };
    return { x: game.hero.x, y: game.hero.y };
  }

  function chase(game, m) {
    let tx, ty;
    if (m.recover > 0) {
      m.recover--;
      tx = m.recoverX; ty = m.recoverY;
      if (Math.hypot(tx - m.x, ty - m.y) < 1) {
        const n = nextCellCenter(game, m);
        m.recoverX = tx = n.x; m.recoverY = ty = n.y;
      }
    } else {
      const t = targetFor(game, m);
      tx = t.x; ty = t.y;
    }
    const dx = tx - m.x, dy = ty - m.y, L = Math.hypot(dx, dy);
    if (L < 1e-6) return;
    const step = Math.min(m.speed * dt, L);
    const x0 = m.x, y0 = m.y;
    A.moveActor(game.arena, m, dx / L * step, dy / L * step, m.inGate);
    m.facing = M.nearestDir(dx, dy);
    m.moving = Math.hypot(m.x - x0, m.y - y0) > 1e-3;
  }

  // A barely moving slide still counts while it is speeding up.
  function slideCarries(arena, m, h, gain, step) {
    const t = { x: m.x, y: m.y };
    const d = Math.hypot(t.x - h.x, t.y - h.y);
    A.moveActor(arena, t, (t.x - h.x) / d * step, (t.y - h.y) / d * step, false);
    return Math.hypot(t.x - h.x, t.y - h.y) - d > gain;
  }

  // Settling for skeletons that a neighbor keeps pushing back and forth.
  const SETTLE_NEAR = 24, SETTLE_HERO = 6, SETTLE_GONE = 16;
  function neighborOf(game, m) {
    let best = null, bd = SETTLE_NEAR;
    for (const o of game.mobs) {
      if (o === m || o.dead || o.type !== 'skeleton' || o.kind !== m.kind) continue;
      const d = Math.hypot(o.x - m.x, o.y - m.y);
      if (d < bd) { bd = d; best = o; }
    }
    return best;
  }
  function settleHolds(game, m) {
    const s = m.settle, h = game.hero, n = s.n;
    return !n.dead && game.mobs.includes(n) && s.v === game.arena.version && A.lineClear(game.arena, m.x, m.y, h.x, h.y)
      && Math.hypot(h.x - s.x, h.y - s.y) <= SETTLE_HERO
      && Math.hypot(n.x - s.nx, n.y - s.ny) <= SETTLE_GONE;
  }
  function watchSkeleton(game, m) {
    const h = game.hero;
    if (m.settle) {
      if (!settleHolds(game, m)) m.settle = null;
      return;
    }
    let w = m.watch;
    if (!w || Math.hypot(h.x - w.x, h.y - w.y) > 2 || game.tick - w.t > 180) {
      w = m.watch = { x: h.x, y: h.y, t: game.tick, flips: 0, undone: 0, mode: m.mode, spot: null };
    }
    if (w.mode && m.mode !== w.mode) w.flips++;
    w.mode = m.mode;
    if (m.mode !== 'chase') w.spot = { x: m.seenX, y: m.seenY };
    if (m.mode === 'retreat') {
      const intended = Math.hypot(m.stepX - h.x, m.stepY - h.y) - Math.hypot(m.fromX - h.x, m.fromY - h.y);
      const actual = Math.hypot(m.x - h.x, m.y - h.y) - Math.hypot(m.fromX - h.x, m.fromY - h.y);
      if (actual < intended * 0.25) w.undone++;
    }
    if ((w.flips >= 4 || w.undone >= 30) && w.spot) {
      const n = neighborOf(game, m);
      if (n) {
        if (!A.lineClear(game.arena, m.x, m.y, h.x, h.y)) { m.x = w.spot.x; m.y = w.spot.y; }
        m.settle = { n, x: h.x, y: h.y, nx: n.x, ny: n.y, v: game.arena.version };
        m.watch = null;
      }
    }
  }

  function trackStuck(game, m) {
    if (!m.trying) {
      m.stuckTicks = 0; m.stuckX = m.x; m.stuckY = m.y; m.recover = 0; m.slideCredit = 0;
      return;
    }
    m.stuckTicks++;
    // A wall slide that went exactly where it was aimed is progress, however slow.
    if (m.type === 'skeleton' && m.mode === 'retreat' && m.x === m.stepX && m.y === m.stepY) {
      m.slideCredit = (m.slideCredit || 0) + Math.max(0, m.speed * dt - Math.hypot(m.stepX - m.fromX, m.stepY - m.fromY));
    }
    if (m.stuckTicks >= M.ticks(R.stuckTime)) {
      if (Math.hypot(m.x - m.stuckX, m.y - m.stuckY) + (m.slideCredit || 0) < R.stuckDistance) {
        const n = nextCellCenter(game, m);
        m.recoverX = n.x; m.recoverY = n.y;
        m.recover = M.ticks(0.75);
        m.recoveries++;
        game.emit('recover', { id: m.id });
      }
      m.stuckTicks = 0; m.stuckX = m.x; m.stuckY = m.y; m.slideCredit = 0;
    }
  }

  function chaseOrQueue(game, m, dx, dy, d) {
    if (m.queued && d < QUEUE_RADIUS) {
      m.trying = false;
      m.facing = M.nearestDir(dx, dy);
      return;
    }
    m.trying = true;
    chase(game, m);
  }

  // §2.14: Hoglin, Phantom and Zombie Nautilus charge instead of exploding.
  const CHARGE_HIT = 16, CHARGE_REST = 1.5;
  // R8b: hold off the hero during cooldown, and only a charge that travels can hit.
  const CHARGE_HOLD = 30, CHARGE_SLACK = 4, CHARGE_MIN_TRAVEL = 1;
  function restCharger(game, m, dx, dy, d) {
    const h = game.hero, step = m.speed * dt;
    if (d > CHARGE_HOLD + 1e-6) {
      m.chargeBack = false;
      if (d - CHARGE_HOLD >= step || m.recover > 0 || (m.queued && d < QUEUE_RADIUS)) { chaseOrQueue(game, m, dx, dy, d); return; }
      const x0 = m.x, y0 = m.y, go = d - CHARGE_HOLD;
      A.moveActor(game.arena, m, dx / d * go, dy / d * go, false);
      m.moving = Math.hypot(m.x - x0, m.y - y0) > 1e-3;
      m.trying = false;
      m.facing = M.nearestDir(dx, dy);
      return;
    }
    m.trying = false;
    if (d > 1e-6) m.facing = M.nearestDir(dx, dy);
    if (m.chargeStay) return;
    if (!m.chargeBack && d < CHARGE_HOLD - CHARGE_SLACK) m.chargeBack = true;
    if (!m.chargeBack) return;
    // A crowd that undid the last step back ends the backing off for this rest.
    if (m.chargeBackD !== undefined && d < m.chargeBackD - step * 0.5) { m.chargeStay = true; m.chargeBack = false; return; }
    const f = M.DIRS[m.facing];
    const ux = d > 1e-6 ? -dx / d : -f.x, uy = d > 1e-6 ? -dy / d : -f.y;
    const go = Math.min(step, CHARGE_HOLD - d);
    const x0 = m.x, y0 = m.y;
    A.moveActor(game.arena, m, ux * go, uy * go, false);
    const nd = Math.hypot(m.x - h.x, m.y - h.y);
    if (go <= 1e-9 || nd - d < go * 0.5 || !A.lineClear(game.arena, m.x, m.y, h.x, h.y)) {
      m.x = x0; m.y = y0; m.chargeStay = true; m.chargeBack = false;
      return;
    }
    m.moving = true;
    m.chargeBackD = nd;
    if (nd >= CHARGE_HOLD - 1e-6) { m.chargeBack = false; m.chargeBackD = undefined; }
  }
  function charger(game, m, s, dx, dy, d) {
    const C = T.biomes.charge, h = game.hero;
    if (m.mode === 'windup') {
      m.trying = false;
      if (d > 1e-6) m.facing = M.nearestDir(dx, dy);
      if (--m.windup <= 0) {
        const f = M.DIRS[m.facing];
        m.chargeX = d > 1e-6 ? dx / d : f.x; m.chargeY = d > 1e-6 ? dy / d : f.y;
        m.chargeLeft = C.distance; m.chargeHit = false; m.chargeTravel = 0;
        m.mode = 'charge';
        game.emit('chargeStart', { id: m.id });
      }
      return;
    }
    if (m.mode === 'charge') {
      m.trying = false;
      const step = Math.min(C.speed * dt * (game.variety || game.hazards ? M.Variety.chargeSpeed(game, m) : 1) * (game.hazards ? M.Hazards.speed(game, m) : 1), m.chargeLeft);
      const wall = A.rayBlock(game.arena, m.x, m.y, m.chargeX, m.chargeY, step + M.ENGINE.actorRadius);
      const go = Math.max(0, Math.min(step, wall - M.ENGINE.actorRadius));
      const x0 = m.x, y0 = m.y;
      if (go > 0) A.moveActor(game.arena, m, m.chargeX * go, m.chargeY * go, false);
      const moved = Math.hypot(m.x - x0, m.y - y0);
      m.moving = moved > 1e-3;
      m.chargeLeft -= step;
      m.chargeTravel = (m.chargeTravel || 0) + moved;
      if (!m.chargeHit && m.chargeTravel >= CHARGE_MIN_TRAVEL && Math.hypot(h.x - m.x, h.y - m.y) <= CHARGE_HIT) {
        m.chargeHit = true;
        if (game.damageHero(C.damage + (m.elite ? M.Variety.charged(m) : 0), m.kind) && game.variety) M.Variety.melee(game, m);
      }
      if (go < step - 1e-6 || moved < go * 0.5 || m.chargeLeft <= 1e-6) {
        m.mode = 'chase'; m.chargeLeft = 0;
        m.cooldown = M.ticks(CHARGE_REST);
        m.chargeBack = false; m.chargeStay = false; m.chargeBackD = undefined;
        game.emit('chargeEnd', { id: m.id, blocked: go < step - 1e-6 || moved < go * 0.5 });
      }
      return;
    }
    if (d <= s.range && m.cooldown <= 0 && m.recover <= 0 && A.lineClear(game.arena, m.x, m.y, h.x, h.y)) {
      m.mode = 'windup';
      m.windup = M.ticks(C.windup);
      m.trying = false;
      if (d > 1e-6) m.facing = M.nearestDir(dx, dy);
      game.emit('chargeWindup', { id: m.id });
      return;
    }
    if (m.cooldown > 0 && A.lineClear(game.arena, m.x, m.y, h.x, h.y)) { restCharger(game, m, dx, dy, d); return; }
    chaseOrQueue(game, m, dx, dy, d);
  }

  // §2.14: an Enderman jumps up to 64 u toward the hero onto open floor.
  function teleport(game, m, d) {
    const h = game.hero, reach = Math.min(T.biomes.teleport.distance, d - T.mobs.zombie.range);
    if (reach < 8 || m.recover > 0) return false;
    const ux = (h.x - m.x) / d, uy = (h.y - m.y) / d;
    for (let r = reach; r >= 8; r -= 4) {
      const t = { x: m.x + ux * r, y: m.y + uy * r };
      const cx = A.toCell(t.x), cy = A.toCell(t.y);
      if (!game.arena.walkable(cx, cy, false) || !Number.isFinite(game.flow.dist[cy * A.W + cx])) continue;
      A.resolve(game.arena, t, false);
      if (Math.hypot(t.x - (m.x + ux * r), t.y - (m.y + uy * r)) > 1e-6) continue;
      const from = { x: m.x, y: m.y };
      m.x = t.x; m.y = t.y;
      m.clearPath = A.corridorClear(game.arena, m.x, m.y, h.x, h.y);
      m.stuckTicks = 0; m.stuckX = m.x; m.stuckY = m.y;
      m.facing = M.nearestDir(h.x - m.x, h.y - m.y);
      game.emit('teleport', { id: m.id, fromX: from.x, fromY: from.y, x: m.x, y: m.y });
      return true;
    }
    return false;
  }

  // Behavior registry.
  const BEHAVIORS = {
    skeleton(game, m) {
      const s = T.mobs.skeleton;
      const h = game.hero;
      if (m.inGate) { m.trying = true; chase(game, m); return; }
      const dx = h.x - m.x, dy = h.y - m.y, d = Math.hypot(dx, dy);
      m.los = A.lineClear(game.arena, m.x, m.y, h.x, h.y);
      if (m.recover > 0) {
        // Stuck recovery wins over retreating or holding.
        m.mode = 'chase';
        m.windup = 0;
        m.trying = true;
        chase(game, m);
        return;
      }
      if (!m.los || d > s.range) {
        m.mode = 'chase';
        m.windup = 0;
        chaseOrQueue(game, m, dx, dy, d);
        return;
      }
      const ux = -dx / (d || 1), uy = -dy / (d || 1);
      const step = m.speed * dt;
      // Back off only while the hero stays in sight, so a skeleton at a
      // line-of-sight edge holds its ground instead of jittering.
      // Checked fresh every tick, so the skeleton backs off again as soon as it can.
      let back = d < s.minRange && !m.settle;
      const x0 = m.x, y0 = m.y;
      let moved = 0;
      if (back) {
        A.moveActor(game.arena, m, ux * step, uy * step, false);
        moved = Math.hypot(m.x - x0, m.y - y0);
        // The normal wall slide carries the skeleton along. It is blocked only
        // when that slide gains no meaningful ground on the hero.
        const gain = Math.hypot(m.x - h.x, m.y - h.y) - d;
        const blocked = gain <= 1e-9 || (gain <= 1e-4 && !slideCarries(game.arena, m, h, gain, step));
        if (blocked || !A.lineClear(game.arena, m.x, m.y, h.x, h.y)) {
          m.x = x0; m.y = y0; back = false;
        }
      }
      if (back) {
        m.mode = 'retreat';
        m.moving = true;
        m.trying = true;
        m.fromX = x0; m.fromY = y0; m.stepX = m.x; m.stepY = m.y;
      } else {
        m.mode = 'hold';
        m.trying = false;
      }
      m.seenX = m.x; m.seenY = m.y;
      m.facing = M.nearestDir(dx, dy);
      if (m.windup > 0) {
        if (--m.windup === 0) {
          const L = d || 1;
          game.projectiles.push({
            id: game.nextId++, kind: 'arrow', owner: 'mob', weapon: 'skeleton',
            look: T.biomes.projectiles[m.kind] || null, from: m.id, x0: m.x, y0: m.y,
            x: m.x, y: m.y, dir: M.nearestDir(dx, dy), ux: dx / L, uy: dy / L,
            speed: s.arrowSpeed, damage: s.damage, left: 1000, pierce: 1, hit: [], venom: m.elite === 'venomous',
          });
          m.cooldown = M.ticks(s.cooldown);
          m.attackAnim = M.ticks(M.ENGINE.attackFrame);
          game.emit('skeletonShoot', { id: m.id });
        }
      } else if (m.cooldown <= 0) {
        m.windup = M.ticks(s.windup);
      }
    },
    creeper(game, m) {
      const s = T.mobs.creeper;
      const h = game.hero;
      if (m.inGate) { m.trying = true; chase(game, m); return; }
      const dx = h.x - m.x, dy = h.y - m.y, d = Math.hypot(dx, dy);
      if (m.kind !== 'creeper') { charger(game, m, s, dx, dy, d); return; }
      if (m.fuse > 0) {
        if (d > s.cancelRange) {
          m.fuse = 0;
          m.mode = 'chase';
          game.emit('fuseCancel', { id: m.id });
        } else {
          m.trying = false;
          m.facing = M.nearestDir(dx, dy);
          if (--m.fuse === 0) explodeCreeper(game, m);
          return;
        }
      } else if (d <= s.range) {
        m.fuse = M.ticks(s.fuse);
        m.mode = 'fuse';
        m.trying = false;
        m.facing = M.nearestDir(dx, dy);
        game.emit('fuseStart', { id: m.id });
        return;
      }
      chaseOrQueue(game, m, dx, dy, d);
    },
    spider(game, m) { BEHAVIORS.zombie(game, m); },
    ravager(game, m) {
      const s = stats('ravager');
      const h = game.hero;
      if (m.inGate) { m.trying = true; chase(game, m); return; }
      if (game.hazards && M.Hazards.patternOf(game, m)) {
        if (!M.Hazards.boss(game, m)) { BEHAVIORS.zombie(game, m); if (m.aimHold > 0) m.facing = m.aimDir; }
        return;
      }
      if (m.mode === 'windup') {
        m.trying = false;
        m.chargeTimer--;
        if (--m.windup <= 0) {
          const dx = h.x - m.x, dy = h.y - m.y, L = Math.hypot(dx, dy) || 1;
          m.chargeX = dx / L; m.chargeY = dy / L;
          m.chargeLeft = s.chargeDistance; m.chargeHit = false;
          m.facing = M.nearestDir(dx, dy);
          m.mode = 'charge';
          game.emit('chargeStart', { id: m.id });
        }
        return;
      }
      if (m.mode === 'charge') {
        m.trying = false;
        m.chargeTimer--;
        const step = Math.min(s.chargeSpeed * dt * (game.variety || game.hazards ? M.Variety.speed(game, m) : 1) * (game.hazards ? M.Hazards.speed(game, m) : 1), m.chargeLeft);
        const wall = A.rayBlock(game.arena, m.x, m.y, m.chargeX, m.chargeY, step + M.ENGINE.actorRadius);
        const go = Math.max(0, Math.min(step, wall - M.ENGINE.actorRadius));
        const x0 = m.x, y0 = m.y;
        if (go > 0) A.moveActor(game.arena, m, m.chargeX * go, m.chargeY * go, false);
        const moved = Math.hypot(m.x - x0, m.y - y0);
        m.moving = moved > 1e-3;
        m.chargeLeft -= step;
        if (!m.chargeHit && Math.hypot(h.x - m.x, h.y - m.y) <= s.range) {
          m.chargeHit = true;
          m.cooldown = M.ticks(s.cooldown);
          if (game.damageHero(s.damage, 'ravager') && game.variety) M.Variety.thorns(game, m);
        }
        if (go < step - 1e-6 || moved < go * 0.5 || m.chargeLeft <= 1e-6) {
          m.mode = 'chase'; m.chargeLeft = 0;
          game.emit('chargeEnd', { id: m.id, blocked: go < step - 1e-6 || moved < go * 0.5 });
        }
        return;
      }
      if (--m.chargeTimer <= 0) {
        m.chargeTimer = M.ticks(s.chargeEvery);
        m.mode = 'windup';
        m.windup = M.ticks(s.chargeWindup);
        m.trying = false;
        m.facing = M.nearestDir(h.x - m.x, h.y - m.y);
        game.emit('chargeWindup', { id: m.id });
        return;
      }
      BEHAVIORS.zombie(game, m);
    },
    zombie(game, m) {
      const s = stats(m.type);
      const h = game.hero;
      const dx = h.x - m.x, dy = h.y - m.y;
      const d = Math.hypot(dx, dy);
      if (m.inGate) { m.trying = true; chase(game, m); return; }
      if (m.kind === T.biomes.teleport.mob && --m.teleportTimer <= 0) {
        m.teleportTimer = M.ticks(T.biomes.teleport.every);
        if (teleport(game, m, d)) return;
      }
      if (d <= s.range) {
        m.trying = false;
        m.facing = M.nearestDir(dx, dy);
        if (m.cooldown <= 0) {
          m.cooldown = M.ticks(s.cooldown);
          m.attackAnim = M.ticks(M.ENGINE.attackFrame);
          if (game.damageHero(s.damage, m.type) && game.variety) M.Variety.melee(game, m);
        }
        return;
      }
      chaseOrQueue(game, m, dx, dy, d);
    },
  };

  function explodeCreeper(game, m) {
    const s = T.mobs.creeper;
    m.dead = true;
    m.hp = 0;
    m.exploded = true;
    game.emit('creeperExploded', { id: m.id, x: m.x, y: m.y });
    const extra = m.elite ? M.Variety.charged(m) : 0;
    if (m.elite) M.Variety.eliteDrop(game, m);
    if (M.Tnt.blast(game, m.x, m.y, s.blastRadius, s.mobDamage + extra, s.damage + extra, 'creeper', m) && m.elite === 'venomous') M.Variety.venom(game);
  }

  function separate(game) {
    const mobs = game.mobs;
    const min = R.separation;
    for (const m of mobs) m.nextQueued = false;
    const n = mobs.length;
    const px = new Float64Array(n), py = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const a = mobs[i];
      for (let j = i + 1; j < n; j++) {
        const b = mobs[j];
        let dx = b.x - a.x, dy = b.y - a.y;
        if (dx > min || dx < -min || dy > min || dy < -min) continue;
        let d = Math.hypot(dx, dy);
        if (d >= min) continue;
        if (d < 1e-6) { dx = (a.id % 2) ? 1 : -1; dy = 0.5; d = Math.hypot(dx, dy); }
        const push = (min - d) * 0.35;
        // The mob farther from the hero yields to the one in front.
        if (d < min) {
          const h = game.hero;
          const da = Math.hypot(a.x - h.x, a.y - h.y), db = Math.hypot(b.x - h.x, b.y - h.y);
          const back = da > db ? a : b, front = da > db ? b : a;
          const dBack = Math.max(da, db);
          if (!front.trying && front.stagger <= 0 && !back.inGate && dBack < QUEUE_RADIUS && (front.type === 'zombie' || front.queued)) {
            back.nextQueued = true;
          }
        }
        const ux = dx / d, uy = dy / d;
        // A settled skeleton neither moves nor holds back a skeleton still finding the hero.
        if ((a.settle && b.type === 'skeleton' && b.mode === 'chase') || (b.settle && a.type === 'skeleton' && a.mode === 'chase')) continue;
        px[i] -= ux * push; py[i] -= uy * push;
        px[j] += ux * push; py[j] += uy * push;
      }
    }
    for (let i = 0; i < n; i++) {
      const m = mobs[i];
      if (m.dead || m.stagger > 0 || m.recover > 0 || m.fuse > 0 || m.mode === 'charge' || m.mode === 'windup' || m.settle) continue;
      let x = px[i], y = py[i];
      const L = Math.hypot(x, y);
      if (L < 1e-6) continue;
      const cap = m.speed * dt * 0.8;
      if (L > cap) { x *= cap / L; y *= cap / L; }
      A.moveActor(game.arena, m, x, y, m.inGate);
    }
  }

  function updateMobs(game) {
    for (const m of game.mobs) {
      if (m.dead) continue;
      m.moving = false;
      if (m.cooldown > 0) m.cooldown--;
      if (m.attackAnim > 0) m.attackAnim--;
      if (m.stagger > 0) {
        m.stagger--;
        m.trying = false;
        // A lit creeper fuse keeps burning through a stagger.
        if (m.type === 'creeper' && m.fuse > 0) {
          if (Math.hypot(game.hero.x - m.x, game.hero.y - m.y) > T.mobs.creeper.cancelRange) { m.fuse = 0; m.mode = 'chase'; }
          else if (--m.fuse === 0) { explodeCreeper(game, m); if (game.state !== 'playing') return; continue; }
        }
        if (m.stagger === 0) m.staggerImmune = M.ticks(R.staggerImmunity);
        continue;
      }
      if (m.staggerImmune > 0) m.staggerImmune--;
      const slow = game.hazards ? M.Variety.speed(game, m) * M.Hazards.speed(game, m) : game.variety ? M.Variety.speed(game, m) : 1, base = m.speed;
      if (slow !== 1) m.speed = base * slow;
      BEHAVIORS[m.type](game, m);
      if (slow !== 1) m.speed = base;
      if (game.state !== 'playing') return;
    }
    separate(game);
    for (const m of game.mobs) {
      if (m.dead) continue;
      leaveGateCheck(game, m);
      m.queued = m.nextQueued;
      trackStuck(game, m);
      if (m.type === 'skeleton' && !m.inGate && m.stagger <= 0 && m.recover <= 0) watchSkeleton(game, m);
    }
  }

  function staggerMob(m) {
    if (m.stagger > 0 || m.staggerImmune > 0) return false;
    if ((m.type === 'ravager' || m.type === 'creeper') && (m.mode === 'windup' || m.mode === 'charge')) return false;
    m.stagger = M.ticks(stats(m.type).stagger);
    m.windup = 0;
    return true;
  }

  M.Mobs = { stats, hpFor, createMob, updateMobs, staggerMob, BEHAVIORS, separate, chase, explodeCreeper };

  if (isNode) module.exports = M;
})();
