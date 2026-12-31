(function () {
  'use strict';
  const isNode = typeof module === 'object' && module.exports && typeof require === 'function';
  if (isNode) { require('./tuning.js'); require('./features.js'); require('./weapons.js'); }
  const M = globalThis.Mobyard || (globalThis.Mobyard = {});

  const P = M.TUNING.progression;
  const tuned = (src) => src.split('.').reduce((o, k) => o[k], P);
  const SLOTS = ['bow', 'sword', 'crossbow', 'tnt', 'potion', 'dispenser'];
  const SLOT_NAMES = { bow: 'BOW', sword: 'SWORD', crossbow: 'CROSSBOW', tnt: 'TNT', potion: 'POTION', dispenser: 'DISPENSER' };
  const MOB_SLOTS = ['zombie', 'spider', 'skeleton', 'creeper', 'ravager'];
  const BIOMES = Object.freeze(['overworld', 'nether', 'underwater', 'end']);
  const ROSTER = Object.freeze(Object.fromEntries(BIOMES.map((b) => [b, Object.freeze(MOB_SLOTS.map((s) => (b === 'overworld' ? s : M.TUNING.biomes.roster[b][s].id)))])));
  const MOBS = Object.freeze(BIOMES.flatMap((b) => ROSTER[b]));
  const BOSSES = Object.freeze(BIOMES.map((b) => ROSTER[b][4]));
  const REGULAR = Object.freeze(MOBS.filter((m) => !BOSSES.includes(m)));
  const BIOME_NAMES = { overworld: 'OVERWORLD', nether: 'NETHER', underwater: 'UNDERWATER', end: 'END' };

  // Baked from trades_a31.
  const LIST = [
    {"id":"armor_leather","name":"LEATHER ARMOR","kind":"armor","cost":"cosmetics.armor.cost.0"},
    {"id":"armor_iron","name":"IRON ARMOR","kind":"armor","cost":"cosmetics.armor.cost.1"},
    {"id":"armor_gold","name":"GOLD ARMOR","kind":"armor","cost":"cosmetics.armor.cost.2"},
    {"id":"armor_diamond","name":"DIAMOND ARMOR","kind":"armor","cost":"cosmetics.armor.cost.3"},
    {"id":"armor_netherite","name":"NETHERITE ARMOR","kind":"armor","need":"hardcore_victory"},
    {"id":"cape_emerald","name":"EMERALD CAPE","kind":"cape","cost":"cosmetics.cape.cost"},
    {"id":"cape_amethyst","name":"AMETHYST CAPE","kind":"cape","cost":"cosmetics.cape.cost"},
    {"id":"cape_red","name":"RED CAPE","kind":"cape","need":"advancement","adv":"tntBlast"},
    {"id":"cape_blue","name":"BLUE CAPE","kind":"cape","need":"advancement","adv":"bronzeAll"},
    {"id":"pet_wolf","name":"WOLF","kind":"pet","need":"advancement","adv":"eliteHunter"},
    {"id":"pet_cat","name":"CAT","kind":"pet","cost":"cosmetics.pet.cost"},
    {"id":"pet_parrot","name":"PARROT","kind":"pet","cost":"cosmetics.pet.cost"},
    {"id":"pet_allay","name":"ALLAY","kind":"pet","need":"bestiary_biomes"},
    {"id":"skin_bow_1","name":"BOW SKIN I","kind":"skin","need":"mastery","weapon":"bow","level":1},
    {"id":"skin_bow_2","name":"BOW SKIN II","kind":"skin","need":"mastery","weapon":"bow","level":3},
    {"id":"skin_sword_1","name":"DIAMOND SWORD SKIN I","kind":"skin","need":"mastery","weapon":"sword","level":1},
    {"id":"skin_sword_2","name":"DIAMOND SWORD SKIN II","kind":"skin","need":"mastery","weapon":"sword","level":3},
    {"id":"skin_crossbow_1","name":"CROSSBOW SKIN I","kind":"skin","need":"mastery","weapon":"crossbow","level":1},
    {"id":"skin_crossbow_2","name":"CROSSBOW SKIN II","kind":"skin","need":"mastery","weapon":"crossbow","level":3},
    {"id":"skin_tnt_1","name":"TNT SKIN I","kind":"skin","need":"mastery","weapon":"tnt","level":1},
    {"id":"skin_tnt_2","name":"TNT SKIN II","kind":"skin","need":"mastery","weapon":"tnt","level":3},
    {"id":"skin_potion_1","name":"SPLASH POTION SKIN I","kind":"skin","need":"mastery","weapon":"potion","level":1},
    {"id":"skin_potion_2","name":"SPLASH POTION SKIN II","kind":"skin","need":"mastery","weapon":"potion","level":3},
    {"id":"skin_dispenser_1","name":"DISPENSER SKIN I","kind":"skin","need":"mastery","weapon":"dispenser","level":1},
    {"id":"skin_dispenser_2","name":"DISPENSER SKIN II","kind":"skin","need":"mastery","weapon":"dispenser","level":3},
    {"id":"poof_golden","name":"GOLDEN POOF","kind":"poof","cost":"cosmetics.poof.cost"},
    {"id":"poof_frost","name":"FROST POOF","kind":"poof","cost":"cosmetics.poof.cost"},
    {"id":"poof_void","name":"VOID POOF","kind":"poof","cost":"cosmetics.poof.cost"},
    {"id":"trophy_ravager","name":"RAVAGER HORN","kind":"trophy","need":"boss","boss":"ravager"},
    {"id":"trophy_wither","name":"NETHER STAR","kind":"trophy","need":"boss","boss":"wither"},
    {"id":"trophy_elder_guardian","name":"HEART OF THE SEA","kind":"trophy","need":"boss","boss":"elder_guardian"},
    {"id":"trophy_ender_dragon","name":"DRAGON EGG","kind":"trophy","need":"boss","boss":"ender_dragon"},
    {"id":"banner_overworld","name":"OVERWORLD BANNER","kind":"banner","need":"bestiary_biome","biome":"overworld"},
    {"id":"banner_nether","name":"NETHER BANNER","kind":"banner","need":"bestiary_biome","biome":"nether"},
    {"id":"banner_underwater","name":"UNDERWATER BANNER","kind":"banner","need":"bestiary_biome","biome":"underwater"},
    {"id":"banner_end","name":"END BANNER","kind":"banner","need":"bestiary_biome","biome":"end"},
    {"id":"decor_hayBale","name":"HAY BALE","kind":"decor","cost":"cosmetics.blocks.cost.0"},
    {"id":"decor_bookshelf","name":"BOOKSHELF","kind":"decor","cost":"cosmetics.blocks.cost.1"},
    {"id":"decor_jukebox","name":"JUKEBOX","kind":"decor","cost":"cosmetics.blocks.cost.2"},
  ].map((c) => Object.freeze(c));
  const ITEMS = Object.freeze(Object.fromEntries(LIST.map((c) => [c.id, c])));
  const IDS = Object.freeze(LIST.map((c) => c.id));
  // MY-64: weapon skins are listed in hotbar order. Skin entries keep their page positions and are
  // refilled in M.Weapons.HOTBAR order (bow, sword, potion, crossbow, dispenser, tnt).
  function hotbarSkins(pages) {
    const skin = (id) => /^skin_([a-zA-Z]+)_\d+$/.exec(id), H = M.Weapons.HOTBAR;
    const sorted = pages.flat().filter(skin).map((id, i) => [id, i]).sort((a, b) => H.indexOf(skin(a[0])[1]) - H.indexOf(skin(b[0])[1]) || a[1] - b[1]).map((x) => x[0]);
    let k = 0;
    return Object.freeze(pages.map((p) => Object.freeze(p.map((id) => (skin(id) ? sorted[k++] : id)))));
  }
  const PAGES = hotbarSkins([
    ["armor_leather","armor_iron","armor_gold","armor_diamond","armor_netherite"],
    ["cape_emerald","cape_amethyst","cape_red","cape_blue"],
    ["pet_wolf","pet_cat","pet_parrot","pet_allay"],
    ["skin_bow_1","skin_bow_2","skin_sword_1","skin_sword_2","skin_crossbow_1","skin_crossbow_2"],
    ["skin_tnt_1","skin_tnt_2","skin_potion_1","skin_potion_2","skin_dispenser_1","skin_dispenser_2"],
    ["poof_golden","poof_frost","poof_void","decor_hayBale","decor_bookshelf","decor_jukebox"],
    ["trophy_ravager","trophy_wither","trophy_elder_guardian","trophy_ender_dragon"],
    ["banner_overworld","banner_nether","banner_underwater","banner_end"],
  ]);
  const KINDS = Object.freeze(['armor', 'cape', 'pet', 'skin', 'poof', 'trophy', 'banner', 'decor']);

  // Mastery.
  const kills = (stats, w) => (stats.slotKills && stats.slotKills[w]) || 0;
  const level = (n) => P.mastery.kills.filter((k) => n >= k).length;
  const EMERALD_LEVEL = 2;
  const skinOf = (w, lv) => 'skin_' + w + '_' + (lv === 1 ? 1 : 2);

  // Bestiary.
  const defeats = (stats, m) => (BOSSES.includes(m) ? (stats.bosses && stats.bosses[m]) || 0 : (stats.mobs && stats.mobs[m]) || 0);
  const goal = (m) => (BOSSES.includes(m) ? P.bestiary.boss : P.bestiary.regular);
  const done = (stats, b) => ROSTER[b].filter((m) => defeats(stats, m) >= goal(m)).length;
  const complete = (stats, b) => done(stats, b) === ROSTER[b].length;
  const completed = (stats) => BIOMES.filter((b) => complete(stats, b)).length;
  const seen = (stats) => MOBS.filter((m) => defeats(stats, m) > 0).length;

  const cost = (id) => (ITEMS[id] && ITEMS[id].cost ? tuned(ITEMS[id].cost) : null);
  const later = (id) => !!ITEMS[id] && ITEMS[id].need === 'hardcore_victory' && !M.FEATURES.progression5;
  function earned(save, id) {
    const c = ITEMS[id], s = save.stats;
    switch (c && c.need) {
      case 'hardcore_victory': return !!M.FEATURES.progression5 && !!save.hardcoreWin;
      case 'advancement': return save.advancements.includes(c.adv);
      case 'mastery': return level(kills(s, c.weapon)) >= c.level;
      case 'boss': return defeats(s, c.boss) > 0;
      case 'bestiary_biome': return complete(s, c.biome);
      case 'bestiary_biomes': return completed(s) >= P.cosmetics.allayBiomes;
      default: return false;
    }
  }
  // Cosmetics the save has earned but does not own yet.
  const due = (save) => IDS.filter((id) => !(save.cosmetics || []).includes(id) && earned(save, id));
  // Mastery levels gained between two sets of stats.
  function gained(before, after) {
    const out = [];
    for (const w of SLOTS) {
      const a = level(kills(before, w)), b = level(kills(after, w));
      for (let lv = a + 1; lv <= b; lv++) out.push({ weapon: w, level: lv, reward: lv === EMERALD_LEVEL ? P.mastery.reward : 0 });
    }
    return out;
  }
  // New-unlock rows for the change from save to after.
  function rows(save, after) {
    const out = [], fresh = due(Object.assign({}, after, { cosmetics: save.cosmetics || [] }));
    for (const g of gained(save.stats, after.stats)) {
      if (g.level === EMERALD_LEVEL) out.push({ id: 'mastery_' + g.weapon + '_' + g.level, weapon: g.weapon, label: SLOT_NAMES[g.weapon] + ' MASTERY ' + g.level, reward: g.reward });
      else {
        const sk = skinOf(g.weapon, g.level);
        if (fresh.includes(sk)) out.push({ id: sk, cosmetic: sk, label: ITEMS[sk].name, reward: 0 });
      }
    }
    for (const b of BIOMES) {
      const id = 'banner_' + b;
      if (fresh.includes(id)) out.push({ id, cosmetic: id, label: BIOME_NAMES[b] + ' BESTIARY DONE', reward: 0 });
    }
    for (const id of fresh) {
      const c = ITEMS[id];
      // An advancement's own row already names its cosmetic.
      if (out.some((r) => r.cosmetic === id)) continue;
      if (c.need === 'advancement' && !save.advancements.includes(c.adv)) continue;
      out.push({ id, cosmetic: id, label: c.name, reward: 0 });
    }
    return { rows: out, cosmetics: fresh, reward: out.reduce((n, r) => n + r.reward, 0) };
  }
  // Grants what an older save already earned and pays its mastery emeralds.
  function award(save) {
    const fresh = due(save);
    const paid = gained({ slotKills: {} }, save.stats).reduce((n, g) => n + g.reward, 0);
    save.cosmetics = (save.cosmetics || []).concat(fresh);
    showDecor(save, fresh);
    save.emeralds += paid;
    return fresh.length > 0 || paid > 0;
  }
  function buy(save, id) {
    const c = cost(id);
    if (c === null || save.cosmetics.includes(id) || save.emeralds < c) return false;
    save.emeralds -= c;
    save.cosmetics = save.cosmetics.concat([id]);
    showDecor(save, [id]);
    return true;
  }
  // Baked from loadout_a33.
  const EQUIP_PAGES = hotbarSkins([["armor_leather","armor_iron","armor_gold","armor_diamond","armor_netherite"],["cape_emerald","cape_amethyst","cape_red","cape_blue"],["pet_wolf","pet_cat","pet_parrot","pet_allay"],["skin_bow_1","skin_bow_2","skin_sword_1","skin_sword_2"],["skin_crossbow_1","skin_crossbow_2","skin_tnt_1","skin_tnt_2"],["skin_potion_1","skin_potion_2","skin_dispenser_1","skin_dispenser_2"],["poof_golden","poof_frost","poof_void"],["trophy_ravager","trophy_wither","trophy_elder_guardian","trophy_ender_dragon"],["banner_overworld","banner_nether","banner_underwater","banner_end"],["decor_hayBale","decor_bookshelf","decor_jukebox"]]);
  const EQUIP_SLOTS = Object.freeze(['armor', 'cape', 'pet', ...SLOTS.map((w, i) => 'skin' + (i + 1)), 'poof']);
  const DECOR = Object.freeze(IDS.filter((id) => ['trophy', 'banner', 'decor'].includes(ITEMS[id].kind)));
  // The slot an item equips in, or 'decor'.
  const slotOf = (id) => { const c = ITEMS[id]; return !c ? null : c.kind === 'skin' ? 'skin' + (SLOTS.indexOf(c.weapon) + 1) : DECOR.includes(id) ? 'decor' : c.kind; };
  // Equipped cosmetics: one per slot and a list of shown decor. Empty slots are left out.
  // The R16 shape, one id per kind, still loads.
  function equipped(v, owned) {
    const out = {};
    if (!v || typeof v !== 'object' || Array.isArray(v)) return out;
    const get = (k) => (Object.prototype.hasOwnProperty.call(v, k) ? v[k] : null);
    const ok = (id, slot) => typeof id === 'string' && Object.prototype.hasOwnProperty.call(ITEMS, id) && slotOf(id) === slot && owned.includes(id);
    const old = get('skin');
    for (const k of EQUIP_SLOTS) {
      const id = get(k);
      if (ok(id, k)) out[k] = id;
      else if (ok(old, k)) out[k] = old;
    }
    const d = get('decor'), shown = new Set(Array.isArray(d) ? d : [d]);
    for (const k of ['trophy', 'banner']) shown.add(get(k));
    const decor = DECOR.filter((id) => shown.has(id) && owned.includes(id));
    if (decor.length) out.decor = decor;
    return out;
  }
  const worn = (save) => equipped(save.loadout && save.loadout.equipped, save.cosmetics || []);
  function isOn(save, id) {
    const e = worn(save), s = slotOf(id);
    return s === 'decor' ? (e.decor || []).includes(id) : !!s && e[s] === id;
  }
  const canEquip = (save, id) => !!ITEMS[id] && (save.cosmetics || []).includes(id);
  // Equips or clears one owned cosmetic, or shows or hides one decor item.
  function toggle(save, id) {
    if (!canEquip(save, id)) return false;
    const e = worn(save), s = slotOf(id);
    if (s === 'decor') {
      const d = e.decor || [];
      e.decor = d.includes(id) ? d.filter((x) => x !== id) : d.concat([id]);
    } else if (e[s] === id) delete e[s];
    else e[s] = id;
    save.loadout = Object.assign({}, save.loadout, { equipped: equipped(e, save.cosmetics) });
    return true;
  }
  // MY-144: shows newly granted yard items. decorShown marks that the save's yard items were shown once.
  function showDecor(save, ids) {
    const add = ids.filter((id) => DECOR.includes(id));
    if (!add.length) return false;
    const e = worn(save);
    e.decor = (e.decor || []).concat(add);
    save.loadout = Object.assign({}, save.loadout, { equipped: equipped(e, save.cosmetics) });
    save.decorShown = true;
    return true;
  }
  // What a run draws: a copy of the equipped cosmetics and the pet that follows.
  function look(e, hero) {
    const w = Object.assign({}, e || {});
    const skins = {};
    SLOTS.forEach((s, i) => { if (w['skin' + (i + 1)]) skins[s] = w['skin' + (i + 1)]; });
    return { armor: w.armor || null, cape: w.cape || null, poof: w.poof || null, skins, pet: w.pet ? createPet(w.pet, hero) : null };
  }
  // The pet trails the hero's recent path. It is drawing only and touches nothing else.
  function createPet(id, hero) {
    const p = { id, x: hero.x, y: hero.y, facing: hero.facing, moving: false, walk: 0, trail: [], pearls: 0 };
    placePet(p, hero);
    return p;
  }
  // MY-154: true when the straight line from the hero to (x, y) is open floor, tested as variety.js tests a pearl.
  function petClear(arena, hero, x, y) {
    const A = M.Arena, n = Math.max(20, Math.ceil(Math.hypot(x - hero.x, y - hero.y) - 1e-9));
    for (let s = 1; s <= n; s++) {
      const px = hero.x + (x - hero.x) * s / n, py = hero.y + (y - hero.y) * s / n;
      if (!arena.walkable(A.toCell(px), A.toCell(py), false)) return false;
      const t = { x: px, y: py };
      A.resolve(arena, t, false);
      if (Math.abs(t.x - px) >= 1e-6 || Math.abs(t.y - py) >= 1e-6) return false;
    }
    return true;
  }
  function petSpot(arena, hero, f) {
    const back = ((M.DIRS[hero.facing] ? hero.facing : 2) + 4) % 8;
    for (let r = f; r >= 1; r--) for (const o of [0, 1, -1, 2, -2, 3, -3, 4]) {
      const d = M.DIRS[(back + o + 8) % 8], x = hero.x + d.x * r, y = hero.y + d.y * r;
      if (petClear(arena, hero, x, y)) return { x, y };
    }
    return { x: hero.x, y: hero.y };
  }
  function placePet(p, hero, arena) {
    const d = M.DIRS[hero.facing] || M.DIRS[2], f = P.cosmetics.pet.follow;
    p.x = hero.x - d.x * f; p.y = hero.y - d.y * f;
    if (arena && !petClear(arena, hero, p.x, p.y)) { const s = petSpot(arena, hero, f); p.x = s.x; p.y = s.y; }
    p.facing = hero.facing; p.moving = false; p.walk = 0;
    p.trail = [{ x: p.x, y: p.y }, { x: hero.x, y: hero.y }];
  }
  function followPet(game) {
    const p = game.look && game.look.pet;
    if (!p) return;
    const h = game.hero, pearl = game.variety && game.variety.pearl, uses = pearl ? pearl.uses : 0;
    if (uses !== p.pearls) { p.pearls = uses; placePet(p, h, game.arena); return; }
    const t = p.trail, last = t[t.length - 1];
    if (last.x !== h.x || last.y !== h.y) t.push({ x: h.x, y: h.y });
    let left = P.cosmetics.pet.follow, x = h.x, y = h.y;
    for (let i = t.length - 1; i > 0; i--) {
      const a = t[i], b = t[i - 1], seg = Math.hypot(a.x - b.x, a.y - b.y);
      if (seg >= left) {
        const k = seg ? left / seg : 0;
        x = a.x + (b.x - a.x) * k; y = a.y + (b.y - a.y) * k;
        if (i > 1) t.splice(0, i - 1);
        break;
      }
      left -= seg; x = b.x; y = b.y;
    }
    const dx = x - p.x, dy = y - p.y;
    p.moving = Math.hypot(dx, dy) > 0.01;
    if (p.moving) p.facing = M.nearestDir(dx, dy);
    p.x = x; p.y = y;
    p.walk = p.moving ? p.walk + 1 : 0;
  }

  M.Cosmetics = { SLOT_NAMES, BIOMES, ROSTER, MOBS, BOSSES, REGULAR, ITEMS, IDS, PAGES, KINDS, EMERALD_LEVEL, kills, level, defeats, goal, done, complete, completed, seen,
    cost, later, earned, due, gained, rows, award, buy, equipped,
    EQUIP_PAGES, EQUIP_SLOTS, DECOR, slotOf, worn, isOn, canEquip, toggle, showDecor, look, followPet };
  if (isNode) module.exports = M;
})();
