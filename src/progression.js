(function () {
  'use strict';
  const isNode = typeof module === 'object' && module.exports && typeof require === 'function';
  if (isNode) { require('./tuning.js'); require('./features.js'); require('./cosmetics.js'); }
  const M = globalThis.Mobyard || (globalThis.Mobyard = {});

  const P = M.TUNING.progression;
  const MEDALS = Object.freeze(['bronze', 'silver', 'gold']);

  // Counters for one run. Nothing here changes how the run plays.
  function createRun() {
    return { wavesCleared: 0, cleared: 0, bosses: 0, bossKills: {}, elites: 0, chests: 0, won: false, banked: null, slotKills: {}, skeletons: 0, tntBlast: 0, mobs: {} };
  }
  const SLOTS = Object.freeze(['bow', 'sword', 'crossbow', 'tnt', 'potion', 'dispenser']);
  const slotName = (source) => (SLOTS.includes(source) ? source : P.variants && Object.prototype.hasOwnProperty.call(P.variants, source) ? SLOTS[P.variants[source].slot - 1] : null);
  function onKill(game, m, source) {
    const run = game.run, slot = slotName(source);
    if (slot) run.slotKills[slot] = (run.slotKills[slot] || 0) + 1;
    if ((m.slot || m.type) === 'skeleton') run.skeletons++;
    if (m.elite) game.run.elites++;
    if (m.type !== 'ravager') { const k = m.kind || m.type; run.mobs[k] = (run.mobs[k] || 0) + 1; }
    if (m.type !== 'ravager') return;
    const r = game.run;
    r.bosses++;
    r.bossKills[m.kind] = (r.bossKills[m.kind] || 0) + 1;
  }
  function onClear(game, n) {
    const r = game.run;
    r.wavesCleared++;
    r.cleared = Math.max(r.cleared, n);
    if (game.features.progression1 && n === P.victory.wave && !r.won) {
      r.won = true;
      game.emit('victory', { wave: n });
    }
  }

  function emeralds(o) {
    const E = P.emeralds;
    const base = E.perWave * (o.wavesCleared || 0) + E.perKills * Math.floor((o.kills || 0) / E.killsPer) +
      E.perElite * (o.elites || 0) + E.perBoss * (o.bosses || 0) + (o.won ? E.victory : 0);
    const bonus = o.curses && P.curses ? 1 + P.curses.emeraldBonus * o.curses : 1;
    const paid = Math.round(base * E.difficulty[o.difficulty || 'normal'] * bonus);
    return o.kills > 0 ? Math.max(E.minimum, paid) : paid;
  }

  function medalRank(reached, cleared) {
    const T = P.medals;
    if (reached >= T.gold.wave) return 3;
    if (cleared >= T.silver.wave) return 2;
    if (reached >= T.bronze.wave) return 1;
    return 0;
  }

  // What banking this run now would pay.
  function preview(save, game) {
    const r = game.run;
    if (r.banked) return r.banked;
    const key = game.arenaId + ':' + game.difficulty;
    const paid = emeralds({ wavesCleared: r.wavesCleared, kills: game.kills, elites: r.elites, bosses: r.bosses, won: r.won, difficulty: game.difficulty, curses: game.curses ? game.curses.length : 0 });
    const had = save.medals[key] || 0;
    const rank = medalRank(game.wave.number, r.cleared);
    const unlocks = [];
    for (let i = had; i < rank; i++) unlocks.push({ id: MEDALS[i], label: MEDALS[i].toUpperCase() + ' MEDAL', reward: P.medals[MEDALS[i]].reward });
    const rewards = unlocks.reduce((s, u) => s + u.reward, 0);
    const opened = openedBy(save, game);
    // A newly opened biome leads the list so it is never hidden behind medals.
    const shown = opened.map((a) => ({ id: a, label: a.toUpperCase() + ' ARENA OPEN', reward: 0 }));
    if (game.variety && r.bosses > 0 && !M.Variety.pearlUnlocked(save)) shown.push({ id: 'pearl', label: 'ENDER PEARL', reward: 0 });
    shown.push(...unlocks);
    const rank2 = Math.max(had, rank);
    let earned = [], bonus = 0;
    if (game.goals) {
      const after = { stats: addStats(save.stats, game), medals: Object.assign({}, save.medals, rank2 > 0 ? { [key]: rank2 } : {}), arenas: save.arenas.concat(opened), advancements: save.advancements };
      earned = met(after);
      for (const id of earned) {
        const reward = P.adv[id].reward || 0;
        bonus += reward;
        // The pearl and the biomes already have their own rows.
        if (id === 'pearl' || BIOMES.includes(id)) continue;
        shown.push({ id: 'adv_' + id, adv: id, label: LABELS[id], reward });
      }
    }
    let cosmetics = [];
    if (game.cosmetics) {
      const after = { stats: addStats(save.stats, game), advancements: save.advancements.concat(earned), hardcoreWin: game.difficulty === 'hardcore' && r.won };
      const c = M.Cosmetics.rows(save, after);
      cosmetics = c.cosmetics; bonus += c.reward;
      // Netherite goes ahead of the medals so it is always shown.
      const lead = c.rows.filter((u) => M.Cosmetics.ITEMS[u.cosmetic] && M.Cosmetics.ITEMS[u.cosmetic].need === 'hardcore_victory');
      shown.splice(opened.length, 0, ...lead);
      shown.push(...c.rows.filter((u) => !lead.includes(u)));
    }
    return { key, paid, rewards: rewards + bonus, emeralds: paid + rewards + bonus, rank: rank2, unlocks: shown, opened, advancements: earned, cosmetics };
  }

  // MY-114: the state banking this run now would leave. Writes to neither the save nor the run.
  function previewState(save, game) {
    const r = game.run;
    if (r.banked) return save;
    const key = game.arenaId + ':' + game.difficulty, rank = Math.max(save.medals[key] || 0, medalRank(game.wave.number, r.cleared));
    const after = Object.assign({}, save, { stats: addStats(save.stats, game), medals: Object.assign({}, save.medals, rank > 0 ? { [key]: rank } : {}), arenas: save.arenas.concat(openedBy(save, game)) });
    if (game.goals) after.advancements = save.advancements.concat(met(after));
    return after;
  }

  function bank(save, game) {
    const r = game.run;
    if (r.banked) return r.banked;
    const out = preview(save, game);
    r.banked = out;
    save.runs++;
    save.emeralds += out.emeralds;
    if (out.rank > 0) save.medals[out.key] = out.rank;
    for (const a of out.opened) if (!save.arenas.includes(a)) save.arenas.push(a);
    save.stats = addStats(save.stats, game);
    if (game.goals) save.advancements = save.advancements.concat(out.advancements);
    if (game.cosmetics) { save.cosmetics = (save.cosmetics || []).concat(out.cosmetics); M.Cosmetics.showDecor(save, out.cosmetics); }
    return out;
  }
  const COUNTERS = Object.freeze(['skeletons', 'elites', 'tntBlast', 'slots', 'victories', 'hardWave', 'overworldWave', 'netherWave']);
  const stats = () => Object.assign({ kills: 0, bosses: {}, chests: 0, bestMultiplier: 0, slotKills: {}, mobs: {} }, Object.fromEntries(COUNTERS.map((k) => [k, 0])));
  function addStats(old, game) {
    const r = game.run, s = Object.assign(stats(), old, { bosses: Object.assign({}, old.bosses), slotKills: Object.assign({}, old.slotKills), mobs: Object.assign({}, old.mobs) });
    if (game.cosmetics) for (const k of M.Cosmetics.REGULAR) if (r.mobs[k]) s.mobs[k] = (s.mobs[k] || 0) + r.mobs[k];
    s.kills += game.kills;
    s.chests += r.chests;
    s.bestMultiplier = Math.max(s.bestMultiplier, game.score.best);
    for (const k of Object.keys(r.bossKills)) s.bosses[k] = (s.bosses[k] || 0) + r.bossKills[k];
    if (!game.goals) return s;
    for (const k of Object.keys(r.slotKills)) s.slotKills[k] = (s.slotKills[k] || 0) + r.slotKills[k];
    s.skeletons += r.skeletons;
    s.elites += r.elites;
    s.tntBlast = Math.max(s.tntBlast, r.tntBlast);
    s.slots = Math.max(s.slots, SLOTS.filter((w) => game.inventory[w] && game.inventory[w].owned).length);
    if (r.won) s.victories++;
    const w = game.wave.number, a = game.arenaId;
    if (game.difficulty === 'hard') s.hardWave = Math.max(s.hardWave, w);
    if (P.path.open.includes(a)) s.overworldWave = Math.max(s.overworldWave, w);
    if (a === 'nether') s.netherWave = Math.max(s.netherWave, w);
    return s;
  }

  // Advancements.
  const LABELS = Object.freeze({ pearl: 'ENDER PEARL', nether: 'NETHER', underwater: 'UNDERWATER', end: 'END', alex: 'ALEX', villager: 'VILLAGER',
    ironGolem: 'IRON GOLEM', mace: 'MACE', trident: 'TRIDENT', windCharge: 'WIND CHARGE', hardcore: 'HARDCORE', curses: 'CURSES', tntBlast: 'RED CAPE',
    eliteHunter: 'WOLF PET', bronzeAll: 'BLUE CAPE', goldAny: 'GOLD HUNTER', chain: 'CHAIN MASTER', slayer: 'SLAYER', arsenal: 'FULL ARSENAL', bossAll: 'BOSS HUNTER' });
  const ADV = Object.freeze(Object.keys(P.adv || {}));
  const BOSSES = Object.freeze(['ravager'].concat(Object.values(M.TUNING.biomes.roster).map((r) => r.ravager.id)));
  const ARENAS = Object.freeze(P.path.open.concat(['nether', 'underwater', 'end']));
  function progressOf(save, id) {
    const s = save.stats, n = (k) => s[k] || 0, bosses = Object.values(s.bosses).reduce((x, y) => x + y, 0);
    const medals = Object.entries(save.medals).map(([k, v]) => [k.split(':')[0], v]).filter(([a]) => ARENAS.includes(a));
    const arena = (b, wave, from) => (save.arenas.includes(b) || (from && medals.some(([a, v]) => from.includes(a) && v >= 1)) ? Math.max(wave, P.adv[b].goal) : wave);
    switch (id) {
      case 'pearl': case 'ironGolem': return bosses;
      case 'nether': return arena('nether', n('overworldWave'), P.path.open);
      case 'underwater': return arena('underwater', s.bosses[P.path.underwater.boss] || 0);
      case 'end': return arena('end', n('netherWave'), ['nether']);
      case 'alex': case 'chain': return s.bestMultiplier;
      case 'villager': return s.chests;
      case 'mace': return (s.slotKills && s.slotKills.sword) || 0;
      case 'windCharge': return (s.slotKills && s.slotKills.potion) || 0;
      case 'trident': return n('skeletons');
      case 'hardcore': return n('hardWave');
      case 'curses': return n('victories');
      case 'tntBlast': return n('tntBlast');
      case 'eliteHunter': return n('elites');
      case 'bronzeAll': return new Set(medals.filter(([, v]) => v >= 1).map(([a]) => a)).size;
      case 'goldAny': return medals.filter(([, v]) => v >= 3).length;
      case 'slayer': return s.kills;
      case 'arsenal': return n('slots');
      case 'bossAll': return BOSSES.filter((b) => s.bosses[b] > 0).length;
      default: return 0;
    }
  }
  const met = (save) => ADV.filter((id) => !save.advancements.includes(id) && progressOf(save, id) >= P.adv[id].goal);
  // Grants every met advancement and pays its emerald reward.
  function award(save) {
    const ids = met(save);
    for (const id of ids) { save.advancements.push(id); save.emeralds += P.adv[id].reward || 0; }
    return ids;
  }

  // Loadout.
  const HERO_IDS = Object.freeze(['steve'].concat(Object.keys(P.heroes || {})));
  const VARIANT_IDS = Object.freeze(Object.keys(P.variants || {}));
  const LOADOUT_IDS = Object.freeze(HERO_IDS.slice(1).concat(VARIANT_IDS));
  const owns = (save, id) => save.advancements.includes(id);
  const hasLoadout = (save) => LOADOUT_IDS.some((id) => owns(save, id));
  // The saved choice, limited to what is unlocked.
  function loadoutOf(save) {
    const l = save.loadout || {};
    return { hero: HERO_IDS.includes(l.hero) && owns(save, l.hero) ? l.hero : 'steve', variants: VARIANT_IDS.filter((v) => (l.variants || []).includes(v) && owns(save, v)) };
  }
  const variantIn = (slot) => VARIANT_IDS.find((v) => P.variants[v].slot === slot);
  // Equips a hero, or a slot's base weapon or variant. True when the choice changed.
  function equip(save, id, slot) {
    const l = loadoutOf(save);
    if (!slot) {
      if (!HERO_IDS.includes(id) || (id !== 'steve' && !owns(save, id)) || l.hero === id) return false;
      l.hero = id;
    } else {
      const v = variantIn(slot), on = l.variants.includes(v);
      if (!v) return false;
      if (id === v) { if (on || !owns(save, v)) return false; l.variants = VARIANT_IDS.filter((x) => x === v || l.variants.includes(x)); }
      else { if (!on) return false; l.variants = l.variants.filter((x) => x !== v); }
    }
    const curses = cleanCurses(save.loadout && save.loadout.curses);
    save.loadout = Object.assign(l, { equipped: M.Cosmetics.worn(save), curses });
    return true;
  }

  // Hardcore and curses.
  const CURSES = Object.freeze(['noHealing', 'haste', 'scarcity', 'famine']);
  const cleanCurses = (v) => (Array.isArray(v) && P.curses ? CURSES.filter((c) => v.includes(c)).slice(0, P.curses.max) : []);
  const hasHardcore = (save) => !!M.FEATURES.progression5 && owns(save, 'hardcore');
  const hasCurses = (save) => !!M.FEATURES.progression5 && owns(save, 'curses');
  const cursesOf = (save) => (hasCurses(save) ? cleanCurses(save.loadout && save.loadout.curses) : []);
  // Turns one curse on or off. True when the choice changed.
  function toggleCurse(save, id) {
    if (!hasCurses(save) || !CURSES.includes(id)) return false;
    const cur = cursesOf(save), on = cur.includes(id);
    if (!on && cur.length >= P.curses.max) return false;
    save.loadout = Object.assign({}, save.loadout, { curses: cleanCurses(on ? cur.filter((c) => c !== id) : cur.concat([id])) });
    return true;
  }
  function hardcore() {
    const H = P.hardcore;
    return { startWave: H.startWave, loadout: H.loadout.slice(), multiplier: H.multiplier,
      usedMilestones: M.Weapons.MILESTONES.filter((m) => m.at <= H.multiplier).map((m) => m.at),
      speed: H.speed, spawnInterval: M.TUNING.expansion.difficulties.normal.spawnInterval, heroDamage: H.heroDamage, heroDamageRoundUp: true, score: H.score };
  }

  // Biome path.
  const BIOMES = Object.freeze(['nether', 'underwater', 'end']);
  const isOpen = (save, arena) => P.path.open.includes(arena) || save.arenas.includes(arena);
  function openedBy(save, game) {
    const T = P.path, a = game.arenaId, w = game.wave.number, out = [];
    if (T.open.includes(a) && w >= T.nether.wave) out.push('nether');
    if (game.run.bossKills[T.underwater.boss] > 0) out.push('underwater');
    if (a === 'nether' && w >= T.end.wave) out.push('end');
    return out.filter((b) => !save.arenas.includes(b));
  }

  // Beacon.
  const BEACON = Object.freeze({ vitality: 'hp', recovery: 'delay', reach: 'radius', focus: 'drain' });
  const UPGRADES = Object.freeze(Object.keys(BEACON));
  const maxRank = (id) => P.beacon[id].cost.length;
  const rankOf = (beacon, id) => { const r = beacon && beacon[id]; return Number.isInteger(r) && r > 0 ? Math.min(r, maxRank(id)) : 0; };
  const level = (beacon) => UPGRADES.reduce((s, id) => s + rankOf(beacon, id), 0);
  const spent = (beacon) => UPGRADES.reduce((s, id) => s + P.beacon[id].cost.slice(0, rankOf(beacon, id)).reduce((x, c) => x + c, 0), 0);
  const nextCost = (beacon, id) => { const r = rankOf(beacon, id); return r < maxRank(id) ? P.beacon[id].cost[r] : null; };
  function buy(save, id) {
    if (!UPGRADES.includes(id)) return false;
    const cost = nextCost(save.beacon, id);
    if (cost === null || save.emeralds < cost) return false;
    save.emeralds -= cost;
    save.beacon[id] = rankOf(save.beacon, id) + 1;
    return true;
  }
  function resetBeacon(save) {
    const refund = spent(save.beacon);
    save.emeralds += refund;
    save.beacon = {};
    return refund;
  }
  const fullBeacon = () => Object.fromEntries(UPGRADES.map((id) => [id, maxRank(id)]));
  // The run's stats after Beacon. With no ranks this is the baseline.
  function modifiers(beacon) {
    const T = M.TUNING;
    const v = (id, base) => { const r = rankOf(beacon, id); return r ? P.beacon[id][BEACON[id]][r - 1] : base; };
    return {
      maxHp: T.hero.hp + v('vitality', 0),
      regenDelay: v('recovery', T.hero.regenDelay),
      radius: v('reach', T.pickups.radius),
      drain: v('focus', 1),
    };
  }

  // A healing cap of the baseline HP means the hero's max HP.
  const cap = (game, c) => (game.features && game.features.progression1 && c === M.TUNING.hero.hp ? game.hero.maxHp : c);

  // Named QA test profiles.
  const PROFILES = Object.freeze({
    fresh: () => ({}),
    beacon: () => ({ runs: 1, beacon: fullBeacon() }),
    open: () => ({ runs: 1, arenas: BIOMES.slice() }),
    variety: () => ({ runs: 1, emeralds: 300, stats: Object.assign(stats(), { kills: 1, bosses: { ravager: 1 }, bestMultiplier: 1 }), enchants: P.enchants.tablePool.slice() }),
    goals: () => ({ runs: 1, arenas: BIOMES.slice(), advancements: ADV.slice(), stats: Object.assign(stats(), { bosses: Object.fromEntries(BOSSES.map((b) => [b, 1])) }) }),
    challenge: () => {
      const g = PROFILES.goals();
      g.stats.hardWave = P.hardcore.unlockWave; g.stats.victories = P.adv.curses.goal;
      return g;
    },
    cosmetics: () => {
      const C = M.Cosmetics;
      return Object.assign(PROFILES.goals(), { cosmetics: C.IDS.slice(), decorShown: true, loadout: { hero: 'steve', variants: [], equipped: Object.assign(Object.fromEntries(C.EQUIP_SLOTS.map((k) => [k, C.IDS.find((id) => C.slotOf(id) === k)])), { decor: C.DECOR.slice() }) } });
    },
  });

  M.Progression = { previewState, CURSES, cleanCurses, hasHardcore, hasCurses, cursesOf, toggleCurse, hardcore, HERO_IDS, VARIANT_IDS, LOADOUT_IDS, hasLoadout, loadoutOf, variantIn, equip, SLOTS, COUNTERS, stats, ADV, LABELS, BOSSES, progressOf, met, award, MEDALS, createRun, onKill, onClear, emeralds, medalRank, preview, bank,
    BIOMES, isOpen, openedBy, BEACON, UPGRADES, maxRank, rankOf, level, spent, nextCost, buy, resetBeacon, fullBeacon, modifiers, cap, PROFILES };
  if (isNode) module.exports = M;
})();
