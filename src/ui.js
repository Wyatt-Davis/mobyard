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
    if (inTrades(app)) {
      const T = M.ART.trades_a31, at = T.elements.findIndex((e) => e.id === T.reveal.hint) + 1;
      return T.elements.slice(0, at).concat(T.pages[(app.page || 1) - 1].elements, T.elements.slice(at));
    }
    if (sectioned(app)) {
      const J = M.ART.journal_a30, s = app.section || J.sections.default;
      if (s === 'advancements') return M.ART.journal_a24.elements.concat(J.sections.switcher);
      if (s === 'mastery') { const n = masteryPages()[(app.page || 1) - 1].length; return J.mastery.elements.filter((e) => e.type !== 'mastery_row' || e.slot < n); }
      return J.bestiary.elements;
    }
    if (inJournal(app)) return M.ART.journal_a24.elements;
    if (app.table && M.ART.enchant_table_a21) return M.ART.enchant_table_a21.views[app.view === 'table' ? 'table' : 'beacon'].elements;
    return M.ART.home_base_a16.panels.beacon.elements;
  }
  function homeLayout(app) {
    const H = M.ART.home_base_a16;
    if (app.screen === 'reset_confirm') return H.reset_dialog.elements;
    return homeFrame(app).concat(homePanel(app));
  }
  // The Home Base frame with the visible tabs placed left to right on the tab strip.
  function homeFrame(app) {
    const H = M.ART.home_base_a16, base = H.layouts.phase1.elements;
    if (!app.journal) return base;
    const S = H.tab_strip, tabs = app.tabs ? app.tabs() : ['beacon', 'journal'];
    const placed = S.order.filter((t) => tabs.includes(t)).map((t, i) => {
      const e = H.layouts.all_tabs.elements.find((x) => x.type === 'tab' && x.id === t), x = S.x + i * S.step;
      return Object.assign({}, e, { x, y: S.y, text_x: e.text_x - e.x + x, text_y: e.text_y - e.y + S.y });
    });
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
  const HOME_TYPES = ['menu_item', 'tab', 'beacon_row', 'view_switch', 'enchant_row', 'adv_row', 'page_button', 'loadout_item', 'section_switch', 'mastery_row', 'mob_row', 'trade_row', 'cosmetic_item'];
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
        if (!HOME_TYPES.includes(e.type)) continue;
        out.push({ kind: 'item', index: items.findIndex((it) => it.id === e.id), id: e.id, x: L.arenaX + e.x, y: L.arenaY + e.y, w: e.w, h: e.h });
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
    return areas(app, L).find((a) => x >= a.x && x < a.x + a.w && y >= a.y && y < a.y + a.h) || null;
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
  M.UI = { curseRow, dressed, inWear, cosmeticItem, inTrades, sectioned, masteryRow, mobRow, biomeHeader, tradeRow, homeCounts, inLoadout, loadoutItem, loadoutRows, masteryPages, PEARL_REVEAL, homeFrame, journalRow, inJournal, homePanel, controls, stripLayout, arenaSelect, gameOverLayout, victoryLayout, homeLayout, titleTop, CONTROLS, menuTop, menuRect, areas, hit, toView, MENU_W, MENU_H, MENU_STEP };
  if (isNode) module.exports = M;
})();
