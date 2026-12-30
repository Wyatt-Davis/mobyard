(function () {
  'use strict';
  const isNode = typeof module === 'object' && module.exports && typeof require === 'function';
  if (isNode) { require('./game.js'); require('./save.js'); require('./input.js'); require('./demo.js'); }
  const M = globalThis.Mobyard || (globalThis.Mobyard = {});

  const K = M.Input.KEYMAP;
  const E = M.ENGINE;

  // MY-69: the footer hint for each Home Base tab and view.
  const HINTS = Object.freeze({ beacon: 'BEACON POWERS HELP IN EVERY RUN', table: 'TABLE ENCHANTS JOIN YOUR PICKS FOR GOOD', loadout: 'CHOOSE WHO AND WHAT YOU BRING',
    trades: 'FILTERS: CLICK, UP/DOWN + ENTER, OR Z/C', journal: 'FINISH GOALS IN RUNS TO EARN REWARDS', play: 'READY? PICK AN ARENA NEXT',
    later: 'OPENS WITH A NEW HERO, WEAPON OR LOOK' });

  // MY-77: shared filter chips and scrolling list for Home Base panels.
  // groups: [{ id, label, ids }].
  function createFilterList(groups, visible = 5) {
    const f = { groups, visible, chip: groups[0].id, top: 0 };
    f.ids = () => groups.find((g) => g.id === f.chip).ids;
    f.max = () => Math.max(0, f.ids().length - visible);
    f.scrolls = () => f.max() > 0;
    f.shown = () => f.ids().slice(f.top, f.top + visible);
    f.select = (id) => { if (id === f.chip || !groups.some((g) => g.id === id)) return false; f.chip = id; f.top = 0; return true; };
    f.step = (n) => f.select(groups[(groups.findIndex((g) => g.id === f.chip) + n + groups.length) % groups.length].id);
    f.reset = () => { f.chip = groups[0].id; f.top = 0; };
    f.scroll = (n) => { const t = Math.max(0, Math.min(f.max(), f.top + n)); if (t === f.top) return false; f.top = t; return true; };
    f.reveal = (i) => (i < f.top ? f.scroll(i - f.top) : i >= f.top + visible ? f.scroll(i - visible + 1 - f.top) : false);
    f.label = () => (f.scrolls() ? 'SHOWING ' + (f.top + 1) + '-' + Math.min(f.ids().length, f.top + visible) + ' OF ' + f.ids().length : null);
    return f;
  }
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
    app.hasHome = () => on && app.save.runs > 0;
    app.homeFrom = null;
    app.arenaFrom = null;
    app.settings = false;
    app.playPress = 0;
    app.buyPress = null; // { id, ticks, cost } while btn_buy_pressed shows
    // MY-73: purchase feedback. floatBalance() is shared by every shop.
    app.flash = null; app.float = null;
    app.floatBalance = (n) => { app.float = { amount: n, age: 0, ticks: M.ticks(0.8) }; };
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
    app.page = 1;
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
    const LOADOUT = PR.HERO_IDS.map((h) => ({ id: 'hero_' + h, label: h.toUpperCase(), choice: h, slot: 0, row: h }))
      .concat(...PR.VARIANT_IDS.slice().sort((a, b) => M.Weapons.hotbarPos(M.Weapons.ORDER[M.TUNING.progression.variants[a].slot - 1]) - M.Weapons.hotbarPos(M.Weapons.ORDER[M.TUNING.progression.variants[b].slot - 1])).map((v) => {
        const slot = M.TUNING.progression.variants[v].slot, b = M.Weapons.ORDER[slot - 1];
        return [b, v].map((c) => ({ id: 'slot' + slot + '_' + c, label: c.toUpperCase(), choice: c, slot, row: 'slot' + slot }));
      }));
    const PER_PAGE = 4, PAGES = Math.ceil(PR.ADV.length / PER_PAGE);
    const CO = M.Cosmetics, SECTIONS = ['advancements', 'mastery', 'bestiary'];
    const inTrades = () => app.trades && app.tab === 'trades';
    const inWear = () => app.trades && app.tab === 'loadout' && app.lsection === 'cosmetics';
    const LSECTIONS = ['loadout', 'cosmetics'];
    app.tradeList = createFilterList(CO.KINDS.map((k) => ({ id: k, label: TRADE_CHIPS[k], ids: CO.PAGES.flat().filter((id) => CO.ITEMS[id].kind === k) })));
    app.filterList = () => (inTrades() ? app.tradeList : null);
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
    Object.defineProperty(app, 'pages', { enumerable: true, get: () => (inWear() ? CO.EQUIP_PAGES.length : inTrades() ? 1 : app.tab === 'journal' && app.section === 'mastery' ? Math.ceil(PR.SLOTS.length / PER_PAGE) : app.tab === 'journal' && app.section === 'bestiary' ? CO.BIOMES.length : PAGES) });
    app.pageIds = () => {
      if (inWear()) return CO.EQUIP_PAGES[app.page - 1].slice();
      if (inTrades()) return app.tradeList.ids().slice();
      if (app.section === 'mastery') return M.Weapons.HOTBAR.slice((app.page - 1) * PER_PAGE, app.page * PER_PAGE);
      if (app.section === 'bestiary') return CO.ROSTER[CO.BIOMES[app.page - 1]].slice();
      return PR.ADV.slice((app.page - 1) * PER_PAGE, app.page * PER_PAGE);
    };
    // Keeps the same focus slot when a page or section has fewer rows.
    function keepFocus(id) {
      const list = app.items(), i = list.findIndex((x) => x.id === id);
      if (i >= 0) { app.sel = i; return; }
      const rows = list.map((x, j) => (x.row4 ? j : -1)).filter((j) => j >= 0);
      app.sel = rows.length ? rows[rows.length - 1] : Math.min(app.sel, list.length - 1);
    }
    function turnPage(n) {
      const next = Math.max(1, Math.min(app.pages, app.page + n));
      if (next === app.page) return false;
      const cur = app.items()[app.sel], id = cur && cur.id;
      app.page = next; app.sound('menuMove');
      if (id) keepFocus(id);
      return true;
    }
    function openSection(s) {
      if (app.trades && app.tab === 'loadout') {
        if (!LSECTIONS.includes(s) || s === app.lsection) return false;
        const cur = app.items()[app.sel], id = cur && cur.id;
        app.lsection = s; app.page = 1;
        app.loadoutReveal = reveal(s);
        app.sound('menuMove');
        const i = app.items().findIndex((x) => x.id === id);
        app.sel = i >= 0 ? i : firstRow();
        return true;
      }
      if (!app.trades || !SECTIONS.includes(s) || s === app.section) return false;
      const cur = app.items()[app.sel], id = cur && cur.id;
      app.section = s; app.page = 1;
      app.journalReveal = s !== 'advancements' && reveal(s);
      app.sound('menuMove');
      const list = app.items(), i = list.findIndex((x) => x.id === id);
      if (i >= 0) app.sel = i;
      else {
        const slot = cur && cur.row4 ? cur.row4 : 1, rows = list.filter((x) => x.row4);
        app.sel = list.indexOf(rows[Math.min(slot, rows.length) - 1]);
      }
      return true;
    }
    const stepSection = (n) => (app.tab === 'loadout' ? openSection(LSECTIONS[(LSECTIONS.indexOf(app.lsection) + n + LSECTIONS.length) % LSECTIONS.length])
      : openSection(SECTIONS[(SECTIONS.indexOf(app.section) + n + SECTIONS.length) % SECTIONS.length]));
    app.victoryTicks = 0;
    app.finished = false;
    app.runEnd = null;
    const progressing = (g) => !!g && !!g.features.progression1;
    // Ends the current run and banks it once.
    function endRun(keepBest) {
      const g = app.game();
      if (!progressing(g) || g.run.banked) return;
      if (keepBest && g.score.points > app.best()) app.save.best[g.arenaId + ':' + g.difficulty] = g.score.points;
      const before = app.save.stats, adv = (app.save.advancements || []).slice(), looks = (app.save.cosmetics || []).slice();
      app.runEnd = M.Progression.bank(app.save, g);
      const goals = (app.save.advancements || []).filter((a) => !adv.includes(a)), got = (app.save.cosmetics || []).some((c) => !looks.includes(c));
      armed = new Set(SHOPS);
      if (goals.length || (app.trades && CO.gained(before, app.save.stats).length)) fresh.add('journal');
      if (got) fresh.add('trades');
      if (got || goals.some((a) => PR.LOADOUT_IDS.includes(a))) fresh.add('loadout');
      persist();
    }
    app.medalFor = (a, d) => app.save.medals[a + ':' + d] || 0;
    app.resetProgress = (confirmed) => {
      if (!M.Save.reset(app.save, confirmed)) return false;
      armed = new Set(); fresh = new Set(); app.welcome = null; app.tradeList.reset();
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
          { id: 'fullscreen', label: 'FULLSCREEN ' + (app.fullscreen ? 'ON' : 'OFF'), toggle: true },
        ];
        case 'controls': case 'upgrades': return [{ id: 'back', label: 'BACK' }];
        case 'arenas': return [
          { id: 'arena', label: app.choice.arena }, { id: 'difficulty', label: app.choice.difficulty },
          ...(app.hasCurses() ? [{ id: 'curses', label: app.curse }] : []),
          { id: 'start', label: 'START' }, { id: 'back', label: app.arenaFrom === 'home_base' ? 'HOME BASE' : 'BACK' },
        ];
        case 'pause': return [
          { id: 'resume', label: 'RESUME' }, { id: 'restart', label: 'RESTART' }, { id: 'upgrades', label: 'UPGRADES' },
          { id: 'music_vol', label: 'MUSIC ' + app.save.volume.music + '%', toggle: true }, { id: 'sfx_vol', label: 'EFFECTS ' + app.save.volume.sfx + '%', toggle: true },
          { id: 'quit', label: 'QUIT TO TITLE' },
        ];
        case 'victory':
          if (!app.finished) return [{ id: 'keep_going', label: 'KEEP GOING' }, { id: 'finish', label: 'FINISH' }, { id: 'home_base', label: 'HOME BASE' }];
          // falls through
        case 'gameover': return [{ id: 'retry', label: 'RETRY' }, { id: 'arenas', label: 'ARENA SELECT' },
          ...(app.runEnd ? [{ id: 'home_base', label: 'HOME BASE' }] : []), { id: 'title', label: 'TITLE' }];
        case 'home_base': {
        if (app.settings) return [
          { id: 'sound', label: 'SOUND: ' + (app.save.muted ? 'OFF' : 'ON'), toggle: true },
          { id: 'fullscreen', label: 'FULLSCREEN: ' + (app.fullscreen ? 'ON' : 'OFF'), toggle: true },
          { id: 'controls', label: 'CONTROLS' },
          { id: 'reset_progress', label: 'RESET PROGRESS...', danger: true },
        ];
        if (inWear()) return [
          ...app.tabs().map((t) => ({ id: t, label: t.toUpperCase(), tab: true })),
          { id: 'section_label', label: 'COSMETICS', section: true },
          ...app.pageIds().map((c, i) => ({ id: 'cosmetic_' + (i + 1), label: CO.ITEMS[c].name, cosmetic: c, journal: true, row4: i + 1 })),
          { id: 'cosmetics_prev', label: 'PREV', journal: true }, { id: 'cosmetics_next', label: 'NEXT', journal: true },
          ...footer(),
        ];
        if (app.journal && app.tab === 'loadout') return [
          ...app.tabs().map((t) => ({ id: t, label: t.toUpperCase(), tab: true })),
          ...(app.trades ? [{ id: 'section_label', label: 'HEROES', section: true }] : []),
          ...LOADOUT.map((c) => Object.assign({}, c)),
          ...footer(),
        ];
        if (inTrades()) return [
          ...app.tabs().map((t) => ({ id: t, label: t.toUpperCase(), tab: true })),
          ...app.tradeList.groups.map((g) => ({ id: 'chip_' + g.id, label: g.label, chip: g.id })),
          ...app.tradeList.ids().map((c, i) => ({ id: 'trade_' + (i + 1), label: CO.ITEMS[c].name, trade: c, at: i })),
          ...footer(),
        ];
        if (app.journal && app.tab === 'journal') return [
          ...app.tabs().map((t) => ({ id: t, label: t.toUpperCase(), tab: true })),
          ...(app.trades ? [{ id: 'section_label', label: app.section.toUpperCase(), section: true }] : []),
          ...app.pageIds().map((a, i) => (app.section === 'mastery' ? { id: 'mastery_' + (i + 1), label: a.toUpperCase(), mastery: a, journal: true, row4: i + 1 }
            : app.section === 'bestiary' ? { id: 'mob_' + (i + 1), label: a.toUpperCase(), mob: a, journal: true, row4: i + 1 }
            : { id: 'adv_' + (i + 1), label: PR.LABELS[a], adv: a, journal: true, row4: i + 1 })),
          { id: 'journal_prev', label: 'PREV', journal: true }, { id: 'journal_next', label: 'NEXT', journal: true },
          ...footer(),
        ];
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
      return (key === 'beacon' && app.reveal) || HINTS[key] || HINTS.beacon;
    };
    let screenId = 0;
    const go = (screen, sel = 0) => {
      app.screen = screen; app.sel = sel; app.hover = null; screenId++;
      app.playPress = 0; app.buyPress = null; app.flash = null; app.float = null; app.laterHint = false;
      if (screen !== 'arenas') app.arenaFrom = null;
      if (screen !== 'home_base' && screen !== 'controls' && screen !== 'reset_confirm') app.settings = false;
      if (screen !== 'title') app.demo = null;
      else if (opts.demo !== false && !app.demo) app.demo = M.Demo.createDemo();
    };
    app.hover = null;
    app.demo = opts.demo !== false && !opts.start ? M.Demo.createDemo() : null;

    // Mouse. A target comes from M.UI.hit.
    const guarded = () => (app.screen === 'gameover' && app.game().gameOverTicks <= M.ticks(E.gameOverDelay)) ||
      (app.screen === 'victory' && app.victoryTicks <= M.ticks(E.gameOverDelay)) ||
      (app.screen === 'enchant' && app.pickTicks <= M.ticks(E.gameOverDelay));
    app.hoverAt = (t) => {
      if (app.playPress) return;
      if (!t || app.screen === 'playing' || t.kind === 'close') { app.hover = null; return; }
      if (t.kind === 'station' && (app.screen !== 'home_base' || app.settings || !app.tabs().includes(t.id))) { app.hover = null; return; }
      if (t.kind === 'later' || t.kind === 'welcome') { app.hover = null; return; }
      if (guarded()) return;
      const key = t.kind + ':' + t.id;
      if (app.hover === key) return;
      app.hover = key;
      if (t.kind === 'station') return; // MY-74: hovering a station leaves keyboard focus alone
      if (t.kind === 'curse') { if (app.curse !== t.id && app.sel === t.index) app.sound('menuMove'); app.curse = t.id; }
      if (app.sel !== t.index) { app.sel = t.index; app.sound('menuMove'); }
    };
    app.click = (t) => {
      app.laterHint = false;
      if (!t) return false;
      if (app.screen === 'playing') {
        const g = app.game();
        return t.kind === 'slot' && g.state === 'playing' && g.selectWeapon(t.id);
      }
      if (guarded() || app.playPress) return false;
      if (t.kind === 'close') { if (!app.settings || app.screen !== 'home_base') return false; closeSettings(); return true; }
      if (app.screen === 'home_base' && (app.settings || ['reset_progress', 'sound', 'fullscreen', 'controls'].includes(t.id)) &&
        (t.kind !== 'item' || !app.items().some((i) => i.id === t.id))) return false;
      if (t.kind === 'later' || t.kind === 'welcome') {
        if (app.screen !== 'home_base') return false;
        if (t.kind === 'welcome') { const was = !!app.welcome; app.welcome = null; return was; }
        if (!app.laterTabs().includes(t.id)) return false;
        app.sound('deny'); app.laterHint = true;
        return true;
      }
      if (t.kind === 'station') {
        if (app.screen !== 'home_base' || !app.tabs().includes(t.id)) return false;
        app.sel = indexOf(t.id); activate(t.id, null);
        return true;
      }
      app.sel = t.index;
      if (t.kind === 'section') {
        if (t.id === 'section_prev') stepSection(-1); else if (t.id === 'section_next') stepSection(1); else openSection(t.id.slice(8));
        app.sel = indexOf('section_label');
      }
      else if (t.kind === 'arena') { app.choice.arena = t.id; app.sound('menuMove'); hazardLine(); }
      else if (t.kind === 'difficulty') { app.choice.difficulty = okDiff(t.id); app.sound('menuMove'); }
      else if (t.kind === 'curse') { app.curse = t.id; toggleCurse(); }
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

    // Music and Effects volume, 0–100% in steps of 10; a click or Enter steps up and wraps.
    app.setVolume = (k, dir) => {
      const v = app.save.volume, n = v[k] + 10 * dir;
      v[k] = dir > 0 && v[k] === 100 ? 0 : Math.max(0, Math.min(100, n));
      persist(); if (opts.onVolume) opts.onVolume(Object.assign({}, v)); app.sound('toggle');
    };
    app.toggleMute = () => { app.save.muted = !app.save.muted; persist(); if (opts.onMute) opts.onMute(app.save.muted); };
    app.start = (arena = app.choice.arena, difficulty = app.choice.difficulty) => {
      if (!app.isOpen(okArena(arena))) { app.sound('deny'); return false; }
      app.choice = { arena: okArena(arena), difficulty: okDiff(difficulty) };
      app.runs++;
      if (app.arenaFrom) app.homeFrom = null;
      app.runEnd = null; app.finished = false; app.victoryTicks = 0;
      const base = opts.seed === undefined ? 1 : opts.seed;
      const seed = opts.fixedSeed ? base : base + app.runs - 1;
      app.session = M.createSession({ seed, fixedSeed: opts.fixedSeed, arena: app.choice.arena, difficulty: app.choice.difficulty,
        beacon: live ? Object.assign({}, app.save.beacon) : null,
        variety: live && !!M.FEATURES.progression2, enchants: app.save.enchants.slice(), pearl: app.hasPearl(), goals: app.journal, hazards: app.journal, cosmetics: app.trades, look: app.trades ? M.Cosmetics.worn(app.save) : null, loadout: app.journal ? PR.loadoutOf(app.save) : null, curses: app.curses() });
      app.save.lastArena = app.choice.arena; app.save.lastDifficulty = app.choice.difficulty;
      if (opts.onRun) opts.onRun(app.session.game);
      persist();
      go('playing');
      return true;
    };
    const indexOf = (id) => Math.max(0, app.items().findIndex((i) => i.id === id));
    // True the first time a system's reveal line shows; recorded and saved at once.
    function reveal(id) {
      if (app.save.revealed.includes(id)) return false;
      app.save.revealed.push(id);
      persist();
      return true;
    }
    const firstRow = () => app.tabs().length + (inTrades() ? app.tradeList.groups.length : app.trades && (app.tab === 'journal' || app.tab === 'loadout') ? 1 : 0);
    // Focus stays on a chip, tab or footer button; from a row it moves to the new list's first row.
    function changeChip(fn) {
      const it = app.items()[app.sel];
      if (!fn(app.filterList())) return;
      app.sound('menuMove'); app.flash = null; app.buyPress = null;
      app.sel = it && it.at === undefined ? indexOf(it.id) : firstRow();
    }
    // MY-77: the wheel scrolls the open list and keeps focus on a visible row.
    app.wheel = (n) => {
      if (app.screen !== 'home_base' || app.settings || app.playPress || !n) return false;
      app.laterHint = false;
      const f = app.filterList();
      if (!f || !f.scroll(n)) return false;
      const it = app.items()[app.sel];
      if (it && it.at !== undefined) app.sel = firstRow() + Math.max(f.top, Math.min(f.top + f.visible - 1, it.at));
      app.hover = null;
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
    const pressedBuy = (id, cost) => { app.welcome = null; app.buyPress = { id, cost, ticks: PRESS_TICKS }; app.flash = { id, age: 0, ticks: M.ticks(0.3) }; app.floatBalance(-cost); };
    // One shared line for hazards and boss patterns, the first time an open arena with them is focused.
    function hazardLine() {
      const a = app.choice.arena;
      if (app.journal && !app.pearlReveal && !app.challengeReveal && !app.hazardReveal && M.Hazards.ARENAS.includes(a) && app.isOpen(a) && reveal('hazards')) app.hazardReveal = 'HAZARDS AND BOSS ATTACKS';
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
      if (app.hasCurses() && PR.toggleCurse(app.save, app.curse)) { persist(); app.sound('toggle'); }
    }
    function openHome() {
      if (app.screen === 'victory' && !app.finished) { endRun(true); app.finished = true; }
      app.homeFrom = app.screen;
      app.tab = 'beacon';
      app.view = 'beacon';
      app.page = 1; app.journalReveal = false; app.loadoutReveal = false; app.tradesReveal = false; app.section = 'advancements';
      app.reveal = reveal('homeBase') ? 'SPEND EMERALDS ON BEACON UPGRADES' : null;
      app.welcome = app.reveal ? { from: app.homeFrom } : null;
      app.tradeList.reset();
      clearBadge(app.activeTab());
      go('home_base', defaultRow());
    }
    app.pickTicks = 0;
    app.pickReveal = false;
    function openPick() {
      app.pickTicks = 0;
      app.pickReveal = reveal('enchants');
      app.sound('enchantPick');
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
    function closeSettings() { app.settings = false; go('home_base'); app.sel = indexOf('settings'); }
    app.pause = () => { if (app.screen === 'playing') { go('pause'); return true; } return false; };
    app.resume = () => { if (app.screen === 'pause') go('playing'); };
    app.toTitle = () => { app.session = null; go('title'); };

    function activate(id, code) {
      if (code) app.suppress.add(code);
      if (app.screen === 'home_base') {
        if (app.settings) {
          if (!app.items().some((i) => i.id === id)) return;
          if (id === 'controls') { go('controls'); return; }
        } else if (id === 'play') { app.playPress = PRESS_TICKS; app.sel = indexOf('play'); return; }
        else if (id === 'settings') { openSettings(); return; }
        else if (id === 'reset_progress') return;
        const was = app.tab + ':' + app.view;
        run(id, code);
        if (app.tab + ':' + app.view !== was) { app.reveal = null; app.flash = null; app.welcome = null; }
        if (app.screen === 'home_base') clearBadge(app.activeTab());
        return;
      }
      run(id, code);
    }
    function run(id, code) {
      if (app.screen === 'enchant') {
        if (M.Variety.pick(app.game(), id)) { app.pickReveal = false; go('playing'); }
        return;
      }
      if (app.screen === 'home_base' && inWear() && id.startsWith('cosmetic_')) {
        const it = app.items().find((x) => x.id === id);
        if (it && CO.toggle(app.save, it.cosmetic)) { persist(); app.sound('toggle'); }
        return;
      }
      if (app.screen === 'home_base' && app.tab === 'loadout') {
        const c = LOADOUT.find((x) => x.id === id);
        if (c) { if (PR.equip(app.save, c.choice, c.slot)) { persist(); app.sound('menuMove'); } else app.sound('deny'); return; }
      }
      if (app.screen === 'home_base' && inTrades() && id.startsWith('trade_')) {
        const it = app.items().find((x) => x.id === id);
        if (it && CO.buy(app.save, it.trade)) { persist(); app.sound('purchase'); app.sel = indexOf(id); pressedBuy(id, CO.cost(it.trade)); } else app.sound('deny');
        return;
      }
      if (app.screen === 'home_base' && app.filterList() && id.startsWith('chip_')) { changeChip((f) => f.select(id.slice(5))); return; }
      if (app.screen === 'home_base' && id.startsWith('table_')) {
        if (M.Variety.buyTable(app.save, id.slice(6))) { persist(); app.sound('purchase'); pressedBuy(id, M.TUNING.progression.enchants.tableCost); } else app.sound('deny');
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
          if (app.tab === 'beacon' && app.view !== next) app.sound('menuMove');
          app.tab = 'beacon'; app.view = next; app.journalReveal = false; app.loadoutReveal = false; app.tradesReveal = false; app.section = 'advancements'; app.page = 1; app.sel = defaultRow(); break;
        }
        case 'loadout':
          if (app.tab !== 'loadout') { app.tab = 'loadout'; app.journalReveal = false; app.tradesReveal = false; app.section = 'advancements'; app.page = 1; app.lsection = 'loadout';
            if (app.trades && !PR.hasLoadout(app.save)) { app.lsection = 'cosmetics'; app.page = Math.max(1, CO.EQUIP_PAGES.findIndex((p) => p.some((c) => app.save.cosmetics.includes(c))) + 1); }
            app.loadoutReveal = reveal(app.lsection); app.sound('menuMove'); }
          app.sel = firstRow(); break;
        case 'trades':
          if (app.tab !== 'trades') { app.tab = 'trades'; app.journalReveal = false; app.loadoutReveal = false; app.section = 'advancements'; app.page = 1; app.tradeList.reset(); app.tradesReveal = reveal('trades'); app.sound('tab'); }
          app.sel = defaultRow(); app.tradeList.reveal(app.sel - firstRow()); break;
        case 'journal':
          if (app.tab !== 'journal') { app.tab = 'journal'; app.loadoutReveal = false; app.tradesReveal = false; app.section = 'advancements'; app.page = 1; app.journalReveal = reveal('journal'); app.sound('tab'); }
          app.sel = firstRow(); break;
        case 'section_label': stepSection(1); break;
        case 'journal_prev': case 'cosmetics_prev': turnPage(-1); break;
        case 'journal_next': case 'cosmetics_next': turnPage(1); break;
        case 'vitality': case 'recovery': case 'reach': case 'focus': {
          const cost = PR.nextCost(app.save.beacon, id);
          if (PR.buy(app.save, id)) { persist(); app.sound('purchase'); pressedBuy(id, cost); } else app.sound('deny');
          break;
        }
        case 'reset_beacon': {
          const back = PR.resetBeacon(app.save);
          if (back > 0) { persist(); app.sound('menuMove'); app.flash = null; app.floatBalance(back); app.sel = firstRow(); armed = new Set(SHOPS); clearBadge(app.activeTab()); }
          break;
        }
        case 'reset_progress': go('reset_confirm'); break;
        case 'cancel': openSettings('reset_progress'); break;
        case 'confirm':
          app.resetProgress(true);
          app.settings = false;
          app.choice.arena = openArena(app.choice.arena);
          app.choice.difficulty = okDiff(app.choice.difficulty);
          if (!app.tabs().includes(app.tab)) { app.tab = 'beacon'; app.loadoutReveal = false; }
          go('home_base', defaultRow()); break;
        case 'restart': endRun(); app.start(); break;
        case 'start': case 'retry': app.start(); break;
        case 'keep_going': {
          app.runEnd = null;
          const g = app.game();
          if (g.variety && g.variety.offer) { if (code) app.blocked.add(code); openPick(); } else go('playing');
          break;
        }
        case 'finish': endRun(true); app.finished = true; go('victory'); break;
        case 'quit': endRun(); app.toTitle(); break;
        case 'controls': go('controls'); break;
        case 'upgrades': go('upgrades'); break;
        case 'back': if (app.screen === 'arenas') leaveArenas(); else if (app.screen === 'controls' && app.settings) openSettings('controls'); else if (app.screen === 'upgrades') go('pause', 2); else if (app.screen === 'home_base') closeHome(); else { const from = app.screen; go('title', 0); if (from !== 'arenas') app.sel = indexOf('controls'); } break;
        case 'sound': app.toggleMute(); break;
        case 'music_vol': app.setVolume('music', app.volDir || 1); break;
        case 'sfx_vol': app.setVolume('sfx', app.volDir || 1); break;
        case 'fullscreen': app.onFullscreen(); break;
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
        if (app.screen === 'home_base' && app.settings) {
          if (act === 'up' || act === 'down') { app.hover = null; app.sel = (app.sel + (act === 'up' ? -1 : 1) + items.length) % items.length; app.sound('menuMove'); }
          else if ((act === 'left' || act === 'right') && items[app.sel].toggle) activate(items[app.sel].id);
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
            app.sound('menuMove');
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
        if (fl && (k === 'KeyZ' || k === 'KeyC')) { app.hover = null; changeChip((f) => f.step(k === 'KeyZ' ? -1 : 1)); continue; }
        if (fl && (act === 'left' || act === 'right') && items[app.sel].chip) {
          const chips = items.filter((i) => i.chip), i = chips.indexOf(items[app.sel]);
          app.sel = indexOf(chips[(i + (act === 'left' ? -1 : 1) + chips.length) % chips.length].id); app.sound('menuMove');
          continue;
        }
        if (app.screen === 'home_base' && app.trades && (app.tab === 'journal' || app.tab === 'loadout') && (k === 'KeyZ' || k === 'KeyC')) { stepSection(k === 'KeyZ' ? -1 : 1); continue; }
        if (app.screen === 'home_base' && (act === 'left' || act === 'right')) {
          const id = items[app.sel].id;
          if (items[app.sel].section) { stepSection(act === 'left' ? -1 : 1); continue; }
          if (id === 'play' || id === 'back') { app.sel = indexOf(id === 'back' ? 'play' : 'back'); app.sound('menuMove'); }
          else if (items[app.sel].journal) turnPage(act === 'left' ? -1 : 1);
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
          continue;
        }
        const row = app.screen === 'victory' || app.screen === 'enchant' || app.screen === 'reset_confirm' || (app.screen === 'gameover' && !!app.runEnd);
        if (act === 'up' || (row && act === 'left')) { app.sel = (app.sel - 1 + items.length) % items.length; app.sound('menuMove'); }
        else if (act === 'down' || (row && act === 'right')) { app.sel = (app.sel + 1) % items.length; app.sound('menuMove'); }
        else if ((act === 'left' || act === 'right') && items[app.sel].toggle) { app.volDir = act === 'left' ? -1 : 1; activate(items[app.sel].id); app.volDir = 0; }
        else if (M.Input.CONFIRM.has(k)) { activate(items[app.sel].id, held.has(k) ? k : null); break; }
        else if (k === 'Escape' || (app.screen === 'pause' && k === 'KeyP')) {
          if (app.screen === 'controls') { if (app.settings) { openSettings('controls'); break; } go('title'); app.sel = indexOf('controls'); }
          else if (app.screen === 'home_base') { closeHome(); break; }
          else if (app.screen === 'reset_confirm') { activate('cancel'); break; }
          else if (app.screen === 'upgrades') { go('pause', 2); break; }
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
        victoryTime: app.victoryTicks / E.tickHz, finished: app.finished,
        runEnd: app.runEnd ? { emeralds: app.runEnd.emeralds, paid: app.runEnd.paid, rewards: app.runEnd.rewards, unlocks: app.runEnd.unlocks.map((u) => u.id) } : null,
        progress: JSON.parse(JSON.stringify({ runs: app.save.runs, emeralds: app.save.emeralds, beacon: app.save.beacon, medals: app.save.medals, arenas: app.save.arenas, stats: app.save.stats, revealed: app.save.revealed, enchants: app.save.enchants, advancements: app.save.advancements, loadout: app.save.loadout, cosmetics: app.save.cosmetics })),
        laterTabs: app.laterTabs(), badges: app.screen === 'home_base' ? app.badges() : [], welcome: app.welcome ? app.welcome.from : null, chip: app.tradeList.chip, scroll: app.tradeList.top,
        trades: app.trades, section: app.section, lsection: app.lsection, tradesReveal: app.tradesReveal,
        journal: app.journal, page: app.page, pageIds: app.pageIds(), journalReveal: app.journalReveal, loadoutReveal: app.loadoutReveal, pearlReveal: app.screen === 'arenas' ? app.pearlReveal : null, hazardReveal: app.screen === 'arenas' ? app.hazardReveal : null,
        pickTime: app.pickTicks / E.tickHz, pickReveal: app.pickReveal,
        challenge: app.challenge, arenaLayout: app.arenaLayout, curse: app.curse, challengeReveal: app.screen === 'arenas' ? app.challengeReveal : null,
        activeTab: app.activeTab(), buyPressed: app.buyPress ? app.buyPress.id : null, flash: app.flash ? app.flash.id : null, float: app.float ? app.float.amount : null,
        hoverStation: app.screen === 'home_base' && app.hover && app.hover.startsWith('station:') ? app.hover.slice(8) : null, arenaFrom: app.arenaFrom, settings: app.settings, playPressed: app.playPress > 0, hint: app.screen === 'home_base' ? app.hint() : null,
        profile, homeFrom: app.homeFrom, tab: app.tab, view: app.view, table: app.table, reveal: app.reveal,
        locked: ARENAS.filter((a) => !app.isOpen(a)),
      });
    };

    if (opts.start && !app.start(opts.arena, opts.difficulty)) openArenas();
    return app;
  }
  M.createApp = createApp;
  M.HOME_HINTS = HINTS;
  M.FilterList = { create: createFilterList, createWheel: createListWheel };

  if (isNode) module.exports = M;
})();
