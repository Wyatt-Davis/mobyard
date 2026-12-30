(function () {
  'use strict';
  const isNode = typeof module === 'object' && module.exports && typeof require === 'function';
  if (isNode) { require('./game.js'); require('./save.js'); require('./input.js'); require('./demo.js'); }
  const M = globalThis.Mobyard || (globalThis.Mobyard = {});

  const K = M.Input.KEYMAP;
  const E = M.ENGINE;

  // MY-69: the footer hint for each Home Base tab and view.
  const HINTS = Object.freeze({ beacon: 'BEACON POWERS HELP IN EVERY RUN', table: 'TABLE ENCHANTS JOIN YOUR PICKS FOR GOOD', loadout: 'CHOOSE WHO AND WHAT YOU BRING',
    trades: 'BUY OR EARN LOOKS FOR YOUR HERO AND YARD', journal: 'FINISH GOALS IN RUNS TO EARN REWARDS', play: 'READY? PICK AN ARENA NEXT',
    later: 'OPENS WITH A NEW HERO, WEAPON OR LOOK',
    looks: 'LOOKS FOR YOUR HERO AND YARD', earn: 'EARN EMERALDS IN RUNS TO BUY POWERS' });
  // First-visit lines of the Journal and Loadout views, shown in the footer hint's place.
  const REVEALS = Object.freeze({ advancements: 'FINISH GOALS IN YOUR RUNS TO EARN REWARDS', mastery: 'WEAPON KILLS UNLOCK SKINS AND EMERALDS', bestiary: 'DEFEAT MOBS TO FILL THE BESTIARY',
    loadout: 'CHOOSE A HERO AND WEAPONS FOR YOUR NEXT RUN', cosmetics: 'CHOOSE COSMETICS FOR YOUR HERO AND YARD' });

  // MY-77: shared filter chips and scrolling list for Home Base panels.
  // groups: [{ id, label, ids }].
  // A group may set its own visible count. Entries starting with '#' are headings and take no focus.
  const isHead = (id) => typeof id === 'string' && id[0] === '#';
  function createFilterList(groups, visible = 5) {
    const f = { groups, chip: groups[0].id, top: 0 };
    const cur = () => groups.find((g) => g.id === f.chip);
    Object.defineProperty(f, 'visible', { enumerable: true, get: () => cur().visible || visible });
    f.ids = () => cur().ids;
    f.max = () => Math.max(0, f.ids().length - f.visible);
    f.scrolls = () => f.max() > 0;
    f.shown = () => f.ids().slice(f.top, f.top + f.visible);
    f.select = (id) => { if (id === f.chip || !groups.some((g) => g.id === id)) return false; f.chip = id; f.top = 0; return true; };
    f.step = (n) => f.select(groups[(groups.findIndex((g) => g.id === f.chip) + n + groups.length) % groups.length].id);
    f.reset = () => { f.chip = groups[0].id; f.top = 0; };
    f.scroll = (n) => { const t = Math.max(0, Math.min(f.max(), f.top + n)); if (t === f.top) return false; f.top = t; return true; };
    // Moving up onto the first row under a heading brings the heading along.
    f.reveal = (i) => { const up = i > 0 && isHead(f.ids()[i - 1]) ? i - 1 : i; return up < f.top ? f.scroll(up - f.top) : i >= f.top + f.visible ? f.scroll(i - f.visible + 1 - f.top) : false; };
    f.label = () => {
      if (!f.scrolls()) return null;
      const n = (list) => list.filter((id) => !isHead(id)).length, a = n(f.ids().slice(0, f.top));
      return 'SHOWING ' + (a + 1) + '-' + (a + n(f.shown())) + ' OF ' + n(f.ids());
    };
    return f;
  }
  // MY-82: LOOKS list. Pickers are 'pick:<slot>', headings '#<kind>', toggles the cosmetic id.
  function lookEntries() {
    const C = M.Cosmetics, of = (k) => C.IDS.filter((id) => C.ITEMS[id].kind === k);
    return ['armor', 'cape', 'pet', 'poof'].map((k) => 'pick:' + k).concat(['#skin'], M.Weapons.HOTBAR.map((w) => 'pick:' + C.slotOf('skin_' + w + '_1')),
      ...['decor', 'banner', 'trophy'].map((k) => ['#' + k].concat(of(k))));
  }
  const pickIds = (slot) => M.Cosmetics.IDS.filter((id) => M.Cosmetics.slotOf(id) === slot);
  function pickOptions(save, slot) {
    const own = save.cosmetics || [], all = pickIds(slot);
    return [null].concat(all.filter((id) => own.includes(id)), all.filter((id) => !own.includes(id)));
  }
  const pickKind = (slot) => M.Cosmetics.ITEMS[pickIds(slot)[0]].kind;
  // One wheel event of a mouse notch moves one row; small trackpad deltas add up.
  function createListWheel() {
    let acc = 0;
    return (deltaY, mode) => {
      const px = mode === 1 ? deltaY * 33 : mode === 2 ? deltaY * 400 : deltaY;
      if (!px) return 0;
      if (Math.abs(px) >= 40) { acc = 0; return Math.sign(px); }
      if (Math.sign(px) !== Math.sign(acc)) acc = 0;
      acc += px;
      if (Math.abs(acc) < 40) return 0;
      acc = 0; return Math.sign(px);
    };
  }
  const TRADE_CHIPS = { armor: 'ARMOR', cape: 'CAPES', pet: 'PETS', skin: 'SKINS', poof: 'POOFS', trophy: 'TROPHIES', banner: 'BANNERS', decor: 'DECOR' };
  const PRESS_TICKS = Math.ceil(80 * E.tickHz / 1000); // play_pressed shows for 80 ms

  function createApp(opts = {}) {
    const st = opts.qa ? M.Save.memory() : opts.storage === undefined ? M.Save.storage() : opts.storage;
    const app = {
      opts, storage: st, save: M.Save.load(st),
      screen: 'title', sel: 0, session: null, fullscreen: false,
      blocked: new Set(), suppress: new Set(), runs: 0,
      onFullscreen: opts.onFullscreen || (() => {}),
    };
    const persist = () => M.Save.write(app.storage, app.save);
    const PR = M.Progression;
    const on = !!M.FEATURES.progression1;
    // Plain QA mode uses no progression modifiers and may start any arena.
    const profile = opts.qa && Object.prototype.hasOwnProperty.call(PR.PROFILES, opts.progress) ? opts.progress : null;
    if (profile) Object.assign(app.save, PR.PROFILES[profile]());
    if (profile && M.FEATURES.progression4) M.Cosmetics.award(app.save);
    const live = on && (!opts.qa || !!profile);
    app.profile = profile;
    app.isOpen = (a) => !live || PR.isOpen(app.save, a);
    app.live = live;
    // MY-106: arenas a run opened this session, in memory only.
    const newArenas = new Set();
    app.isNewArena = (a) => newArenas.has(a) && app.isOpen(a);
    app.hasHome = () => on && app.save.runs > 0;
    app.homeFrom = null;
    app.arenaFrom = null;
    app.settings = false;
    app.playPress = 0;
    app.buyPress = null; // { id, ticks, cost } while btn_buy_pressed shows
    // MY-73: purchase feedback. floatBalance() is shared by every shop.
    app.flash = null; app.float = null;
    app.floatBalance = (n) => {
      app.float = { amount: n, age: 0, ticks: M.ticks(0.8) };
      // MY-110: the shown balance counts to the real one.
      const from = app.count ? app.shownBalance(app.save.emeralds - n) : app.save.emeralds - n;
      app.count = { from, to: app.save.emeralds, age: 0, ticks: M.ticks(0.4) };
    };
    app.shake = null; app.count = null; app.sparks = null;
    let bought = null; // { id, ticks } while a second press on a just-bought look is ignored
    app.shownBalance = (real = app.save.emeralds) => { const c = app.count; return c ? Math.round(c.from + (real - c.from) * c.age / c.ticks) : real; };
    const deny = (id) => { app.sound('deny'); app.shake = { id, age: 0, ticks: M.ticks(0.2) }; };
    const footer = () => [{ id: 'back', label: 'BACK' }, { id: 'play', label: 'PLAY' }, { id: 'settings', label: 'SETTINGS' }];
    app.tab = 'beacon';
    app.table = live && !!M.FEATURES.progression2;
    app.view = 'beacon';
    app.hasPearl = () => app.table && M.Variety.pearlUnlocked(app.save);
    app.reveal = null;
    app.journal = live && !!M.FEATURES.progression3;
    app.trades = app.journal && !!M.FEATURES.progression4;
    app.section = 'advancements';
    app.lsection = 'loadout';
    app.tradesReveal = false;
    app.journalReveal = false;
    app.pearlReveal = null;
    app.hazardReveal = null;
    app.challenge = app.journal && !!M.FEATURES.progression5;
    app.challengeReveal = null;
    app.curse = PR.CURSES[0];
    app.hasHardcore = () => app.challenge && PR.hasHardcore(app.save);
    app.hasCurses = () => app.challenge && PR.hasCurses(app.save);
    app.curses = () => (app.challenge ? PR.cursesOf(app.save) : []);
    Object.defineProperty(app, 'arenaLayout', { enumerable: true, get: () => (app.hasHardcore() ? (app.hasCurses() ? 'both' : 'hardcore') : app.hasCurses() ? 'curses' : 'locked') });
    app.loadoutReveal = false;
    // MY-79: app.tabs() lists open tabs; laterTabs() are shown as LATER.
    app.welcome = null; app.laterHint = false;
    app.laterTabs = () => (on && app.journal && !app.tabs().includes('loadout') ? ['loadout'] : []);
    app.tabs = () => (on ? (app.journal ? ['beacon', ...(app.table ? ['enchant'] : []), ...(PR.hasLoadout(app.save) || (app.trades && (app.save.cosmetics || []).length) ? ['loadout'] : []), ...(app.trades ? ['trades'] : []), 'journal'] : app.table ? ['beacon', 'enchant'] : ['beacon']) : []);
    // MY-71: the Enchant tab is still app.tab 'beacon' with app.view 'table' inside.
    app.activeTab = () => (app.tab === 'beacon' && app.table && app.view === 'table' ? 'enchant' : app.tab);
    const LOADOUT = PR.HERO_IDS.map((h) => ({ id: 'hero_' + h, label: h.toUpperCase(), choice: h, slot: 0, row: 'heroes' }))
      .concat(...PR.VARIANT_IDS.slice().sort((a, b) => M.Weapons.hotbarPos(M.Weapons.ORDER[M.TUNING.progression.variants[a].slot - 1]) - M.Weapons.hotbarPos(M.Weapons.ORDER[M.TUNING.progression.variants[b].slot - 1])).map((v) => {
        const slot = M.TUNING.progression.variants[v].slot, b = M.Weapons.ORDER[slot - 1];
        return [b, v].map((c) => ({ id: 'slot' + slot + '_' + c, label: c.toUpperCase(), choice: c, slot, row: 'slot' + slot }));
      }));
    const CO = M.Cosmetics;
    const inTrades = () => app.trades && app.tab === 'trades';
    const inWear = () => app.trades && app.tab === 'loadout' && app.lsection === 'cosmetics';
    app.tradeList = createFilterList(CO.KINDS.map((k) => ({ id: k, label: TRADE_CHIPS[k], ids: CO.PAGES.flat().filter((id) => CO.ITEMS[id].kind === k) })));
    app.journalList = createFilterList([{ id: 'advancements', label: 'GOALS', ids: PR.ADV.slice(), visible: 4 },
      { id: 'mastery', label: 'MASTERY', ids: M.Weapons.HOTBAR.slice(), visible: 4 },
      { id: 'bestiary', label: 'BESTIARY', ids: CO.BIOMES.flatMap((b) => ['#' + b].concat(CO.ROSTER[b])), visible: 6 }], 4);
    app.loadoutList = createFilterList([{ id: 'loadout', label: 'HERO & WEAPONS', ids: [], visible: 1 }, { id: 'cosmetics', label: 'LOOKS', ids: lookEntries(), visible: 4 }], 4);
    app.filterList = () => (inTrades() ? app.tradeList : app.journal && app.tab === 'journal' ? app.journalList : app.trades && app.tab === 'loadout' ? app.loadoutList : null);
    const hasChips = () => !!app.filterList() && (app.trades || inTrades());
    // A locked look being previewed: { slot, id }.
    app.peek = null; let lookKind = null, lookItem = null, newLooks = [], newGoals = []; // MY-91: category of the last picker changed or browsed
    app.peekOn = (slot) => { const it = app.peek && app.peek.slot === slot && app.screen === 'home_base' && !app.settings ? app.items()[app.sel] : null; return it && it.pick === slot ? app.peek.id : null; };
    // MY-76: badges live in memory only. armed tabs may show an affordable badge; fresh tabs hold something new.
    const SHOPS = ['beacon', 'enchant', 'trades'];
    let armed = new Set(SHOPS), fresh = new Set();
    const canBuyTrade = (id) => { const c = CO.cost(id); return c !== null && !(app.save.cosmetics || []).includes(id) && app.save.emeralds >= c; };
    const canBuyBeacon = () => PR.UPGRADES.some((id) => { const c = PR.nextCost(app.save.beacon, id); return c !== null && app.save.emeralds >= c; });
    const canBuy = (t) => {
      const EN = M.TUNING.progression.enchants;
      return t === 'beacon' ? canBuyBeacon() : t === 'enchant' ? app.save.emeralds >= EN.tableCost && EN.tablePool.some((id) => !app.save.enchants.includes(id)) : t === 'trades' && CO.IDS.some(canBuyTrade);
    };
    const clearBadge = (t) => { armed.delete(t); fresh.delete(t); };
    app.badges = () => app.tabs().filter((t) => t !== app.activeTab() && (fresh.has(t) || (armed.has(t) && canBuy(t))));
    app.pageIds = () => { const f = app.filterList() || app.journalList; return f.ids().filter((id) => !isHead(id)); };
    app.victoryTicks = 0;
    app.finished = false;
    app.runEnd = null;
    app.bestBefore = 0; app.cause = null; app.unlockList = null;
    let cameFrom = 0;
    const moreItems = () => {
      const n = app.runEnd ? app.runEnd.unlocks.length - M.TUNING.progression.shared.unlocksShown : 0;
      return n > 0 ? [{ id: 'more', label: '+' + n + ' MORE' }] : [];
    };
    // MY-96: the full unlock list sits over the same screen.
    function scrollList(n) {
      const L = app.unlockList, to = Math.max(0, Math.min(app.runEnd.unlocks.length - M.UI.LIST.rows, L.top + n));
      if (to === L.top) return false;
      L.top = to;
      return true;
    }
    function closeList() { app.sound('ui.back'); app.unlockList = null; app.hover = null; app.sel = indexOf('more'); screenId++; }
    const progressing = (g) => !!g && !!g.features.progression1;
    // MY-112: emeralds banked since the last Home Base visit, in memory only.
    let banked = { n: 0, runs: 0 };
    // Ends the current run and banks it once.
    function endRun(keepBest) {
      const g = app.game();
      if (!progressing(g) || g.run.banked) return;
      if (keepBest && g.score.points > app.best()) app.save.best[g.arenaId + ':' + g.difficulty] = g.score.points;
      const before = app.save.stats, adv = (app.save.advancements || []).slice(), looks = (app.save.cosmetics || []).slice();
      const had = app.save.emeralds;
      app.runEnd = M.Progression.bank(app.save, g);
      if (app.save.emeralds > had) { banked.n += app.save.emeralds - had; banked.runs++; }
      for (const a of app.runEnd.opened) newArenas.add(a);
      const goals = (app.save.advancements || []).filter((a) => !adv.includes(a)), got = (app.save.cosmetics || []).some((c) => !looks.includes(c));
      armed = new Set(SHOPS);
      if (goals.length || (app.trades && CO.gained(before, app.save.stats).length)) fresh.add('journal');
      if (got) fresh.add('trades');
      newGoals = newGoals.concat(goals);
      if (got && app.trades) newLooks = newLooks.concat(app.save.cosmetics.filter((c) => !looks.includes(c)));
      if (got || goals.some((a) => PR.LOADOUT_IDS.includes(a))) fresh.add('loadout');
      persist();
    }
    app.medalFor = (a, d) => app.save.medals[a + ':' + d] || 0;
    app.resetProgress = (confirmed) => {
      if (!M.Save.reset(app.save, confirmed)) return false;
      armed = new Set(); fresh = new Set(); newArenas.clear(); newLooks = []; newGoals = []; lookItem = null; banked = { n: 0, runs: 0 }; app.welcome = null; app.tradeList.reset(); app.journalList.reset(); app.section = 'advancements'; app.loadoutList.reset(); app.lsection = 'loadout';
      persist();
      return true;
    };
    const ARENAS = M.Arena.IDS, DIFFS = Object.keys(M.TUNING.expansion.difficulties);
    const okArena = (a) => M.Arena.levelId(a);
    const openArena = (a) => (app.isOpen(okArena(a)) ? okArena(a) : 'open');
    app.difficulties = () => (app.hasHardcore() ? DIFFS.concat(['hardcore']) : DIFFS.slice());
    const okDiff = (d) => (app.difficulties().includes(d) ? d : 'normal');
    app.choice = { arena: openArena(app.save.lastArena), difficulty: okDiff(app.save.lastDifficulty) };
    app.bestFor = (a, d) => app.save.best[a + ':' + d] || 0;
    app.best = () => { const g = app.game(); return g ? app.bestFor(g.arenaId, g.difficulty) : app.bestFor(app.choice.arena, app.choice.difficulty); };
    app.sound = (name) => { if (app.onSound) app.onSound(name); };
    app.onSound = opts.onSound || null;
    app.game = () => app.session && app.session.game;

    app.items = () => {
      switch (app.screen) {
        case 'title': return [
          { id: 'play', label: 'PLAY' },
          ...(app.hasHome() ? [{ id: 'home_base', label: 'HOME BASE' }] : []),
          { id: 'controls', label: 'CONTROLS' },
          { id: 'sound', label: 'SOUND ' + (app.save.muted ? 'OFF' : 'ON'), toggle: true },
        ];
        case 'controls': return [{ id: 'back', label: 'BACK' }];
        case 'upgrades': {
          const g = app.game();
          return (g && g.variety ? g.variety.owned : []).map((id) => ({ id, label: id.replace(/([A-Z])/g, ' $1').toUpperCase() })).concat([{ id: 'back', label: 'BACK' }]);
        }
        case 'arenas': return [
          { id: 'arena', label: app.choice.arena }, { id: 'difficulty', label: app.choice.difficulty },
          ...(app.hasCurses() ? [{ id: 'curses', label: app.curse }] : []),
          { id: 'start', label: app.isOpen(app.choice.arena) ? 'START' : 'LOCKED' }, { id: 'back', label: app.arenaFrom === 'home_base' ? 'HOME BASE' : 'BACK' },
        ];
        case 'pause': return [
          { id: 'resume', label: 'RESUME' }, { id: 'upgrades', label: 'COMBO UNLOCKS' }, { id: 'controls', label: 'CONTROLS' },
          volumeItem('music', 'MUSIC'), volumeItem('sfx', 'EFFECTS'),
          { id: 'restart', label: 'RESTART', leave: true }, { id: 'quit', label: 'QUIT TO TITLE', leave: true },
        ];
        case 'leave_confirm': return [{ id: 'cancel', label: 'CANCEL' }, { id: 'confirm', label: app.leaving === 'restart' ? 'RESTART' : 'QUIT', danger: true }];
        case 'victory':
          if (!app.finished) return [{ id: 'keep_going', label: 'KEEP GOING' }, { id: 'finish', label: 'FINISH' }, { id: 'home_base', label: 'FINISH & HOME' }, ...moreItems()];
          // falls through
        case 'gameover': return [{ id: 'retry', label: 'RETRY' }, { id: 'arenas', label: 'ARENA SELECT' },
          ...(app.runEnd ? [{ id: 'home_base', label: 'HOME BASE' }] : []), { id: 'title', label: 'TITLE' }, ...moreItems()];
        case 'home_base': {
        if (app.settings) return [
          { id: 'sound', label: 'SOUND: ' + (app.save.muted ? 'OFF' : 'ON'), toggle: true },
          volumeItem('music', 'MUSIC'), volumeItem('sfx', 'EFFECTS'),
          { id: 'fullscreen', label: 'FULLSCREEN: ' + (app.fullscreen ? 'ON' : 'OFF'), toggle: true },
          { id: 'controls', label: 'CONTROLS' },
          { id: 'reset_progress', label: 'RESET PROGRESS...', danger: true },
        ];
        const chips = () => (hasChips() ? app.filterList().groups.map((g) => ({ id: 'chip_' + g.id, label: g.label, chip: g.id })) : []);
        if (inWear()) return [
          ...app.tabs().map((t) => ({ id: t, label: t.toUpperCase(), tab: true })), ...chips(),
          ...app.loadoutList.ids().map((e, at) => (isHead(e) ? null : e.startsWith('pick:') ? { id: 'pick_' + e.slice(5), label: e.slice(5).toUpperCase(), pick: e.slice(5), entry: e, at }
            : { id: 'look_' + e, label: CO.ITEMS[e].name, cosmetic: e, entry: e, at })).filter(Boolean),
          { id: 'goto_trades', label: 'GO TO TRADES' },
          ...footer(),
        ];
        if (app.journal && app.tab === 'loadout') return [
          ...app.tabs().map((t) => ({ id: t, label: t.toUpperCase(), tab: true })), ...chips(),
          ...LOADOUT.map((c) => Object.assign({}, c)),
          ...footer(),
        ];
        if (inTrades()) return [
          ...app.tabs().map((t) => ({ id: t, label: t.toUpperCase(), tab: true })),
          ...app.tradeList.groups.map((g) => ({ id: 'chip_' + g.id, label: g.label, chip: g.id })),
          ...app.tradeList.ids().map((c, i) => ({ id: 'trade_' + (i + 1), label: CO.ITEMS[c].name, trade: c, at: i })),
          ...footer(),
        ];
        if (app.journal && app.tab === 'journal') {
          let n = 0;
          return [
            ...app.tabs().map((t) => ({ id: t, label: t.toUpperCase(), tab: true })), ...chips(),
            ...app.journalList.ids().map((a, at) => (isHead(a) ? null : (n++, app.section === 'mastery' ? { id: 'mastery_' + n, label: a.toUpperCase(), mastery: a, journal: true, at }
              : app.section === 'bestiary' ? { id: 'mob_' + n, label: a.toUpperCase(), mob: a, journal: true, at }
              : { id: 'adv_' + n, label: PR.LABELS[a], adv: a, journal: true, at }))).filter(Boolean),
            ...footer(),
          ];
        }
        return [
          ...app.tabs().map((t) => ({ id: t, label: t.toUpperCase(), tab: true })),
          ...(app.table && app.view === 'table'
            ? M.TUNING.progression.enchants.tablePool.map((id) => ({ id: 'table_' + id, label: id.replace(/([A-Z])/g, ' $1').toUpperCase(), enchant: id }))
            : [...PR.UPGRADES.map((u) => ({ id: u, label: u.toUpperCase(), upgrade: true })), ...(PR.spent(app.save.beacon) > 0 ? [{ id: 'reset_beacon', label: 'RESET BEACON' }] : [])]),
          ...footer(),
        ];
        }
        case 'enchant': return app.game().variety.offer.map((id) => ({ id, label: id.replace(/([A-Z])/g, ' $1').toUpperCase() }));
        case 'reset_confirm': return [{ id: 'cancel', label: 'CANCEL' }, { id: 'confirm', label: 'RESET' }];
        default: return [];
      }
    };
    app.hint = () => {
      const it = app.screen === 'home_base' && !app.settings ? app.items()[app.sel] : null;
      if (app.laterHint && it) return HINTS.later;
      if (app.playPress || (it && it.id === 'play')) return HINTS.play;
      const key = app.tab === 'beacon' && app.table && app.view === 'table' ? 'table' : app.tab;
      // MY-127: the open tab's info line, also while a tab has focus.
      if (key === 'journal') return app.journalReveal ? REVEALS[app.section] : HINTS.journal;
      if (key === 'loadout') return app.loadoutReveal ? REVEALS[app.lsection] || REVEALS.loadout : it && it.choice && M.UI ? M.UI.cardDetail(app.save, it.choice) : inWear() ? HINTS.looks : HINTS.loadout;
      if (key === 'beacon' && app.reveal) return !canBuyBeacon() ? HINTS.earn : app.reveal;
      return HINTS[key] || HINTS.beacon;
    };
    // MY-83: first-run control prompt, in memory only. MY-84: HUD fade on end screens.
    app.promptTicks = null; app.hudFade = null;
    const FADE = M.ticks(0.2), MODALS = ['pause', 'upgrades', 'enchant', 'leave_confirm'], ENDS = ['gameover', 'victory'];
    app.hudAlpha = () => (app.screen === 'playing' || MODALS.includes(app.screen) || (app.screen === 'controls' && app.controlsFrom) ? 1 : ENDS.includes(app.screen) && app.hudFade !== null ? Math.max(0, 1 - app.hudFade / FADE) : 0);
    app.hudExtras = () => app.screen === 'playing';
    app.promptOn = () => app.screen === 'playing' && app.promptTicks !== null;
    let screenId = 0;
    const go = (screen, sel = 0) => {
      app.hudFade = ENDS.includes(screen) && app.screen === 'playing' ? 0 : null;
      app.screen = screen; app.sel = sel; app.hover = null; screenId++; app.unlockList = null; cameFrom = 0;
      app.playPress = 0; app.buyPress = null; app.flash = null; app.float = null; app.shake = null; app.count = null; app.sparks = null; bought = null; app.laterHint = false; app.peek = null;
      if (screen !== 'arenas') app.arenaFrom = null;
      if (screen !== 'controls') app.controlsFrom = null;
      if (screen !== 'leave_confirm') app.leaving = null;
      if (screen !== 'home_base' && screen !== 'controls' && screen !== 'reset_confirm') app.settings = false;
      if (screen !== 'title') app.demo = null;
      else if (opts.demo !== false && !app.demo) app.demo = M.Demo.createDemo();
    };
    app.hover = null; app.controlsFrom = null; app.leaving = null;
    app.demo = opts.demo !== false && !opts.start ? M.Demo.createDemo() : null;

    // Mouse. A target comes from M.UI.hit.
    const guarded = () => (app.screen === 'gameover' && app.game().gameOverTicks <= M.ticks(E.gameOverDelay)) ||
      (app.screen === 'victory' && app.victoryTicks <= M.ticks(E.gameOverDelay)) ||
      (app.screen === 'enchant' && app.pickTicks <= M.ticks(E.gameOverDelay));
    app.hoverAt = (t) => {
      if (app.playPress) return;
      app.overLabel = t && t.kind === 'vol_mute' && !guarded() ? t.id : null;
      if (!t || app.screen === 'playing' || t.kind === 'close') { app.hover = null; return; }
      if (t.kind === 'station' && (app.screen !== 'home_base' || app.settings || !app.tabs().includes(t.id))) { app.hover = null; return; }
      if (t.kind === 'later' || t.kind === 'welcome') { app.hover = null; return; }
      if (guarded()) return;
      const key = (t.kind === 'arrow' || t.kind === 'vol_down' || t.kind === 'vol_up' || t.kind === 'vol_mute' ? 'item' : t.kind) + ':' + t.id;
      if (app.hover === key) return;
      app.hover = key;
      if (t.kind === 'station') { if (app.sel !== t.index) app.sound('menuMove'); return; } // MY-74: hovering a station leaves keyboard focus alone
      if (t.kind === 'curse') { if (app.curse !== t.id && app.sel === t.index) app.sound('menuMove'); app.curse = t.id; }
      if (app.sel !== t.index) { app.sel = t.index; app.sound('menuMove'); moved(); }
    };
    app.click = (t) => {
      app.laterHint = false;
      if (!t) return false;
      if (app.screen === 'playing') {
        const g = app.game();
        return t.kind === 'slot' && g.state === 'playing' && g.selectWeapon(t.id);
      }
      if (guarded() || app.playPress) return false;
      if (app.unlockList || t.kind === 'list_back') { if (!app.unlockList || t.kind !== 'list_back') return false; closeList(); return true; }
      if (t.kind === 'close') { if (!app.settings || app.screen !== 'home_base') return false; closeSettings(); return true; }
      if (app.screen === 'home_base' && (app.settings || ['reset_progress', 'sound', 'music_vol', 'sfx_vol', 'fullscreen', 'controls'].includes(t.id)) &&
        (!['item', 'vol_down', 'vol_up', 'vol_mute'].includes(t.kind) || !app.items().some((i) => i.id === t.id))) return false;
      if (t.kind === 'later' || t.kind === 'welcome') {
        if (app.screen !== 'home_base') return false;
        if (t.kind === 'welcome') { const was = !!app.welcome; app.welcome = null; return was; }
        if (!app.laterTabs().includes(t.id)) return false;
        deny(t.id); app.laterHint = true;
        return true;
      }
      if (t.kind === 'station') {
        if (app.screen !== 'home_base' || !app.tabs().includes(t.id)) return false;
        app.sel = indexOf(t.id); activate(t.id, null);
        return true;
      }
      app.sel = t.index; moved();
      if (t.kind === 'arrow') { const it = app.items()[t.index]; if (!it || !it.pick) return false; browse(it.pick, t.dir); }
      else if (t.kind === 'vol_down' || t.kind === 'vol_up') { const it = app.items()[t.index]; if (!it || !it.volume) return false; app.setVolume(it.volume, t.kind === 'vol_up' ? 1 : -1); }
      else if (t.kind === 'vol_mute') { const it = app.items()[t.index]; if (!it || !it.volume) return false; app.toggleChannel(it.volume); }
      else if (t.kind === 'arena') { if (app.choice.arena !== t.id) app.sound('menuMove'); app.choice.arena = t.id; hazardLine(); }
      else if (t.kind === 'difficulty') { const d = okDiff(t.id); if (app.choice.difficulty !== d) app.sound('toggle'); app.choice.difficulty = d; }
      else if (t.kind === 'curse') { app.curse = t.id; toggleCurse(); }
      else if (t.kind === 'item' && app.screen === 'home_base' && !app.settings && inWear() && t.id.startsWith('pick_')) browse(t.id.slice(5), 1); // MY-118
      else if (t.kind === 'item') activate(t.id, null);
      else return false;
      return true;
    };

    // A click counts only when press and release land on the same item of the same screen.
    let down = null, last = null;
    // Coordinates are CSS pixels; 6 px is about a desktop double-click slop.
    const DOUBLE_MS = 500, DOUBLE_PX = 6;
    app.press = (t, x = 0, y = 0, now = 0, count = 1) => {
      down = null;
      if (!t) app.laterHint = false;
      if (last && last.changed && last.screen === screenId) {
        const near = Math.hypot(x - last.x, y - last.y) <= DOUBLE_PX;
        if ((count > 1 || (near && now - last.at <= DOUBLE_MS))) {
          // The second half of a double click must not act on the new screen.
          return;
        }
      }
      if (!t || guarded()) return;
      down = { kind: t.kind, id: t.id, screen: screenId };
    };
    app.release = (t, x = 0, y = 0, now = 0) => {
      const d = down;
      down = null;
      if (!d || !t || d.screen !== screenId || d.kind !== t.kind || d.id !== t.id) return false;
      const before = screenId;
      const done = app.click(t);
      last = done ? { x, y, at: now, changed: screenId !== before, screen: screenId } : null;
      return done;
    };
    app.cancelPress = () => { down = null; };
    app.pressed = () => (down && down.screen === screenId ? down : null);

    // Music and Effects volume, 0–100% in steps of 10, clamped at both ends.
    app.setVolume = (k, dir) => {
      if (app.channelMuted(k)) { if (dir > 0) app.toggleChannel(k); return; }
      const v = app.save.volume, n = Math.max(0, Math.min(100, v[k] + 10 * dir));
      if (n === v[k]) return;
      v[k] = n;
      persist(); if (opts.onVolume) opts.onVolume(app.heardVolume()); app.sound('toggle');
    };
    // MY-135: a muted channel keeps its level and sends 0.
    app.overLabel = null;
    app.channelMuted = (k) => !!(app.save.channelMute && app.save.channelMute[k]);
    app.heardVolume = () => ({ music: app.channelMuted('music') ? 0 : app.save.volume.music, sfx: app.channelMuted('sfx') ? 0 : app.save.volume.sfx });
    function volumeItem(k, name) {
      const off = app.channelMuted(k);
      return { id: k + '_vol', label: name + ' ' + (off ? 'MUTED' : app.save.volume[k] + '%'), volume: k, off };
    }
    app.toggleChannel = (k) => {
      const v = app.save.volume, m = Object.assign({}, app.save.channelMute), off = !m[k] && v[k] > 0;
      if (v[k] === 0) v[k] = 10;
      if (off) m[k] = true; else delete m[k];
      if (Object.keys(m).length) app.save.channelMute = m; else delete app.save.channelMute;
      persist(); if (opts.onVolume) opts.onVolume(app.heardVolume());
      if (!off) app.sound('toggle');
    };
    if (app.save.channelMute && opts.onVolume) opts.onVolume(app.heardVolume());
    app.toggleMute = () => { app.save.muted = !app.save.muted; persist(); if (opts.onMute) opts.onMute(app.save.muted); if (!app.save.muted) app.sound('toggle'); };
    app.start = (arena = app.choice.arena, difficulty = app.choice.difficulty) => {
      if (!app.isOpen(okArena(arena))) { app.sound('deny'); return false; }
      app.choice = { arena: okArena(arena), difficulty: okDiff(difficulty) };
      app.runs++;
      newArenas.delete(app.choice.arena);
      if (app.arenaFrom) app.homeFrom = null;
      app.runEnd = null; app.finished = false; app.victoryTicks = 0;
      const base = opts.seed === undefined ? 1 : opts.seed;
      const seed = opts.fixedSeed ? base : base + app.runs - 1;
      app.session = M.createSession({ seed, fixedSeed: opts.fixedSeed, arena: app.choice.arena, difficulty: app.choice.difficulty,
        beacon: live ? Object.assign({}, app.save.beacon) : null,
        variety: live && !!M.FEATURES.progression2, enchants: app.save.enchants.slice(), pearl: app.hasPearl(), goals: app.journal, hazards: app.journal, cosmetics: app.trades, look: app.trades ? M.Cosmetics.worn(app.save) : null, loadout: app.journal ? PR.loadoutOf(app.save) : null, curses: app.curses() });
      app.save.lastArena = app.choice.arena; app.save.lastDifficulty = app.choice.difficulty;
      app.promptTicks = (live ? app.save.runs === 0 : !!opts.qa && !!opts.prompt) ? 0 : null;
      foldOpening(app.session.game);
      app.bestBefore = app.best(); app.cause = null;
      app.session.game.on((type, d) => { if (type === 'heroHurt' && d.hp <= 0) app.cause = d.source || null; });
      if (opts.onRun) opts.onRun(app.session.game);
      persist();
      go('playing');
      return true;
    };
    // MY-91: the opening arena notice becomes the first wave's banner, which already names the arena.
    function foldOpening(g) {
      const first = 'WAVE ' + g.wave.start, queue = g.notice;
      if (g.notices[0] !== g.arena.level.title.toUpperCase()) return;
      g.notices[0] = first;
      g.notice = (t) => { if (t === first) { g.notice = queue; return; } queue(t); };
    }
    const indexOf = (id) => Math.max(0, app.items().findIndex((i) => i.id === id));
    // True the first time a system's reveal line shows; recorded and saved at once.
    function reveal(id) {
      if (app.save.revealed.includes(id)) return false;
      app.save.revealed.push(id);
      persist();
      return true;
    }
    const firstRow = () => app.tabs().length + (hasChips() ? app.filterList().groups.length : 0);
    // Focus moved: a locked preview snaps back.
    function moved() {
      if (!app.peek || !inWear() || app.screen !== 'home_base' || app.settings) return;
      const it = app.items()[app.sel];
      if (!it || it.pick !== app.peek.slot) app.peek = null;
    }
    function browse(slot, dir) {
      lookKind = pickKind(slot);
      const opts = pickOptions(app.save, slot), worn = CO.worn(app.save)[slot] || null;
      const cur = app.peek && app.peek.slot === slot ? app.peek.id : worn;
      const next = opts[(opts.indexOf(cur) + dir + opts.length) % opts.length];
      app.peek = null; lookItem = next;
      if (next && !CO.canEquip(app.save, next)) { app.peek = { slot, id: next }; app.sound('menuMove'); return; }
      if (next === worn) { if (next !== cur) app.sound('menuMove'); return; }
      CO.toggle(app.save, next || worn); persist(); app.sound('toggle');
    }
    // Focus stays on a chip, tab or footer button; from a row it moves to the new list's first row.
    function changeChip(fn) {
      const it = app.items()[app.sel];
      if (!fn(app.filterList())) return;
      app.sound('tab'); app.flash = null; app.buyPress = null; app.peek = null; app.shake = null; app.sparks = null;
      const chip = app.filterList().chip;
      if (app.tab === 'journal') { app.section = chip; app.journalReveal = chip !== 'advancements' && reveal(chip); }
      if (app.tab === 'loadout') { app.lsection = chip; app.loadoutReveal = reveal(chip); lookKind = null; lookItem = null; }
      app.sel = it && it.at === undefined && app.items().some((x) => x.id === it.id) ? indexOf(it.id) : firstRow();
      focusNewLook();
      moved();
    }
    // MY-77: the wheel scrolls the open list and keeps focus on a visible row.
    app.wheel = (n) => {
      if (app.unlockList) { const ok = !!n && scrollList(n); if (ok) app.sound('menuMove'); return ok; }
      if (app.screen !== 'home_base' || app.settings || app.playPress || !n) return false;
      app.laterHint = false;
      const f = app.filterList();
      if (!f || !f.scroll(n)) return false;
      const list = app.items(), it = list[app.sel];
      if (it && it.at !== undefined) {
        const seen = list.filter((x) => x.at !== undefined && x.at >= f.top && x.at < f.top + f.visible);
        if (seen.length) app.sel = list.indexOf(it.at < f.top ? seen[0] : it.at >= f.top + f.visible ? seen[seen.length - 1] : it);
        moved();
      }
      app.hover = null;
      app.sound('menuMove');
      return true;
    };
    // MY-71: Beacon and Enchant open on the first row that can be bought.
    function defaultRow() {
      const s = app.save, EN = M.TUNING.progression.enchants, first = firstRow();
      if (inTrades()) return first + Math.max(0, app.tradeList.ids().findIndex(canBuyTrade));
      if (app.tab !== 'beacon') return first;
      const i = app.activeTab() === 'enchant' ? EN.tablePool.findIndex((id) => !s.enchants.includes(id) && s.emeralds >= EN.tableCost)
        : PR.UPGRADES.findIndex((id) => { const c = PR.nextCost(s.beacon, id); return c !== null && s.emeralds >= c; });
      return first + Math.max(0, i);
    }
    const pressedBuy = (id, cost) => { app.welcome = null; app.buyPress = { id, cost, ticks: PRESS_TICKS }; app.flash = { id, age: 0, ticks: M.ticks(0.3) }; app.sparks = { id, age: 0, ticks: M.ticks(0.3) }; app.shake = null; app.floatBalance(-cost); };
    // MY-111: the focused Trades row's look, previewed without saving.
    app.tradePreview = () => {
      if (app.screen !== 'home_base' || app.settings || !inTrades()) return null;
      const it = app.items()[app.sel];
      return it && it.trade ? it.trade : null;
    };
    const lookRow = (id) => { const slot = CO.slotOf(id); return slot === 'decor' ? id : 'pick:' + slot; };
    // MY-118: a look earned since LOOKS was last open takes focus once.
    function focusNewLook() {
      if (!inWear() || !newLooks.length) return;
      const ids = app.loadoutList.ids(), at = newLooks.filter((id) => CO.canEquip(app.save, id)).map((id) => ids.indexOf(lookRow(id))).filter((i) => i >= 0);
      newLooks = [];
      if (!at.length) return;
      const i = Math.min(...at);
      app.loadoutList.reveal(i); app.sel = app.items().findIndex((x) => x.at === i);
    }
    // MY-119: new, open, waiting on an arena, then earlier earned goals.
    function orderGoals() {
      const s = app.save, nether = PR.isOpen(s, 'nether'), six = M.Arena.IDS.every((a) => PR.isOpen(s, a));
      const waits = (id) => (!nether && (id === 'underwater' || id === 'end')) || (!six && (id === 'bronzeAll' || id === 'bossAll'));
      const rank = (id) => ((s.advancements || []).includes(id) ? (newGoals.includes(id) ? 0 : 3) : waits(id) ? 2 : 1);
      app.journalList.groups[0].ids = [0, 1, 2, 3].flatMap((k) => PR.ADV.filter((id) => rank(id) === k));
      newGoals = [];
    }
    function openLook(id) {
      run('loadout', null);
      app.lsection = 'cosmetics'; app.loadoutList.select('cosmetics'); app.loadoutReveal = reveal('cosmetics');
      const slot = CO.slotOf(id), at = app.loadoutList.ids().indexOf(slot === 'decor' ? id : 'pick:' + slot);
      app.loadoutList.reveal(at);
      app.sel = indexOf(slot === 'decor' ? 'look_' + id : 'pick_' + slot);
      screenId++;
    }
    function summary() {
      const { n, runs } = banked;
      banked = { n: 0, runs: 0 };
      if (app.reveal || n <= 0) return null;
      const costs = PR.UPGRADES.map((id) => PR.nextCost(app.save.beacon, id)).filter((c) => c !== null);
      const can = app.tabs().some((t) => SHOPS.includes(t) && canBuy(t));
      if (!can && !costs.length) return null;
      return { from: app.homeFrom, summary: { n, runs, cost: can ? null : Math.min(...costs) }, ticks: M.ticks(5) };
    }
    // One shared line for hazards and boss patterns, the first time an open arena with them is focused.
    function hazardLine() {
      const a = app.choice.arena;
      if (app.journal && !app.pearlReveal && !app.challengeReveal && !app.hazardReveal && M.Hazards.ARENAS.includes(a) && app.isOpen(a) && reveal('hazards')) app.hazardReveal = 'NEW: HAZARDS + BOSS MOVES';
    }
    function openArenas(from = null) {
      app.pearlReveal = app.journal && app.hasPearl() && reveal('pearl') ? 'ENDER PEARL: K OR C' : null;
      app.hazardReveal = null;
      app.challengeReveal = null;
      if (!app.pearlReveal) {
        if (app.hasCurses() && reveal('curses')) app.challengeReveal = 'curses';
        else if (app.hasHardcore() && reveal('hardcore')) app.challengeReveal = 'hardcore';
      }
      app.curse = PR.CURSES[0];
      go('arenas');
      app.arenaFrom = from;
      app.sel = indexOf('start');
      hazardLine();
    }
    function toggleCurse() {
      if (!app.hasCurses()) return;
      if (PR.toggleCurse(app.save, app.curse)) { persist(); app.sound('toggle'); } else app.sound('deny');
    }
    function openHome() {
      if (app.screen === 'victory' && !app.finished) { endRun(true); app.finished = true; }
      app.homeFrom = app.screen;
      app.tab = 'beacon';
      app.view = 'beacon';
      app.journalList.reset(); app.journalReveal = false; app.loadoutReveal = false; app.tradesReveal = false; app.section = 'advancements';
      app.reveal = reveal('homeBase') ? 'SPEND EMERALDS ON BEACON UPGRADES' : null;
      const back = summary();
      app.welcome = app.reveal ? { from: app.homeFrom } : back;
      app.tradeList.reset();
      clearBadge(app.activeTab());
      go('home_base', defaultRow());
    }
    app.pickTicks = 0;
    app.pickReveal = false;
    function openPick() {
      app.pickTicks = 0;
      app.pickReveal = reveal('enchants');
      app.sound('sfx.enchantOffer');
      go('enchant');
    }
    function closeHome() {
      const from = app.homeFrom || 'title';
      app.homeFrom = null; app.reveal = null; app.welcome = null; app.journalReveal = false; app.loadoutReveal = false; app.tradesReveal = false; app.section = 'advancements';
      go(from);
      app.sel = indexOf('home_base');
    }
    // MY-68: Arena select from Home Base keeps the finished session and homeFrom until Start.
    function leaveArenas() {
      if (app.arenaFrom !== 'home_base') { go('title', 0); return; }
      go('home_base');
      app.sel = indexOf('play');
    }
    // MY-70: the gear menu.
    function openSettings(id) { app.settings = true; go('home_base'); app.sel = indexOf(id || 'sound'); }
    function closeSettings() { app.sound('ui.back'); app.settings = false; go('home_base'); app.sel = indexOf('settings'); }
    app.pause = () => { if (app.screen === 'playing') { go('pause'); return true; } return false; };
    app.resume = () => { if (app.screen === 'pause') go('playing'); };
    const toPause = (id) => { go('pause'); app.sel = indexOf(id); };
    // MY-92: Restart and Quit ask first once a live run has made progress.
    function leaveRun(id) {
      endRun(live);
      if (id === 'restart') app.start(); else app.toTitle();
    }
    function askLeave(id) {
      const g = app.game();
      if (live && progressing(g) && (g.kills > 0 || g.run.wavesCleared > 0)) { go('leave_confirm'); app.leaving = id; } else leaveRun(id);
    }
    app.toTitle = () => { app.session = null; go('title'); };

    function activate(id, code) {
      if (code) app.suppress.add(code);
      if (app.screen === 'home_base') {
        if (app.settings) {
          if (!app.items().some((i) => i.id === id)) return;
          if (id === 'controls') { go('controls'); return; }
        } else if (id === 'play') { app.playPress = PRESS_TICKS; app.sel = indexOf('play'); return; }
        else if (id === 'settings') { app.sound('ui.confirm'); openSettings(); return; }
        else if (id === 'reset_progress') return;
        const was = app.tab + ':' + app.view;
        run(id, code);
        if (app.tab + ':' + app.view !== was) { app.reveal = null; app.flash = null; app.welcome = null; app.shake = null; app.sparks = null; }
        if (app.screen === 'home_base') clearBadge(app.activeTab());
        return;
      }
      run(id, code);
    }
    function run(id, code, plain) {
      if (app.screen === 'enchant') {
        if (M.Variety.pick(app.game(), id)) { app.sound('enchantPick'); app.pickReveal = false; go('playing'); }
        return;
      }
      if (app.screen === 'home_base' && inWear()) {
        if (id.startsWith('pick_')) { if (app.peek && app.peek.slot === id.slice(5)) { lookItem = app.peek.id; lookKind = pickKind(app.peek.slot); deny(id); } return; }
        if (id.startsWith('look_')) { if (CO.toggle(app.save, id.slice(5))) { lookKind = CO.ITEMS[id.slice(5)].kind; lookItem = null; persist(); app.sound('toggle'); } else { lookItem = id.slice(5); lookKind = CO.ITEMS[lookItem].kind; deny(id); } return; }
        if (id === 'goto_trades') { run('trades', code, true); if (lookKind) { app.tradeList.select(lookKind); const i = lookItem ? app.tradeList.ids().indexOf(lookItem) : -1; app.sel = i >= 0 ? firstRow() + i : defaultRow(); app.tradeList.reveal(app.sel - firstRow()); } return; }
      }
      if (app.screen === 'home_base' && app.tab === 'loadout') {
        const c = LOADOUT.find((x) => x.id === id);
        if (c) {
          const l = PR.loadoutOf(app.save), v = c.slot ? PR.variantIn(c.slot) : null;
          if (c.slot ? (l.variants.includes(v) ? c.choice === v : c.choice !== v) : l.hero === c.choice) return; // MY-110: already equipped
          if (PR.equip(app.save, c.choice, c.slot)) { persist(); app.sound('toggle'); } else deny(id);
          return;
        }
      }
      if (app.screen === 'home_base' && inTrades() && id.startsWith('trade_')) {
        const it = app.items().find((x) => x.id === id);
        if (it && bought && bought.id === it.trade) return;
        if (it && CO.canEquip(app.save, it.trade)) { openLook(it.trade); return; }
        if (it && CO.buy(app.save, it.trade)) { persist(); app.sound('purchase'); app.sel = indexOf(id); pressedBuy(id, CO.cost(it.trade)); fresh.add('loadout'); bought = { id: it.trade, ticks: M.ticks(0.5) }; } else deny(id);
        return;
      }
      if (app.screen === 'home_base' && app.filterList() && id.startsWith('chip_')) { changeChip((f) => f.select(id.slice(5))); return; }
      if (app.screen === 'home_base' && id.startsWith('table_')) {
        if (M.Variety.buyTable(app.save, id.slice(6))) { persist(); app.sound('purchase'); pressedBuy(id, M.TUNING.progression.enchants.tableCost); } else deny(id);
        return;
      }
      switch (id) {
        case 'play': case 'arenas':
          app.session = null;
          app.choice = { arena: openArena(app.save.lastArena), difficulty: okDiff(app.save.lastDifficulty) };
          openArenas(); break;
        case 'home_base': openHome(); break;
        case 'beacon': case 'enchant': {
          const next = id === 'enchant' && app.table ? 'table' : 'beacon';
          if (app.tab !== 'beacon' || app.view !== next) app.sound('tab');
          app.tab = 'beacon'; app.view = next; app.journalReveal = false; app.loadoutReveal = false; app.tradesReveal = false; app.section = 'advancements'; app.journalList.reset(); app.sel = defaultRow(); break;
        }
        case 'loadout':
          if (app.tab !== 'loadout') { app.tab = 'loadout'; app.journalReveal = false; app.tradesReveal = false; app.section = 'advancements'; app.journalList.reset(); app.loadoutList.reset(); app.lsection = 'loadout'; app.peek = null; lookKind = null; lookItem = null;
            if (app.trades && !PR.hasLoadout(app.save)) { app.lsection = 'cosmetics'; app.loadoutList.select('cosmetics'); }
            app.loadoutReveal = reveal(app.lsection); app.sound('tab'); }
          app.sel = firstRow(); app.loadoutList.reveal(0);
          if (inWear() && !PR.hasLoadout(app.save)) {
            const i = app.items().findIndex((x) => x.entry && (x.pick ? pickIds(x.pick) : [x.cosmetic]).some((c) => CO.canEquip(app.save, c)));
            if (i >= 0) { app.sel = i; app.loadoutList.reveal(app.items()[i].at); }
          }
          focusNewLook();
          moved(); break;
        case 'trades':
          if (app.tab !== 'trades') { app.tab = 'trades'; app.journalReveal = false; app.loadoutReveal = false; app.section = 'advancements'; app.journalList.reset(); app.tradeList.reset(); app.tradesReveal = reveal('trades'); app.sound('tab');
            const g = plain ? null : app.tradeList.groups.find((q) => q.ids.some(canBuyTrade)); // MY-121
            if (g) app.tradeList.select(g.id); }
          app.sel = defaultRow(); app.tradeList.reveal(app.sel - firstRow()); break;
        case 'journal':
          if (app.tab !== 'journal') { app.tab = 'journal'; app.loadoutReveal = false; app.tradesReveal = false; app.section = 'advancements'; app.journalList.reset(); orderGoals(); app.journalReveal = reveal('journal'); app.sound('tab'); }
          app.sel = firstRow(); app.journalList.reveal(0); break;
        case 'vitality': case 'recovery': case 'reach': case 'focus': {
          const cost = PR.nextCost(app.save.beacon, id);
          if (PR.buy(app.save, id)) { persist(); app.sound('purchase'); pressedBuy(id, cost); } else deny(id);
          break;
        }
        case 'reset_beacon': {
          const back = PR.resetBeacon(app.save);
          if (back > 0) { persist(); app.sound('purchase'); app.flash = null; app.floatBalance(back); app.sel = firstRow(); armed = new Set(SHOPS); clearBadge(app.activeTab()); }
          break;
        }
        case 'reset_progress': go('reset_confirm'); break;
        case 'cancel': if (app.screen === 'leave_confirm') toPause(app.leaving); else openSettings('reset_progress'); break;
        case 'confirm':
          if (app.screen === 'leave_confirm') { leaveRun(app.leaving); break; }
          app.resetProgress(true);
          app.settings = false;
          // MY-113: the erased run's end screen must not come back.
          if (app.homeFrom && app.homeFrom !== 'title') { app.homeFrom = 'title'; app.session = null; app.runEnd = null; app.cause = null; app.unlockList = null; app.finished = false; }
          app.choice.arena = openArena(app.choice.arena);
          app.choice.difficulty = okDiff(app.choice.difficulty);
          if (!app.tabs().includes(app.tab)) { app.tab = 'beacon'; app.loadoutReveal = false; }
          go('home_base', defaultRow()); break;
        case 'restart': case 'quit': askLeave(id); break;
        case 'start': case 'retry': app.start(); break;
        case 'more': app.sound('ui.confirm'); app.unlockList = { top: 0 }; app.hover = null; screenId++; break;
        case 'keep_going': {
          app.runEnd = null;
          const g = app.game();
          if (g.variety && g.variety.offer) { if (code) app.blocked.add(code); openPick(); } else go('playing');
          break;
        }
        case 'finish': app.sound('ui.confirm'); endRun(true); app.finished = true; go('victory'); break;
        case 'controls': { const from = app.screen === 'pause' ? 'pause' : null; go('controls'); app.controlsFrom = from; break; }
        case 'upgrades': go('upgrades'); app.sel = indexOf('back'); break;
        case 'back': if (app.screen === 'arenas') leaveArenas(); else if (app.screen === 'controls' && app.settings) openSettings('controls'); else if (app.screen === 'controls' && app.controlsFrom) toPause('controls'); else if (app.screen === 'upgrades') toPause('upgrades'); else if (app.screen === 'home_base') closeHome(); else { const from = app.screen; go('title', 0); if (from !== 'arenas') app.sel = indexOf('controls'); } break;
        case 'sound': app.toggleMute(); break;
        case 'fullscreen': app.sound('toggle'); app.onFullscreen(); break;
        case 'resume': app.resume(); break;
        case 'title': app.toTitle(); break;
      }
    }

    app.step = (inp = M.NO_INPUT) => {
      if (app.demo) app.demo.step();
      const held = new Set(inp.held || []);
      for (const k of inp.released || []) { app.blocked.delete(k); app.suppress.delete(k); }
      for (const set of [app.blocked, app.suppress]) for (const k of Array.from(set)) if (!held.has(k) && !(inp.pressed || []).includes(k)) set.delete(k);
      const pressed = (inp.pressed || []).filter((k) => !app.blocked.has(k));
      for (const k of pressed) if (K[k] === 'mute') app.toggleMute();

      if (app.screen === 'playing') {
        if (pressed.some((k) => K[k] === 'pause')) { app.pause(); return 'clear'; }
        const g = app.game();
        let gameIn = inp;
        if (app.suppress.size) {
          const live = (inp.held || []).filter((k) => !app.suppress.has(k));
          const fresh = (inp.pressed || []).filter((k) => !app.suppress.has(k));
          const on = new Set(live.map((k) => K[k]));
          gameIn = Object.assign({}, inp, {
            x: (on.has('right') ? 1 : 0) - (on.has('left') ? 1 : 0),
            y: (on.has('down') ? 1 : 0) - (on.has('up') ? 1 : 0),
            attack: on.has('attack') || fresh.some((k) => K[k] === 'attack'),
            pressed: fresh,
          });
        }
        g.step(gameIn);
        if (app.promptTicks !== null && ++app.promptTicks >= M.ticks(10) && g.kills > 0) app.promptTicks = null;
        if (g.state === 'gameover') {
          if (g.score.points > app.best()) { app.save.best[g.arenaId + ':' + g.difficulty] = g.score.points; persist(); }
          endRun();
          app.blocked = new Set(held);
          go('gameover');
        } else if (g.run.won && !g.run.shown) {
          g.run.shown = true;
          app.victoryTicks = 0;
          app.runEnd = M.Progression.preview(app.save, g);
          app.blocked = new Set(held);
          app.sound('victory');
          go('victory');
          return 'clear';
        } else if (g.variety && g.variety.offer) {
          app.blocked = new Set(held);
          openPick();
          return 'clear';
        }
        return null;
      }

      if (app.hudFade !== null && app.hudFade < FADE) app.hudFade++;
      if (app.screen === 'gameover') {
        const g = app.game();
        g.step(M.NO_INPUT);
        if (g.gameOverTicks <= M.ticks(E.gameOverDelay)) {
          for (const k of pressed) if (held.has(k)) app.blocked.add(k);
          return null;
        }
      }

      if (app.screen === 'enchant') {
        app.pickTicks++;
        if (app.pickTicks <= M.ticks(E.gameOverDelay)) {
          for (const k of pressed) if (held.has(k)) app.blocked.add(k);
          return null;
        }
      }

      if (app.screen === 'victory') {
        app.victoryTicks++;
        if (app.victoryTicks <= M.ticks(E.gameOverDelay)) {
          for (const k of pressed) if (held.has(k)) app.blocked.add(k);
          return null;
        }
      }

      if (app.buyPress && --app.buyPress.ticks <= 0) app.buyPress = null;
      if (app.flash && ++app.flash.age >= app.flash.ticks) app.flash = null;
      if (app.float && ++app.float.age >= app.float.ticks) app.float = null;
      for (const k of ['shake', 'count', 'sparks']) if (app[k] && ++app[k].age >= app[k].ticks) app[k] = null;
      if (bought && --bought.ticks <= 0) bought = null;
      if (app.welcome && app.welcome.summary && app.screen === 'home_base' && --app.welcome.ticks <= 0) app.welcome = null;
      if (app.playPress) {
        for (const k of pressed) if (held.has(k)) app.blocked.add(k);
        if (--app.playPress === 0) {
          app.choice = { arena: openArena(app.save.lastArena), difficulty: okDiff(app.save.lastDifficulty) };
          openArenas('home_base');
        }
        return null;
      }

      for (const k of pressed) {
        const act = K[k];
        app.laterHint = false;
        const items = app.items();
        if (!items.length) break;
        if (app.screen === 'home_base' && k === 'KeyP') {
          if (app.settings) continue;
          app.blocked.add(k);
          activate('play', null);
          break;
        }
        if (app.unlockList) {
          if (act === 'up' || act === 'down') { if (scrollList(act === 'up' ? -1 : 1)) app.sound('menuMove'); }
          else if (M.Input.CONFIRM.has(k) || k === 'Escape') { if (held.has(k)) app.suppress.add(k); closeList(); break; }
          continue;
        }
        if (app.screen === 'home_base' && app.settings) {
          if (act === 'up' || act === 'down') { app.hover = null; app.sel = (app.sel + (act === 'up' ? -1 : 1) + items.length) % items.length; app.sound('menuMove'); }
          else if ((act === 'left' || act === 'right') && items[app.sel].volume) app.setVolume(items[app.sel].volume, act === 'left' ? -1 : 1);
          else if ((act === 'left' || act === 'right') && items[app.sel].toggle) activate(items[app.sel].id);
          else if (M.Input.CONFIRM.has(k) && items[app.sel].volume) { if (held.has(k)) app.suppress.add(k); app.toggleChannel(items[app.sel].volume); break; }
          else if (M.Input.CONFIRM.has(k)) { activate(items[app.sel].id, held.has(k) ? k : null); break; }
          else if (k === 'Escape') { closeSettings(); break; }
          continue;
        }
        if (act === 'up' || act === 'down' || act === 'left' || act === 'right') app.hover = null;
        if (app.screen === 'arenas') {
          const step = (list, cur, n) => list[(list.indexOf(cur) + n + list.length) % list.length];
          const lr = act === 'left' ? -1 : act === 'right' ? 1 : 0;
          const startAt = indexOf('start'), cur = items[app.sel].id;
          if (act === 'up' || act === 'down') {
            const row = Math.min(app.sel, startAt), n = startAt + 1;
            app.sel = (row + (act === 'up' ? n - 1 : 1)) % n;
            app.sound('menuMove');
          } else if (lr) {
            if (cur === 'arena') { app.choice.arena = step(ARENAS, app.choice.arena, lr); hazardLine(); }
            else if (cur === 'difficulty') app.choice.difficulty = step(app.difficulties(), app.choice.difficulty, lr);
            else if (cur === 'curses') app.curse = step(PR.CURSES, app.curse, lr);
            else app.sel = indexOf(cur === 'start' ? 'back' : 'start');
            app.sound(cur === 'difficulty' ? 'toggle' : 'menuMove');
          } else if (M.Input.CONFIRM.has(k)) {
            if (cur === 'curses') toggleCurse();
            else if (app.sel < startAt) { app.sel++; app.sound('menuMove'); }
            else { activate(items[app.sel].id, held.has(k) ? k : null); break; }
          } else if (k === 'Escape') { leaveArenas(); break; }
          continue;
        }
        if (app.screen === 'home_base' && (k === 'KeyQ' || k === 'KeyE')) {
          const tabs = app.tabs();
          if (tabs.length < 2) continue;
          const onRow = !!items[app.sel].tab, next = tabs[(tabs.indexOf(app.activeTab()) + (k === 'KeyQ' ? -1 : 1) + tabs.length) % tabs.length];
          app.hover = null;
          activate(next, null);
          if (onRow) app.sel = indexOf(next);
          continue;
        }
        const fl = app.screen === 'home_base' ? app.filterList() : null;
        if (fl && hasChips() && (k === 'KeyZ' || k === 'KeyC')) { app.hover = null; changeChip((f) => f.step(k === 'KeyZ' ? -1 : 1)); continue; }
        if (fl && (act === 'left' || act === 'right') && items[app.sel].chip) {
          const chips = items.filter((i) => i.chip), i = chips.indexOf(items[app.sel]);
          app.sel = indexOf(chips[(i + (act === 'left' ? -1 : 1) + chips.length) % chips.length].id); app.sound('menuMove');
          continue;
        }
        if (app.screen === 'home_base' && (act === 'left' || act === 'right')) {
          const id = items[app.sel].id;
          if (items[app.sel].pick) { browse(items[app.sel].pick, act === 'left' ? -1 : 1); continue; }
          if (items[app.sel].row === 'heroes') {
            const row = items.filter((i) => i.row === 'heroes'), i = row.indexOf(items[app.sel]);
            app.sel = indexOf(row[(i + (act === 'left' ? -1 : 1) + row.length) % row.length].id); app.sound('menuMove');
            continue;
          }
          if (id === 'play' || id === 'back') { app.sel = indexOf(id === 'back' ? 'play' : 'back'); app.sound('menuMove'); }
          else if (items[app.sel].slot) {
            const pair = items.filter((i) => i.slot === items[app.sel].slot);
            app.sel = indexOf(pair.find((i) => i.id !== id).id); app.sound('menuMove');
          }
          else if (items[app.sel].tab && app.tabs().length > 1) {
            const tabs = app.tabs(), i = tabs.indexOf(id);
            app.sel = indexOf(tabs[(i + (act === 'left' ? -1 : 1) + tabs.length) % tabs.length]); app.sound('menuMove');
          }
          continue;
        }
        if (app.screen === 'home_base' && (act === 'up' || act === 'down')) {
          // MY-71: the tab row and BACK/PLAY are one stop each.
          const rows = [];
          for (const it of items) { const key = it.tab ? 'tabs' : it.id === 'back' || it.id === 'play' ? 'footer' : it.row || it.id; if (!rows.length || rows[rows.length - 1].key !== key) rows.push({ key, ids: [it.id] }); else rows[rows.length - 1].ids.push(it.id); }
          const at = rows.findIndex((r) => r.ids.includes(items[app.sel].id)), col = rows[at].ids.indexOf(items[app.sel].id);
          const to = rows[(at + (act === 'up' ? -1 : 1) + rows.length) % rows.length];
          app.sel = indexOf(to.key === 'tabs' ? app.activeTab() : to.key === 'footer' ? 'back' : to.ids[Math.min(col, to.ids.length - 1)]); app.sound('menuMove');
          if (fl && items[app.sel].at !== undefined) fl.reveal(items[app.sel].at);
          moved();
          continue;
        }
        const row = app.screen === 'leave_confirm' || app.screen === 'victory' || app.screen === 'enchant' || app.screen === 'reset_confirm' || (app.screen === 'gameover' && !!app.runEnd);
        if (app.screen === 'upgrades' && items.length > 1 && (act === 'up' || act === 'down' || act === 'left' || act === 'right')) {
          // MY-100: held enchantments sit in a row above BACK.
          const n = items.length - 1, to = app.sel === n ? (act === 'up' ? 0 : n) : act === 'down' ? n : act === 'left' ? (app.sel + n - 1) % n : act === 'right' ? (app.sel + 1) % n : app.sel;
          if (to !== app.sel) { app.sel = to; app.sound('menuMove'); }
          continue;
        }
        const more = items.length - 1;
        if (items[more].id === 'more' && (act === 'up' || act === 'down' || act === 'left' || act === 'right')) {
          // Down and Left/Right keep their old order along the button row.
          if (app.sel === more) { if (act !== 'down') continue; app.sel = cameFrom; }
          else if (act === 'up') { cameFrom = app.sel; app.sel = more; }
          else app.sel = (app.sel + (act === 'left' ? -1 : 1) + more) % more;
          app.sound('menuMove');
          continue;
        }
        if (act === 'up' || (row && act === 'left')) { app.sel = (app.sel - 1 + items.length) % items.length; if (items.length > 1) app.sound('menuMove'); }
        else if (act === 'down' || (row && act === 'right')) { app.sel = (app.sel + 1) % items.length; if (items.length > 1) app.sound('menuMove'); }
        else if ((act === 'left' || act === 'right') && items[app.sel].volume) app.setVolume(items[app.sel].volume, act === 'left' ? -1 : 1);
        else if ((act === 'left' || act === 'right') && items[app.sel].toggle) activate(items[app.sel].id);
        else if (M.Input.CONFIRM.has(k) && items[app.sel].volume) { if (held.has(k)) app.suppress.add(k); app.toggleChannel(items[app.sel].volume); break; }
        else if (M.Input.CONFIRM.has(k)) { activate(items[app.sel].id, held.has(k) ? k : null); break; }
        else if (k === 'Escape' || (app.screen === 'pause' && k === 'KeyP')) {
          if (app.screen === 'controls') { if (app.settings) { openSettings('controls'); break; } if (app.controlsFrom) { toPause('controls'); break; } go('title'); app.sel = indexOf('controls'); }
          else if (app.screen === 'home_base') { closeHome(); break; }
          else if (app.screen === 'reset_confirm' || app.screen === 'leave_confirm') { activate('cancel'); break; }
          else if (app.screen === 'upgrades') { toPause('upgrades'); break; }
          else if (app.screen === 'pause') { app.resume(); break; }
        }
      }
      return null;
    };

    app.snapshot = () => {
      const g = app.game();
      const items = app.items();
      return Object.assign(g ? g.snapshot() : {}, {
        screen: app.screen, menu: items.map((i) => i.label), selection: items.length ? app.sel : -1,
        selected: items.length ? items[app.sel].id : null,
        choice: Object.assign({}, app.choice),
        muted: app.save.muted, best: app.best(), fullscreen: app.fullscreen, runs: app.runs,
        menuIds: items.map((i) => i.id),
        victoryTime: app.victoryTicks / E.tickHz, finished: app.finished, cause: app.cause, unlockList: app.unlockList ? app.unlockList.top : null,
        runEnd: app.runEnd ? { emeralds: app.runEnd.emeralds, paid: app.runEnd.paid, rewards: app.runEnd.rewards, unlocks: app.runEnd.unlocks.map((u) => u.id) } : null,
        progress: JSON.parse(JSON.stringify({ runs: app.save.runs, emeralds: app.save.emeralds, beacon: app.save.beacon, medals: app.save.medals, arenas: app.save.arenas, stats: app.save.stats, revealed: app.save.revealed, enchants: app.save.enchants, advancements: app.save.advancements, loadout: app.save.loadout, cosmetics: app.save.cosmetics })),
        laterTabs: app.laterTabs(), badges: app.screen === 'home_base' ? app.badges() : [], welcome: app.welcome ? app.welcome.from : null, chip: (app.filterList() || app.tradeList).chip, scroll: (app.filterList() || app.tradeList).top, peek: app.peek ? app.peek.id : null,
        trades: app.trades, section: app.section, lsection: app.lsection, tradesReveal: app.tradesReveal,
        journal: app.journal, pageIds: app.pageIds(), journalReveal: app.journalReveal, loadoutReveal: app.loadoutReveal, pearlReveal: app.screen === 'arenas' ? app.pearlReveal : null, hazardReveal: app.screen === 'arenas' ? app.hazardReveal : null,
        pickTime: app.pickTicks / E.tickHz, pickReveal: app.pickReveal,
        challenge: app.challenge, arenaLayout: app.arenaLayout, curse: app.curse, challengeReveal: app.screen === 'arenas' ? app.challengeReveal : null,
        activeTab: app.activeTab(), buyPressed: app.buyPress ? app.buyPress.id : null, flash: app.flash ? app.flash.id : null, shake: app.shake ? app.shake.id : null, sparks: app.sparks ? app.sparks.id : null, shownBalance: app.shownBalance(), preview: app.tradePreview(), summary: app.welcome && app.welcome.summary ? app.welcome.summary : null, float: app.float ? app.float.amount : null,
        hoverStation: app.screen === 'home_base' && app.hover && app.hover.startsWith('station:') ? app.hover.slice(8) : null, arenaFrom: app.arenaFrom, settings: app.settings, playPressed: app.playPress > 0, hint: app.screen === 'home_base' ? app.hint() : null,
        prompt: app.promptOn(), hudAlpha: app.hudAlpha(), leaving: app.leaving, controlsFrom: app.controlsFrom,
        profile, homeFrom: app.homeFrom, tab: app.tab, view: app.view, table: app.table, reveal: app.reveal,
        locked: ARENAS.filter((a) => !app.isOpen(a)),
      });
    };

    if (opts.start && !app.start(opts.arena, opts.difficulty)) openArenas();
    return app;
  }
  M.createApp = createApp;
  M.HOME_HINTS = HINTS;
  M.HOME_REVEALS = REVEALS;
  M.FilterList = { create: createFilterList, createWheel: createListWheel, isHead, lookEntries, pickIds, pickOptions };

  if (isNode) module.exports = M;
})();
