(function () {
  'use strict';
  const isNode = typeof module === 'object' && module.exports && typeof require === 'function';
  if (isNode) { require('./scaling.js'); require('./art-manifest.js'); require('./surround.js'); require('./hud.js'); }
  const M = globalThis.Mobyard || (globalThis.Mobyard = {});

  const MENU_W = 160, MENU_H = 24, MENU_STEP = 30;
  // Top of each screen's button list, in native viewport pixels.
  // MY-95: one two-column frame for Game Over and Victory, in 640x400 coordinates.
  const END = { x: 40, w: 560, h: 272, top: 62, left: 88, right: 332, col: 220, pitch: 14, cause: 42, over: 134, emeralds: 148, source: 180, rows: 20, divider: 208, buttons: 220, help: 253, more: 64 };
  const LIST = { w: 280, rows: 8, step: 30, top: 44 };
  const HELP = { keep_going: 'KEEP PLAYING ENDLESS WAVES', finish: 'END THE RUN AND BANK YOUR REWARDS', home_base: 'END THE RUN, THEN GO TO HOME BASE' };
  const endButtons = {};
  function endLayout(app) {
    const open = app.screen === 'victory' && !app.finished, key = open ? 'victory' : 'finished', h = open ? END.h : END.buttons + 40, endY = Math.floor((400 - h) / 2);
    const buttons = endButtons[key] || (endButtons[key] = M.ART.progression_a15.victory.layouts[key].elements.filter((e) => e.type === 'menu_item')
      .map((e) => Object.assign({}, e, { y: endY + END.buttons, text_y: endY + END.buttons + 8 })));
    return { x: END.x, y: endY, w: END.w, h, buttons, more: { x: END.right + END.col - END.more, y: endY + END.top - 4, w: END.more, h: 16 } };
  }
  function listLayout(app) {
    const n = Math.min(LIST.rows, app.runEnd.unlocks.length), h = LIST.top + n * LIST.step + 44, x = 320 - LIST.w / 2, y = Math.floor((400 - h) / 2);
    return { x, y, w: LIST.w, h, n, back: { x: 320 - 64, y: y + h - 38, w: 128, h: MENU_H } };
  }
  function gameOverLayout(app, L) {
    const end = app && app.runEnd;
    if (!end) return { x: Math.floor(L.viewW / 2) - 130, y: Math.floor(L.viewH / 2) - 130, w: 260, h: 260, buttons: 146, n: 0, rects: null, inset: 20 };
    const E = endLayout({ screen: 'gameover' }), at = (r) => ({ x: L.arenaX + r.x, y: L.arenaY + r.y, w: r.w, h: r.h });
    return Object.assign(at(E), { stats: END.top, emeralds: END.emeralds, source: END.source, unlocks: END.top, buttons: END.buttons,
      n: Math.min(end.unlocks.length, M.TUNING.progression.shared.unlocksShown), rects: E.buttons.map(at), inset: END.left - END.x });
  }
  function victoryLayout(app) {
    const V = M.ART.progression_a15.victory;
    return V.layouts[app.finished ? 'finished' : 'victory'];
  }
  function endStats(app) {
    const g = app.game(), f = M.Hud.scoreText, pts = g.score.points, was = app.bestBefore || 0, beat = was > 0 && pts > was;
    return { rows: [[app.screen === 'victory' && !app.finished ? 'SCORE SO FAR' : 'SCORE', f(pts)], ['WAVE', f(g.wave.number || g.wave.start)], ['KILLS', f(g.kills)],
      ['BEST COMBO', 'x' + f(g.score.best)], [beat ? 'NEW BEST' : 'BEST SCORE', f(Math.max(app.best(), pts))]],
    over: beat ? '+' + f(pts - was) + ' OVER OLD BEST' : null };
  }
  function victoryHelp(app) {
    const it = app.screen === 'victory' && !app.finished ? app.items()[app.sel] : null;
    return (it && HELP[it.id]) || null;
  }
  // MY-97: what dealt the last hit.
  const SLOTS = ['zombie', 'spider', 'skeleton', 'creeper', 'ravager'];
  function causeText(game, src) {
    if (!src) return null;
    if (src === 'tnt') return 'CAUGHT IN A TNT BLAST';
    if (src === 'fire') return 'DEFEATED BY FIRE';
    const all = M.TUNING.biomes.roster, here = game.features.biomes && all[game.arenaId];
    if (SLOTS.includes(src)) return 'DEFEATED BY ' + (here && here[src] ? here[src].name : src).toUpperCase();
    for (const r of Object.values(all)) for (const s of SLOTS) if (r[s] && r[s].id === src) return 'DEFEATED BY ' + r[s].name.toUpperCase();
    return null;
  }
  function nextGoal(app) {
    const g = app.game && app.game(), PR = M.Progression;
    if (!g || !g.goals || !app.runEnd || app.runEnd.unlocks.length || !M.ART.journal_a24) return null;
    const s = app.screen === 'victory' && !app.finished ? PR.previewState(app.save, g) : app.save;
    const nether = PR.isOpen(s, 'nether'), six = M.Arena.IDS.every((a) => PR.isOpen(s, a));
    let best = null;
    for (const id of PR.ADV) {
      if (s.advancements.includes(id) || (!nether && (id === 'underwater' || id === 'end')) || (!six && (id === 'bronzeAll' || id === 'bossAll'))) continue;
      const r = journalRow(s, id);
      if (!best || r.progress / r.goal > best.progress / best.goal) best = r;
    }
    return best && goalView(s, best.id, false);
  }
  // Breaks a Silk line at the space nearest its middle when it is too wide.
  function wrap2(t, max) {
    if (silkWidth(t) <= max) return [t];
    let cut = -1, gap = Infinity;
    for (let i = t.indexOf(' '); i > 0; i = t.indexOf(' ', i + 1)) {
      const d = Math.max(silkWidth(t.slice(0, i)), silkWidth(t.slice(i + 1)));
      if (d < gap) { gap = d; cut = i; }
    }
    return cut < 0 ? [t] : [t.slice(0, cut), t.slice(cut + 1)];
  }
  const inJournal = (app) => !!(app.journal && app.tab === 'journal' && M.ART.journal_a24);
  const inLoadout = (app) => !!(app.journal && app.tab === 'loadout' && M.ART.loadout_a27);
  const inTrades = (app) => !!(app.trades && app.tab === 'trades' && M.ART.trades_a31);
  const sectioned = (app) => inJournal(app) && !!app.trades && !!M.ART.journal_a30;
  const dressed = (app) => inLoadout(app) && !!app.trades && !!M.ART.loadout_a33;
  const inWear = (app) => dressed(app) && app.lsection === 'cosmetics';
  const shift = (o, dy) => { if (Array.isArray(o)) return o.map((x) => shift(x, dy)); if (!o || typeof o !== 'object') return o;
    const c = {}; for (const k of Object.keys(o)) c[k] = k === 'y' && typeof o[k] === 'number' ? o[k] + dy : shift(o[k], dy); return c; };
  function homePanel(app) {
    if (inLoadout(app)) return loadoutPanel(app);
    if (inTrades(app)) return tradesPanel(app);
    if (inJournal(app)) return journalPanel(app);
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
    menu: { x: 396, y: 50, w: 220, h: 194 },
    divider: 192,
    // MY-128: on the visible edges of the panel (x 265-614) and the balance card (y 21-44). cut: the plain columns or rows dropped from the art.
    tabs: { x: 265, w: 66, step: 71, badge: 60, cut: [3, 64] },
    gear: { x: 592, y: 21, w: 24, h: 24, cut: [4, 21] },
    items: [['sound', 78], ['music_vol', 100], ['sfx_vol', 122], ['fullscreen', 144], ['controls', 166], ['reset_progress', 214]].map(([id, y]) => ({ type: 'menu_item', id, x: 406, y, w: 200, h: 18 })),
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
    reach: (T, v) => ['PICKUP RANGE ', '+' + pct(v / T.pickups.radius) + '%', ''],
    focus: (T, v) => ['COMBO LASTS ', '+' + pct(v) + '%', ''],
  };
  const effectBase = (id) => ({ vitality: 0, recovery: M.TUNING.hero.regenDelay, reach: M.TUNING.pickups.radius, focus: 1 })[id];
  const effectValue = (id, rank) => (rank ? M.TUNING.progression.beacon[id][M.Progression.BEACON[id]][rank - 1] : effectBase(id));
  // { now, next, text }: next is null on a maxed row.
  function beaconEffect(id, rank) {
    const T = M.TUNING, f = (v) => EFFECTS[id](T, v), none = (v) => (id === 'vitality' && !v) || ((id === 'focus' || id === 'reach') && v === effectBase(id));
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
    const S = app.welcome.summary;
    if (S) {
      // MY-112: the return summary reuses the card without its arrow.
      const gems = '+' + S.n + (S.n === 1 ? ' EMERALD' : ' EMERALDS'), when = S.runs > 1 ? 'FROM YOUR LAST RUNS' : 'LAST RUN';
      const next = { text: S.cost === null ? "SPEND THEM WHILE YOU'RE HERE" : 'NEXT UPGRADE COSTS ' + S.cost, font: 'skb', color: GREEN };
      const one = gems + ' ' + when;
      const lines = silkWidth(one) <= CARD.w - 16 ? [{ text: one, dy: 14, font: 'skb', color: GOLD }, Object.assign(next, { dy: 28 })]
        : [{ text: gems, dy: 8, font: 'skb', color: GOLD }, { text: when, dy: 20, font: 'skb', color: CREAM }, Object.assign(next, { dy: 33 })];
      return Object.assign({}, CARD, { kind: 'summary', arrow: null, lines });
    }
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
  if (M.ART && M.ART.pct_a52) ADV['%'] = M.ART.pct_a52.skb8.advance; // MY-138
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
  const TRADE_USE = { armor: 'WORN BY YOUR HERO', cape: 'WORN BY YOUR HERO', pet: 'FOLLOWS YOU BUT NEVER FIGHTS', poof: 'COLORS PUFFS WHEN MOBS DIE', decor: 'GOES IN YOUR YARD' };
  // MY-121: btn_locked's box, edge and padlock, with progress in place of its word.
  const LOCK_BOX = { edge: '#3a3444', lock: { x: 24, y: 5, w: 7, h: 8 }, gap: 4 };
  function tradeView(save, id, focus = false, press = null, rowId = null) {
    const C = M.Cosmetics, R = tradeRow(save, id), D = M.ART.trades_a31.items[id];
    const later = R.base === 'coming_later', locked = later || R.base === 'earned_locked';
    const state = later ? 'locked' : { earned_locked: 'locked', cant_afford: 'too_expensive' }[R.base] || R.base, st = ROW_STATES[state];
    const held = press && rowId && press.id === rowId ? press : null;
    const button = held ? buyButton({ cost: held.cost, pressed: true }) : buyButton({ cost: R.cost || 0, emeralds: save.emeralds, owned: R.owned && !later, locked, focus });
    const G = !held && R.base === 'earned_locked' ? lookGoal(save, id) : null;
    if (G) Object.assign(button, { text: (G.best ? 'BEST ' : '') + G.p + '/' + G.n, live: true, progress: LOCK_BOX });
    const sub = later ? M.ART.trades_a31.row_states.coming_later.status : R.owned ? (C.DECOR.includes(id) ? (C.isOn(save, id) ? 'SHOWN IN YOUR YARD' : 'HIDDEN FROM YOUR YARD') : C.isOn(save, id) ? 'EQUIPPED' : 'EQUIP IT IN LOADOUT')
      : locked ? (SHORT[id] ? fillT({ template: SHORT[id], sources: D.requirement.sources }) : R.detail) : TRADE_USE[C.ITEMS[id].kind] || 'COSMETIC ONLY';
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
        : [t('trades_note', 274, 312, 'LOOKS NEVER CHANGE YOUR STATS.', BODY), ...(f.groups.some(can) ? [t('trades_badge_note', 274, 324, 'RED ! = SOMETHING YOU CAN BUY NOW', MUTE)] : [])])];
  }
  // MY-78, MY-80, MY-82: Journal and Loadout panels.
  const SALMON = '#ffc4b0', LINE = '#5a5068', ROWFILL = '#1e1a28';
  const say = (id, x, y, text, color, more) => Object.assign({ type: 'text', id, x, y, align: 'left', font: SILK, size: 8, color, background: INK, text }, more);
  const PANEL_BG = { type: 'image', piece: 'panel_tab', x: 264, y: 72 };
  const lift = (o) => { if (Array.isArray(o)) return o.map(lift); if (typeof o === 'string') return o.toLowerCase() === MUTE ? BODY : o; if (!o || typeof o !== 'object') return o;
    const c = {}; for (const k of Object.keys(o)) c[k] = lift(o[k]); return c; };
  let lifted = null;
  const journalStates = () => lifted || (lifted = { mastery: lift(M.ART.journal_a30.mastery.row_states), mob: lift(M.ART.journal_a30.bestiary.row_states), biome: lift(M.ART.journal_a30.bestiary.biome_states) });
  const moved = new Map();
  const place = (key, src, y, more) => { const k = key + ':' + y; if (!moved.has(k)) moved.set(k, Object.assign(lift(shift(src, y - src.y)), more)); return moved.get(k); };
  function listOf(app, list, groups, chip) {
    if (list) return list;
    const f = M.FilterList.create(groups, 4); f.select(chip || groups[0].id); f.scroll(app.scroll || 0); return f;
  }
  const GOAL = { icon: { dx: 10, dy: 15 }, title: { dx: 34, dy: 7 }, bar: { dx: 34, dy: 19, w: 104, h: 7 }, count: { dx: 146, dy: 19 }, reward: { dx: 34, dy: 32 }, status: { right: 324, dy: 19 } };
  // MY-112: a full goal that is not awarded yet.
  const goalReady = (count) => (silkWidth('AWARDED AFTER NEXT RUN') + silkWidth(count) + 16 < GOAL.status.right - GOAL.count.dx ? 'AWARDED AFTER NEXT RUN' : 'READY');
  // MY-119, MY-120: plainer goal wording and reward kinds.
  const commas = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const COMBO_GOALS = ['alex', 'chain'], WAVE_GOALS = ['nether', 'end', 'hardcore'];
  function goalStatus(save, R, count) {
    const id = R.id, p = R.progress, left = R.goal - p, PR = M.Progression;
    if (R.earned) return 'EARNED';
    if (left <= 0) return goalReady(count);
    if ((id === 'underwater' || id === 'end') && !PR.isOpen(save, 'nether')) return 'OPEN NETHER FIRST';
    if ((id === 'bronzeAll' || id === 'bossAll') && !M.Arena.IDS.every((a) => PR.isOpen(save, a))) return 'OPEN ALL ' + M.Arena.IDS.length + ' ARENAS';
    if (WAVE_GOALS.includes(id)) return commas(left) + (left === 1 ? ' WAVE TO GO' : ' WAVES TO GO');
    if (p > 0 && COMBO_GOALS.includes(id)) return 'BEST x' + commas(p);
    if (p > 0 && id === 'tntBlast') return 'BEST ' + commas(p);
    return commas(left) + ' TO GO';
  }
  const REWARD_KIND = { arena: 'ARENA', hero: 'HERO', variant: 'WEAPON' };
  function rewardText(R) {
    if (R.later) return R.reward;
    if (R.id === 'hardcore') return R.reward + ' DIFFICULTY';
    if (R.id === 'curses') return R.reward + ' (+' + Math.round(M.TUNING.progression.curses.emeraldBonus * 100) + '% EMERALDS)';
    const k = REWARD_KIND[M.ART.journal_a24.advancements[R.id].reward.kind];
    return k ? R.reward + ' ' + k : R.reward;
  }
  const UNLOCK_KIND = { armor: 'LOOK', cape: 'LOOK', skin: 'LOOK', poof: 'LOOK', pet: 'PET', trophy: 'TROPHY', banner: 'BANNER' };
  function unlockTag(it) {
    const C = M.Cosmetics, A = M.ART.journal_a24 && M.ART.journal_a24.advancements[it.adv];
    if (it.id === 'pearl') return 'ABILITY';
    if (M.Progression.BIOMES.includes(it.id)) return 'ARENA';
    if (it.adv === 'hardcore') return 'DIFFICULTY';
    if (it.adv === 'curses') return 'CHALLENGE';
    if (A && REWARD_KIND[A.reward.kind]) return REWARD_KIND[A.reward.kind];
    const c = it.cosmetic || (it.adv && C.IDS.find((k) => C.ITEMS[k].adv === it.adv));
    return c && C.ITEMS[c] ? UNLOCK_KIND[C.ITEMS[c].kind] || null : null;
  }
  // What an unlock row draws; the row itself is left alone.
  function unlockView(it, game) {
    // MY-149: a mastery row names the variant used in that run.
    const v = it.weapon && !it.cosmetic && game ? M.Weapons.variantOf(game, it.weapon) : null;
    const D = v && M.ART.journal_a30.mastery.slots[it.weapon];
    if (D && D.variant === v) return { label: M.Progression.LABELS[v] + ' MASTERY ' + M.Cosmetics.EMERALD_LEVEL, tag: null, icon: D.variant_icon };
    const tag = it.reward > 0 ? null : unlockTag(it);
    if (!tag) return { label: it.label, tag: null };
    const r = M.ART.progression_a15.run_end_rows.new_unlocks.rows[0];
    const label = tag === 'ARENA' && !it.adv ? it.label.replace(/ ARENA OPEN$/, '') : it.label;
    return { label, tag: r.reward.value.x - r.name.x - silkWidth(label) - silkWidth(tag) < 8 ? null : tag };
  }
  function goalView(save, id, focus) {
    const R = journalRow(save, id), P = M.ART.journal_a24.pieces;
    R.requirement = COMBO_GOALS.includes(id) ? 'REACH x' + commas(R.goal) + ' COMBO' : R.requirement.replace(String(R.goal), commas(R.goal));
    R.reward = rewardText(R);
    const count = commas(R.progress) + '/' + commas(R.goal);
    return Object.assign({}, R, { file: P[R.icon].file, title: R.requirement, count, status: goalStatus(save, R, count),
      rewardText: 'REWARD: ' + (R.emeralds ? '' : R.reward), fill: focus ? ROW_FOCUS.fill : R.earned ? '#182c1c' : ROWFILL, border: focus ? GOLD : R.earned ? '#2e6a38' : LINE, thick: focus ? 2 : 1,
      titleColor: focus ? GOLD : CREAM, barColor: R.earned ? '#5fd36a' : '#4fb0e0', rewardColor: R.earned ? GREEN : BODY, statusColor: R.earned ? GREEN : BODY });
  }
  function journalPanel(app) {
    const C = M.Cosmetics, PR = M.Progression, J = M.ART.journal_a30, s = app.save || M.Save.load(M.Save.memory());
    const f = listOf(app, app.journalList, [{ id: 'advancements', label: 'GOALS', ids: PR.ADV.slice(), visible: 4 }, { id: 'mastery', label: 'MASTERY', ids: M.Weapons.HOTBAR.slice(), visible: 4 },
      { id: 'bestiary', label: 'BESTIARY', ids: C.BIOMES.flatMap((b) => ['#' + b].concat(C.ROSTER[b])), visible: 6 }], app.section);
    const n = homeCounts(s), goals = (s.advancements || []).length + '/' + PR.ADV.length;
    const counts = { advancements: goals, mastery: n.levels_done + '/' + n.levels_total, bestiary: C.BIOMES.reduce((t, b) => t + C.done(s.stats, b), 0) + '/' + n.mobs };
    const out = [PANEL_BG, say('journal_heading', 274, 83, 'JOURNAL', GOLD, { font: PRESS }), say('journal_earned', 606, 84, ({ mastery: 'LEVELS ', bestiary: 'COMPLETE ' }[f.chip] || 'EARNED ') + (counts[f.chip] || goals), CREAM, { align: 'right' })];
    if (app.trades) out.push(...chipGrid(f.groups, { y: 96, w: 108, cols: 3, chip: f.chip, count: (g) => counts[g.id] }));
    const nth = (i) => f.ids().slice(0, i + 1).filter((id) => !M.FilterList.isHead(id)).length;
    f.shown().forEach((id, k) => {
      const i = f.top + k;
      if (f.chip === 'advancements') out.push({ type: 'goal_row', id: 'adv_' + (i + 1), item: id, x: 274, y: 118 + k * 46, w: 332, h: 44 });
      else if (f.chip === 'mastery') out.push(place('m' + id, J.mastery.elements.find((e) => e.type === 'mastery_row'), 118 + k * 48, { id: 'mastery_' + (i + 1), item: id }));
      else if (M.FilterList.isHead(id)) out.push(place(id, J.bestiary.elements.find((e) => e.type === 'biome_header'), 118 + k * 32, { id: 'biome_' + id.slice(1), item: id.slice(1) }));
      else out.push(place('b' + id, J.bestiary.elements.find((e) => e.type === 'mob_row'), 118 + k * 32, { id: 'mob_' + nth(i), item: id }));
    });
    if (f.scrolls()) out.push(...listBar(f, { y: 314 }));
    return out;
  }
  const CARD_STATES = { normal: { fill: ROWFILL, border: LINE, line: BODY }, equipped: { fill: '#1e4a28', border: '#5fd36a', line: GREEN, name: CREAM, thick: 2, check: '#0e2412' }, locked: { fill: '#121016', border: '#3a3444', line: SALMON } };
  const HERO = { x: 274, step: 84, y: 130, w: 80, h: 62, icon: { dx: 32, dy: 5 }, name: 25, lines: 36, pitch: 9, max: 74, head: 118 };
  // MY-139: larger portraits and the card layout that holds them.
  const A53 = M.ART && M.ART.portraits_a53;
  if (A53) { const { hero_head_y, ...lay } = A53.layout; Object.assign(HERO, lay, { head: hero_head_y }); }
  const PAIR = { x: [274, 452], y: 214, step: 40, w: 154, h: 36, or: 440, icon: { dx: 6, w: 20 }, text: 30, name: 9, line: 21, max: 119 };
  const NEED = { alex: (n) => ['REACH x' + n, 'COMBO'], villager: (n) => ['COLLECT ' + n, 'CHESTS'], ironGolem: (n) => ['DEFEAT ' + n, 'BOSSES'],
    mace: (n) => [n + ' SWORD KILLS'], windCharge: (n) => [n + ' POTION KILLS'], trident: (n) => [n + ' SKELETON-TYPES'] };
  // MY-117: the same requirements with progress.
  const DONE = { alex: (p, n) => ['REACH x' + n, 'BEST x' + p], villager: (p, n) => [p + '/' + n, 'CHESTS'], ironGolem: (p, n) => [p + '/' + n, 'BOSSES'],
    mace: (p, n) => [p + '/' + n + ' SWORD KILLS'], windCharge: (p, n) => [p + '/' + n + ' POTION KILLS'], trident: (p, n) => [p + '/' + n + ' SHOOTERS'] };
  const weaponStats = (id) => M.TUNING.progression.variants[id] || M.Weapons.base(id) || M.TUNING.expansion.weapons[id];
  // MY-116: the footer line for a focused card.
  function cardDetail(save, id) {
    const P = M.TUNING.progression, h = P.heroes[id], w = weaponStats(id);
    if (h) return pct(h.speed) + '% ' + (h.speed > 1 ? 'FASTER' : 'SLOWER') + (h.hp ? ', ' + (h.hp > 0 ? '+' : '') + h.hp + ' MAX HP' : '') +
      (h.chestHeal ? ', CHESTS HEAL ' + h.chestHeal + ' HP INSTEAD OF ' + M.TUNING.expansion.chest.heal : '');
    if (id === 'trident' && !save.advancements.includes(M.ART.loadout_a27.slots.find((s) => s.options[id]).options[id].requirement.advancement)) return 'KILL SKELETONS, BLAZES, GUARDIANS, SHULKERS';
    return { steve: () => 'NORMAL SPEED AND HP', sword: () => 'QUICK SWING EVERY ' + w.cooldown + ' SEC', mace: () => 'HEAVY HIT EVERY ' + w.cooldown + ' SEC, BIG KNOCKBACK',
      potion: () => 'SPLASH HITS A GROUP AND LIGHTS TNT', windCharge: () => 'WIDER BURST THAT KNOCKS MOBS BACK', crossbow: () => 'HITS UP TO ' + w.pierce + ' MOBS IN A LINE',
      trident: () => 'FLIES OUT AND BACK, HITTING BOTH WAYS' }[id]();
  }
  function cardView(save, e, focus) {
    const L = M.ART.loadout_a27, PR = M.Progression, P = M.TUNING.progression, cur = PR.loadoutOf(save), id = e.item;
    const S = e.slot ? L.slots.find((s) => s.slot === e.slot) : null, D = S ? S.options[id] : L.heroes[id];
    const locked = !!D.requirement && !save.advancements.includes(D.requirement.advancement);
    const v = e.slot ? PR.variantIn(e.slot) : null;
    const equipped = !locked && (e.slot ? (cur.variants.includes(v) ? id === v : S.default === id) : cur.hero === id);
    let lines;
    const done = locked ? Math.max(0, Math.min(P.adv[id].goal, PR.progressOf(save, id) || 0)) : 0;
    if (locked) lines = done > 0 ? DONE[id](done, P.adv[id].goal) : NEED[id](P.adv[id].goal);
    else if (e.slot) { const w = weaponStats(id); lines = [w.damage + ' DAMAGE, ' + w.ammo + ' USES']; }
    else if (!P.heroes[id]) lines = ['CLASSIC', 'NO CHANGES'];
    else {
      const h = P.heroes[id];
      lines = [pct(h.speed) + '% ' + (h.speed > 1 ? 'FASTER' : 'SLOWER')];
      if (h.hp) lines.push((h.hp > 0 ? '+' : '') + h.hp + ' MAX HP');
      if (h.chestHeal) lines.push('CHESTS', 'HEAL ' + h.chestHeal + ' HP');
    }
    const state = locked ? 'locked' : equipped ? 'equipped' : 'normal', st = CARD_STATES[state];
    const C53 = !e.slot && A53 && A53.cards[id];
    const ic = C53 ? { file: locked ? C53.locked_icon : C53.icon, frame_size: { w: 24, h: 24 } } : L.pieces[locked ? D.locked_icon : D.icon];
    // MY-153: a chosen card keeps its look under focus; focus is gold only and never replaces the fill.
    const gold = !!focus && !equipped;
    return { id, state, locked, equipped, name: D.name, lines, icon: ic.file, iw: ic.frame_size.w, ih: ic.frame_size.h,
      mark: locked ? L.pieces.lock.file : equipped ? L.pieces.check.file : null,
      fill: st.fill, border: gold ? GOLD : st.border, thick: gold ? 2 : st.thick || 1, nameColor: gold ? GOLD : st.name || CREAM, lineColor: st.line,
      outline: focus && equipped ? { color: GOLD, t: 1 } : null,
      badge: equipped ? { x: (e.slot ? PAIR.w : HERO.w) - 15, y: 4, w: 11, h: 10, fill: st.border, check: st.check, dx: 2, dy: 2 } : null };
  }
  const LOOK = { y: 164, step: 28, x: 360, w: 246, h: 24, arrow: 16, icon: { dx: 18, dy: 4 }, value: { dx: 40, dy: 9 }, right: 16, label: 80, detail: 284 };
  const HEADS = { skin: 'SKINS', decor: 'DECOR', banner: 'BANNERS', trophy: 'TROPHIES' };
  // MY-118: LOOKS details and preview.
  function lookGoal(s, id) {
    const c = M.Cosmetics.ITEMS[id], P = M.TUNING.progression, C = M.Cosmetics;
    const [p, n] = c.need === 'advancement' ? [M.Progression.progressOf(s, c.adv), P.adv[c.adv].goal] : c.need === 'mastery' ? [C.kills(s.stats, c.weapon), P.mastery.kills[c.level - 1]]
      : c.need === 'bestiary_biomes' ? [C.completed(s.stats), P.cosmetics.allayBiomes] : [0, 0];
    if (!(n > 1 && p > 0)) return null;
    return { p: Math.min(p, n), n, best: c.adv === 'tntBlast' };
  }
  function wornDetail(c, name) {
    if (c.kind === 'poof') return 'EQUIPPED. COLORS PUFFS WHEN MOBS DIE';
    if (c.kind === 'pet') return 'EQUIPPED. FOLLOWS YOU BUT NEVER FIGHTS';
    const v = c.kind === 'skin' ? M.Progression.variantIn(M.Weapons.ORDER.indexOf(c.weapon) + 1) : null;
    return v ? 'EQUIPPED. ALSO ON ' + M.ART.loadout_a27.slots.find((q) => q.options[v]).options[v].name : 'EQUIPPED: ' + name;
  }
  // MY-143: the hero shows only what is worn.
  function lookPreview(app) {
    return { worn: M.Cosmetics.worn(app.save) };
  }
  function lookView(app, e, focus) {
    const C = M.Cosmetics, L = M.ART.loadout_a33, s = app.save, own = s.cosmetics || [];
    const base = { fill: focus ? ROW_FOCUS.fill : ROWFILL, border: focus ? GOLD : LINE, thick: focus ? 2 : 1, color: focus ? GOLD : CREAM };
    const file = (k) => L.pieces[k].file;
    if (e.pick) {
      const all = M.FilterList.pickIds(e.pick), c = C.ITEMS[all[0]], n = all.filter((x) => own.includes(x)).length;
      const id = C.worn(s)[e.pick] || null, I = id ? cosmeticItem(s, id, false) : null;
      return Object.assign(base, { item: id, arrows: n > 0, label: c.kind === 'skin' ? C.SLOT_NAMES[c.weapon] : c.kind.toUpperCase(), value: I ? I.name : 'NONE', icon: I ? file(I.icon) : null,
        side: n + ' OWNED', sideColor: GREEN,
        detail: !n ? 'NONE OWNED YET. FIND LOOKS IN TRADES' : !I ? 'NOTHING EQUIPPED' : wornDetail(c, I.name), detailColor: BODY });
    }
    const I = cosmeticItem(s, e.item, false);
    return Object.assign(base, { item: e.item, value: I.name, icon: file(I.icon), side: I.equipped ? 'PLACED' : 'HIDDEN',
      sideColor: I.equipped ? GREEN : BODY, detail: I.equipped ? 'SHOWN IN YOUR YARD' : 'HIDDEN FROM YOUR YARD', detailColor: BODY });
  }
  // MY-156: a layout built from a snapshot has no save, so its menu ids stand in for the owned looks.
  function listedLooks(app) {
    if (app.save || app.loadoutList || !app.items || !inWear(app)) return app.save || {};
    const cosmetics = [];
    for (const { id } of app.items()) {
      if (typeof id !== 'string') continue;
      if (id.startsWith('pick_')) cosmetics.push(...M.FilterList.pickIds(id.slice(5)).slice(0, 1));
      else if (id.startsWith('look_')) cosmetics.push(id.slice(5));
    }
    return { cosmetics };
  }
  function loadoutPanel(app) {
    const PR = M.Progression, P = M.TUNING.progression, owned = listedLooks(app);
    const f = listOf(app, app.loadoutList, [{ id: 'loadout', label: 'HERO & WEAPONS', ids: [], visible: 1 }, { id: 'cosmetics', label: 'LOOKS', ids: app.loadoutList ? [] : M.FilterList.lookEntries(owned), visible: 4 }], app.lsection);
    const out = [PANEL_BG, say('loadout_heading', 274, 83, 'LOADOUT', GOLD, { font: PRESS }), say('loadout_note', 606, 84, inWear(app) && app.save ? 'OWNED ' + (app.save.cosmetics || []).length + '/' + M.Cosmetics.IDS.length : 'USED FROM NEXT RUN', CREAM, { align: 'right' })];
    if (app.trades) out.push(...chipGrid(f.groups, { y: 96, w: 164, cols: 2, chip: f.chip }));
    if (inWear(app)) {
      const pv = M.ART.loadout_a33.elements.find((e) => e.type === 'hero_preview');
      out.push(place('preview', pv, 116, {}));
      f.shown().forEach((e, k) => {
        const y = LOOK.y + k * LOOK.step;
        if (M.FilterList.isHead(e)) out.push({ type: 'look_head', id: 'head_' + e.slice(1), text: HEADS[e.slice(1)], x: 274, y, w: 332, h: LOOK.h });
        else if (e.startsWith('pick:')) out.push({ type: 'look_row', id: 'pick_' + e.slice(5), pick: e.slice(5), arrows: M.FilterList.pickOptions(owned, e.slice(5)).length > 1, x: LOOK.x, y, w: LOOK.w, h: LOOK.h });
        else out.push({ type: 'look_row', id: 'look_' + e, item: e, x: 274, y, w: 332, h: LOOK.h });
      });
      out.push({ type: 'look_detail', id: 'look_detail', x: 274, y: LOOK.detail, empty: f.label() || '' });
      if (f.scrolls()) out.push({ type: 'scrollbar', id: 'list_bar', x: 609, y: LOOK.y, w: 3, h: 4 * LOOK.step - 4, track: '#0e0c12', border: '#4a4258', fill: '#bfb4a0', vertical: true,
          thumb: { y: LOOK.y + Math.round((108 - 24) * f.top / f.max()), h: 24 } });
      out.push({ type: 'image', piece: 'divider_tab', x: 274, y: 302 }, say('looks_more', 274, 312, 'WANT MORE LOOKS?', BODY),
        { type: 'menu_item', id: 'goto_trades', label: 'GO TO TRADES', x: 470, y: 308, w: 136, h: 18, live: true, small: true });
      return out;
    }
    out.push(say('hero_head', 274, HERO.head, 'HERO', GOLD), say('hero_sub', 306, HERO.head, '- WHO YOU PLAY AS', BODY));
    PR.HERO_IDS.forEach((h, i) => out.push({ type: 'hero_card', id: 'hero_' + h, item: h, slot: 0, x: HERO.x + i * HERO.step, y: HERO.y, w: HERO.w, h: HERO.h }));
    out.push(say('weapon_head', 274, 202, 'WEAPONS', GOLD), say('weapon_sub', 330, 202, '- PICK ONE FROM EACH PAIR', BODY));
    const base = (v) => M.Weapons.ORDER[P.variants[v].slot - 1];
    PR.VARIANT_IDS.slice().sort((a, b) => M.Weapons.hotbarPos(base(a)) - M.Weapons.hotbarPos(base(b))).forEach((v, i) => {
      const slot = P.variants[v].slot, y = PAIR.y + i * PAIR.step;
      [base(v), v].forEach((c, j) => out.push({ type: 'weapon_card', id: 'slot' + slot + '_' + c, item: c, slot, x: PAIR.x[j], y, w: PAIR.w, h: PAIR.h }));
      out.push(say('or_' + i, PAIR.or, y + 15, 'OR', BODY, { align: 'center' }));
    });
    return out;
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
  // MY-73: shared balance float, rising beside the balance, clear of the tabs.
  function balanceFloat(f, bal) {
    if (!f) return null;
    const p = Math.min(1, f.age / f.ticks);
    return { text: (f.amount < 0 ? '-' : '+') + Math.abs(f.amount), color: f.amount < 0 ? '#ffc4b0' : '#aaf0a0',
      right: bal.x - 10, y: Math.round(bal.y + 16 - 10 * p), alpha: p < 0.7 ? 1 : Math.max(0, (1 - p) / 0.3) };
  }
  // MY-110: refusal shake and purchase sparks.
  const calm = () => !!(M.Fx && M.Fx.calm && M.Fx.calm());
  const shakeX = (f, id) => (f && f.id === id && !calm() ? [2, -2, 2, -2, 2, -2][Math.min(5, Math.floor(6 * f.age / f.ticks))] : 0);
  function sparks(f, list) {
    const e = f && !calm() && list.find((q) => q.id === f.id);
    if (!e) return [];
    const B = (e.type === 'shop_row' ? TRADE : ROW).button, S = M.ART.home_a39.buttons.buy_button, p = f.age / f.ticks;
    const cx = B.x + S.w / 2, cy = e.y + B.dy + S.h / 2, out = [];
    for (let i = 0; i < 8; i++) {
      const a = (i + 0.5) * Math.PI / 4, dx = Math.cos(a), dy = Math.sin(a);
      out.push({ x: Math.round(cx + dx * (S.w / 2 + 2 + 14 * p)) - 1, y: Math.round(cy + dy * (S.h / 2 + 2 + 10 * p)) - 1, w: 2, h: 2, color: '#7cf08a', alpha: 1 - 0.4 * p });
    }
    return out;
  }
  // MY-111: what the focused Trades row previews.
  function tradePreview(app) {
    const id = app.tradePreview && app.save ? app.tradePreview() : null, C = M.Cosmetics;
    if (!id || C.later(id)) return null;
    const kind = C.ITEMS[id].kind;
    // MY-148: an owned yard item follows whether it is shown.
    if (C.DECOR.includes(id)) return (app.save.cosmetics || []).includes(id) ? null : { id, kind, decor: id };
    if (!['armor', 'cape', 'pet'].includes(kind)) return null;
    const worn = Object.assign({}, C.worn(app.save), { [kind]: id });
    return Object.assign({}, CARD, { id, kind, worn, arrow: null, title: 'PREVIEW', name: M.ART.trades_a31.items[id].name,
      views: [{ facing: 'S', x: CARD.x + 22, y: CARD.y + 39 }, { facing: 'N', x: CARD.x + 50, y: CARD.y + 39 }],
      pet: { facing: 'SE', x: CARD.x + 80, y: CARD.y + 37 }, tx: CARD.x + 156 });
  }
  const flashAlpha = (f, id) => (f && f.id === id ? 0.4 * (1 - f.age / f.ticks) : 0);
  let frameBase = null, resetEls = null;
  function frameElements() {
    if (frameBase) return frameBase;
    const B = M.ART.home_a39.buttons, rect = (b) => ({ x: b.x, y: b.y, w: b.w, h: b.h });
    frameBase = M.ART.home_base_a16.layouts.phase1.elements.filter((e) => e.type !== 'menu_item').map((e) => {
      if (e.type !== 'balance') return e;
      const dx = 434 - e.x, mv = (o) => Object.assign({}, o, { x: o.x + dx });
      return Object.assign(mv(e), { icon: mv(e.icon), label: mv(e.label), value: mv(e.value) });
    }).concat([HOME.back, Object.assign({ type: 'menu_item', id: 'play', label: 'PLAY', live: true }, rect(B.play)),
      Object.assign({ type: 'menu_item', id: 'settings', label: 'SETTINGS', live: true }, rect(HOME.gear))]);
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
    const S = M.ART.home_a39.tab_strip, T = HOME.tabs, tabs = tabsOf(app);
    const later = laterOf(app);
    const placed = S.order.filter((t) => tabs.includes(t) || later.includes(t)).map((t, i) => ({ type: tabs.includes(t) ? 'tab' : 'later_tab', id: t, label: tabs.includes(t) ? t.toUpperCase() : 'LATER', x: T.x + i * T.step, y: S.y, w: T.w, h: S.h }));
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
  const titleTop = (L, app) => Math.floor(L.viewH / 2) - (60 + 15 * (app && app.items ? app.items().length : 4));
  // MY-133: the Title logo, 1:1 and centred above the menu panel.
  function logoRect(L, app) {
    const p = M.ART.screens.pieces.logo, { w, h } = p.frame_size;
    return { x: Math.floor(L.viewW / 2) - Math.floor(w / 2), y: titleTop(L, app) + p.offset_y, w, h };
  }
  function menuTop(screen, L, app) {
    const cy = Math.floor(L.viewH / 2);
    if (screen === 'gameover' && app && app.runEnd) { const o = gameOverLayout(app, L); return o.y + o.buttons; }
    switch (screen) {
      case 'title': return titleTop(L, app) + 82;
      case 'controls': return cy - KEYS.h / 2 + KEYS.back;
      case 'pause': return cy - PAUSE.h / 2 + PAUSE.top;
      case 'leave_confirm': return cy - LEAVE.h / 2 + LEAVE.top;
      case 'gameover': return cy - 130 + 146;
      default: return null;
    }
  }
  // MY-86: wider Pause rows hold the volume controls. MY-93: split is the first row under the divider.
  const PAUSE = { w: 280, h: 300, top: 72, split: 5, gap: 8, row: 248, label: 22, down: 70, bar: 91, step: 8, pct: 205, up: 210, btn: 16 };
  const LEAVE = { w: 360, h: 132, top: 90, btn: 140, gap: 16 };
  const VOLUME = { music_vol: ['music', 'MUSIC'], sfx_vol: ['sfx', 'EFFECTS'] };
  function menuRect(L, i, top, screen) {
    const cx = Math.floor(L.viewW / 2);
    if (screen === 'leave_confirm') return { x: cx - LEAVE.gap / 2 - LEAVE.btn + i * (LEAVE.btn + LEAVE.gap), y: top, w: LEAVE.btn, h: MENU_H };
    const pause = screen === 'pause', w = pause ? PAUSE.row : MENU_W;
    return { x: cx - w / 2, y: top + i * MENU_STEP + (pause && i >= PAUSE.split ? PAUSE.gap : 0), w, h: MENU_H };
  }
  const waveOf = (g) => g.wave.number || g.wave.start;
  const pauseSummary = (g) => [g.arena.level.title.toUpperCase() + ' - ' + g.difficulty.toUpperCase(), 'WAVE ' + waveOf(g) + ' - ' + M.Hud.scoreText(g.score.points)];
  function leaveText(app) {
    const g = app.game(), n = M.Progression.preview(app.save, g).emeralds;
    return { title: app.leaving === 'restart' ? 'RESTART RUN?' : 'QUIT RUN?',
      lines: ['THIS ENDS YOUR RUN ON WAVE ' + waveOf(g), n > 0 ? 'YOU KEEP ' + n + (n === 1 ? ' EMERALD' : ' EMERALDS') + ' AND YOUR PROGRESS' : 'YOU KEEP YOUR PROGRESS'] };
  }
  const GEAR_VOL = { label: 6, down: 56, bar: 74, step: 7, cell: 5, pct: 178, up: 182, btn: 14, top: 2, mid: 6 };
  function volumeButtons(r, V = PAUSE) {
    return [['vol_down', V.down], ['vol_up', V.up]].map(([kind, dx]) => ({ kind, x: r.x + dx, y: r.y + (V.mid ? V.top : 4), w: V.btn, h: V.btn }));
  }
  // MY-135: the label mutes its channel.
  const muteArea = (r, V = PAUSE) => ({ kind: 'vol_mute', x: r.x, y: r.y, w: V.down - 1, h: r.h });
  // MY-87: where this run's emeralds came from.
  function emeraldLine(game, end) {
    if (!end.emeralds) return 'EARN EMERALDS: CLEAR WAVES, BEAT BOSSES';
    const r = game.run, E = M.TUNING.progression.emeralds;
    if (!r.wavesCleared) return 'CLEAR A WAVE TO EARN MORE';
    const from = [['WAVES', E.perWave * r.wavesCleared], ['KILLS', E.perKills * Math.floor(game.kills / E.killsPer)], ['ELITES', E.perElite * r.elites],
      ['BOSSES', E.perBoss * r.bosses], ['VICTORY', r.won ? E.victory : 0]].filter((s) => s[1] > 0).map((s) => s[0]);
    const full = from.length ? 'FROM ' + from.join(', ') + (end.rewards > 0 ? ' + BONUS' : '') : 'FROM BONUS';
    if (silkWidth(full) <= 400) return full;
    for (let n = from.length - 1; n > 1; n--) { const t = 'FROM ' + from.slice(0, n).join(', ') + ' + MORE'; if (silkWidth(t) <= 400) return t; }
    return 'FROM ' + from[0] + ' + MORE';
  }

  // MY-98: the extra lines and weapons on an enchantment card.
  const pctOf = (x) => Math.round(Math.abs(x - 1) * 100);
  function enchantDetail(id) {
    const ST = M.TUNING.progression.status, dot = (s) => s.mobDamage + ' DAMAGE/SEC FOR ' + s.mobTime + ' SEC';
    return id === 'flame' ? dot(ST.fire) : id === 'venom' ? dot(ST.poison) : id === 'frost' ? pctOf(ST.slowness.mobSpeed) + '% SLOWER FOR ' + ST.slowness.mobTime + ' SEC' : id === 'knockback' ? 'NOT ON BOSSES' : null;
  }
  function enchantCard(id, game) {
    const W = M.Weapons, slots = M.TUNING.progression.enchants[id].slots || [];
    const weapons = slots.map((n) => W.ORDER[n - 1]).filter(Boolean).map((w) => ({ weapon: w, name: W.of(game, w).name.toUpperCase(), owned: !!(game.inventory[w] && game.inventory[w].owned) }));
    const roster = game.features.biomes && M.TUNING.biomes.roster[game.arenaId];
    const note = weapons.length && !weapons.some((w) => w.owned) ? 'WEAPON NOT FOUND YET' : id === 'blastGuard' && roster && roster.creeper.id !== 'creeper' ? 'ONLY TNT EXPLODES HERE' : null;
    return { id, name: M.ART.enchants_a19.enchantments[id].name, lines: M.Variety.describe(id, game), detail: enchantDetail(id), weapons, note };
  }
  function pickContext(game) {
    const held = game.variety.owned.slice(), max = M.TUNING.progression.enchants.maxPerRun;
    return { text: 'PICK ' + Math.min(max, held.length + 1) + ' OF ' + max, held };
  }
  const pickCards = () => M.ART.enchants_a19.pick.layout.elements.filter((e) => e.type === 'enchant_card').map((e) => ({ index: e.index, x: e.x, y: PICK.cardY, w: e.w, h: PICK.cardH }));

  // MY-100: COMBO UNLOCKS, rebuilt in 640x400 coordinates.
  function comboEffect(ms) {
    if (ms.weapon) return 'DROPS FOR KEY ' + M.Weapons.hotbarPos(ms.weapon);
    switch (ms.upgrade) {
      case 'fasterFire': return 'COOLDOWN -' + pctOf(ms.cooldownScale) + '%';
      case 'moreDamage': return 'DAMAGE +' + pctOf(ms.damageScale) + '%';
      case 'moreAmmo': return 'MAX AMMO +' + pctOf(ms.ammoScale) + '%' + (ms.refill ? ' + REFILL' : '');
      case 'multishot': return ms.bolts + ' SHOTS FOR ' + ms.ammoCost + ' AMMO';
      case 'biggerBlast': return 'BLAST RADIUS +' + pctOf(ms.radiusScale) + '%';
      case 'lingeringSplash': return 'SPLASH RADIUS +' + pctOf(ms.splashScale) + '%';
      case 'quickDispense': return 'FASTER SHOTS, LASTS +' + pctOf(ms.lifetimeScale) + '%';
      default: return '';
    }
  }
  function comboRows(game) {
    const W = M.Weapons, next = W.nextMilestone(game), per = Math.ceil(W.MILESTONES.length / 2), K = COMBO;
    return W.MILESTONES.map((ms, i) => {
      const got = game.score.reached.includes(ms.at), lying = got && ms.weapon && game.pickups.some((p) => p.kind === 'weapon' && p.weapon === ms.weapon);
      const state = lying ? 'ground' : got ? 'earned' : ms === next ? 'next' : 'locked';
      const icon = ms.upgrade && M.ART.combo_a42 ? M.ART.combo_a42.icons[ms.upgrade].file : null;
      return { at: ms.at, weapon: ms.weapon || null, upgrade: ms.upgrade || null, icon, name: W.milestoneName(ms, game), effect: comboEffect(ms), state, status: K.status[state],
        x: K.rowX + Math.floor(i / per) * (K.rowW + K.colGap), y: K.rowY + (i % per) * K.step, w: K.rowW, h: K.rowH };
    });
  }
  const COMBO_BACK = { x: 250, y: 350, w: 140, h: MENU_H };
  function stripLayout(app, L) {
    const g = app.game && app.game();
    if (!g || !g.variety) return null;
    const ox = L.arenaX, oy = L.arenaY, S = COMBO.strip;
    const slots = Array.from({ length: M.TUNING.progression.enchants.maxPerRun }, (_, i) => ({ id: g.variety.owned[i] || null, x: ox + S.slotX + i * (S.slotW + 6), y: oy + S.y + 6, w: S.slotW, h: 24 }));
    return { ox, oy, x: ox + COMBO.rowX, y: oy + S.y, w: COMBO.rowW * 2 + COMBO.colGap, h: S.h, slots };
  }
  // What the strip's line says: the focused enchantment's card text, or how to get one.
  function stripLine(app) {
    const g = app.game(), held = g.variety.owned, it = app.items()[app.sel];
    if (!held.length) return { text: COMBO.empty, detail: null };
    if (!it || !held.includes(it.id)) return null;
    return { text: M.Variety.describe(it.id, g).join(' '), detail: enchantDetail(it.id) };
  }
  // Clickable areas for the current screen, matching what render.js draws.
  const HOME_TYPES = ['menu_item', 'tab', 'upgrade_row', 'chip', 'shop_row', 'goal_row', 'hero_card', 'weapon_card', 'look_row', 'beacon_row', 'view_switch', 'enchant_row', 'mastery_row', 'mob_row', 'trade_row'];
  function areas(app, L) {
    const art = M.ART, out = [];
    const items = app.items();
    const top = menuTop(app.screen, L, app);
    if ((app.screen === 'gameover' && app.runEnd) || app.screen === 'victory') {
      const put = (kind, index, id, r) => out.push({ kind, index, id, x: L.arenaX + r.x, y: L.arenaY + r.y, w: r.w, h: r.h });
      if (app.unlockList) { put('list_back', app.sel, 'list_back', listLayout(app).back); return out; }
      const E = endLayout(app);
      for (const e of E.buttons) put('item', items.findIndex((it) => it.id === e.id), e.id, e);
      const m = items.findIndex((it) => it.id === 'more');
      if (m >= 0) put('item', m, 'more', E.more);
    } else if (top !== null) {
      items.forEach((it, i) => {
        const r = menuRect(L, i, top, app.screen);
        if (app.screen === 'pause' && VOLUME[it.id]) for (const b of volumeButtons(r).concat(muteArea(r))) out.push(Object.assign({ index: i, id: it.id }, b));
        out.push(Object.assign({ kind: 'item', index: i, id: it.id }, r));
      });
    } else if (app.screen === 'enchant') {
      for (const e of pickCards()) {
        if (!items[e.index]) continue;
        out.push({ kind: 'item', index: e.index, id: items[e.index].id, x: L.arenaX + e.x, y: L.arenaY + e.y, w: e.w, h: e.h });
      }
    } else if (app.screen === 'home_base' || app.screen === 'reset_confirm') {
      const list = homeLayout(app);
      for (const e of list) {
        if (e.type === 'later_tab') { out.push({ kind: 'later', part: 'tab', index: Math.max(0, app.sel || 0), id: e.id, x: L.arenaX + e.x, y: L.arenaY + e.y, w: e.w, h: e.h }); continue; }
        if (!HOME_TYPES.includes(e.type)) continue;
        if (e.pick && e.arrows) for (const dir of [-1, 1]) out.push({ kind: 'arrow', dir, index: items.findIndex((it) => it.id === e.id), id: e.id, x: L.arenaX + (dir < 0 ? e.x : e.x + e.w - LOOK.arrow), y: L.arenaY + e.y, w: LOOK.arrow, h: e.h });
        if (VOLUME[e.id]) for (const b of volumeButtons({ x: L.arenaX + e.x, y: L.arenaY + e.y }, GEAR_VOL).concat(muteArea({ x: L.arenaX + e.x, y: L.arenaY + e.y, h: e.h }, GEAR_VOL))) out.push(Object.assign({ index: items.findIndex((it) => it.id === e.id), id: e.id }, b));
        out.push({ kind: 'item', index: items.findIndex((it) => it.id === e.id), id: e.id, x: L.arenaX + e.x, y: L.arenaY + e.y, w: e.w, h: e.h });
      }
      if (app.screen === 'home_base' && !settingsOpen(app)) {
        if (app.welcome) out.push({ kind: 'welcome', index: Math.max(0, app.sel || 0), id: 'welcome', x: L.arenaX + CARD.x, y: L.arenaY + CARD.y, w: CARD.w, h: CARD.h });
        for (const s of yardStations(app)) for (const [part, r] of [['station', s], ['sign', s.sign]])
          out.push({ kind: s.locked ? 'later' : 'station', part, index: s.locked ? Math.max(0, app.sel || 0) : items.findIndex((it) => it.id === s.id), id: s.id, x: L.arenaX + r.x, y: L.arenaY + r.y, w: r.w, h: r.h });
      }
    } else if (app.screen === 'upgrades') {
      const S = stripLayout(app, L);
      items.forEach((it, index) => {
        const r = it.id === 'back' ? Object.assign({}, COMBO_BACK, { x: L.arenaX + COMBO_BACK.x, y: L.arenaY + COMBO_BACK.y }) : S && S.slots.find((q) => q.id === it.id);
        if (r) out.push({ kind: 'item', index, id: it.id, x: r.x, y: r.y, w: r.w, h: r.h });
      });
    } else if (app.screen === 'arenas') {
      const S = M.UI.arenaSelect(art, app);
      for (const e of S.layout.elements) {
        const r = { x: L.arenaX + e.x, y: L.arenaY + e.y, w: e.w, h: e.h };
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
      const g = HOME.gear, onGear = inside({ x: L.arenaX + g.x, y: L.arenaY + g.y, w: g.w, h: g.h });
      return { kind: 'close', id: onGear ? 'settings' : 'outside', index: -1 };
    }
    return null;
  }
  // CSS pixels to native viewport pixels.
  const toView = (L, cx, cy) => ({ x: cx / L.scale, y: cy / L.scale });

  // MY-94: grouped Controls in two columns.
  const RUN_KEYS = [['MOVE', 'ARROWS / WASD'], ['ATTACK', 'SPACE / J'], ['LOCK FACING (HOLD SHIFT)', 'SHIFT'], ['SELECT WEAPON', '1-6'], ['CYCLE WEAPON', 'Q / E / WHEEL'], ['PAUSE', 'ESC / P']];
  const MENU_KEYS = [['MOVE', 'ARROWS / WASD'], ['SELECT', 'ENTER / SPACE'], ['BACK', 'ESC'], ['MOUSE', 'HOVER / LEFT CLICK']];
  const HOME_KEYS = [['PLAY', 'P'], ['SWITCH TAB', 'Q / E'], ['FILTER', 'Z / C']];
  const ANY_KEYS = [['MUTE', 'M'], ['FULLSCREEN', 'F']];
  const CONTROLS = RUN_KEYS.concat(MENU_KEYS, ANY_KEYS);
  const KEYS = { w: 600, h: 340, top: 44, back: 302, pitch: 18, head: 18, gap: 10, cap: 14, pad: 4, cols: [[16, 288], [328, 256]] };
  function controlGroups(app) {
    const run = app && app.hasPearl && app.hasPearl() ? RUN_KEYS.slice(0, 5).concat([['ENDER PEARL', 'K / C']], RUN_KEYS.slice(5)) : RUN_KEYS;
    const reach = app && app.tabs && app.tabs().length && (app.settings || (app.hasHome && app.hasHome()));
    const home = reach ? [{ title: 'HOME BASE', col: 1, rows: app.trades ? HOME_KEYS : HOME_KEYS.filter((k) => k[0] !== 'FILTER') }] : [];
    return [{ title: 'IN A RUN', col: 0, rows: run }, { title: 'MENUS', col: 1, rows: MENU_KEYS }, ...home, { title: 'ANYWHERE', col: 1, rows: ANY_KEYS }];
  }
  const controls = (app) => controlGroups(app).flatMap((g) => g.rows);
  const capW = (t) => t.length * 8 + 2 * KEYS.pad;
  // Splits a key list at its middle separator when it is too wide for one line.
  function keyLines(t, max) {
    const parts = t.split(' / ');
    if (capW(t) <= max || parts.length < 2) return [t];
    const m = Math.ceil(parts.length / 2);
    return [parts.slice(0, m).join(' / '), parts.slice(m).join(' / ')];
  }
  function controlsLayout(app, L) {
    const x = Math.floor(L.viewW / 2) - KEYS.w / 2, y = Math.floor(L.viewH / 2) - KEYS.h / 2, at = [y + KEYS.top, y + KEYS.top];
    const groups = controlGroups(app).map((g) => {
      const cx = x + KEYS.cols[g.col][0], cw = KEYS.cols[g.col][1], gy = at[g.col];
      let ry = gy + KEYS.head;
      const rows = g.rows.map(([label, keys]) => {
        const font = label.length * 8 + 8 + Math.max(...keys.split(' / ').map(capW)) <= cw ? 'ps' : 'skb';
        const lw = font === 'ps' ? label.length * 8 : silkWidth(label), row = { label, keys, font, lw, x: cx, y: ry, caps: [] };
        for (const t of keyLines(keys, cw - lw - 8)) { row.caps.push({ text: t, x: cx + cw - capW(t), y: ry, w: capW(t), h: KEYS.cap }); ry += KEYS.pitch; }
        return row;
      });
      at[g.col] = ry + KEYS.gap;
      return { title: g.title, x: cx, y: gy, w: cw, bottom: ry, rows };
    });
    return { x, y, w: KEYS.w, h: KEYS.h, groups };
  }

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
  // MY-88: enchant pick footer and the Arena select info spot.
  const PICK = { x: 40, y: 36, w: 560, h: 310, short: 280, titleY: 50, countY: 78, cardY: 96, cardH: 200, dividerY: 306, aloneY: 319,
    icon: 22, name: 75, desc: 94, detail: 122, weapons: 138, note: 174, dim: 0.4 };
  const INFO = { right: 608, y1: 23, y2: 33, max: 180, gap: 4 };
  const LOCK_IN = { nether: 'IN OVERWORLD', end: 'IN THE NETHER' };
  function lockReason(arena) {
    const need = M.TUNING.progression.path[arena];
    if (!need) return '';
    return need.boss ? 'DEFEAT THE ' + String(need.boss).toUpperCase() : 'REACH WAVE ' + need.wave + ' ' + (LOCK_IN[arena] || '');
  }
  function arenaInfo(app) {
    const AS = arenaSelect(M.ART, app);
    if (!M.FEATURES.progression1 || !AS.medal_states) return null;
    const { arena, difficulty } = app.choice, at = { x: INFO.right, y1: INFO.y1, y2: INFO.y2 };
    if (app.isOpen && !app.isOpen(arena)) return Object.assign(at, { locked: true, title: 'LOCKED', color: SALMON, goal: lockReason(arena).trim(), icon: null });
    const names = M.Progression.MEDALS, T = M.TUNING.progression.medals, rank = app.medalFor ? app.medalFor(arena, difficulty) : 0;
    const up = (i) => names[i].toUpperCase();
    const title = rank > 0 ? up(rank - 1) + ' MEDAL' : 'NO MEDAL YET';
    const goal = rank >= names.length ? 'ALL MEDALS EARNED' : up(rank) + ': ' + (names[rank] === 'silver' ? 'CLEAR' : 'REACH') + ' WAVE ' + T[names[rank]].wave;
    let icon = null;
    if (rank > 0) {
      const p = AS.pieces[AS.medal_states[names[rank - 1]]];
      // Left of both lines, so the 12 px icon never touches line 2.
      icon = { file: p.file, x: INFO.right - Math.max(silkWidth(title), silkWidth(goal)) - INFO.gap - p.frame_size.w, y: INFO.y1 + 2, w: p.frame_size.w, h: p.frame_size.h };
    }
    return Object.assign(at, { locked: false, title, color: CREAM, goal, icon });
  }
  // MY-104 to MY-106: Arena select explained.
  const SELECT = { left: 28, right: 612, max: 136, pitch: 10, drop: 2, infoX: 32, nameUp: 2, tag: { text: 'NEW', h: 10, pad: 3, inset: 2 }, none: 'NO SCORE YET' };
  const diffPct = (v) => Math.round(Math.abs(v - 1) * 100) + '%';
  function difficultyLines(d, live) {
    const T = M.TUNING, D = d === 'hardcore' ? T.progression.hardcore : T.expansion.difficulties[d] || T.expansion.difficulties.normal;
    const start = 'START ON WAVE ' + D.startWave, left = [];
    if (D.startWave > 1) left.push(start);
    if (D.heroDamage !== 1) left.push('TAKE ' + diffPct(D.heroDamage) + (D.heroDamage < 1 ? ' LESS' : ' MORE') + ' DAMAGE');
    if (D.speed !== 1) left.push('MOBS ' + diffPct(D.speed) + (D.speed < 1 ? ' SLOWER' : ' FASTER'));
    if (!left.length) left.push('THE STANDARD RUN', start);
    const right = ['SCORE x' + D.score];
    if (live) right.push('EMERALDS x' + T.progression.emeralds.difficulty[d]);
    return { left: left.slice(0, 2), right };
  }
  function difficultyInfo(app) {
    const row = arenaSelect(M.ART, app).layout.elements.find((e) => e.type === 'menu_item' && e.id === 'start');
    if (!row) return null;
    const L = difficultyLines(app.choice.difficulty, !!app.live);
    // Sits a little below the row's middle, clear of the curse line above it.
    const top = (n) => row.y + Math.floor((row.h - (n - 1) * SELECT.pitch - 6) / 2) + SELECT.drop;
    const side = (list, x, align, colors) => list.map((text, i) => ({ text, x, y: top(list.length) + i * SELECT.pitch, align, color: colors[i] }));
    return side(L.left, SELECT.left, 'left', [CREAM, BODY]).concat(side(L.right, SELECT.right, 'right', [GOLD, GREEN]));
  }
  const FLOOR = { open: 'NO FLOOR HAZARDS', heavy: 'NO FLOOR HAZARDS', rooms: 'COBWEBS SLOW YOU', nether: 'SAND SLOWS, MAGMA BURNS', end: 'CHORUS GROWTH SLOWS', underwater: 'KELP SLOWS YOU' };
  function arenaBrief(app) {
    const a = app.choice.arena;
    if (!M.FEATURES.biomes || app.pearlReveal || app.challengeReveal || app.hazardReveal || (app.isOpen && !app.isOpen(a))) return null;
    const r = M.TUNING.biomes.roster[a];
    return { x: SELECT.infoX, y1: INFO.y1, y2: INFO.y2, boss: 'BOSS: ' + M.Hud.bossName(r ? r.ravager : {}), floor: app.journal ? FLOOR[a] || null : null };
  }
  // What one arena card says. color null keeps the card state's colour.
  function arenaCard(app, e, locked) {
    let text, color = null;
    if (locked) {
      const need = M.TUNING.progression.path[e.arena], n = need && need.wave && app.save && app.save.stats ? M.Progression.progressOf(app.save, e.arena) : 0;
      text = n > 0 ? 'LOCKED: WAVE ' + Math.min(n, need.wave) + '/' + need.wave : e.locked.status.text;
    } else {
      const best = app.bestFor(e.arena, app.choice.difficulty);
      if (best > 0) text = e.best.text.replace(/\{best_\w+\}/, M.Hud.scoreText(best));
      else { text = SELECT.none; color = BODY; }
    }
    return { text, color, font: PRESS, nameY: e.name.y - SELECT.nameUp, isNew: !locked && !!app.isNewArena && app.isNewArena(e.arena) };
  }
  function newTag(th, w) {
    const G = SELECT.tag, tw = silkWidth(G.text) + 2 * G.pad;
    return { x: th.x + w - G.inset - tw, y: th.y + G.inset, w: tw, h: G.h, text: G.text, fill: GREEN, color: INK };
  }
  // MY-81: the in-run upgrades screen.
  const COMBO = { title: 'COMBO UNLOCKS', x: 16, y: 30, w: 608, h: 356, titleY: 42, subY: 65, gap: 16, rowX: 32, rowY: 80, rowW: 284, rowH: 32, step: 34, colGap: 8,
    strip: { y: 288, h: 54, slotX: 136, slotW: 112 }, back: COMBO_BACK, empty: 'BEAT A BOSS WAVE TO PICK ONE',
    status: { earned: 'EARNED', locked: 'LOCKED', next: 'NEXT', ground: 'ON THE GROUND' }, subs: ['REACH THE xN COMBO IN A RUN TO UNLOCK EACH ONE', 'CHAIN KILLS TO RAISE YOUR COMBO'] };
  M.UI = { unlockView, cardDetail, lookPreview, shakeX, sparks, tradePreview, GEAR_VOL, SELECT, difficultyLines, difficultyInfo, arenaBrief, arenaCard, newTag, enchantDetail, enchantCard, pickContext, pickCards, comboEffect, comboRows, stripLine, END, LIST, endLayout, listLayout, endStats, victoryHelp, causeText, nextGoal, wrap2, PICK, INFO, arenaInfo, controlsLayout, LEAVE, pauseSummary, leaveText, COMBO, PAUSE, VOLUME, volumeButtons, emeraldLine, HOME, resetDialog, ROW, ROW_STATES, ROW_FOCUS, SMALL_BUTTON, buyButton, beaconEffect, enchantEffect, upgradeRow, activeTab, allStations, stations, yardStations, welcomeCard, silkWidth, chipGrid, chipLook, listRows, listBar, TRADE, tradeView, GOAL, goalView, journalStates, HERO, PAIR, CARD_STATES, cardView, LOOK, lookView, hoverTab, stationFrame, balanceFloat, flashAlpha, curseRow, dressed, inWear, cosmeticItem, inTrades, sectioned, masteryRow, mobRow, biomeHeader, tradeRow, homeCounts, inLoadout, loadoutItem, masteryPages, PEARL_REVEAL, homeFrame, journalRow, inJournal, homePanel, controls, stripLayout, arenaSelect, gameOverLayout, victoryLayout, homeLayout, titleTop, logoRect, CONTROLS, menuTop, menuRect, areas, hit, toView, MENU_W, MENU_H, MENU_STEP };
  if (isNode) module.exports = M;
})();
