(function () {
  'use strict';
  const isNode = typeof module === 'object' && module.exports && typeof require === 'function';
  if (isNode) { require('./tuning.js'); require('./features.js'); require('./rng.js'); require('./directions.js'); require('./arena.js'); require('./flowfield.js'); require('./waves.js'); require('./weapons.js'); require('./mobs.js'); require('./input.js'); require('./score.js'); require('./tnt.js'); require('./pickups.js'); require('./gadgets.js'); require('./anim.js'); require('./progression.js'); require('./variety.js'); require('./hazards.js'); }
  const M = globalThis.Mobyard || (globalThis.Mobyard = {});

  const T = M.TUNING;
  const A = M.Arena;
  const E = M.ENGINE;
  const dt = 1 / E.tickHz;
  const NO_INPUT = Object.freeze({ x: 0, y: 0, attack: false, strafe: false, confirmPressed: false, held: [], pressed: [] });

  function createGame(opts = {}) {
    const seed = opts.seed === undefined ? 1 : opts.seed;
    const features = Object.assign({}, M.FEATURES, opts.features || {});
    const arena = A.createArena(features.arenas ? opts.arena : 'open');
    const st = arena.heroStart;
    const DIFFS = T.expansion.difficulties;
    const challenge = !!(features.progression1 && features.progression5);
    const difficulty = challenge && features.difficulty && opts.difficulty === 'hardcore' ? 'hardcore'
      : features.difficulty && Object.prototype.hasOwnProperty.call(DIFFS, opts.difficulty) ? opts.difficulty : 'normal';
    const diff = difficulty === 'hardcore' ? M.Progression.hardcore() : DIFFS[difficulty];
    const curses = challenge ? M.Progression.cleanCurses(opts.curses) : [];
    const cursed = (id) => curses.includes(id);
    const CU = T.progression.curses;
    const mods = M.Progression.modifiers(features.progression1 ? opts.beacon : null);
    const load = features.progression1 && features.progression3 && opts.loadout ? opts.loadout : null;
    const HEROES = T.progression.heroes || {};
    const heroId = load && Object.prototype.hasOwnProperty.call(HEROES, load.hero) ? load.hero : 'steve';
    const heroKind = heroId === 'steve' ? null : HEROES[heroId];
    if (heroKind && heroKind.hp) mods.maxHp += heroKind.hp;
    const game = {
      seed, features, arena, mods,
      heroId, heroKind, variants: M.Weapons.variants(load ? load.variants : []),
      rng: M.createRng(seed),
      tick: 0,
      state: 'playing',
      nextId: 1,
      invulnerable: !!opts.invulnerable,
      hero: {
        x: A.center(st.x), y: A.center(st.y), facing: M.dirIndex(st.facing),
        hp: mods.maxHp, maxHp: mods.maxHp, protection: 0, sinceDamage: 0, regenTicks: 0,
        weapon: 'bow', cooldown: 0, attackAnim: 0, moving: false, lives: T.hero.lives,
      },
      inventory: M.Weapons.createInventory(),
      collectedCount: 0,
      upgrades: {},
      score: M.Score.createScore(),
      arenaId: arena.id,
      difficulty, diff, curses,
      notices: [arena.level.title.toUpperCase()],
      noticeTicks: 0,
      mobs: [],
      projectiles: [],
      effects: [],
      pickups: [],
      tnt: [],
      potions: [],
      killScores: [],
      scorches: [],
      dispensers: [],
      flow: M.FlowField.createFlowField(arena),
      wave: {
        number: 0, start: diff.startWave, phase: 'waiting', timer: M.ticks(T.waves.firstWaveDelay),
        comp: null, queue: [], spawned: 0, spawnTimer: 0, gate: 0,
      },
      kills: 0,
      run: M.Progression.createRun(),
      // Phase 2 systems run only when a caller turns them on, so headless and demo runs stay baseline.
      variety: features.progression1 && features.progression2 && opts.variety ? M.Variety.create(opts.enchants, !!opts.pearl) : null,
      goals: !!(features.progression1 && features.progression3 && opts.goals),
      cosmetics: !!(features.progression1 && features.progression3 && features.progression4 && opts.goals && opts.cosmetics),
      hazards: features.progression1 && features.progression3 && opts.hazards ? M.Hazards.create(arena) : null,
      shots: 0,
      gameOverTicks: 0,
      blockedKeys: new Set(),
      events: [],
      listeners: [],
    };
    game.look = game.cosmetics && opts.look ? M.Cosmetics.look(opts.look, game.hero) : null;
    if (mods.drain !== 1) game.score.drainScale = mods.drain;
    if (features.tnt) M.Tnt.init(game);
    for (const w of diff.loadout) if (w !== 'bow' && game.inventory[w]) M.Weapons.grant(game, w);
    game.hero.weapon = 'bow';
    if (diff.multiplier) game.score.multiplier = game.score.best = diff.multiplier;
    if (diff.usedMilestones) game.score.reached = diff.usedMilestones.slice();
    game.flow.update(st.x, st.y);

    game.notice = (text) => { game.notices.push(text); };
    game.selectWeapon = (w) => M.Weapons.select(game, w);
    game.cycleWeapon = (step) => M.Weapons.cycle(game, step);
    game.placeTnt = () => {
      if (game.state !== 'playing') return false;
      const ok = M.Tnt.place(game);
      if (ok) game.flow.update(A.toCell(game.hero.x), A.toCell(game.hero.y));
      return ok;
    };

    game.throwPotion = () => game.state === 'playing' && M.Gadgets.throwPotion(game);
    game.placeDispenser = () => {
      if (game.state !== 'playing') return false;
      const ok = M.Gadgets.placeDispenser(game);
      if (ok) game.flow.update(A.toCell(game.hero.x), A.toCell(game.hero.y));
      return ok;
    };

    game.on = (fn) => { game.listeners.push(fn); return () => { game.listeners = game.listeners.filter((f) => f !== fn); }; };
    game.emit = (type, data) => { for (const f of game.listeners) f(type, data || {}, game); };

    game.damageHero = (amount, source) => {
      const h = game.hero;
      if (game.state !== 'playing' || h.protection > 0) return false;
      amount = diff.heroDamageRoundUp ? Math.ceil(amount * diff.heroDamage - 1e-9) : amount * diff.heroDamage;
      h.protection = M.ticks(T.hero.protection);
      if (game.variety && game.variety.pearl) game.variety.pearl.guard = false;
      h.sinceDamage = 0;
      h.regenTicks = 0;
      if (!game.invulnerable) h.hp = Math.max(0, h.hp - amount);
      game.emit('heroHurt', { amount, source, hp: h.hp });
      if (h.hp <= 0) game.killHero();
      return true;
    };
    game.killHero = () => {
      game.hero.lives--;
      game.state = 'gameover';
      game.gameOverTicks = 0;
      game.blockedKeys = new Set(game.lastHeld || []);
      game.emit('gameOver', { wave: game.wave.number });
    };

    game.damageMob = (m, amount, source) => {
      if (m.dead) return;
      m.hp -= amount;
      game.emit('mobHit', { id: m.id, amount, source });
      if (m.hp <= 0) {
        m.dead = true;
        m.hp = 0;
        m.fuse = 0;
        game.kills++;
        M.Progression.onKill(game, m, source);
        const puff = { kind: 'poof', x: m.x, y: m.y, age: 0, life: M.ticks(E.poofTime) };
        if (game.look && game.look.poof) puff.mob = true;
        game.effects.push(puff);
        game.emit('mobKilled', { id: m.id, type: m.type, x: m.x, y: m.y, source });
        if (features.score) {
          const gained = M.Score.addKill(game, m.type);
          if (features.hudFeedback) {
            game.killScores.push({ x: m.x, y: m.y, points: gained, age: 0, life: M.ticks(E.killScoreTime) });
            if (game.killScores.length > E.maxKillScores) game.killScores.shift();
          }
        }
        if (m.elite) M.Variety.eliteDrop(game, m);
        else if (features.pickups) M.Pickups.onKill(game, m.x, m.y);
        if (features.chests && m.type === 'ravager') M.Pickups.spawnChest(game, m.x, m.y);
        return;
      }
      game.effects.push({ kind: 'spark', x: m.x, y: m.y, age: 0, life: M.ticks(E.sparkTime) });
      M.Mobs.staggerMob(m);
    };

    game.spawnMob = (type, x, y, gate = null) => {
      const scale = (game.wave.comp ? game.wave.comp.speed : 1) * diff.speed * (cursed('haste') ? CU.haste.speed : 1);
      const m = M.Mobs.createMob(game, type, x, y, scale, gate);
      m.clearPath = A.corridorClear(arena, x, y, game.hero.x, game.hero.y);
      game.mobs.push(m);
      if (type === 'ravager') { game.notice(m.name ? m.name.toUpperCase() : 'RAVAGER'); game.emit('ravagerRoar', { id: m.id }); }
      return m;
    };

    function startWave(n) {
      const w = game.wave;
      w.number = n;
      w.phase = 'active';
      w.comp = M.Waves.composition(n);
      w.queue = M.Waves.spawnOrder(w.comp, game.rng);
      w.spawned = 0;
      w.spawnTimer = 0;
      if (game.variety) M.Variety.planElite(game);
      game.notice('WAVE ' + n);
      game.emit('waveStart', { wave: n, comp: w.comp });
    }

    function spawnNext() {
      const w = game.wave;
      const slot = w.queue[w.spawned++];
      const type = M.Waves.spawnType(slot, features);
      const gi = w.gate;
      w.gate = (w.gate + 1) % arena.gates.length;
      const g = arena.gates[gi];
      const [cx, cy] = g.spawns[game.rng.int(g.spawns.length)];
      const m = game.spawnMob(type, A.center(cx), A.center(cy), gi);
      m.slot = slot;
      if (game.variety) M.Variety.onSpawn(game, m, w.spawned - 1);
      game.emit('spawn', { id: m.id, slot, type, x: m.x, y: m.y, gate: gi, wave: w.number });
    }

    function updateWave() {
      const w = game.wave;
      if (w.phase !== 'active') {
        if (w.timer > 0) w.timer--;
        if (w.timer <= 0) startWave(w.number ? w.number + 1 : w.start);
        else return;
      }
      if (w.spawned < w.queue.length) {
        if (w.spawnTimer > 0) w.spawnTimer--;
        if (w.spawnTimer <= 0 && game.mobs.length < T.waves.liveCap) {
          spawnNext();
          w.spawnTimer = M.ticks(w.comp.spawnInterval * diff.spawnInterval);
        }
      } else if (game.mobs.length === 0) {
        w.phase = 'break';
        w.timer = M.ticks(T.waves.breakTime);
        if (features.tnt) M.Tnt.refill(game);
        if (features.chests && !cursed('scarcity')) M.Pickups.spawnChest(game);
        game.notice('WAVE CLEAR');
        game.emit('waveClear', { wave: w.number });
        M.Progression.onClear(game, w.number);
        if (game.variety) M.Variety.onClear(game);
      }
    }

    function updateHero(inp) {
      const h = game.hero;
      if (h.protection > 0) h.protection--;
      if (h.cooldown > 0) h.cooldown--;
      if (h.attackAnim > 0) h.attackAnim--;
      h.sinceDamage++;
      const cap = M.Progression.cap(game, T.hero.regenCap);
      if (h.hp < cap && h.sinceDamage > M.ticks(mods.regenDelay) && !cursed('noHealing')) {
        h.regenTicks++;
        if (h.regenTicks >= M.ticks(T.hero.regenInterval)) {
          h.regenTicks = 0;
          h.hp = Math.min(cap, h.hp + T.hero.regenAmount);
          game.emit('regen', { hp: h.hp });
        }
      }
      const dir = M.dirFromSigns(Math.sign(inp.x || 0), Math.sign(inp.y || 0));
      h.moving = dir >= 0;
      if (dir >= 0) {
        const d = M.DIRS[dir];
        if (!inp.strafe) h.facing = dir;
        const s = T.hero.speed * dt * (heroKind ? heroKind.speed : 1) * (game.variety || game.hazards ? M.Variety.heroSpeed(game) : 1) * (game.hazards ? M.Hazards.speed(game, h) : 1);
        const x0 = h.x, y0 = h.y;
        A.moveActor(arena, h, d.x * s, d.y * s, false);
        h.moving = Math.hypot(h.x - x0, h.y - y0) > 1e-3;
      }
      if (game.variety && game.variety.pearl && game.variety.pearl.cooldown > 0) game.variety.pearl.cooldown--;
      for (const code of inp.pressed || []) {
        const act = M.Input.KEYMAP[code];
        if (act === 'pearl') { if (game.variety) M.Variety.pearl(game, dir); }
        else if (act === 'prev') game.cycleWeapon(-1);
        else if (act === 'next') game.cycleWeapon(1);
        else if (act && act.startsWith('slot')) { const w = M.Weapons.HOTBAR[Number(act.slice(4)) - 1]; if (w) game.selectWeapon(w); }
      }
      if (inp.attack && h.cooldown <= 0) {
        const name = h.weapon;
        const w = M.Weapons.stats(game, name);
        if (M.Weapons.WEAPONS[name].fire(game, h)) {
          h.cooldown = M.ticks(w.cooldown);
          h.attackAnim = M.ticks(E.attackFrame);
          h.lastAttack = name;
          game.shots++;
          game.emit('shoot', { weapon: name, dir: h.facing });
        }
      }
      game.flow.update(A.toCell(h.x), A.toCell(h.y));
    }

    function updateEffects() {
      for (const e of game.effects) e.age++;
      game.effects = game.effects.filter((e) => e.age < e.life);
      for (const k of game.killScores) k.age++;
      game.killScores = game.killScores.filter((k) => k.age < k.life);
      for (const s of game.scorches) s.age++;
      game.scorches = game.scorches.filter((s) => s.age < s.life);
    }

    // Advance one fixed 60 Hz step. Returns 'retry' when Retry is confirmed.
    game.step = (inp = NO_INPUT) => {
      if (game.state === 'gameover') {
        game.gameOverTicks++;
        updateEffects();
        const held = new Set(inp.held || []);
        for (const k of inp.released || []) game.blockedKeys.delete(k);
        for (const k of Array.from(game.blockedKeys)) if (!held.has(k)) game.blockedKeys.delete(k);
        const fresh = (inp.pressed || []).filter((k) => M.Input.CONFIRM.has(k) && !game.blockedKeys.has(k));
        const confirm = inp.pressed ? fresh.length > 0 : !!inp.confirmPressed;
        if (game.gameOverTicks <= M.ticks(E.gameOverDelay)) {
          for (const k of fresh) if (held.has(k)) game.blockedKeys.add(k);
          return null;
        }
        if (confirm) {
          game.emit('retry', {});
          return 'retry';
        }
        return null;
      }
      game.lastHeld = inp.held || [];
      game.tick++;
      updateHero(inp);
      if (game.look && game.look.pet) M.Cosmetics.followPet(game);
      updateWave();
      game.flow.update(A.toCell(game.hero.x), A.toCell(game.hero.y));
      M.Mobs.updateMobs(game);
      if (game.state !== 'playing') return null;
      if (game.hazards) M.Hazards.update(game);
      if (game.variety || game.hazards) { M.Variety.update(game); if (game.state !== 'playing') return null; }
      M.Weapons.updateProjectiles(game);
      if (game.state !== 'playing') return null;
      M.Gadgets.update(game);
      if (features.tnt) M.Tnt.update(game);
      if (game.state !== 'playing') return null;
      if (game.mobs.some((m) => m.dead)) game.mobs = game.mobs.filter((m) => !m.dead);
      if (features.pickups) M.Pickups.update(game);
      if (features.score) M.Score.update(game);
      game.hero.walk = game.hero.moving ? (game.hero.walk || 0) + 1 : 0;
      for (const m of game.mobs) { m.walk = m.moving ? (m.walk || 0) + 1 : 0; M.Anim.step(game, m); }
      if (game.notices.length && ++game.noticeTicks >= M.ticks(E.noticeTime)) { game.notices.shift(); game.noticeTicks = 0; }
      updateEffects();
      return null;
    };

    const finite = (v) => (v === Infinity ? 'INF' : v);
    const ammoOut = (w) => finite(game.inventory[w].ammo);
    game.snapshot = () => ({
      seed: game.seed, tick: game.tick, time: game.tick / E.tickHz, state: game.state,
      gameOverTime: game.gameOverTicks / E.tickHz,
      kills: game.kills, shots: game.shots,
      mods: Object.assign({}, mods),
      hazards: game.hazards ? { cells: game.hazards.cells.length, heroStatus: M.Variety.list(game.hero), beams: game.hazards.beams.length } : null,
      loadout: { hero: heroId, variants: Object.values(game.variants).map((v) => v.variant) },
      look: game.look ? { armor: game.look.armor, cape: game.look.cape, poof: game.look.poof, skins: Object.assign({}, game.look.skins),
        pet: game.look.pet ? { id: game.look.pet.id, x: game.look.pet.x, y: game.look.pet.y, facing: M.DIRS[game.look.pet.facing].name, moving: game.look.pet.moving } : null } : null,
      variety: game.variety ? { pool: game.variety.pool.slice(), enchants: game.variety.owned.slice(), offer: game.variety.offer ? game.variety.offer.slice() : null,
        heroStatus: M.Variety.list(game.hero), particles: game.variety.particles.length, elites: game.run.elites,
        pearl: game.variety.pearl ? { cooldown: game.variety.pearl.cooldown / E.tickHz, uses: game.variety.pearl.uses } : null } : null,
      hero: {
        x: game.hero.x, y: game.hero.y, facing: M.DIRS[game.hero.facing].name,
        hp: game.hero.hp, maxHp: game.hero.maxHp, weapon: game.hero.weapon,
        protection: game.hero.protection / E.tickHz, cooldown: game.hero.cooldown / E.tickHz,
        moving: game.hero.moving,
        ammo: ammoOut(game.hero.weapon),
      },
      score: game.score.points,
      multiplier: game.score.multiplier,
      bestMultiplier: game.score.best,
      arena: game.arenaId,
      difficulty: game.difficulty,
      curses: game.curses.slice(),
      animation: {
        hero: M.Anim.hero(game),
        mobs: game.mobs.map((m) => Object.assign({ id: m.id }, M.Anim.mob(m))),
      },
      milestones: game.score.reached.slice(),
      upgrades: Object.keys(game.upgrades),
      inventory: Object.fromEntries(M.Weapons.ORDER.map((w) => [w, { owned: game.inventory[w].owned, ammo: ammoOut(w), max: finite(M.Weapons.maxAmmo(game, w)) }])),
      pickups: game.pickups.map((p) => ({ id: p.id, kind: p.kind, weapon: p.weapon || null, x: p.x, y: p.y, life: finite(p.life === Infinity ? Infinity : (p.life - p.age) / E.tickHz) })),
      tnt: game.tnt.map((t) => ({ id: t.id, cx: t.cx, cy: t.cy, fixed: t.fixed, lit: t.lit, fuse: t.fuse / E.tickHz })),
      potions: game.potions.map((p) => ({ id: p.id, x: p.x, y: p.y, x1: p.x1, y1: p.y1 })),
      dispensers: game.dispensers.map((d) => ({ id: d.id, cx: d.cx, cy: d.cy, hp: d.hp, arrows: d.arrows, age: d.age / E.tickHz })),
      killScores: game.killScores.map((k) => ({ x: k.x, y: k.y, points: k.points, age: k.age / E.tickHz })),
      scorches: game.scorches.map((s) => ({ x: s.x, y: s.y, age: s.age / E.tickHz })),
      nextUnlock: (() => { const ms = M.Weapons.nextMilestone(game); return ms ? 'NEXT x' + ms.at + ' ' + M.Weapons.milestoneName(ms, game) : null; })(),
      notice: game.notices[0] || null,
      wave: {
        number: game.wave.number, phase: game.wave.phase,
        spawned: game.wave.spawned, total: game.wave.comp ? game.wave.comp.total : 0,
        timer: game.wave.timer / E.tickHz,
      },
      mobs: game.mobs.map((m) => ({ id: m.id, type: m.kind, slot: m.slot || m.type, x: m.x, y: m.y, hp: m.hp, status: M.Variety.list(m), elite: m.elite || null,
        facing: M.DIRS[m.facing].name, inGate: m.inGate, stagger: m.stagger > 0, trying: m.trying, mode: m.mode, fuse: m.fuse / E.tickHz, windup: m.windup / E.tickHz })),
      projectiles: game.projectiles.map((p) => ({ id: p.id, kind: p.look || p.kind, owner: p.owner, x: p.x, y: p.y, dir: M.DIRS[p.dir].name })),
      effects: game.effects.map((e) => ({ kind: e.kind, x: e.x, y: e.y, age: e.age })),
    });

    return game;
  }

  // A session owns the current run and handles Retry.
  function createSession(opts = {}) {
    const session = { opts, runs: 1, game: createGame(opts) };
    session.retry = () => {
      session.runs++;
      const seed = opts.fixedSeed ? opts.seed : (opts.seed === undefined ? 1 : opts.seed) + session.runs - 1;
      session.game = createGame(Object.assign({}, opts, { seed }));
      return session.game;
    };
    session.step = (inp) => {
      if (session.game.step(inp) === 'retry') session.retry();
      return session.game;
    };
    return session;
  }

  M.createGame = createGame;
  M.createSession = createSession;
  M.NO_INPUT = NO_INPUT;

  if (isNode) module.exports = M;
})();
