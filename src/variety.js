(function () {
  'use strict';
  const isNode = typeof module === 'object' && module.exports && typeof require === 'function';
  if (isNode) { require('./tuning.js'); require('./features.js'); }
  const M = globalThis.Mobyard || (globalThis.Mobyard = {});

  const P = M.TUNING.progression;
  const EN = P.enchants, ST = P.status, EL = P.elites, PE = P.pearl;
  const EFFECTS = Object.freeze(['fire', 'poison', 'slowness']);
  const ALL = Object.freeze(EN.startPool.concat(EN.tablePool));
  const HZ = () => M.ENGINE.tickHz;

  function create(table, pearl) {
    const extra = Array.isArray(table) ? EN.tablePool.filter((id) => table.includes(id)) : [];
    return { pool: EN.startPool.concat(extra), owned: [], offer: null, particles: [], emitters: new Map(), seq: 0,
      elite: null, pearl: pearl ? { cooldown: 0, uses: 0 } : null };
  }

  // Enchanting Table.
  function buyTable(save, id) {
    if (!EN.tablePool.includes(id) || save.enchants.includes(id) || save.emeralds < EN.tableCost) return false;
    save.emeralds -= EN.tableCost;
    save.enchants.push(id);
    return true;
  }

  // Elites.
  const TRAITS = Object.freeze(['armored', 'swift', 'venomous', 'charged']);
  const traitsFor = (type) => (type === 'creeper' ? TRAITS : TRAITS.filter((t) => t !== 'charged'));
  const eliteWave = (n) => n >= EL.firstWave && EL.offsets.includes(n % EL.cycle);
  function planElite(game) {
    const V = game.variety, w = game.wave;
    V.elite = null;
    if (!eliteWave(w.number)) return;
    const regular = [];
    w.queue.forEach((slot, i) => { if (slot !== 'ravager') regular.push(i); });
    if (!regular.length) return;
    const at = regular[game.rng.int(regular.length)];
    const list = traitsFor(M.Waves.spawnType(w.queue[at], game.features));
    V.elite = { at, trait: list[game.rng.int(list.length)] };
  }
  const elitesAlive = (game) => game.mobs.filter((m) => m.elite && !m.dead).length;
  function makeElite(game, m, trait) {
    if (!traitsFor(m.type).includes(trait) || m.elite || elitesAlive(game) >= EL.maxAlive) return false;
    m.elite = trait;
    if (trait === 'armored') { m.maxHp *= EL.armored.hp; m.hp = m.maxHp; }
    if (trait === 'swift') m.speed *= EL.swift.speed;
    game.emit('elite', { id: m.id, trait, type: m.type, wave: game.wave.number });
    return true;
  }
  function onSpawn(game, m, index) {
    const e = game.variety.elite;
    if (e && e.at === index) { game.variety.elite = null; makeElite(game, m, e.trait); }
  }
  const charged = (m) => (m && m.elite === 'charged' ? EL.charged.damage : 0);
  const chargeSpeed = (game, m) => speed(game, m) * (m.elite === 'swift' ? EL.swift.speed : 1);
  function venom(game) { if (game.state === 'playing') apply(game, game.hero, 'poison'); }
  function melee(game, m) {
    if (m.elite === 'venomous') venom(game);
    thorns(game, m);
  }
  function eliteDrop(game, m) {
    if (!game.features.pickups) return null;
    if (M.Pickups.dropCount(game) >= M.TUNING.pickups.maxOnFloor) {
      const i = game.pickups.findIndex((p) => p.kind !== 'weapon' && p.kind !== 'chest');
      game.pickups.splice(i, 1);
    }
    return M.Pickups.spawnDrop(game, 'apple', m.x, m.y);
  }

  // Ender Pearl.
  const pearlUnlocked = (save) => Object.values((save.stats && save.stats.bosses) || {}).some((n) => n > 0);
  function open(arena, x, y) {
    const A = M.Arena;
    if (!arena.walkable(A.toCell(x), A.toCell(y), false)) return false;
    const t = { x, y };
    A.resolve(arena, t, false);
    return Math.abs(t.x - x) < 1e-6 && Math.abs(t.y - y) < 1e-6;
  }
  function landing(arena, x, y, dir) {
    const d = M.DIRS[dir];
    let best = { x, y };
    for (let s = 1; s <= PE.distance; s++) {
      const nx = x + d.x * s, ny = y + d.y * s;
      if (!open(arena, nx, ny)) break;
      best = { x: nx, y: ny };
    }
    return best;
  }
  function pearl(game, dir) {
    const V = game.variety, p = V && V.pearl, h = game.hero;
    if (!p || game.state !== 'playing' || p.cooldown > 0) return false;
    const to = landing(game.arena, h.x, h.y, dir >= 0 ? dir : h.facing);
    const fromX = h.x, fromY = h.y, life = M.ticks(0.4);
    game.effects.push({ kind: 'pearlDepart', x: fromX, y: fromY, age: 0, life });
    h.x = to.x; h.y = to.y;
    game.effects.push({ kind: 'pearlArrive', x: h.x, y: h.y, age: 0, life });
    p.cooldown = M.ticks(PE.cooldown);
    p.uses++;
    if (h.protection <= M.ticks(PE.protection)) { h.protection = M.ticks(PE.protection); p.guard = true; } else p.guard = false;
    game.emit('pearl', { fromX, fromY, x: h.x, y: h.y });
    return true;
  }
  const has = (game, id) => !!game.variety && game.variety.owned.includes(id);

  // Status effects.
  function apply(game, actor, kind) {
    if (!(game.variety || game.hazards) || !EFFECTS.includes(kind)) return false;
    const hero = actor === game.hero;
    if (!hero && actor.dead) return false;
    const S = ST[kind];
    const time = hero ? S.heroTime : S.mobTime * (actor.type === 'ravager' ? ST.bossDuration : 1);
    const st = actor.status || (actor.status = {});
    const left = M.ticks(time);
    if (st[kind]) st[kind].left = left;
    else st[kind] = { left, clock: 0 };
    game.emit('status', { kind, hero, id: hero ? 0 : actor.id });
    return true;
  }
  const active = (actor, kind) => !!(actor.status && actor.status[kind]);
  function speed(game, actor) {
    if (!(game.variety || game.hazards) || !active(actor, 'slowness')) return 1;
    return actor === game.hero ? ST.slowness.heroSpeed : ST.slowness.mobSpeed;
  }
  function heroHurt(game, amount, kind) {
    const h = game.hero;
    h.sinceDamage = 0;
    h.regenTicks = 0;
    if (kind === 'poison') amount = Math.max(0, Math.min(amount, h.hp - ST.poison.heroFloor));
    if (amount <= 0) return;
    if (!game.invulnerable) h.hp = Math.max(0, h.hp - amount);
    game.emit('heroHurt', { amount, source: kind, hp: h.hp });
    if (h.hp <= 0) game.killHero();
  }
  function tickActor(game, actor) {
    const st = actor.status;
    if (!st) return;
    const hero = actor === game.hero;
    for (const kind of EFFECTS) {
      const e = st[kind];
      if (!e) continue;
      e.left--;
      if (kind !== 'slowness') {
        e.clock++;
        if (e.clock >= HZ()) {
          e.clock = 0;
          if (hero) heroHurt(game, ST[kind].heroDamage, kind);
          else {
            const before = game.kills;
            game.damageMob(actor, ST[kind].mobDamage, kind);
            if (e.slot && game.kills > before && game.run) game.run.slotKills[e.slot] = (game.run.slotKills[e.slot] || 0) + 1;
          }
          if (game.state !== 'playing' || actor.dead) return;
        }
      }
      if (e.left <= 0) delete st[kind];
    }
  }

  // Particles are cosmetic. Their jitter uses a private counter, never the game's random source.
  const EMIT = { fire: { every: 0.2, life: 0.6, n: 4 }, poison: { every: 0.3, life: 0.9, n: 4 }, slowness: { every: 0.3, life: 0.9, n: 4 } };
  const PER_ACTOR = 3;
  function particles(game) {
    const V = game.variety || game.hazards;
    for (const p of V.particles) p.age++;
    V.particles = V.particles.filter((p) => p.age < p.life);
    const live = new Set();
    const emit = (actor) => {
      if (!actor.status) return;
      for (const kind of EFFECTS) {
        if (!actor.status[kind]) continue;
        const key = (actor === game.hero ? 0 : actor.id) + ':' + kind;
        live.add(key);
        let em = V.emitters.get(key);
        if (!em) { em = { wait: 0, i: 0 }; V.emitters.set(key, em); }
        if (em.wait > 0) { em.wait--; continue; }
        em.wait = M.ticks(EMIT[kind].every) - 1;
        if (V.particles.length >= ST.maxParticles) continue;
        let mine = 0;
        for (const p of V.particles) if (p.actor === actor && p.kind === kind) mine++;
        if (mine >= PER_ACTOR) continue;
        const s = ++V.seq;
        V.particles.push({ actor, kind, slot: em.i++ % EMIT[kind].n, age: 0, life: M.ticks(EMIT[kind].life),
          jx: (s * 7) % 5 - 2, jy: (s * 3) % 5 - 2, seed: s });
      }
    };
    emit(game.hero);
    for (const m of game.mobs) if (!m.dead) emit(m);
    for (const k of V.emitters.keys()) if (!live.has(k)) V.emitters.delete(k);
  }

  function update(game) {
    if (!game.variety && !game.hazards) return;
    tickActor(game, game.hero);
    if (game.state !== 'playing') return;
    for (const m of game.mobs) if (!m.dead && m.status) tickActor(game, m);
    particles(game);
  }

  // Enchantments.
  function onClear(game) {
    const V = game.variety;
    if (!V || !game.wave.comp || !game.wave.comp.ravagers) return;
    if (V.owned.length >= EN.maxPerRun) return;
    const free = V.pool.filter((id) => !V.owned.includes(id));
    if (!free.length) return;
    game.rng.shuffle(free);
    V.offer = free.slice(0, EN.choices);
    game.emit('enchantOffer', { offer: V.offer.slice() });
  }
  function grant(game, id) {
    const V = game.variety;
    if (!V || !ALL.includes(id) || V.owned.includes(id) || V.owned.length >= EN.maxPerRun) return false;
    V.owned.push(id);
    if (id === 'protection') {
      const h = game.hero;
      h.maxHp += EN.protection.hp;
      h.hp = Math.min(h.maxHp, h.hp + EN.protection.hp);
    }
    game.emit('enchant', { id });
    return true;
  }
  function pick(game, id) {
    const V = game.variety;
    if (!V || !V.offer || !V.offer.includes(id)) return false;
    V.offer = null;
    return grant(game, id);
  }
  const slotOf = (w) => M.Weapons.ORDER.indexOf(w) + 1;
  const onSlot = (game, id, w) => has(game, id) && EN[id].slots.includes(slotOf(w));
  // After a weapon hit that leaves the mob alive.
  function onHit(game, m, w, ux, uy) {
    if (!game.variety || m.dead) return;
    if (onSlot(game, 'flame', w) && apply(game, m, 'fire')) m.status.fire.slot = w;
    if (onSlot(game, 'venom', w) && apply(game, m, 'poison')) m.status.poison.slot = w;
    if (onSlot(game, 'frost', w)) apply(game, m, 'slowness');
    if (onSlot(game, 'knockback', w) && m.type !== 'ravager') {
      const d = EN.knockback.distance;
      M.Arena.moveActor(game.arena, m, ux * d, uy * d, m.inGate);
    }
  }
  function thorns(game, m) {
    if (m && !m.dead && game.state === 'playing' && has(game, 'thorns')) game.damageMob(m, EN.thorns.damage, 'thorns');
  }
  const heroSpeed = (game) => (has(game, 'swiftness') ? EN.swiftness.speed : 1) * speed(game, game.hero);
  const drops = (game) => (has(game, 'looting') ? EN.looting.drops : 1);
  const cooldown = (game) => (has(game, 'efficiency') ? EN.efficiency.cooldown : 1);
  const blast = (game) => (has(game, 'blastGuard') ? EN.blastGuard.damage : 1);

  // Card text with its numbers taken from tuning.
  function describe(id, game = null) {
    const lines = cardText(id);
    if (!game) return lines;
    const name = (w, base) => { const v = M.Weapons.variantOf(game, w); return v ? M.Weapons.of(game, w).name.toUpperCase() : base; };
    return lines.map((l) => l.replace(/\b(SWORD|CROSSBOW)\b/g, (m) => (m === 'SWORD' ? name('sword', m) : name('crossbow', m))));
  }
  function cardText(id) {
    const pct = (x) => Math.round(Math.abs(x - 1) * 100);
    switch (id) {
      case 'flame': return ['BOW ARROWS SET', 'MOBS ON FIRE'];
      case 'venom': return ['SWORD AND CROSSBOW', 'HITS POISON MOBS'];
      case 'frost': return ['BOW AND CROSSBOW', 'HITS SLOW MOBS'];
      case 'knockback': return ['BOW AND CROSSBOW HITS', 'PUSH MOBS BACK'];
      case 'thorns': return ['MOBS THAT HIT YOU', 'UP CLOSE TAKE ' + EN.thorns.damage + ' DAMAGE'];
      case 'swiftness': return ['MOVE ' + pct(EN.swiftness.speed) + '% FASTER'];
      case 'looting': return ['AMMO AND GOLDEN APPLE', 'DROPS ' + pct(EN.looting.drops) + '% MORE LIKELY'];
      case 'protection': return ['+' + EN.protection.hp + ' MAX HP', 'AND HEAL ' + EN.protection.hp + ' HP'];
      case 'efficiency': return ['ALL WEAPON COOLDOWNS', 'ARE ' + pct(EN.efficiency.cooldown) + '% SHORTER'];
      case 'blastGuard': return [EN.blastGuard.damage === 0.5 ? 'TAKE HALF DAMAGE' : 'TAKE ' + Math.round(EN.blastGuard.damage * 100) + '% DAMAGE', 'FROM EXPLOSIONS'];
      default: return [];
    }
  }
  const list = (actor) => (actor.status ? EFFECTS.filter((k) => actor.status[k]) : []);

  M.Variety = { buyTable, TRAITS, traitsFor, eliteWave, planElite, elitesAlive, makeElite, onSpawn, charged, chargeSpeed, venom, melee, eliteDrop,
    pearlUnlocked, landing, pearl, EFFECTS, ALL, EMIT, create, has, apply, active, speed, update, onClear, grant, pick, onHit, thorns, heroSpeed, drops, cooldown, blast, describe, list };
  if (isNode) module.exports = M;
})();
