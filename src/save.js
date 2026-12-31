(function () {
  'use strict';
  const isNode = typeof module === 'object' && module.exports && typeof require === 'function';
  if (isNode) { require('./tuning.js'); require('./features.js'); require('./progression.js'); }
  const M = globalThis.Mobyard || (globalThis.Mobyard = {});

  const P = M.TUNING.progression;
  const KEY = 'mobyard_save_v3', V2 = 'mobyard_save_v2', OLD = 'mobyard_save_v1';
  const BIOMES = ['nether', 'end', 'underwater'];
  const PR = M.Progression;
  const C = M.Cosmetics;
  const loadout = () => ({ hero: 'steve', variants: [], equipped: {}, curses: [] });
  const progress = () => ({ runs: 0, emeralds: 0, beacon: {}, medals: {}, arenas: [], stats: PR.stats(), revealed: [], enchants: [], advancements: [], loadout: loadout(), cosmetics: [] });
  const REVEALS = Object.freeze(['homeBase', 'enchants', 'pearl', 'journal', 'loadout', 'hazards', 'mastery', 'bestiary', 'trades', 'cosmetics', 'hardcore', 'curses']);
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const known = (v, list) => (Array.isArray(v) ? v.filter((x, i) => list.includes(x) && v.indexOf(x) === i) : []);
  const defaults = () => Object.assign({ version: P.save.version, best: {}, muted: false, lastArena: 'open', lastDifficulty: 'normal', volume: { music: 70, sfx: 100 } }, progress());
  const num = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
  const obj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  const numMap = (v, max = Infinity) => {
    const out = {};
    if (obj(v)) for (const k of Object.keys(v)) if (num(v[k]) && v[k] <= max) out[k] = v[k];
    return out;
  };

  function storage() { try { return globalThis.localStorage || null; } catch (e) { return null; } }
  // A private copy that never reaches the browser's storage.
  function memory() {
    const d = {};
    return { getItem: (k) => (k in d ? d[k] : null), setItem: (k, v) => { d[k] = String(v); } };
  }
  function readJson(st, key) {
    try { const raw = st.getItem(key); return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
  }
  function write(st, data) {
    try { if (st) st.setItem(KEY, JSON.stringify(data)); return true; } catch (e) { return false; }
  }
  function settings(d, v) {
    if (v.best && typeof v.best === 'object') for (const k of Object.keys(v.best)) if (num(v.best[k])) d.best[k] = v.best[k];
    d.muted = v.muted === true;
    if (obj(v.volume)) for (const k of ['music', 'sfx']) { const x = v.volume[k]; if (Number.isInteger(x) && x >= 0 && x <= 100 && x % 10 === 0) d.volume[k] = x; }
    // MY-135: present only while a channel is muted.
    if (obj(v.channelMute)) for (const k of ['music', 'sfx']) if (v.channelMute[k] === true && d.volume[k] > 0) (d.channelMute || (d.channelMute = {}))[k] = true;
    if (typeof v.lastArena === 'string') d.lastArena = v.lastArena;
    if (typeof v.lastDifficulty === 'string') d.lastDifficulty = v.lastDifficulty;
  }
  function migrated(st, d) {
    if (Object.keys(d.best).length) d.runs = 1;
    d.arenas = BIOMES.filter((a) => Object.keys(d.best).some((k) => k.split(':')[0] === a));
    // A biome kept open by a migrated best score earns its advancement now.
    if (M.FEATURES.progression3) PR.award(d);
    write(st, d);
    return d;
  }
  function load(st) {
    const d = defaults();
    if (!st) return d;
    const v3 = readJson(st, KEY);
    if (obj(v3) && v3.version === P.save.version) {
      settings(d, v3);
      if (num(v3.runs)) d.runs = v3.runs;
      if (num(v3.emeralds)) d.emeralds = v3.emeralds;
      d.beacon = numMap(v3.beacon);
      for (const k of Object.keys(d.beacon)) if (!own(P.beacon, k) || !Number.isInteger(d.beacon[k]) || d.beacon[k] > P.beacon[k].cost.length) delete d.beacon[k];
      d.medals = numMap(v3.medals, Object.keys(P.medals).length);
      if (Array.isArray(v3.arenas)) d.arenas = v3.arenas.filter((a, i, l) => typeof a === 'string' && l.indexOf(a) === i);
      if (obj(v3.stats)) {
        for (const k of ['kills', 'chests', 'bestMultiplier'].concat(PR.COUNTERS)) if (num(v3.stats[k])) d.stats[k] = v3.stats[k];
        d.stats.bosses = numMap(v3.stats.bosses);
        const sk = numMap(v3.stats.slotKills);
        for (const k of PR.SLOTS) if (own(sk, k)) d.stats.slotKills[k] = sk[k];
        const mk = numMap(v3.stats.mobs);
        for (const k of C.REGULAR) if (own(mk, k)) d.stats.mobs[k] = mk[k];
      }
      d.revealed = known(v3.revealed, REVEALS);
      // An R10 save with a Beacon rank has already seen Home Base.
      if (!own(v3, 'revealed') && Object.values(d.beacon).some((r) => r > 0)) d.revealed = ['homeBase'];
      d.enchants = known(v3.enchants, P.enchants.tablePool);
      d.advancements = known(v3.advancements, PR.ADV);
      d.cosmetics = known(v3.cosmetics, C.IDS);
      if (obj(v3.loadout)) {
        if (typeof v3.loadout.hero === 'string' && own(P.heroes, v3.loadout.hero)) d.loadout.hero = v3.loadout.hero;
        d.loadout.variants = known(v3.loadout.variants, Object.keys(P.variants));
        d.loadout.equipped = C.equipped(v3.loadout.equipped, d.cosmetics);
        d.loadout.curses = PR.cleanCurses(v3.loadout.curses);
      }
      // An older save is checked once, so advancements it already meets unlock and pay now.
      const adv = M.FEATURES.progression3 && !own(v3, 'advancements') && PR.award(d).length > 0;
      const cos = M.FEATURES.progression4 && !own(v3, 'cosmetics') && C.award(d);
      // MY-144: an older save shows its owned yard items once. The marker exists only while one is owned.
      if (v3.decorShown === true && C.DECOR.some((id) => d.cosmetics.includes(id))) d.decorShown = true;
      const shown = !d.decorShown && C.showDecor(d, d.cosmetics);
      if (adv || cos || shown) write(st, d);
      return d;
    }
    const v2 = readJson(st, V2);
    if (v2 && typeof v2 === 'object' && v2.version === 2) {
      settings(d, v2);
      return migrated(st, d);
    }
    const v1 = readJson(st, OLD);
    if (v1 && typeof v1 === 'object' && v1.version === 1) {
      if (num(v1.bestScore)) d.best['open:normal'] = v1.bestScore;
      d.muted = v1.muted === true;
      return migrated(st, d);
    }
    return d;
  }
  // Clears progression only, and only once confirmed.
  function reset(d, confirmed) {
    if (confirmed !== true) return false;
    Object.assign(d, progress());
    delete d.decorShown;
    return true;
  }
  M.Save = { KEY, V2, OLD, REVEALS, defaults, storage, memory, load, write, reset };

  if (isNode) module.exports = M;
})();
