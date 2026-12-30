(function () {
  'use strict';
  const isNode = typeof module === 'object' && module.exports && typeof require === 'function';
  if (isNode) { require('./scaling.js'); require('./art-manifest.js'); require('./surround.js'); require('./hud.js'); }
  const M = globalThis.Mobyard || (globalThis.Mobyard = {});

  const MENU_W = 160, MENU_H = 24, MENU_STEP = 30;
  // Top of each screen's button list, in native viewport pixels.
  // Game over panel, grown to fit the run-end rows.
  function gameOverLayout(app, L) {
    const end = app && app.runEnd;
    const n = end ? Math.min(end.unlocks.length, M.TUNING.progression.shared.unlocksShown) : 0;
    const stats = 44, emeralds = stats + 5 * 14 + 4, unlocks = emeralds + 32;
    const buttons = end ? (n ? unlocks + 16 + n * 30 + 4 : emeralds + 36) : 146;
    const h = end ? buttons + MENU_STEP + MENU_H + 12 : 260, w = end ? 300 : 260;
    const x = Math.floor(L.viewW / 2) - w / 2, y = Math.floor(L.viewH / 2) - Math.floor(h / 2);
    // Four buttons sit in a 2 × 2 grid.
    const rects = end ? [0, 1, 2, 3].map((i) => ({ x: x + 18 + (i % 2) * 136, y: y + buttons + Math.floor(i / 2) * MENU_STEP, w: 128, h: MENU_H })) : null;
    return { x, y, w, h, stats, emeralds, unlocks, buttons, n, rects, inset: end ? 40 : 20 };
  }
  function victoryLayout(app) {
    const V = M.ART.progression_a15.victory;
    return V.layouts[app.finished ? 'finished' : 'victory'];
  }
  const inJournal = (app) => !!(app.journal && app.tab === 'journal' && M.ART.journal_a24);
  const inLoadout = (app) => !!(app.journal && app.tab === 'loadout' && M.ART.loadout_a27);
  const inTrades = (app) => !!(app.trades && app.tab === 'trades' && M.ART.trades_a31);
  const sectioned = (app) => inJournal(app) && !!app.trades && !!M.ART.journal_a30;
  const dressed = (app) => inLoadout(app) && !!app.trades && !!M.ART.loadout_a33;
  const inWear = (app) => dressed(app) && app.lsection === 'cosmetics';
  // MY-64: weapon rows in Loadout follow the hotbar (unlock) order. The art authors them in the old
  // slot order, so each row group keeps its look and moves to the row position its base weapon earns.
  const shift = (o, dy) => { if (Array.isArray(o)) return o.map((x) => shift(x, dy)); if (!o || typeof o !== 'object') return o;
    const c = {}; for (const k of Object.keys(o)) c[k] = k === 'y' && typeof o[k] === 'number' ? o[k] + dy : shift(o[k], dy); return c; };
  const ordered = new WeakMap();
  function loadoutRows(elements) {
    if (ordered.has(elements)) return ordered.get(elements);
    const W = M.Weapons, isRow = (e) => e.type === 'loadout_item' && e.group !== 'hero' && e.slot;
    const rows = elements.filter(isRow), groups = [...new Set(rows.map((e) => e.group))];
    const base = (g) => rows.find((e) => e.group === g && e.states === 'base_states').item;
    const ys = groups.map((g) => rows.find((e) => e.group === g).y).sort((a, b) => a - b);
    const sorted = groups.slice().sort((a, b) => W.hotbarPos(base(a)) - W.hotbarPos(base(b)));
    const dy = Object.fromEntries(sorted.map((g, i) => [g, ys[i] - rows.find((e) => e.group === g).y]));
    const moved = sorted.flatMap((g) => rows.filter((e) => e.group === g).map((e) => (dy[g] ? shift(e, dy[g]) : e)));
    let k = 0;
    const out = elements.map((e) => (isRow(e) ? moved[k++] : e));
    ordered.set(elements, out);
    return out;
  }
  function homePanel(app) {
    if (inWear(app)) {
      const C = M.ART.loadout_a33, at = C.elements.findIndex((e) => e.type === 'hero_preview') + 1;
      return C.elements.slice(0, at).concat(C.pages[(app.page || 1) - 1].elements, C.elements.slice(at));
    }
    if (dressed(app)) { const S = M.ART.loadout_a33.sections; return loadoutRows(M.ART.loadout_a27.elements).map((e) => (e.id === 'loadout_note' ? S.loadout_note : e)).concat(S.switcher); }
    if (inLoadout(app)) return loadoutRows(M.ART.loadout_a27.elements);
    if (inTrades(app)) return tradesPanel(app);
    if (sectioned(app)) {
      const J = M.ART.journal_a30, s = app.section || J.sections.default;
      if (s === 'advancements') return M.ART.journal_a24.elements.concat(J.sections.switcher);
      if (s === 'mastery') { const n = masteryPages()[(app.page || 1) - 1].length; return sectionKeys(J.mastery.elements.filter((e) => e.type !== 'mastery_row' || e.slot < n)); }
      return sectionKeys(J.bestiary.elements);
    }
    if (inJournal(app)) return M.ART.journal_a24.elements;
    const kind = app.table && app.view === 'table' ? 'enchant' : 'beacon', list = shopPanel(kind);
    if (kind !== 'beacon' || !app.save || M.Progression.spent(app.save.beacon) > 0) return list;
    // MY-79: nothing spent and nothing affordable.
    if (app.save.emeralds < cheapest()) return shopPanels.poor || (shopPanels.poor = list.filter((e) => e.id !== 'reset_beacon' && e.id !== 'beacon_note')
      .map((e) => (e.id === 'beacon_refund' ? Object.assign({}, e, { y: 312, text: 'CLEAR WAVES AND BEAT BOSSES FOR EMERALDS.' }) : e)));
    // MY-73: nothing spent, so no reset.
    return shopPanels.fresh || (shopPanels.fresh = list.filter((e) => e.id !== 'reset_beacon').map((e) => (e.id === 'beacon_refund' ? Object.assign({}, e, { text: 'POWERS START FROM YOUR NEXT RUN.' })
      : e.id === 'beacon_note' ? Object.assign({}, e, { text: 'RESET IT LATER FOR A FULL REFUND.' }) : e)));
  }
  // R22 frame (home_a38 Round A): balance moved left for the gear, BACK left, PLAY right.
  const PRESS = 'fonts/MobyardPress-Regular.ttf', SILK = 'fonts/MobyardSilk-Bold.ttf';
  const HOME = {
    back: { type: 'menu_item', id: 'back', label: 'BACK', x: 24, y: 350, w: 140, h: 24, text_x: 94, text_y: 358, align: 'center', font: PRESS, size: 8, live: true },
    hint: { type: 'text', id: 'hint', x: 310, y: 358, align: 'center', font: SILK, size: 8, color: '#aaf0a0', max_w: 280 },
    menu: { x: 440, y: 50, w: 176, h: 150 },
    items: [['sound', 78], ['fullscreen', 100], ['controls', 122], ['reset_progress', 170]].map(([id, y]) => ({ type: 'menu_item', id, x: 450, y, w: 156, h: 18 })),
  };
  // MY-72: Beacon and Enchant rows (home_a38 controls.upgrade_row, panels.beacon, panels.enchant).
  const ROW = { x: 274, y: 108, w: 332, h: 42, step: 46, icon: { x: 284, dy: 13 }, name: { x: 308, dy: 10 }, pips: { gap: 8, dy: 10, step: 10 },
    effect: { x: 308, dy: 26, max: 186, gap: 5, arrow: 4 }, button: { x: 500, dy: 12 } };
  const INK = '#16121c', CREAM = '#fff4dc', GOLD = '#ffd246', BODY = '#ece2cc', MUTE = '#d6cebe', GREEN = '#aaf0a0';
  const ROW_STATES = {
    affordable: { fill: '#1e1a28', border: '#4a9a52', stripe: '#5fd36a' },
    too_expensive: { fill: '#121016', border: '#3a3444' },
    maxed: { fill: '#182c1c', border: '#2e6a38' }, owned: { fill: '#182c1c', border: '#2e6a38' },
    locked: { fill: '#121016', border: '#3a3444' },
  };
  const ROW_FOCUS = { fill: '#3a2c14', border: GOLD, name: GOLD };
  const SMALL_BUTTON = { normal: { fill: INK, border: '#bfb4a0', color: CREAM }, focused: { fill: '#3a2c14', border: GOLD, color: GOLD } };
  // One buy button for every shop row. state: buy, need, maxed, owned or locked.
  function buyButton({ cost = 0, emeralds = 0, maxed = false, owned = false, locked = false, focus = false, hover = false, pressed = false } = {}) {
    const B = M.ART.home_a39.buttons.buy_button, S = B.states;
    const state = locked ? 'locked' : owned ? 'owned' : maxed ? 'maxed' : pressed || emeralds >= cost ? 'buy' : 'need';
    const st = S[state];
    const piece = state === 'buy' ? (pressed ? st.pressed : hover ? st.hover : focus ? st.focused : st.normal) : state === 'need' && focus ? st.focused : st.normal;
    const P = M.ART.home_a39.pieces[piece];
    const text = state === 'buy' ? 'BUY ' + cost : state === 'need' ? 'NEED ' + (cost - emeralds) + ' MORE' : state.toUpperCase();
    return { state, text, cost, piece, w: B.w, h: B.h, color: P.text_color, background: P.background, live: !!P.live_text, dy: 6 + (state === 'buy' && pressed ? st.pressed_offset : 0), pressed: state === 'buy' && pressed };
  }
  const pct = (v) => Math.round(Math.abs(v - 1) * 100);
  // [before, value, after] for each Beacon power; a zero value reads NONE.
  const EFFECTS = {
    vitality: (T, v) => ['', '+' + v, ' MAX HP'],
    recovery: (T, v) => ['REGEN AFTER ', String(v), ' SEC'],
    reach: (T, v) => ['RADIUS ', String(v), ''],
    focus: (T, v) => ['DRAINS ', pct(v) + '%', ' SLOWER'],
  };
  const effectBase = (id) => ({ vitality: 0, recovery: M.TUNING.hero.regenDelay, reach: M.TUNING.pickups.radius, focus: 1 })[id];
  const effectValue = (id, rank) => (rank ? M.TUNING.progression.beacon[id][M.Progression.BEACON[id]][rank - 1] : effectBase(id));
  // { now, next, text }: next is null on a maxed row.
  function beaconEffect(id, rank) {
    const T = M.TUNING, f = (v) => EFFECTS[id](T, v), none = (v) => (id === 'vitality' && !v) || (id === 'focus' && v === 1);
    const full = (v) => (none(v) ? 'NONE' : f(v).join(''));
    const a = effectValue(id, rank);
    if (rank >= M.Progression.maxRank(id)) return { now: full(a), next: null, text: full(a) };
    const b = effectValue(id, rank + 1), A = f(a), B = f(b);
    const now = none(a) ? 'NONE' : A[0] + A[1], next = none(a) ? full(b) : B[1] + B[2];
    return { now, next, text: now + ' ▸ ' + next };
  }
  function enchantEffect(id) {
    const E = M.TUNING.progression.enchants;
    return { looting: () => 'AMMO AND APPLE DROPS +' + pct(E.looting.drops) + '%', protection: () => '+' + E.protection.hp + ' MAX HP AND HEAL ' + E.protection.hp + ' HP',
      efficiency: () => 'COOLDOWNS ' + pct(E.efficiency.cooldown) + '% SHORTER', blastGuard: () => pct(E.blastGuard.damage) + '% LESS BLAST DAMAGE' }[id]();
  }
  // What one Beacon or Enchant row shows.
  function upgradeRow(save, e, focus = false, press = null, hover = false) {
    const PR = M.Progression, held = press && press.id === e.id ? press : null;
    let o, effect, rank = 0, of = 0;
    if (e.upgrade) {
      const cost = PR.nextCost(save.beacon, e.upgrade);
      rank = PR.rankOf(save.beacon, e.upgrade); of = PR.maxRank(e.upgrade);
      o = { cost, maxed: cost === null }; effect = beaconEffect(e.upgrade, rank);
    } else {
      o = { cost: M.TUNING.progression.enchants.tableCost, owned: save.enchants.includes(e.enchant) };
      const t = enchantEffect(e.enchant); effect = { now: t, next: null, text: t };
    }
    const base = buyButton(Object.assign({ emeralds: save.emeralds, focus, hover }, o));
    const state = { buy: 'affordable', need: 'too_expensive' }[base.state] || base.state;
    const button = held ? buyButton({ cost: held.cost, pressed: true }) : base;
    const st = ROW_STATES[state];
    return { state, rank, of, effect, button, fill: focus ? ROW_FOCUS.fill : st.fill, border: focus ? ROW_FOCUS.border : st.border, thick: focus ? 2 : 1,
      stripe: focus ? null : st.stripe || null, nameColor: focus ? ROW_FOCUS.name : CREAM, effectColor: state === 'maxed' ? GREEN : BODY,
      nextColor: state === 'affordable' ? GREEN : CREAM, arrowColor: GOLD };
  }
  const shopPanels = {};
  function shopPanel(kind) {
    if (shopPanels[kind]) return shopPanels[kind];
    const PR = M.Progression, EN = M.TUNING.progression.enchants, A = M.ART;
    const t = (id, x, y, text, color, more) => Object.assign({ type: 'text', id, x, y, align: 'left', font: SILK, size: 8, color, background: INK, text }, more);
    const row = (i, o) => Object.assign({ type: 'upgrade_row', x: ROW.x, y: ROW.y + i * ROW.step, w: ROW.w, h: ROW.h }, o);
    const head = (title, count, sub) => [{ type: 'image', piece: 'panel_tab', x: 264, y: 72 },
      t(kind + '_heading', 274, 83, title, GOLD, { font: PRESS }), t(kind + '_count', 606, 84, count, CREAM, { align: 'right' }), t(kind + '_sub', 274, 96, sub, BODY)];
    const divider = { type: 'image', piece: 'divider_tab', x: 274, y: 296 };
    return (shopPanels[kind] = kind === 'enchant' ? [
      ...head('ENCHANTING TABLE', 'OWNED {table_owned}/' + EN.tablePool.length, 'ADDS A NEW CARD TO YOUR ENCHANT PICKS.'),
      ...EN.tablePool.map((id, i) => row(i, { id: 'table_' + id, enchant: id, name: A.enchants_a19.enchantments[id].name, icon: A.enchants_a19.pieces['icon_' + id + '_small'].file })),
      divider, t('table_note', 274, 306, 'BOUGHT ONCE, KEPT FOREVER.', BODY), t('table_keep', 274, 318, 'RESET BEACON DOES NOT REMOVE THESE.', MUTE),
    ] : [
      ...head('BEACON', 'LEVEL {beacon_level}/' + PR.UPGRADES.reduce((n, id) => n + PR.maxRank(id), 0), 'POWERS FOR EVERY RUN. APPLY NEXT RUN.'),
      ...PR.UPGRADES.map((id, i) => row(i, { id, upgrade: id, name: id.toUpperCase(), icon: A.beacon_a17.icons[id].file })),
      divider, t('beacon_refund', 274, 306, 'RESET REFUNDS {beacon_spent}', BODY), t('beacon_note', 274, 318, 'EVERY EMERALD SPENT HERE', MUTE),
      { type: 'menu_item', id: 'reset_beacon', label: 'RESET BEACON', x: 498, y: 306, w: 108, h: 18, live: true, small: true },
    ]);
  }
  const activeTab = (app) => (app.tab === 'beacon' && app.table && app.view === 'table' ? 'enchant' : app.tab);
  const cheapest = () => Math.min(...M.Progression.UPGRADES.map((id) => M.Progression.nextCost({}, id)));
  // MY-79: the first-visit card.
  const CARD = { x: 32, y: 60, w: 216, h: 48, fill: INK, border: GOLD, inner: '#6a5a2a', shadow: '#0a080e', arrow: { x: 209, y: 113, h: 136 } };
  function welcomeCard(app) {
    if (!app.welcome || !app.save) return null;
    const s = app.save, PR = M.Progression, n = s.emeralds;
    const can = PR.UPGRADES.some((id) => { const c = PR.nextCost(s.beacon, id); return c !== null && n >= c; });
    const gems = n + (n === 1 ? ' EMERALD.' : ' EMERALDS.');
    const lines = can ? [(app.welcome.from === 'title' ? 'YOU HAVE ' : 'YOU BROUGHT BACK ') + gems, 'SPEND THEM AT THE BEACON.']
      : ['CLEAR WAVES AND BEAT BOSSES', 'FOR EMERALDS. POWERS FROM ' + cheapest() + '.'];
    return Object.assign({}, CARD, { kind: can ? 'spend' : 'earn', arrow: can ? CARD.arrow : null,
      lines: [{ text: 'WELCOME HOME!', dy: 7, font: 'ps', color: GOLD }, { text: lines[0], dy: 21, font: 'skb', color: CREAM }, { text: lines[1], dy: 33, font: 'skb', color: GREEN }] });
  }
  // MobyardSilk 8 advances, so chip labels fit the same way everywhere.
  const ADV = {};
  for (const [w, cs] of Object.entries({ 7: 'ABCDGHJKOPQRSU023456789?&', 6: 'EFLTZ1/-=', 4: "I .:!'", 8: 'MNVWXY+%', 5: ',()' })) for (const c of cs) ADV[c] = +w;
  const silkWidth = (t) => [...String(t)].reduce((n, c) => n + (ADV[c] || 7), 0);
  // MY-77: shared chips and scrolling list layout.
  function chipGrid(groups, { x = 274, y = 110, w = 80, cols = 4, label = (g) => g.label, count = () => null, badge = () => false, chip } = {}) {
    const C = M.ART.home_a39.chip;
    return groups.map((g, i) => {
      const name = label(g), n = count(g), full = n ? name + ' ' + n : name;
      return { type: 'chip', id: 'chip_' + g.id, chip: g.id, x: x + (i % cols) * (w + C.gap), y: y + Math.floor(i / cols) * (C.h + C.gap), w, h: C.h,
        text: silkWidth(full) > w - 8 ? name : full, on: g.id === chip, badge: !!badge(g) };
    });
  }
  function chipLook(e, focus, hover) {
    const st = e.on ? (focus ? 'selected_focused' : 'selected') : focus ? 'focused' : hover ? 'hover' : 'normal';
    const P = M.ART.home_a39.pieces[M.ART.home_a39.chip.states[st]];
    return { state: st, file: P.file, slice: P.slice, color: P.text_color, background: P.background };
  }
  function listRows(f, { x = 274, y = 152, w = 332, h = 26, step = 29, type = 'list_row', prefix = 'row_' } = {}) {
    return f.shown().map((item, i) => ({ type, id: prefix + (f.top + i + 1), item, x, y: y + i * step, w, h }));
  }
  function listBar(f, { x = 274, y = 312, w = 332 } = {}) {
    if (!f.scrolls()) return [];
    const text = f.label(), bx = x + Math.max(126, silkWidth(text) + 12), bw = x + w - bx, n = f.ids().length;
    const tw = Math.round((bw - 2) * f.visible / n);
    return [{ type: 'text', id: 'list_showing', x, y, align: 'left', font: SILK, size: 8, color: BODY, background: INK, text },
      { type: 'scrollbar', id: 'list_bar', x: bx, y: y + 1, w: bw, h: 5, thumb: { x: bx + 1 + Math.round((bw - 2 - tw) * f.top / f.max()), w: tw }, track: '#0e0c12', border: '#4a4258', fill: '#bfb4a0' }];
  }
  const TRADE = { icon: { dx: 8, dy: 5 }, name: { dx: 30, dy: 5 }, sub: { dx: 30, dy: 15, max: 190 }, button: { x: 500, dy: 4 } };
  const SHORT = { cape_red: '{goal} MOBS IN ONE TNT BLAST', banner_underwater: 'FINISH UNDERWATER BESTIARY', banner_overworld: 'FINISH OVERWORLD BESTIARY' };
  function tradeView(save, id, focus = false, press = null, rowId = null) {
    const C = M.Cosmetics, R = tradeRow(save, id), D = M.ART.trades_a31.items[id];
    const later = R.base === 'coming_later', locked = later || R.base === 'earned_locked';
    const state = later ? 'locked' : { earned_locked: 'locked', cant_afford: 'too_expensive' }[R.base] || R.base, st = ROW_STATES[state];
    const held = press && rowId && press.id === rowId ? press : null;
    const button = held ? buyButton({ cost: held.cost, pressed: true }) : buyButton({ cost: R.cost || 0, emeralds: save.emeralds, owned: R.owned && !later, locked, focus });
    const sub = later ? M.ART.trades_a31.row_states.coming_later.status : R.owned ? (C.DECOR.includes(id) ? 'YOURS. PLACE IT IN LOADOUT' : 'YOURS. WEAR IT IN LOADOUT')
      : locked ? (SHORT[id] ? fillT({ template: SHORT[id], sources: D.requirement.sources }) : R.detail) : 'COSMETIC ONLY';
    const icon = locked ? M.ART.loadout_a33.pieces[M.ART.loadout_a33.items[id].locked_icon].file : M.ART.trades_a31.pieces[R.icon].file;
    return { id, state, later, name: R.name, icon, sub, subColor: locked ? '#ffc4b0' : BODY, button, fill: focus ? ROW_FOCUS.fill : st.fill, border: focus ? ROW_FOCUS.border : st.border,
      thick: focus ? 2 : 1, stripe: focus ? null : st.stripe || null, nameColor: focus ? ROW_FOCUS.name : CREAM };
  }
  function tradesPanel(app) {
    const C = M.Cosmetics, T = M.ART.trades_a31, s = app.save || { emeralds: 0, cosmetics: [] }, own = s.cosmetics || [];
    const f = app.tradeList || M.FilterList.create(C.KINDS.map((k) => ({ id: k, label: k.toUpperCase(), ids: C.PAGES.flat().filter((id) => C.ITEMS[id].kind === k) })));
    if (!app.tradeList) { if (app.chip) f.select(app.chip); f.scroll(app.scroll || 0); }
    const t = (id, x, y, text, color, more) => Object.assign({ type: 'text', id, x, y, align: 'left', font: SILK, size: 8, color, background: INK, text }, more);
    const first = T.elements.find((e) => e.id === T.reveal.id);
    const owned = (g) => g.ids.filter((id) => own.includes(id)).length + '/' + g.ids.length;
    const can = (g) => g.ids.some((id) => C.cost(id) !== null && !own.includes(id) && s.emeralds >= C.cost(id));
    return [{ type: 'image', piece: 'panel_tab', x: 264, y: 72 }, t('trades_heading', 274, 83, 'TRADES', GOLD, { font: PRESS }),
      t('trades_owned', 606, 84, 'OWNED {owned}/{total}', CREAM, { align: 'right' }),
      t(T.reveal.id, 274, 96, first.text, first.color), t(T.reveal.hint, 274, 96, 'BUY LOOKS WITH EMERALDS. SOME ARE EARNED.', BODY),
      ...chipGrid(f.groups, { chip: f.chip, count: owned, badge: can }), ...listRows(f, { type: 'shop_row', prefix: 'trade_' }),
      { type: 'image', piece: 'divider_tab', x: 274, y: 302 },
      ...(f.scrolls() ? [...listBar(f), t('trades_note', 274, 324, 'LOOKS NEVER CHANGE YOUR STATS.', MUTE)]
        : [t('trades_note', 274, 312, 'LOOKS NEVER CHANGE YOUR STATS.', BODY), t('trades_badge_note', 274, 324, 'RED ! = SOMETHING YOU CAN BUY NOW', MUTE)])];
  }
  const laterOf = (app) => (app.laterTabs ? [].concat(app.laterTabs()) : []);
  const tabsOf = (app) => (app.tabs ? app.tabs() : ['beacon', ...(app.table ? ['enchant'] : []), ...(app.journal ? ['journal'] : [])]);
  // MY-74 / MY-75: yard stations from home_a39.stations. Sign text widths are MobyardSilk 8 advances, fixed so hit and drawn rects match.
  const SIGN_TEXT_W = { beacon: 42, enchant: 49, loadout: 47, trades: 40, journal: 49 };
  let stationCache = null;
  function allStations() {
    if (stationCache) return stationCache;
    const H = M.ART.home_a39, S = H.stations;
    const piece = (k, x, y) => {
      const p = k === 'enchant_table_a21.icon_table' ? M.ART.enchant_table_a21.pieces.icon_table : H.pieces[k], a = H.animations[k];
      return { file: p.file, x, y, w: p.frame_size.w, h: p.frame_size.h, frames: a ? a.frames : 1, ms: a ? a.frame_ms[0] : 0 };
    };
    return (stationCache = Object.keys(S).filter((id) => S[id] && S[id].rect).map((id) => {
      const s = S[id], [x, y, w, h] = s.rect, tw = SIGN_TEXT_W[id], sp = s.sprite, sk = s.sparkles;
      return { id, label: s.sign.text, x, y, w, h,
        sprite: typeof sp === 'object' ? piece(sp.piece, sp.x, sp.y) : null, sparkles: sk ? piece(sk.piece, sk.x, sk.y) : null,
        marker: piece(S.marker.piece, x + (w >> 1) - 4, y - 9), badge: { x: x + w - 6, y: y - 4, w: 9, h: 9 },
        sign: { x: s.sign.cx - ((tw + 8) >> 1), y: s.sign.y, w: tw + 9, h: S.sign.h },
        later: { id, label: S.sign.locked_text, locked: true, x, y, w, h, sprite: typeof sp === 'object' ? piece(sp.piece, sp.x, sp.y) : null, sign: { x: s.sign.cx - 20, y: s.sign.y, w: 41, h: S.sign.h } } };
    }));
  }
  const stations = (app) => { const tabs = tabsOf(app); return allStations().filter((s) => tabs.includes(s.id)); };
  // The station or tab under the mouse lights both.
  const hoverTab = (app) => { const m = /^(?:station|item):(\w+)$/.exec(app.hover || ''); return m && tabsOf(app).includes(m[1]) ? m[1] : null; };
  // Open stations plus LATER ones, in draw order.
  const yardStations = (app) => { const tabs = tabsOf(app), later = laterOf(app); return allStations().filter((s) => tabs.includes(s.id) || later.includes(s.id)).map((s) => (tabs.includes(s.id) ? s : s.later)); };
  const stationFrame = (p, now) => (p.frames > 1 ? Math.floor(now / p.ms) % p.frames : 0);
  // MY-73: shared balance float, rising from just under the balance.
  function balanceFloat(f, bal) {
    if (!f) return null;
    const p = Math.min(1, f.age / f.ticks);
    return { text: (f.amount < 0 ? '-' : '+') + Math.abs(f.amount), color: f.amount < 0 ? '#ffc4b0' : '#aaf0a0',
      right: bal.x + bal.w - 10, y: Math.round(bal.y + bal.h + 3 - 10 * p), alpha: p < 0.7 ? 1 : Math.max(0, (1 - p) / 0.3) };
  }
  const flashAlpha = (f, id) => (f && f.id === id ? 0.4 * (1 - f.age / f.ticks) : 0);
  const sectionKeys = (list) => list.map((e) => (e.text === 'Q / E CHANGES SECTION' ? Object.assign({}, e, { text: 'Z / C CHANGES SECTION' }) : e));
  let frameBase = null, resetEls = null;
  function frameElements() {
    if (frameBase) return frameBase;
    const B = M.ART.home_a39.buttons, rect = (b) => ({ x: b.x, y: b.y, w: b.w, h: b.h });
    frameBase = M.ART.home_base_a16.layouts.phase1.elements.filter((e) => e.type !== 'menu_item').map((e) => {
      if (e.type !== 'balance') return e;
      const dx = 434 - e.x, mv = (o) => Object.assign({}, o, { x: o.x + dx });
      return Object.assign(mv(e), { icon: mv(e.icon), label: mv(e.label), value: mv(e.value) });
    }).concat([HOME.back, Object.assign({ type: 'menu_item', id: 'play', label: 'PLAY', live: true }, rect(B.play)),
      Object.assign({ type: 'menu_item', id: 'settings', label: 'SETTINGS', live: true }, rect(B.gear))]);
    return frameBase;
  }
  const RESET_TEXT = { line_1: 'THIS ERASES ALL YOUR PROGRESS, INCLUDING', line_2: 'EMERALDS, UNLOCKS, LOADOUT AND COSMETICS.', line_3: 'BEST SCORES AND SETTINGS STAY.' };
  function resetDialog() {
    return resetEls || (resetEls = M.ART.home_base_a16.reset_dialog.elements.map((e) => (RESET_TEXT[e.id] ? Object.assign({}, e, { text: RESET_TEXT[e.id] })
      : e.id === 'confirm' ? Object.assign({}, e, { live: true, danger: true }) : e)));
  }
  const settingsOpen = (app) => app.screen === 'home_base' && (app.settings !== undefined ? !!app.settings : app.items().some((i) => i.id === 'reset_progress'));
  function homeLayout(app) {
    if (app.screen === 'reset_confirm') return resetDialog();
    if (settingsOpen(app)) return HOME.items;
    return homeFrame(app).concat(homePanel(app));
  }
  // The Home Base frame with the visible tabs placed left to right on the tab strip.
  function homeFrame(app) {
    const base = frameElements();
    const S = M.ART.home_a39.tab_strip, tabs = tabsOf(app);
    const later = laterOf(app);
    const placed = S.order.filter((t) => tabs.includes(t) || later.includes(t)).map((t, i) => ({ type: tabs.includes(t) ? 'tab' : 'later_tab', id: t, label: tabs.includes(t) ? t.toUpperCase() : 'LATER', x: S.x + i * S.step, y: S.y, w: S.w, h: S.h }));
    const at = base.findIndex((e) => e.type === 'tab');
    return base.slice(0, at).concat(placed, base.slice(at).filter((e) => e.type !== 'tab'));
  }
  const tuned = (src) => src.split('.').reduce((o, k) => o[k], M.TUNING.progression);
  const fillT = (t) => t.template.replace(/\{(\w+)\}/g, (_, k) => { const v = tuned(t.sources[k]); return (t.signed && t.signed.includes(k) && v > 0 ? '+' : '') + v; });
  // What one Loadout item shows.
  function loadoutItem(save, e, focus) {
    const L = M.ART.loadout_a27, PR = M.Progression, cur = PR.loadoutOf(save);
    const S = e.slot ? L.slots.find((s) => s.slot === e.slot) : null, D = S ? S.options[e.item] : L.heroes[e.item];
    const R = D.requirement, locked = !!R && !save.advancements.includes(R.advancement);
    const v = e.slot ? PR.variantIn(e.slot) : null;
    const equipped = !locked && (e.slot ? (cur.variants.includes(v) ? e.item === v : e.item === S.default) : cur.hero === e.item);
    const state = locked ? (focus ? 'focused_locked' : 'locked') : equipped ? (focus ? 'focused_equipped' : 'equipped') : (focus ? 'focused' : 'normal');
    let requirement = [];
    if (R) {
      const goal = tuned(R.source), one = goal === 1;
      const lines = Array.isArray(e.requirement) ? (one && R.lines_one ? R.lines_one : R.lines) : [one && R.template_one ? R.template_one : R.template];
      requirement = lines.map((l) => l.replace('{goal}', String(goal)));
    }
    return { id: e.id, state, locked, equipped, name: D.name, icon: locked ? D.locked_icon : D.icon,
      traits: D.traits ? D.traits.map(fillT) : [], detail: D.detail ? (D.kind === 'base' ? fillT(D.detail).replace(/SLOT \d+/, 'SLOT ' + M.Weapons.hotbarPos(e.item)) : fillT(D.detail)) : '', requirement };
  }
  // What one Journal row shows.
  function journalRow(save, id) {
    const J = M.ART.journal_a24, A = J.advancements[id], goal = tuned(A.requirement.source);
    const earned = save.advancements.includes(id);
    const progress = earned ? goal : Math.max(0, Math.min(goal, M.Progression.progressOf(save, id)));
    const R = A.requirement, W = A.reward;
    const requirement = (goal === 1 && R.template_one ? R.template_one : R.template).replace('{goal}', String(goal));
    const reward = W.source ? W.label.replace('{reward}', String(tuned(W.source))) : W.label;
    return { id, icon: A.icon, goal, progress, earned, requirement, reward, emeralds: W.kind === 'emeralds', later: !!W.coming_later_until && !M.FEATURES[W.coming_later_until] };
  }
  const focusKey = (base, focus, normal, plain) => (focus ? (base === plain ? normal : normal + '_' + base) : base);
  // Journal mastery pages list weapons in hotbar order, keeping the art's page sizes (MY-64).
  function masteryPages() { const P = M.ART.journal_a30.mastery.pages, H = M.Weapons.HOTBAR; let i = 0; return P.map((p) => H.slice(i, (i += p.length))); }
  function masteryRow(save, w, focus) {
    const S = M.ART.journal_a30.mastery, D = S.slots[w], C = M.Cosmetics, K = M.TUNING.progression.mastery.kills;
    const kills = C.kills(save.stats, w), level = C.level(kills), levels = K.length, all = level >= levels;
    const goal = K[Math.min(level, levels - 1)], progress = Math.min(kills, goal);
    const variant = !!D.variant && M.Progression.loadoutOf(save).variants.includes(D.variant);
    const state = focusKey(all ? 'earned' : 'in_progress', focus, 'selected', 'in_progress');
    const st = S.row_states[state];
    const marks = S.levels.map((L, i) => ({ kills: fillT(L.kills), reached: i < level, emeralds: L.reward.kind === 'emeralds',
      reward: L.reward.sources ? fillT({ template: L.reward.label, sources: L.reward.sources }) : L.reward.label }));
    return { id: w, state, kills, level, levels, goal, progress, name: variant ? D.name_with_variant : D.name, icon: variant ? D.variant_icon : D.icon,
      status: st.status.replace('{level}', String(level)).replace('{levels}', String(levels)), marks };
  }
  function mobRow(save, m, focus) {
    const B = M.ART.journal_a30.bestiary, D = B.mobs[m], n = M.Cosmetics.defeats(save.stats, m), goal = tuned(D.goal.sources.goal);
    const base = n <= 0 ? 'unknown' : n >= goal ? 'earned' : 'in_progress';
    return { id: m, state: focusKey(base, focus, 'selected', 'in_progress'), seen: n > 0, goal, progress: Math.min(n, goal), kind: D.kind,
      name: n > 0 ? D.name : B.unknown_name, icon: n > 0 ? D.icon : 'mob_unknown' };
  }
  function biomeHeader(save, b) {
    const D = M.ART.journal_a30.bestiary.biomes[b], C = M.Cosmetics, done = C.done(save.stats, b), total = C.ROSTER[b].length;
    return { id: b, state: done === total ? 'earned' : 'in_progress', name: D.name, done, total, banner: D.banner.label, icon: D.banner.icon };
  }
  function tradeRow(save, id, focus) {
    const D = M.ART.trades_a31.items[id], C = M.Cosmetics, cost = C.cost(id), R = D.requirement;
    const owned = (save.cosmetics || []).includes(id);
    const base = D.coming_later_until && !M.FEATURES[D.coming_later_until] ? 'coming_later' : owned ? 'owned' : R ? 'earned_locked' : save.emeralds >= cost ? 'affordable' : 'cant_afford';
    let detail = D.detail || '';
    if (R) detail = fillT({ template: R.template_one && tuned(R.sources.goal) === 1 ? R.template_one : R.template, sources: R.sources });
    return { id, base, state: focusKey(base, focus, 'focused', 'affordable'), name: D.name, icon: D.icon, detail, cost, owned };
  }
  function cosmeticItem(save, id, focus) {
    const L = M.ART.loadout_a33, D = L.items[id], C = M.Cosmetics, R = D.requirement;
    const locked = !(save.cosmetics || []).includes(id), on = !locked && C.isOn(save, id);
    const later = locked && !!D.coming_later_until && !M.FEATURES[D.coming_later_until];
    const state = focusKey(locked ? 'locked' : on ? 'equipped' : 'normal', focus, 'focused', 'normal');
    const st = L[D.equip.mode === 'toggle' ? 'decor_states' : 'equip_states'][state];
    const requirement = fillT({ template: R.template_one && R.sources.goal && tuned(R.sources.goal) === 1 ? R.template_one : R.template, sources: R.sources });
    return { id, state, locked, equipped: on, name: D.name, icon: locked ? D.locked_icon : D.icon, detail: D.detail, requirement, status: later ? D.coming_later_status : st.status };
  }
  function homeCounts(save) {
    const C = M.Cosmetics, P = M.TUNING.progression, S = M.Progression.SLOTS;
    return { levels_done: S.reduce((n, w) => n + C.level(C.kills(save.stats, w)), 0), levels_total: S.length * P.mastery.kills.length,
      seen: C.seen(save.stats), mobs: P.bestiary.mobs, owned: (save.cosmetics || []).length, total: C.IDS.length };
  }
  const titleTop = (L, app) => Math.floor(L.viewH / 2) - (app && app.items && app.items().length > 4 ? 135 : 120);
  function menuTop(screen, L, app) {
    const cy = Math.floor(L.viewH / 2);
    if (screen === 'gameover' && app && app.runEnd) { const o = gameOverLayout(app, L); return o.y + o.buttons; }
    switch (screen) {
      case 'title': return titleTop(L, app) + 82;
      case 'controls': return cy - 135 + 226;
      case 'pause': return cy - 130 + 56;
      case 'gameover': return cy - 130 + 146;
      default: return null;
    }
  }
  function menuRect(L, i, top) {
    return { x: Math.floor(L.viewW / 2) - MENU_W / 2, y: top + i * MENU_STEP, w: MENU_W, h: MENU_H };
  }

  // Clickable areas for the current screen, matching what render.js draws.
  // Where the Upgrades enchantment strip goes. On short views the authored spot would cover the
  // bottom HUD, so the panel's footer is tightened and the strip sits just above that HUD.
  function stripLayout(app, L) {
    const g = app.game && app.game();
    if (!g || !g.variety) return null;
    const A = M.ART, S = A.enchants_a19.upgrades_strip, U = A.upgrades_screen;
    const ox = Math.floor((L.viewW - U.canvas.w) / 2), oy = Math.floor((L.viewH - U.canvas.h) / 2);
    const hud = [A.hud_edge.pieces.weapon, A.hud_a9.pieces.hotbar, A.hud_a9.pieces.boss_bar, A.pearl_a23.hud].map((p) => {
      const q = M.Surround.place(p, L.viewW, L.viewH);
      return { x: q.x, y: q.y, w: p.frame_size.w, h: p.frame_size.h };
    });
    const x = ox + S.x, y = oy + S.y;
    const hit = hud.filter((r) => x < r.x + r.w && r.x < x + S.w && y < r.y + r.h && r.y < y + S.h);
    if (!hit.length) return { ox, oy, x, y, w: S.w, h: S.h, compact: false, back: 0, divider: 0, panelH: U.pieces.panel_upgrades.frame_size.h };
    const top = Math.min(...hit.map((r) => r.y)) - 3 - S.h - oy;
    const els = U.layout.elements;
    const panel = els.find((e) => e.piece === 'panel_upgrades'), back = els.find((e) => e.type === 'menu_item');
    const div = els.find((e) => e.piece === 'divider_upgrades');
    const rows = Math.max(...els.filter((e) => e.type === 'upgrade_row').map((e) => e.y + e.h));
    const end = top - 3, by = end - 5 - back.h, dy = Math.floor((rows + by) / 2);
    return { ox, oy, x, y: oy + top, w: S.w, h: S.h, compact: true, back: by - back.y, divider: dy - div.y, panelH: end - panel.y };
  }
  const HOME_TYPES = ['menu_item', 'tab', 'upgrade_row', 'chip', 'shop_row', 'beacon_row', 'view_switch', 'enchant_row', 'adv_row', 'page_button', 'loadout_item', 'section_switch', 'mastery_row', 'mob_row', 'trade_row', 'cosmetic_item'];
  function areas(app, L) {
    const art = M.ART, out = [];
    const items = app.items();
    const top = menuTop(app.screen, L, app);
    if (app.screen === 'gameover' && app.runEnd) {
      const o = gameOverLayout(app, L);
      items.forEach((it, i) => out.push(Object.assign({ kind: 'item', index: i, id: it.id }, o.rects[i])));
    } else if (top !== null) {
      items.forEach((it, i) => out.push(Object.assign({ kind: 'item', index: i, id: it.id }, menuRect(L, i, top))));
    } else if (app.screen === 'enchant') {
      for (const e of art.enchants_a19.pick.layout.elements) {
        if (e.type !== 'enchant_card' || !items[e.index]) continue;
        out.push({ kind: 'item', index: e.index, id: items[e.index].id, x: L.arenaX + e.x, y: L.arenaY + e.y, w: e.w, h: e.h });
      }
    } else if (app.screen === 'victory' || app.screen === 'home_base' || app.screen === 'reset_confirm') {
      const list = app.screen === 'victory' ? victoryLayout(app).elements : homeLayout(app);
      for (const e of list) {
        if ((e.type === 'section_switch' && e.id !== 'section_label') || e.type === 'section_pip') {
          out.push({ kind: 'section', index: items.findIndex((it) => it.id === 'section_label'), id: e.id, x: L.arenaX + e.x, y: L.arenaY + e.y, w: e.w, h: e.h });
          continue;
        }
        if (e.type === 'later_tab') { out.push({ kind: 'later', part: 'tab', index: Math.max(0, app.sel || 0), id: e.id, x: L.arenaX + e.x, y: L.arenaY + e.y, w: e.w, h: e.h }); continue; }
        if (!HOME_TYPES.includes(e.type)) continue;
        out.push({ kind: 'item', index: items.findIndex((it) => it.id === e.id), id: e.id, x: L.arenaX + e.x, y: L.arenaY + e.y, w: e.w, h: e.h });
      }
      if (app.screen === 'home_base' && !settingsOpen(app)) {
        if (app.welcome) out.push({ kind: 'welcome', index: Math.max(0, app.sel || 0), id: 'welcome', x: L.arenaX + CARD.x, y: L.arenaY + CARD.y, w: CARD.w, h: CARD.h });
        for (const s of yardStations(app)) for (const [part, r] of [['station', s], ['sign', s.sign]])
          out.push({ kind: s.locked ? 'later' : 'station', part, index: s.locked ? Math.max(0, app.sel || 0) : items.findIndex((it) => it.id === s.id), id: s.id, x: L.arenaX + r.x, y: L.arenaY + r.y, w: r.w, h: r.h });
      }
    } else if (app.screen === 'arenas' || app.screen === 'upgrades') {
      const S = app.screen === 'arenas' ? M.UI.arenaSelect(art, app) : art.upgrades_screen;
      for (const e of S.layout.elements) {
        const st = app.screen === 'upgrades' && e.type === 'menu_item' ? stripLayout(app, L) : null;
        const r = { x: L.arenaX + e.x, y: L.arenaY + e.y + (st ? st.back : 0), w: e.w, h: e.h };
        if (e.type === 'arena_card') out.push(Object.assign({ kind: 'arena', index: 0, id: e.arena }, r));
        else if (e.type === 'difficulty_option') out.push(Object.assign({ kind: 'difficulty', index: 1, id: e.id }, r));
        else if (e.type === 'curse_toggle') out.push(Object.assign({ kind: 'curse', index: items.findIndex((it) => it.id === 'curses'), id: e.curse }, r));
        else if (e.type === 'menu_item') out.push(Object.assign({ kind: 'item', index: items.findIndex((it) => it.id === e.id), id: e.id }, r));
      }
    } else if (app.screen === 'playing') {
      const g = app.game();
      if (g && g.features.hudFeedback) {
        const p = art.hud_a9.pieces.hotbar, q = M.Surround.place(p, L.viewW, L.viewH), fs = p.slot_states.normal.frame_size;
        for (const s of M.Hud.hotbarSlots(p)) out.push({ kind: 'slot', id: s.weapon, x: q.x + s.x, y: q.y + s.y, w: fs.w, h: fs.h });
      }
    }
    return out;
  }
  function hit(app, L, x, y) {
    const inside = (a) => x >= a.x && x < a.x + a.w && y >= a.y && y < a.y + a.h;
    const a = areas(app, L).find(inside);
    if (a) return a;
    // A click outside the open gear menu, or on the gear, closes it.
    if (settingsOpen(app) && !inside(Object.assign({}, HOME.menu, { x: L.arenaX + HOME.menu.x, y: L.arenaY + HOME.menu.y }))) {
      const g = M.ART.home_a39.buttons.gear, onGear = inside({ x: L.arenaX + g.x, y: L.arenaY + g.y, w: g.w, h: g.h });
      return { kind: 'close', id: onGear ? 'settings' : 'outside', index: -1 };
    }
    return null;
  }
  // CSS pixels to native viewport pixels.
  const toView = (L, cx, cy) => ({ x: cx / L.scale, y: cy / L.scale });

  const CONTROLS = [
    ['MOVE', 'ARROWS / WASD'], ['ATTACK', 'SPACE / J'], ['STRAFE', 'SHIFT'], ['SELECT WEAPON', '1-6'],
    ['CYCLE WEAPON', 'Q / E'], ['PAUSE', 'ESC / P'], ['MUTE', 'M'], ['FULLSCREEN', 'F'],
    ['MENUS', 'ARROWS / WASD, ENTER / SPACE, ESC'], ['MOUSE', 'HOVER / LEFT CLICK'],
  ];

  const controls = (app) => (app && app.hasPearl && app.hasPearl() ? CONTROLS.slice(0, 5).concat([['ENDER PEARL', 'K / C']], CONTROLS.slice(5)) : CONTROLS);

  const challengeViews = {};
  function arenaSelect(art, app) {
    const base = (M.FEATURES.biomes && ((M.FEATURES.progression1 && art.arena_select_a18) || art.arena_select_a12)) || art.arena_select;
    const C = art.challenge_a36, name = app && app.arenaLayout;
    if (!C || base !== art.arena_select_a18 || !name || name === 'locked' || !C.layouts[name]) return base;
    return challengeViews[name] || (challengeViews[name] = Object.assign({}, C, { layout: C.layouts[name] }));
  }
  const FORMATS = { raw: (v) => v, increase: (v) => Math.round((v - 1) * 100), decrease: (v) => Math.round((1 - v) * 100), share: (v) => Math.round(v * 100) };
  const fillF = (t, live = {}) => t.template.replace(/\{(\w+)\}/g, (_, k) => String(k in live ? live[k] : FORMATS[(t.formats && t.formats[k]) || 'raw'](tuned(t.sources[k]))));
  // What the curse row on Arena select shows.
  function curseRow(app) {
    const C = M.ART.challenge_a36.curses, P = M.TUNING.progression.curses;
    const on = app.curses(), active = on.length, max = tuned(C.max_source), full = active >= max;
    const items = app.items(), focused = items[app.sel] && items[app.sel].id === 'curses' ? app.curse : null;
    const toggles = {};
    for (const id of C.order) {
      const base = on.includes(id) ? 'on' : full ? 'disabled' : 'off', f = focused === id;
      toggles[id] = { base, state: f ? (base === 'off' ? 'focused' : 'focused_' + base) : base, name: C.items[id].name };
    }
    const F = focused && toggles[focused];
    return { active, max, toggles, focused,
      count: fillF(C.count, { active }), countColor: full ? C.count.at_max_color : C.count.color,
      bonus: fillF(C.bonus, { bonus: Math.round(P.emeraldBonus * active * 100) }), bonusColor: active ? C.bonus.color : C.bonus.zero_color,
      effect: F ? fillF(C.items[focused].effect) : fillF(C.effect.idle),
      effectColor: !F ? C.effect.idle_color : F.base === 'disabled' ? C.effect.disabled_color : C.effect.color };
  }
  const PEARL_REVEAL = { iconX: 32, iconY: 24, x: 46, y: 26 };
  M.UI = { HOME, resetDialog, ROW, ROW_STATES, ROW_FOCUS, SMALL_BUTTON, buyButton, beaconEffect, enchantEffect, upgradeRow, activeTab, allStations, stations, yardStations, welcomeCard, silkWidth, chipGrid, chipLook, listRows, listBar, TRADE, tradeView, hoverTab, stationFrame, balanceFloat, flashAlpha, curseRow, dressed, inWear, cosmeticItem, inTrades, sectioned, masteryRow, mobRow, biomeHeader, tradeRow, homeCounts, inLoadout, loadoutItem, loadoutRows, masteryPages, PEARL_REVEAL, homeFrame, journalRow, inJournal, homePanel, controls, stripLayout, arenaSelect, gameOverLayout, victoryLayout, homeLayout, titleTop, CONTROLS, menuTop, menuRect, areas, hit, toView, MENU_W, MENU_H, MENU_STEP };
  if (isNode) module.exports = M;
})();
