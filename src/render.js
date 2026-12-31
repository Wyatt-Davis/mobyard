(function () {
  'use strict';
  const isNode = typeof module === 'object' && module.exports && typeof require === 'function';
  if (isNode) { require('./game.js'); require('./art-manifest.js'); require('./scaling.js'); require('./surround.js'); require('./fx.js'); }
  const M = globalThis.Mobyard || (globalThis.Mobyard = {});

  const E = M.ENGINE;
  const CREAM = '#fff4dc', GOLD = '#ffd246', INK = '#100c12', EDGE = '#e8d6aa', PANEL = '#16121c';

  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }

  function loadImage(file, retry) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Could not load ' + file));
      img.src = 'art/' + file + (retry ? '?retry=1' : '');
    });
  }
  // A failed image is retried once after 500 ms, then left for a fallback.
  async function loadOnce(file) {
    try { return await loadImage(file); } catch (e) {
      await new Promise((ok) => setTimeout(ok, 500));
      try { return await loadImage(file, true); } catch (e2) { console.warn('Mobyard: ' + e2.message + ', using a fallback'); return null; }
    }
  }
  // Fallback for a missing image: a loaded sibling frame or facing of the same size, else a blank of its size.
  function fallbackFor(file, asset, images) {
    const dir = file.slice(0, file.lastIndexOf('/') + 1), stem = file.slice(dir.length).replace(/(_[a-z0-9]+)?.png$/i, '');
    const fs = (asset && asset.frame_size) || {}, w = fs.w, h = fs.h;
    const sib = Object.keys(images).find((f) => images[f] && f.startsWith(dir + stem) && f !== file && (!w || images[f].width === w));
    if (sib) return images[sib];
    const c = makeCanvas(Math.max(1, w || 1), Math.max(1, h || 1));
    return c;
  }

  // Cosmetic overlays are decoded from src/cosmetic-art.js when a hero first wears them.
  const lazy = (f) => f.startsWith('armor_a32/') || f.startsWith('cosmetics_a35/held/');
  async function loadArt() {
    const art = M.ART;
    const images = {};
    const pngs = art.assets.filter((a) => a.file.endsWith('.png') && !lazy(a.file));
    await Promise.all(pngs.map(async (a) => { images[a.file] = await loadOnce(a.file); }));
    for (const a of pngs) if (!images[a.file]) images[a.file] = fallbackFor(a.file, a, images);
    await Promise.all(art.fonts.map(async (f) => {
      try {
        const face = new FontFace(f.family, 'url(art/' + f.file + ')', { weight: String(f.weight) });
        await face.load();
        document.fonts.add(face);
      } catch (e) { console.warn('Mobyard: font ' + f.file + ' did not load, using a fallback font'); }
    }));
    return images;
  }

  function createRenderer(images) {
    const art = M.ART;
    const frame = makeCanvas(E.viewW, E.viewH);
    const ctx = frame.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    let view = makeCanvas(E.viewW, E.viewH), vctx = view.getContext('2d');
    let g2 = ctx;
    let layout = M.computeLayout(E.viewW, E.viewH, 1);
    let backdrop = null;

    const byFile = {};
    for (const a of art.assets) byFile[a.file] = a;
    const sprite = (file, set) => {
      const a = byFile[file] || set;
      const an = (a && a.anchor) || set.anchor;
      return { img: images[file], file, ax: an.x, ay: an.y, h: (a && a.height_offset) || 0 };
    };
    const facings = (set) => M.DIRS.map((d) => sprite(set.facings[d.name], set));
    const chars = {};
    for (const k of Object.keys(art.characters)) chars[k] = facings(art.characters[k]);
    const walk = {}, atk = {};
    for (const [k, set] of Object.entries(Object.assign({}, art.animations.walk, art.animations.walk_v2))) walk[k] = M.DIRS.map((d) => set.facings[d.name].map((f) => sprite(f, set)));
    for (const [k, set] of Object.entries(art.animations.attack)) atk[k] = facings(set);
    // MY-A10 replaces the skeleton's S-facing walk pair.
    for (const [k, set] of Object.entries(art.walk_a10 || {})) for (const [f, frames] of Object.entries(set.facings)) walk[k][M.dirIndex(f)] = frames.map((file) => ({ img: images[file], ax: set.anchor.x, ay: set.anchor.y, h: 0 }));
    const A8 = art.characters_a8;
    const mobShadow = {};
    for (const k of ['spider', 'ravager']) {
      chars[k] = facings(A8[k]);
      const ws = A8.animations.walk[k];
      walk[k] = M.DIRS.map((d) => ws.facings[d.name].map((f) => sprite(f, ws)));
      atk[k] = facings(A8.animations.attack[k]);
    }
    // MY-150: the spider's S and N walk.
    const A57 = art.spider_a57;
    for (const [f, frames] of Object.entries(A57.walk.facings)) walk.spider[M.dirIndex(f)] = frames.map((file) => sprite(file, A57));
    const pose = { ravager: { windup: facings(A8.animations.windup.ravager), charge: facings(A8.animations.charge.ravager) } };
    // MY-146: the Ravager's 4-frame walk and charge.
    const R56 = art.ravager_a56, loop56 = (s) => M.DIRS.map((d) => s.facings[d.name].map((f) => sprite(f, R56)));
    walk.ravager = loop56(R56.walk);
    const charge56 = loop56(R56.charge);
    // MY-155: the Hoglin's 4-frame charge.
    const R59 = art.hoglin_a59, charge59 = M.DIRS.map((d) => R59.charge.facings[d.name].map((f) => sprite(f, R59)));
    const A13 = art.characters_a13;
    const biomeMobs = Object.values(A13.roster).flatMap((r) => Object.values(r));
    for (const k of biomeMobs) {
      chars[k] = facings(A13[k]);
      const ws = A13.animations.walk[k];
      walk[k] = M.DIRS.map((d) => ws.facings[d.name].map((f) => sprite(f, ws)));
      atk[k] = facings(A13.animations.attack[k]);
      if (A13.animations.windup[k]) pose[k] = { windup: facings(A13.animations.windup[k]), charge: facings(A13.animations.charge[k]) };
    }
    const animSprite = (an, dir) => {
      if (an.set === 'ravager' && an.kind === 'charge') return charge56[dir][an.frame];
      if (an.set === 'hoglin' && an.kind === 'charge') return charge59[dir][an.frame];
      if (pose[an.set] && pose[an.set][an.kind]) return pose[an.set][an.kind][dir];
      if (an.kind === 'attack' && atk[an.set]) return atk[an.set][dir];
      if (an.kind === 'walk' && walk[an.set]) return walk[an.set][dir][an.frame];
      return chars[an.set][dir];
    };
    const steadySprite = (game, m) => { const d = M.Anim.drawn(game, m); return animSprite(d.pose, d.dir); };
    const PR = A13.projectiles;
    const shots = {};
    for (const [look, key] of [['fireball', 'blaze_fireball'], ['bullet', 'shulker_bullet'], ['beam', 'guardian_beam']]) {
      const p = PR[key];
      shots[look] = { frames: p.frames.map((f) => Object.assign(sprite(f, p), { h: p.height_offset })), every: M.ticks(p.frame_duration_s), p };
    }
    const arrows = facings(art.arrows);
    const bolts = facings(art.bolts);
    const poof = art.poof.frames.map((f) => sprite(f, art.poof));
    const explosion = art.explosion.frames.map((f) => sprite(f, art.explosion));
    const explosionBig = art.blast_a58.frames.map((f) => sprite(f, art.blast_a58));
    const spark = art.hit_spark ? sprite(art.hit_spark.file, art.hit_spark) : null;
    const tntS = sprite(art.tnt.tnt.file, art.tnt.tnt), tntLit = sprite(art.tnt.tnt_lit.file, art.tnt.tnt_lit);
    const pickupS = {};
    const bobPhase = new WeakMap();
    for (const k of ['sword', 'crossbow', 'tnt', 'ammo']) pickupS[k] = sprite(art.pickups[k].file, art.pickups[k]);
    pickupS.apple = sprite(art.pickups.golden_apple.file, art.pickups.golden_apple);
    for (const k of ['potion', 'dispenser']) pickupS[k] = sprite(art.pickups_a7[k].file, art.pickups_a7[k]);
    // MY-89: pre-scaled pickup sprites, drawn 1:1. The skin files are already tinted.
    const A41 = art.pickups_a41;
    for (const [k, e] of Object.entries(A41.pickups)) pickupS[k] = sprite(e.file, e);
    const skinPickupS = {};
    for (const [id, e] of Object.entries(A41.skins)) skinPickupS[id] = sprite(e.file, e);
    const chestF = A41.chest.frames.map((f) => sprite(f, A41.chest));
    const chestT = A41.chest.frame_durations_s.map((s) => M.ticks(s));
    const chestCycle = chestT.reduce((a, b) => a + b, 0);
    const scorchS = sprite(art.scorch.file, art.scorch);
    const PJ = art.potion.projectile;
    const potionF = PJ.frames.map((f) => sprite(f, PJ));
    const splashF = art.potion.splash.frames.map((f) => sprite(f, art.potion.splash));
    const lingerF = art.potion.splash_lingering.frames.map((f) => sprite(f, art.potion.splash_lingering));
    const A25 = art.heroes_a25, A26 = art.variants_a26;
    const heroSets = {};
    for (const id of ['steve'].concat(A25.order)) {
      const set = { chars: {}, walk: {}, atk: {} };
      for (const src of [A25[id], A26.heroes[id]]) {
        if (!src) continue;
        for (const [k, s] of Object.entries(src.characters)) set.chars[k] = facings(s);
        for (const [k, s] of Object.entries(src.animations.walk_v2)) set.walk[k] = M.DIRS.map((d) => s.facings[d.name].map((f) => sprite(f, s)));
        for (const [k, s] of Object.entries(src.animations.attack)) set.atk[k] = facings(s);
      }
      heroSets[id] = set;
    }
    const heroArt = (game) => A25[game.heroId] || null;
    const heroSprite = (game) => {
      const an = M.Anim.hero(game), dir = game.hero.facing, set = heroSets[game.heroId] || heroSets.steve;
      if (!set.chars[an.set]) return animSprite(an, dir);
      if (an.kind === 'attack' && set.atk[an.set]) return set.atk[an.set][dir];
      if (an.kind === 'walk' && set.walk[an.set]) return set.walk[an.set][dir][an.frame];
      return set.chars[an.set][dir];
    };
    const variantArt = (game, w) => { const v = M.Weapons.variantOf(game, w); return v ? A26[v] : null; };
    for (const k of A26.order) pickupS[k] = sprite(A26[k].pickup.file, A26[k].pickup);
    const tridents = facings(A26.trident.projectile);
    const swingF = M.DIRS.map((d) => A26.mace.swing.facings[d.name].map((f) => sprite(f, A26.mace.swing)));
    const WC = A26.windCharge;
    const windF = WC.projectile.frames.map((f) => sprite(f, WC.projectile));
    const gustF = WC.splash.frames.map((f) => sprite(f, WC.splash));
    const gustL = WC.splash_lingering.frames.map((f) => sprite(f, WC.splash_lingering));
    const dispS = sprite(art.dispenser.dispenser.file, art.dispenser.dispenser), dispF = sprite(art.dispenser.dispenser_fire.file, art.dispenser.dispenser_fire);
    // Blocks sharing a sort line draw as one pre-rendered strip.
    function bakeRows(list) {
      const rows = [];
      for (let i = 0; i < list.length;) {
        let j = i;
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        while (j < list.length && list[j].sort_y === list[i].sort_y) {
          const b = list[j++], im = images[b.sprite];
          x0 = Math.min(x0, b.screen.x); y0 = Math.min(y0, b.screen.y);
          x1 = Math.max(x1, b.screen.x + im.width); y1 = Math.max(y1, b.screen.y + im.height);
        }
        const c = makeCanvas(x1 - x0, y1 - y0), g = c.getContext('2d');
        for (let k = i; k < j; k++) g.drawImage(images[list[k].sprite], list[k].screen.x - x0, list[k].screen.y - y0);
        rows.push({ img: c, x: x0, y: y0, sort: list[i].sort_y });
        i = j;
      }
      return rows;
    }
    const scenes = {};
    for (const id of M.Arena.IDS) {
      const a = art.arenas[id] || art.arenas_a12[id];
      scenes[id] = {
        blocks: bakeRows(a.block_instances),
        floor: images[a.floor], full: images[a.full], edge: M.Surround.overlay(art, images, id),
      };
    }
    let sceneId = 'open';
    const P = art.screens.pieces;
    const piece = (k) => images[P[k].file];

    function oval(rx, ry) {
      const c = makeCanvas(rx * 2, ry * 2);
      const g = c.getContext('2d');
      g.fillStyle = 'rgba(0,0,0,0.38)';
      for (let y = 0; y < ry * 2; y++) for (let x = 0; x < rx * 2; x++) {
        const dx = (x + 0.5 - rx) / rx, dy = (y + 0.5 - ry) / ry;
        if (dx * dx + dy * dy <= 1) g.fillRect(x, y, 1, 1);
      }
      return c;
    }
    const shadow = oval(9, 4);
    const smallShadow = oval(6, 2);
    const heroShadow = {};
    for (const id of A25.order) heroShadow[id] = oval(A25[id].shadow.rx, A25[id].shadow.ry);
    for (const k of ['spider', 'ravager']) mobShadow[k] = oval(A8[k].shadow.rx, A8[k].shadow.ry);
    for (const k of biomeMobs) mobShadow[k] = oval(A13[k].shadow.rx, A13[k].shadow.ry);

    // Cosmetics: drawing only. Each recolor is built once and cached.
    const A32 = art.armor_a32, A33 = art.loadout_a33, A34 = art.pets_a34, A35 = art.cosmetics_a35;
    const rgb = (c) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
    const key3 = (r, g, b) => (r << 16) | (g << 8) | b;
    const tinted = new Map();
    const pending = new Set();
    const decoded = new Map();
    function fetchLazy(file) {
      if (decoded.has(file) || pending.has(file) || !M.COSMETIC_ART || !M.COSMETIC_ART[file]) return;
      pending.add(file);
      const s = atob(M.COSMETIC_ART[file]), b = new Uint8Array(s.length);
      for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
      createImageBitmap(new Blob([b], { type: 'image/png' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
        .then((im) => { decoded.set(file, im); pending.delete(file); }, () => pending.delete(file));
    }
    const warmed = new Set();
    function warm(hero, layer) {
      const k = hero + '|' + layer;
      if (warmed.has(k)) return;
      warmed.add(k);
      const poses = layer === 'weapon' ? A35.held.heroes[hero] : A32.heroes[hero];
      for (const P2 of Object.values(poses || {})) for (const F of Object.values(P2.frames)) for (const f of Object.values(F[layer])) if (f) fetchLazy(f);
    }
    function recolor(file, tag, fn) {
      const k = tag + '|' + file;
      let c = tinted.get(k);
      if (c) return c;
      const im = decoded.get(file);
      if (!im) { fetchLazy(file); return null; }
      c = makeCanvas(im.width, im.height);
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(im, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height), px = d.data;
      for (let i = 0; i < px.length; i += 4) if (px[i + 3]) fn(px, i);
      g.putImageData(d, 0, 0);
      tinted.set(k, c);
      return c;
    }
    // MY-153: the existing check, recolored once for the chosen card's badge.
    let darkCheck = null;
    function checkMark(file, color) {
      if (darkCheck) return darkCheck;
      const im = images[file], c = makeCanvas(im.width, im.height), g = c.getContext('2d');
      g.drawImage(im, 0, 0);
      g.globalCompositeOperation = 'source-in'; g.fillStyle = color; g.fillRect(0, 0, c.width, c.height);
      c.file = file;
      return (darkCheck = c);
    }
    const swaps = {};
    function swapped(file, tag, keys, pal) {
      const map = swaps[tag] || (swaps[tag] = new Map(keys.map((c, i) => [key3(...rgb(c)), rgb(pal[i])])));
      return recolor(file, tag, (px, i) => { const n = map.get(key3(px[i], px[i + 1], px[i + 2])); if (n) { px[i] = n[0]; px[i + 1] = n[1]; px[i + 2] = n[2]; } });
    }
    const RC = A35.recolor, keep = new Set(RC.keep.map((c) => key3(...rgb(c))));
    function skinned(file, tint, lit) {
      const T2 = RC.tints[tint], lo = rgb(T2.dark), hi = rgb(T2.light), W = RC.luminance;
      return recolor(file, 'skin' + tint + (lit ? 'L' : ''), (px, i) => {
        const L = (W.r * px[i] + W.g * px[i + 1] + W.b * px[i + 2]) / 255;
        if (L <= RC.min_luminance || keep.has(key3(px[i], px[i + 1], px[i + 2]))) return;
        const t = Math.min(1, L * RC.gain);
        for (let j = 0; j < 3; j++) {
          let v = Math.round(lo[j] + (hi[j] - lo[j]) * t);
          if (lit) v = Math.round(v + (255 - v) * RC.lit_mix);
          px[i + j] = v;
        }
      });
    }
    // Hero frame file -> its overlays.
    const overlays = new Map();
    for (const [hero, poses] of Object.entries(A32.heroes)) for (const [ps, P2] of Object.entries(poses)) for (const [fr, F] of Object.entries(P2.frames)) {
      const H2 = A35.held.heroes[hero] && A35.held.heroes[hero][ps], HF = H2 && H2.frames[fr];
      for (const [d, file] of Object.entries(F.hero)) overlays.set(file, { armor: F.armor[d], cape: F.cape[d], weapon: HF ? HF.weapon[d] : null, w: H2 ? H2.weapon : null });
    }
    const wear = (file, id) => { const I = A32.items[id]; return swapped(file, 'a32' + id, A32.recolor.keys, A32.recolor[I.layer][I.palette]); };
    const slotWeapon = (w) => M.Weapons.ORDER[A35.weapons[w].slot - 1];
    function layers(file, look) {
      const o = overlays.get(file), out = [];
      if (!o || !look) return out;
      const add = (c) => { if (c) out.push(c); };
      if (look.armor && o.armor) add(wear(o.armor, look.armor));
      if (look.cape && o.cape) add(wear(o.cape, look.cape));
      const sk = o.weapon && look.skins && look.skins[slotWeapon(o.w)];
      if (sk) { const t = A35.skins[sk].tint; add(swapped(o.weapon, 'held' + t, A35.held.keys, A35.held.palettes[t])); }
      return out;
    }
    function warmSkins() {
      if (warmed.has('skins')) return;
      warmed.add('skins');
      for (const R of Object.values(roles)) for (const f of R.keys()) fetchLazy(f);
    }
    const roles = {};
    for (const [w, W2] of Object.entries(A35.weapons)) {
      roles[w] = new Map();
      for (const [r, list] of Object.entries(W2.sprites)) for (const f of list) roles[w].set(f, r);
    }
    const skinCache = new Map();
    function skinImg(look, w, file) {
      const W2 = A35.weapons[w];
      const sk = look && W2 && look.skins[slotWeapon(w)];
      if (!sk) return images[file];
      const r = roles[w].get(file);
      return r ? skinned(file, A35.skins[sk].tint, r === 'placed_lit') || images[file] : images[file];
    }
    function skinS(look, w, s) {
      if (!look || !look.skins[slotWeapon(w)]) return s;
      const k = look.skins[slotWeapon(w)] + '|' + w + '|' + s.file;
      let c = skinCache.get(k);
      if (!c) {
        const img = skinImg(look, w, s.file);
        if (img === s.img) return s;
        c = Object.assign({}, s, { img }); skinCache.set(k, c);
      }
      return c;
    }
    const pets = {};
    for (const id of A34.order) {
      const P2 = A34.pets[id];
      pets[id] = { idle: facings(P2.idle), walk: M.DIRS.map((d) => P2.walk.facings[d.name].map((f) => sprite(f, P2.walk))), every: P2.walk.frame_duration_s * E.tickHz, fly: P2.movement === 'fly', shadow: oval(P2.shadow.rx, P2.shadow.ry) };
    }
    const poofs = {};
    for (const [id, P2] of Object.entries(A35.poofs)) poofs[id] = P2.frames.map((f) => sprite(f, P2));
    const hFull = images[art.hud.heart_full], hEmpty = images[art.hud.heart_empty], hHalf = images[art.hud.heart_half];

    // Crisp pixel text: rasterize once and threshold the alpha.
    const textCache = new Map();
    function textBitmap(str, font, size, color) {
      const key = font + '|' + size + '|' + color + '|' + str;
      let b = textCache.get(key);
      if (b) return b;
      const css = (font === 'skb' ? '700 ' : '400 ') + size + 'px "' + (font === 'ps' ? 'Mobyard Press' : 'Mobyard Silk') + '"';
      if (art.pct_a52 && String(str).includes('%')) {
        b = pctBitmap(String(str), font, size, color, css);
        if (textCache.size > 800) textCache.clear();
        textCache.set(key, b);
        return b;
      }
      const probe = makeCanvas(1, 1).getContext('2d');
      probe.font = css;
      const adv = Math.round(probe.measureText(str).width);
      const w = Math.ceil(probe.measureText(str).width) + 2;
      const h = size + 4;
      const c = makeCanvas(w, h);
      const g = c.getContext('2d', { willReadFrequently: true });
      g.font = css;
      g.textBaseline = 'alphabetic';
      g.fillStyle = '#fff';
      g.fillText(str, 0, size + 1);
      let data;
      try { data = g.getImageData(0, 0, w, h); } catch (e) { data = null; }
      let top = h, bottom = -1, right = -1, left = w;
      if (data) {
        const px = data.data;
        const r = parseInt(color.slice(1, 3), 16), gg = parseInt(color.slice(3, 5), 16), bl = parseInt(color.slice(5, 7), 16);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          if (px[i + 3] >= 128) {
            px[i] = r; px[i + 1] = gg; px[i + 2] = bl; px[i + 3] = 255;
            if (y < top) top = y; if (y > bottom) bottom = y; if (x > right) right = x; if (x < left) left = x;
          } else px[i + 3] = 0;
        }
        g.putImageData(data, 0, 0);
      } else {
        g.clearRect(0, 0, w, h); g.fillStyle = color; g.fillText(str, 0, size + 1);
        top = 1; bottom = size; right = w - 3;
      }
      b = { c, top, left: left === w ? 0 : left, adv, h: Math.max(1, bottom - top + 1), w: right + 1 };
      if (textCache.size > 800) textCache.clear();
      textCache.set(key, b);
      return b;
    }
    // MY-138: the % bitmap for a font and size; other sizes scale the nearest one by a whole factor.
    function pctGlyph(font, size) {
      const P = art.pct_a52, f = font === 'ps' ? 'ps' : 'skb';
      if (P[f + size]) return { g: P[f + size], k: 1 };
      let best = null;
      for (const key of Object.keys(P)) {
        if (!key.startsWith(f)) continue;
        const base = +key.slice(f.length), k = Math.max(1, Math.round(size / base)), miss = Math.abs(base * k - size);
        if (!best || miss < best.miss || (miss === best.miss && k < best.k)) best = { g: P[key], k, miss };
      }
      return best;
    }
    // Draws a string in segments around each %. top and h come from the other glyphs, so the line keeps its baseline.
    function pctBitmap(str, font, size, color, css) {
      const { g: G, k } = pctGlyph(font, size), step = G.advance * k, gw = G.rows[0].length * k, gh = G.rows.length * k;
      const probe = makeCanvas(1, 1).getContext('2d');
      probe.font = css;
      const parts = str.split('%'), marks = [];
      let pen = 0;
      const xs = parts.map((p, i) => { const x = pen; pen += probe.measureText(p).width; if (i < parts.length - 1) { marks.push(Math.round(pen) + G.left * k); pen += step; } return x; });
      const adv = Math.round(pen), w = Math.ceil(pen) + 2, pad = Math.max(0, -G.top * k) + size, h = pad + size + 4 + gh;
      const c = makeCanvas(w, h), g = c.getContext('2d', { willReadFrequently: true });
      c.line = str; // the whole string, since it is drawn in segments
      const paint = (ctx, ink) => { ctx.font = css; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = ink; parts.forEach((p, i) => { if (p) ctx.fillText(p, xs[i], pad + size + 1); }); };
      const ink = (ctx, cw) => {
        const data = ctx.getImageData(0, 0, cw, h), px = data.data;
        let top = h, bottom = -1, right = -1, left = cw;
        for (let y = 0; y < h; y++) for (let x = 0; x < cw; x++) if (px[(y * cw + x) * 4 + 3] >= 128) {
          if (y < top) top = y; if (y > bottom) bottom = y; if (x > right) right = x; if (x < left) left = x;
        }
        return { data, px, top, bottom, right, left };
      };
      paint(g, '#fff');
      let m = null, cap = null;
      try {
        m = ink(g, w);
        const ref = makeCanvas(size * 2 + 2, h).getContext('2d', { willReadFrequently: true });
        ref.font = css; ref.textBaseline = 'alphabetic'; ref.fillStyle = '#fff'; ref.fillText('H', 0, pad + size + 1);
        cap = ink(ref, size * 2 + 2);
      } catch (e) { m = null; }
      let top, bottom, left, right;
      if (m) {
        const r = parseInt(color.slice(1, 3), 16), gg = parseInt(color.slice(3, 5), 16), bl = parseInt(color.slice(5, 7), 16), px = m.px;
        for (let i = 0; i < px.length; i += 4) { if (px[i + 3] >= 128) { px[i] = r; px[i + 1] = gg; px[i + 2] = bl; px[i + 3] = 255; } else px[i + 3] = 0; }
        g.putImageData(m.data, 0, 0);
        const own = m.bottom >= 0, src = own ? m : cap;
        top = src.top; bottom = src.bottom;
        if (cap.bottom < 0) cap = { top };
        left = Math.min(own ? m.left : w, marks[0]); right = Math.max(m.right, marks[marks.length - 1] + gw - 1);
      } else {
        g.clearRect(0, 0, w, h); paint(g, color);
        top = pad + 1; bottom = pad + size; cap = { top }; left = 0; right = w - 3;
      }
      const y0 = cap.top + G.top * k;
      g.fillStyle = color;
      for (const x0 of marks) G.rows.forEach((row, y) => { for (let x = 0; x < row.length; x++) if (row[x] === '#') g.fillRect(x0 + x * k, y0 + y * k, k, k); });
      return { c, top, left, adv, h: Math.max(1, bottom - top + 1), w: right + 1 };
    }
    function text(str, x, y, font, size, color, align) {
      const b = textBitmap(str, font, size, color);
      let dx = x;
      if (align === 'center') dx = Math.round(x - b.w / 2);
      else if (align === 'right') dx = x - b.w;
      g2.drawImage(b.c, Math.round(dx), Math.round(y - b.top));
      return b;
    }


    // Text placed by the art manifest's glyph box (1 px padding around the glyphs).
    function glyph(str, x, y, t) {
      const font = t.font.includes('MobyardPress') ? 'ps' : 'skb';
      const b = textBitmap(str, font, t.size, t.color);
      const left = t.align === 'center' ? x - Math.floor((b.adv + 2) / 2) : t.align === 'right' ? x - (b.adv + 2) : x;
      const px = Math.round(left + 1), py = Math.round(y + 1 - b.top);
      if (t.outline) {
        const o = textBitmap(str, font, t.size, t.outline);
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) g2.drawImage(o.c, px + dx, py + dy);
      }
      g2.drawImage(b.c, px, py);
    }
    function outlined(str, x, y, font, size, color, align) {
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [-1, 1], [1, -1]]) text(str, x + dx, y + dy, font, size, INK, align);
      return text(str, x, y, font, size, color, align);
    }
    function nine(img, x, y, w, h, s = 2) {
      const iw = img.width, ih = img.height;
      const xs = [[0, s, x, s], [s, iw - 2 * s, x + s, w - 2 * s], [iw - s, s, x + w - s, s]];
      const ys = [[0, s, y, s], [s, ih - 2 * s, y + s, h - 2 * s], [ih - s, s, y + h - s, s]];
      for (const [sx, sw, dx, dw] of xs) for (const [sy, sh, dy, dh] of ys) if (dw > 0 && dh > 0) g2.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
    }
    // 9-slice with separate insets { left, top, right, bottom }.
    function slice(img, x, y, w, h, i) {
      const iw = img.width, ih = img.height;
      const xs = [[0, i.left, x, i.left], [i.left, iw - i.left - i.right, x + i.left, w - i.left - i.right], [iw - i.right, i.right, x + w - i.right, i.right]];
      const ys = [[0, i.top, y, i.top], [i.top, ih - i.top - i.bottom, y + i.top, h - i.top - i.bottom], [ih - i.bottom, i.bottom, y + h - i.bottom, i.bottom]];
      for (const [sx, sw, dx, dw] of xs) for (const [sy, sh, dy, dh] of ys) if (sw > 0 && sh > 0 && dw > 0 && dh > 0) g2.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
    }
    function panel(x0, y0, x1, y1, fill, edge) {
      const w = x1 - x0 + 1, h = y1 - y0 + 1;
      if (!fill) { nine(piece('panel_9slice'), x0, y0, w, h); return; }
      g2.fillStyle = '#0a080c'; g2.fillRect(x0, y0, w, h);
      g2.fillStyle = edge || EDGE; g2.fillRect(x0 + 1, y0 + 1, w - 2, h - 2);
      g2.fillStyle = fill; g2.fillRect(x0 + 2, y0 + 2, w - 4, h - 4);
    }

    function drawSprite(s, wx, wy, to = ctx) {
      const p = M.project(wx, wy, s.h);
      to.drawImage(s.img, Math.round(p.x - s.ax), Math.round(p.y - s.ay));
    }
    function drawShadow(img, wx, wy) {
      const p = M.project(wx, wy, 0);
      ctx.drawImage(img, Math.round(p.x + 2 - img.width / 2), Math.round(p.y + 1 - img.height / 2));
    }
    const A22 = art.elites_a22, A23 = art.pearl_a23;
    const stamp = (file, an, x, y) => ctx.drawImage(images[file], Math.round(x - an.x), Math.round(y - an.y));
    // MY-107: one white silhouette per frame, made on first use.
    const silhouettes = new Map();
    function silhouette(s) {
      let c = silhouettes.get(s.img);
      if (!c) {
        c = makeCanvas(s.img.width, s.img.height);
        const o = c.getContext('2d');
        o.drawImage(s.img, 0, 0); o.globalCompositeOperation = 'source-in'; o.fillStyle = '#ffffff'; o.fillRect(0, 0, c.width, c.height);
        c.file = 'flash:' + s.file;
        silhouettes.set(s.img, c);
      }
      return c;
    }
    function drawActor(a) {
      if (a.elite) {
        const R = A22.glow[a.elite.ring], p = M.project(a.x, a.y, 0);
        stamp(R.frames[Math.floor(a.elite.t / R.frame_duration_s) % R.frames.length], R.anchor, p.x, p.y);
      }
      if (a.draw) a.draw(); else drawSprite(a.s, a.x, a.y);
      if (a.flash) {
        const p = M.project(a.x, a.y, a.s.h);
        ctx.globalAlpha = M.Fx.FEEL.flashAlpha;
        ctx.drawImage(silhouette(a.s), Math.round(p.x - a.s.ax), Math.round(p.y - a.s.ay));
        ctx.globalAlpha = 1;
      }
      if (a.layers && a.layers.length) {
        const p = M.project(a.x, a.y, a.s.h), x = Math.round(p.x - a.s.ax), y = Math.round(p.y - a.s.ay);
        for (const l of a.layers) ctx.drawImage(l, x, y);
      }
      if (a.fx) drawStatus(a);
      if (a.elite) {
        const T2 = A22.traits[a.elite.trait], p = M.project(a.x, a.y, 0), o = a.elite.mark;
        stamp(T2.file, T2.anchor, p.x + o.x, p.y + o.y);
      }
    }
    const A20 = art.status_a20;
    const clampN = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    function drawStatus(a) {
      const p = M.project(a.x, a.y, 0), s = a.fx.s;
      const hw = clampN(s.img.width * 0.25, 6, 22), bh = clampN(s.ay * 0.8, 14, 56);
      for (const q of a.fx.list) {
        const F = A20.effects[q.kind], em = F.emit, o = em.offsets[q.slot % em.offsets.length];
        const t = q.age / E.tickHz, life = q.life / E.tickHz, endAt = life * (1 - F.end_fraction);
        let f = F.end_frame;
        if (t < endAt) f = F.loop ? (Math.floor(t / F.frame_duration_s) + q.seed) % F.end_frame : Math.min(F.end_frame - 1, Math.floor(t / endAt * F.end_frame));
        const x = o.x * (hw + 2) + q.jx + em.velocity.x * t + em.sway.amplitude * Math.sin(2 * Math.PI * em.sway.hz * t + q.seed);
        const y = -o.y * bh + q.jy + em.velocity.y * t;
        ctx.drawImage(images[F.frames[f]], Math.round(p.x + x - F.anchor.x), Math.round(p.y + y - F.anchor.y));
      }
    }
    function drawBeam(p, f) {
      const B = shots.beam.p, a = M.project(p.x0, p.y0, B.height_offset), b = M.project(p.x, p.y, B.height_offset);
      const L = Math.hypot(b.x - a.x, b.y - a.y), tw = B.frame_size.w, th = B.frame_size.h;
      ctx.save();
      ctx.translate(Math.round(a.x), Math.round(a.y));
      ctx.rotate(Math.atan2(b.y - a.y, b.x - a.x));
      for (let s = 0; s < L; s += tw) {
        const w = Math.min(tw, Math.ceil(L - s));
        ctx.drawImage(f.img, 0, 0, w, th, s, -B.anchor.y, w, th);
      }
      ctx.restore();
      const end = images[B.end.file];
      for (const q of [a, b]) ctx.drawImage(end, Math.round(q.x - B.end.anchor.x), Math.round(q.y - B.end.anchor.y));
    }
    const A28 = art.hazards_a28, A29 = art.boss_attacks_a29;
    const skulls = facings(A29.wither.skull);
    const impactF = A29.wither.impact.frames.map((f) => sprite(f, A29.wither.impact));
    const moteF = A29.enderDragon.mote.frames.map((f) => sprite(f, A29.enderDragon.mote));
    const chargeF = A29.elderGuardian.charge.frames.map((f) => sprite(f, A29.elderGuardian.charge));
    const loop = (S, t) => images[S.frames[Math.floor(t / S.frame_duration_s) % S.frames.length]];
    function strip(S, img, L) {
      const tw = S.frame_size.w, th = S.frame_size.h;
      for (let s = 0; s < L; s += tw) {
        const w = Math.min(tw, Math.ceil(L - s));
        ctx.drawImage(img, 0, 0, w, th, s, -S.anchor.y, w, th);
      }
    }
    function drawLine(S, x0, y0, x1, y1, t) {
      const a = M.project(x0, y0, S.height_offset), b = M.project(x1, y1, S.height_offset);
      ctx.save();
      ctx.translate(Math.round(a.x), Math.round(a.y));
      ctx.rotate(Math.atan2(b.y - a.y, b.x - a.x));
      strip(S, loop(S, t), Math.hypot(b.x - a.x, b.y - a.y));
      ctx.restore();
      if (S.end) stamp(S.end.file, S.end.anchor, b.x, b.y);
      if (S.start_cap) { stamp(S.start_cap.file, S.start_cap.anchor, a.x, a.y); stamp(S.end_cap.file, S.end_cap.anchor, b.x, b.y); }
    }
    function drawFloorStrip(S, p, t) {
      if (p.len <= 0) return;
      ctx.save();
      ctx.transform(1, 0, 0, E.projY, 0, E.projTop);
      ctx.translate(p.x0, p.y0);
      ctx.rotate(Math.atan2(p.uy, p.ux));
      strip(S, loop(S, t), p.len);
      if (S.end) ctx.drawImage(images[S.end.file], Math.round(p.len - S.end.anchor.x), -S.end.anchor.y);
      ctx.restore();
    }
    function drawHazards(game) {
      const t = game.tick / E.tickHz, D = A29.enderDragon;
      for (const c of game.hazards.cells) {
        const T2 = A28.types[c.type], F = T2.variants[c.variant].frames;
        const f = F.length > 1 ? Math.floor(t / T2.frame_duration_s + c.phase) % F.length : 0;
        ctx.drawImage(images[F[f]], c.cx * 16, E.projTop + c.cy * 12);
      }
      for (const m of game.mobs) {
        if (!m.pattern || m.kind !== 'ender_dragon') continue;
        if (m.mode === 'windup') {
          const p = m.pattern;
          drawFloorStrip(D.lane, Object.assign({}, p, { len: M.Hazards.clip(game, p.x0, p.y0, p.ux, p.uy, D.lane.max_length_u) }), t);
        } else if (m.mode === 'charge') drawFloorStrip(D.trail, M.Hazards.trailOf(m), t);
      }
      for (const e of game.effects) if (e.kind === 'dragonTrail') {
        ctx.globalAlpha = Math.max(0, 1 - e.age / e.life);
        drawFloorStrip(D.trail, e, t);
        ctx.globalAlpha = 1;
      }
    }
    function drawScene(actors, withEdge, id = 'open', scorches, game) {
      const { floor, blocks, edge } = scenes[id];
      ctx.drawImage(floor, 0, 0);
      if (withEdge) ctx.drawImage(edge.img, edge.x, edge.y);
      if (game && game.hazards) drawHazards(game);
      if (scorches) {
        for (const s of scorches) { ctx.globalAlpha = Math.max(0, 1 - s.age / s.life); drawSprite(scorchS, s.x, s.y); }
        ctx.globalAlpha = 1;
      }
      for (const a of actors) if (a.shadow) drawShadow(a.shadow, a.x, a.y);
      actors.sort((p, q) => p.y - q.y || p.order - q.order);
      let i = 0;
      for (const b of blocks) {
        while (i < actors.length && actors[i].y < b.sort) drawActor(actors[i++]);
        ctx.drawImage(b.img, b.x, b.y);
      }
      while (i < actors.length) drawActor(actors[i++]);
    }

    function buildBackdrop() {
      backdrop = makeCanvas(layout.viewW, layout.viewH);
      const b = backdrop.getContext('2d');
      b.imageSmoothingEnabled = false;
      const edge = scenes[sceneId].edge;
      M.Surround.draw(b, art, images, layout, sceneId);
      b.drawImage(edge.img, layout.arenaX + edge.x, layout.arenaY + edge.y);
    }
    function resize(l) {
      layout = l;
      view = makeCanvas(l.viewW, l.viewH);
      vctx = view.getContext('2d');
      vctx.imageSmoothingEnabled = false;
      buildBackdrop();
    }

    function pickupActors(game, look, actors) {
      for (const p of game.pickups) {
        if (M.Pickups.blinking(p) && Math.floor(p.age / 8) % 2 === 1) continue;
        const wk = p.kind === 'weapon' ? (M.Weapons.variantOf(game, p.weapon) || p.weapon) : null;
        const s = p.kind === 'chest' ? chestF[p.age % chestCycle < chestT[0] ? 0 : 1]
          : wk && A41.pickups[wk] ? ((look && look.skins && skinPickupS[look.skins[slotWeapon(wk)]]) || pickupS[wk])
          : wk ? skinS(look, wk, pickupS[wk]) : pickupS[p.kind];
        let ph = bobPhase.get(p);
        if (ph === undefined) { ph = Math.random() * 2 * Math.PI; bobPhase.set(p, ph); }
        actors.push({ s: Object.assign({}, s, { h: (s.h || 0) + M.Pickups.bob(p.age / E.tickHz, ph) }), x: p.x, y: p.y, order: -1 });
      }
      return actors;
    }
    // The game's pickup path alone, onto a given context (used by tools/pixel-test.mjs).
    function drawPickups(game, to) {
      return pickupActors(game, game.look || null, []).map((a) => {
        drawSprite(a.s, a.x, a.y, to);
        const p = M.project(a.x, a.y, a.s.h);
        return { file: a.s.file, x: Math.round(p.x - a.s.ax), y: Math.round(p.y - a.s.ay) };
      });
    }

    function drawGame(game, marks = false, feel = null) {
      const actors = [];
      const h = game.hero;
      const blinkOff = h.protection > 0 && !(game.variety && game.variety.pearl && game.variety.pearl.guard) && game.state === 'playing' && Math.floor(h.protection / 5) % 2 === 1;
      let fx = null;
      const SV = game.variety || game.hazards;
      if (SV && SV.particles.length) {
        fx = new Map();
        for (const q of SV.particles) { const l = fx.get(q.actor); if (l) l.push(q); else fx.set(q.actor, [q]); }
      }
      const withFx = (a, who) => { const l = fx && fx.get(who); if (l) { fx.delete(who); a.fx = { s: a.s, list: l }; } return a; };
      const hs1 = heroSprite(game), look = game.look || null;
      if (look) {
        if (look.armor) warm(game.heroId, 'armor');
        if (look.cape) warm(game.heroId, 'cape');
        if (Object.keys(look.skins).length) { warm(game.heroId, 'weapon'); warmSkins(); }
      }
      if (!blinkOff) actors.push(withFx({ s: hs1, layers: look ? layers(hs1.file, look) : null, x: h.x, y: h.y, shadow: heroShadow[game.heroId] || shadow, order: 1 }, h));
      else if (fx && fx.has(h)) { actors.push({ draw: () => {}, fx: { s: hs1, list: fx.get(h) }, x: h.x, y: h.y, order: 1 }); fx.delete(h); }
      if (look && look.pet) {
        const q = look.pet, P2 = pets[q.id], W2 = P2.walk[q.facing];
        const s = P2.fly ? W2[Math.floor(game.tick / P2.every) % W2.length] : q.moving ? W2[Math.floor(q.walk / P2.every) % W2.length] : P2.idle[q.facing];
        actors.push({ s, x: q.x, y: q.y, shadow: P2.shadow, order: 0 });
      }
      const tf = M.ticks(M.TUNING.tnt.flash);
      for (const m of game.mobs) {
        const pose = M.Anim.mob(m);
        const a = withFx({ s: m.type === 'skeleton' ? steadySprite(game, m) : animSprite(pose, m.facing), x: m.x, y: m.y, shadow: mobShadow[m.kind] || shadow, order: 0 }, m);
        if (feel && pose.set !== 'creeper_flash' && feel.flashing(m)) a.flash = true;
        if (m.elite) {
          const info = A22.mobs[m.kind];
          a.elite = { trait: m.elite, t: game.tick / E.tickHz, ring: info ? info.ring : A22.fallback.ring, mark: info ? info.mark_offset : { x: 0, y: -a.s.ay - 3 } };
        }
        actors.push(a);
        if (m.pattern && m.kind === 'elder_guardian' && m.mode === 'windup') {
          const p = m.pattern, prog = 1 - m.windup / p.total, G = A29.elderGuardian;
          const len = M.Hazards.clip(game, p.x0, p.y0, p.ux, p.uy, G.aim_line.max_length_u), x1 = p.x0 + p.ux * len, y1 = p.y0 + p.uy * len;
          actors.push({ draw: () => drawLine(G.aim_line, p.x0, p.y0, x1, y1, game.tick / E.tickHz), x: m.x, y: Math.max(p.y0, y1) + 0.5, order: 2 });
          actors.push({ s: chargeF[Math.min(4, Math.floor(prog * 5))], x: m.x, y: m.y + 0.01, order: 1 });
        }
      }
      if (game.hazards) {
        const B = A29.elderGuardian.beam;
        for (const b of game.hazards.beams) actors.push({ draw: () => {
          ctx.globalAlpha = Math.min(1, (b.life - b.age) / M.ticks(0.1));
          drawLine(B, b.x0, b.y0, b.x1, b.y1, b.age / E.tickHz);
          ctx.globalAlpha = 1;
        }, x: b.x1, y: Math.max(b.y0, b.y1) + 0.5, order: 2 });
        for (const o of game.hazards.motes) actors.push({ s: moteF[Math.min(moteF.length - 1, Math.floor(o.age / o.life * moteF.length))], x: o.x, y: o.y, order: 3 });
      }
      if (fx) for (const [m, l] of fx) actors.push({ draw: () => {}, fx: { s: m.type === 'skeleton' ? steadySprite(game, m) : animSprite(M.Anim.mob(m), m.facing), list: l }, x: m.x, y: m.y, order: 0 });
      for (const t of game.tnt) {
        const on = t.lit && Math.floor(t.litAge / tf) % 2 === 0;
        const ts = on ? tntLit : tntS;
        actors.push({ s: t.fixed ? ts : skinS(look, 'tnt', ts), x: t.x, y: t.y, order: -1 });
      }
      for (const d of game.dispensers) actors.push({ s: skinS(look, 'dispenser', d.flash > 0 ? dispF : dispS), x: d.x, y: d.y, order: -1 });
      for (const p of game.potions) {
        const t = p.age / p.life;
        const F = p.knockback ? windF : potionF;
        const f = skinS(look, p.knockback ? 'windCharge' : 'potion', F[Math.floor(p.age / E.tickHz / PJ.frame_duration_s) % F.length]);
        actors.push({ s: Object.assign({}, f, { h: 12 * (1 - t) + 24 * 4 * t * (1 - t) }), x: p.x, y: p.y, shadow: smallShadow, order: 2 });
      }
      pickupActors(game, look, actors);
      if (marks) for (const k of M.Fx.markers(game)) {
        const s = pickupActors({ pickups: [k.p], variants: game.variants }, look, [])[0].s, q = M.project(k.p.x, k.p.y, s.h || 0);
        actors.push({ draw: () => stamp(k.file, k.anchor, q.x, q.y - s.ay + k.dy), x: k.p.x, y: k.p.y + 0.5, order: 4 });
      }
      for (const p of game.projectiles) {
        if (p.kind === 'skull') { actors.push({ s: skulls[p.dir], x: p.x, y: p.y, order: 2 }); continue; }
        const sh = p.look && shots[p.look];
        if (sh) {
          const f = sh.frames[Math.floor(game.tick / sh.every) % sh.frames.length];
          if (p.look === 'beam') actors.push({ draw: () => drawBeam(p, f), x: p.x, y: Math.max(p.y, p.y0) + 0.5, order: 2 });
          else actors.push({ s: f, x: p.x, y: p.y, order: 2 });
          continue;
        }
        const ps = (p.kind === 'bolt' ? bolts : p.kind === 'trident' ? tridents : arrows)[p.dir];
        const pw = p.owner === 'hero' ? (p.kind === 'trident' ? 'trident' : p.weapon) : null;
        actors.push({ s: pw && roles[pw] ? skinS(look, pw, ps) : ps, x: p.x, y: p.y, order: 2 });
      }
      for (const e of game.effects) {
        if (e.kind === 'pearlDepart' || e.kind === 'pearlArrive') {
          const B = A23.teleport[e.kind === 'pearlDepart' ? 'depart' : 'arrive'];
          const f = Math.min(B.frames.length - 1, Math.floor(e.age / e.life * B.frames.length));
          actors.push({ draw: () => { const p = M.project(e.x, e.y, 0); stamp(B.frames[f], B.anchor, p.x, p.y); }, x: e.x, y: e.y, order: 3 });
          continue;
        }
        if (e.kind === 'dragonTrail') continue;
        if (e.kind === 'skullImpact') { actors.push({ s: impactF[Math.min(impactF.length - 1, Math.floor(e.age / e.life * impactF.length))], x: e.x, y: e.y, order: 3 }); continue; }
        if (e.kind === 'spark') { if (spark) actors.push({ s: spark, x: e.x, y: e.y + 0.5, order: 4 }); continue; }
        if (e.kind === 'maceSwing') {
          const F = swingF[e.dir];
          actors.push({ s: skinS(look, 'mace', F[Math.min(F.length - 1, Math.floor(e.age / e.life * F.length))]), x: h.x, y: h.y, order: 3 });
          continue;
        }
        const frames = e.wind ? (e.radius > WC.splash.radius_u ? gustL : gustF) : e.kind === 'explosion' ? (e.radius > M.TUNING.tnt.radius ? explosionBig : explosion) : e.kind === 'splash' ? (e.radius > art.potion.splash.radius_u ? lingerF : splashF) : e.mob && look && look.poof ? poofs[look.poof] : poof;
        const f = Math.min(frames.length - 1, Math.floor(e.age / e.life * frames.length));
        actors.push({ s: e.kind === 'splash' ? skinS(look, e.wind ? 'windCharge' : 'potion', frames[f]) : frames[f], x: e.x, y: e.y, shadow: e.kind === 'poof' ? smallShadow : null, order: 3 });
      }
      drawScene(actors, true, game.arenaId, game.scorches, game);
      if (feel) for (const f of feel.bursts()) drawSprite(sprite(f, art.combo_a42.milestone_burst), h.x, h.y);
    }
    // The shaken world stays inside the arena; its edge pixels fill the strip it leaves.
    function drawWorld(s) {
      const X = layout.arenaX, Y = layout.arenaY, W = frame.width, H = frame.height;
      if (!s || !s.amp) { vctx.drawImage(frame, X, Y); return; }
      const dx = s.x, dy = s.y, ax = Math.abs(dx), ay = Math.abs(dy), w = W - ax, h = H - ay;
      const sx = dx < 0 ? ax : 0, sy = dy < 0 ? ay : 0, tx = X + (dx > 0 ? ax : 0), ty = Y + (dy > 0 ? ay : 0);
      vctx.drawImage(frame, sx, sy, w, h, tx, ty, w, h);
      const ex = dx > 0 ? 0 : W - 1, ey = dy > 0 ? 0 : H - 1, gx = dx > 0 ? X : X + w, gy = dy > 0 ? Y : Y + h;
      if (ax) vctx.drawImage(frame, ex, sy, 1, h, gx, ty, ax, h);
      if (ay) vctx.drawImage(frame, sx, ey, w, 1, tx, gy, w, ay);
      if (ax && ay) vctx.drawImage(frame, ex, ey, 1, 1, gx, gy, ax, ay);
    }

    const ammoText = (game) => { const a = game.inventory[game.hero.weapon].ammo; return a === Infinity ? '∞' : String(a); };
    const infCache = {};
    function infinity(color) {
      if (infCache[color]) return infCache[color];
      const G = M.Hud.INFINITY, c = makeCanvas(G[0].length, G.length), g = c.getContext('2d');
      g.fillStyle = color;
      G.forEach((row, y) => { for (let x = 0; x < row.length; x++) if (row[x] === '#') g.fillRect(x, y, 1, 1); });
      return (infCache[color] = { c, left: 0, top: 0, w: c.width, h: c.height });
    }
    const tagCache = new Map();
    function tagBitmap(str, fill) {
      const key = str + '|' + fill;
      let c = tagCache.get(key);
      if (c) return c;
      const T = M.Hud.TAG;
      const b = str === '∞' ? infinity(T.text) : textBitmap(str, 'skb', 8, T.text);
      const gw = b.w - b.left, gh = Math.max(b.h, T.glyph), size = M.Hud.tagSize(gw, gh), iw = size.w - 2;
      const inner = makeCanvas(size.w, size.h), g = inner.getContext('2d');
      g.drawImage(b.c, b.left, b.top, gw, b.h, 1 + Math.floor((iw - gw) / 2), 1, gw, b.h);
      const bx = 1 + Math.floor((iw - T.bar) / 2), by = 1 + gh + 2;
      g.fillStyle = T.empty; g.fillRect(bx, by, T.bar, 1);
      if (fill > 0) { g.fillStyle = T.fill; g.fillRect(bx, by, fill, 1); }
      const ink = makeCanvas(size.w, size.h), k = ink.getContext('2d');
      k.drawImage(inner, 0, 0);
      k.globalCompositeOperation = 'source-in';
      k.fillStyle = T.ink; k.fillRect(0, 0, size.w, size.h);
      c = makeCanvas(size.w, size.h);
      const o = c.getContext('2d');
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) o.drawImage(ink, dx, dy);
      o.drawImage(inner, 0, 0);
      if (tagCache.size > 400) tagCache.clear();
      tagCache.set(key, c);
      return c;
    }

    const HE = art.hud_edge;
    const hudOrder = ['hero_tag', ...HE.order.filter((n) => n !== 'hero_tag')];
    const H9 = art.hud_a9.pieces;
    const layer = makeCanvas(512, 64), lctx = layer.getContext('2d');
    lctx.imageSmoothingEnabled = false;
    // Draw a panel into a scratch layer so a faded panel fades as one piece.
    function faded(rect, heroBox, paint) {
      const a = M.Hud.panelAlpha(rect, heroBox);
      if (a === 1) { paint(rect.x, rect.y); return; }
      const prev = g2;
      lctx.clearRect(0, 0, layer.width, layer.height);
      g2 = lctx; paint(0, 0); g2 = prev;
      g2.globalAlpha = a;
      g2.drawImage(layer, 0, 0, rect.w, rect.h, rect.x, rect.y, rect.w, rect.h);
      g2.globalAlpha = 1;
    }
    function drawHotbar(game, x, y, fx) {
      const p = H9.hotbar, B = M.Fx.BAR, F = M.Fx.LOOK, EM = art.combo_a42.empty_mark;
      g2.drawImage(images[p.file], x, y);
      for (const s of M.Hud.hotbarSlots(p)) {
        const st = M.Hud.slotState(game, s.weapon), ss = p.slot_states[st];
        g2.drawImage(images[ss.file], x + s.x, y + s.y);
        const va = variantArt(game, s.weapon), ic = va ? Object.assign({}, va.hotbar_icon, { x: va.hotbar_icon.x + s.dx, y: va.hotbar_icon.y + s.dy }) : s.icon;
        const am = fx ? M.Fx.ammo(game, s.weapon) : null, empty = !!am && am.state === 'empty', lit = !!am && fx.refilled(s.weapon);
        if (empty) g2.globalAlpha = EM.icon_alpha;
        g2.drawImage(st === 'locked' ? images[ic.locked_file] : skinImg(game.look, M.Weapons.variantOf(game, s.weapon) || s.weapon, ic.file), x + ic.x, y + ic.y);
        if (empty) { g2.globalAlpha = 1; g2.drawImage(images[EM.file], x + s.x + EM.slot_offset.x, y + s.y + EM.slot_offset.y); }
        if (am) {
          box(x + s.x + B.x, y + s.y + B.y, B.w, B.h, F.track);
          if (am.px > 0) box(x + s.x + B.x, y + s.y + B.y, am.px, B.h, lit ? F.lost : am.color);
        }
        if (lit) {
          const sx = x + s.x, sy = y + s.y, sw = ss.frame_size.w, sh = ss.frame_size.h;
          box(sx, sy, sw, 2, F.ammo); box(sx, sy + sh - 2, sw, 2, F.ammo); box(sx, sy, 2, sh, F.ammo); box(sx + sw - 2, sy, 2, sh, F.ammo);
        }
        glyph(s.key.text, x + s.key.x, y + s.key.y, Object.assign({}, s.key, { color: ss.key_color }));
      }
    }
    function drawBoss(b, x, y, fx) {
      const p = H9.boss_bar, hb = p.health_bar;
      g2.drawImage(images[p.file], x, y);
      for (const t of p.text) glyph(M.Hud.bossName(b), x + t.x, y + t.y, t);
      const fill = Math.round(hb.w * Math.max(0, b.hp) / b.maxHp);
      const tail = fx ? Math.round(hb.w * Math.max(0, fx.trail(b)) / b.maxHp) : 0;
      if (tail > fill) box(x + hb.x + fill, y + hb.y, tail - fill, hb.h, M.Fx.LOOK.trail);
      if (fill > 0) g2.drawImage(images[hb.fill], 0, 0, fill, hb.h, x + hb.x, y + hb.y, fill, hb.h);
    }
    const LK = M.Hud.LOOK;
    const box = (x, y, w, h, c) => { g2.fillStyle = c; g2.fillRect(x, y, w, h); };
    function framed(x, y, w, h, edge, fill = LK.fill) { box(x, y, w, h, edge); box(x + 1, y + 1, w - 2, h - 2, fill); }
    // A framed panel with its 1 px shadow, faded as one piece over the hero.
    const hudBox = (r, heroBox, edge, paint) => faded({ x: r.x, y: r.y, w: r.w, h: r.h + 1 }, heroBox, (x, y) => {
      box(x, y + r.h, r.w, 1, LK.shadow); framed(x, y, r.w, r.h, edge); paint(x, y);
    });
    function drawCombo(t, heroBox) {
      hudBox(t, heroBox, LK.edge, (x, y) => {
        let tx = x + 6;
        for (const [s, c] of [['REACH ', LK.body], [t.combo, LK.gold], [' FOR', LK.body]]) { text(s, tx, y + 4, 'skb', 8, c); tx += M.UI.silkWidth(s); }
        text(t.name, x + 6, y + 13, 'ps', 8, LK.cream);
        box(x + 6, y + 24, t.w - 12, 3, LK.track);
        const fill = Math.round((t.w - 12) * t.fill);
        if (fill > 0) box(x + 6, y + 24, fill, 3, LK.bar);
      });
    }
    function drawPrompt(r, heroBox) {
      hudBox(r, heroBox, LK.gold, (x, y) => {
        for (const p of r.parts) {
          framed(x + p.dx, y + 4, p.cap, 14, LK.cream, LK.cap);
          box(x + p.dx + 1, y + 16, p.cap - 2, 1, LK.bevel);
          text(p.key, x + p.dx + Math.floor(p.cap / 2), y + 8, 'skb', 8, LK.cream, 'center');
          text(p.label, x + p.lx, y + 8, 'skb', 8, LK.body);
        }
      });
    }
    function easeBanner(b, e) {
      const at = e.dy ? Object.assign({}, b, { y: b.y + e.dy }) : b;
      if (e.alpha >= 1 || at.w > layer.width) { drawBanner(at); return; }
      const prev = g2;
      lctx.clearRect(0, 0, layer.width, layer.height);
      g2 = lctx; drawBanner(Object.assign({}, at, { x: 0, y: 0 })); g2 = prev;
      g2.globalAlpha = e.alpha;
      g2.drawImage(layer, 0, 0, at.w, at.h + 1, at.x, at.y, at.w, at.h + 1);
      g2.globalAlpha = 1;
    }
    function drawBanner(b) {
      const cx = b.x + Math.floor(b.w / 2);
      box(b.x, b.y + b.h, b.w, 1, LK.shadow);
      framed(b.x, b.y, b.w, b.h, LK.gold);
      framed(b.x + 1, b.y + 1, b.w - 2, b.h - 2, LK.inner);
      text(b.title, cx, b.y + 6, 'ps', 8, LK.gold, 'center');
      if (b.sub) text(b.sub, cx, b.y + 19, 'skb', 8, LK.salmon, 'center');
    }
    const slab = (r, edge, fill) => { box(r.x, r.y + r.h, r.w, 1, LK.shadow); framed(r.x, r.y, r.w, r.h, edge, fill); };
    const heartTints = {};
    function heartTint(color) {
      if (heartTints[color]) return heartTints[color];
      const c = makeCanvas(hFull.width, hFull.height), o = c.getContext('2d');
      o.drawImage(hFull, 0, 0); o.globalCompositeOperation = 'source-in'; o.fillStyle = color; o.fillRect(0, 0, c.width, c.height);
      c.file = 'heart:' + color;
      return (heartTints[color] = c);
    }
    function drawTop(game, VW, fx) {
      const { wave, score, mult, hp } = M.Hud.topPanels(game, VW), h = game.hero;
      slab(wave, LK.edge);
      text('WAVE', wave.x + 6, wave.y + 8, 'skb', 8, LK.cream);
      text(wave.value, wave.x + wave.vx, wave.y + 7, 'ps', 8, LK.gold);
      if (wave.total) text(wave.total, wave.x + wave.tx, wave.y + 8, 'skb', 8, LK.body);
      glyph(score.text, Math.floor(VW / 2), score.y - 1, { font: 'MobyardPress', size: score.size, color: LK.cream, align: 'center', outline: LK.ink });
      slab(mult, LK.multEdge, LK.mult);
      text(mult.text, mult.x + Math.ceil(mult.w / 2), mult.y + 4 - (fx ? fx.bump() : 0), 'ps', 8, LK.cream, 'center');
      box(mult.x + 6, mult.y + 15, mult.w - 12, 3, LK.multTrack);
      const left = Math.round((mult.w - 12) * mult.left);
      if (left > 0) box(mult.x + 6, mult.y + 15, left, 3, LK.gold);
      slab(hp, hp.edge);
      text('HP', hp.x + 6, hp.y + 8, 'skb', 8, hp.color);
      const row = M.Hud.hearts(h.maxHp, HE.pieces.hearts);
      for (let k = 0; k < row.count; k++) {
        const v = h.hp - k * 2;
        const tint = fx ? fx.heart(k) : null;
        g2.drawImage(tint ? heartTint(tint) : v >= 2 ? hFull : v === 1 ? hHalf : hEmpty, hp.x + 24 + k * row.spacing, hp.y + 7);
      }
    }
    function drawHud(game, extras = true, prompt = false, bare = false, fx = null) {
      const VW = layout.viewW, VH = layout.viewH;
      const h = game.hero;
      const hp = M.project(h.x, h.y, 0);
      const hero = { x: Math.round(layout.arenaX + hp.x), y: Math.round(layout.arenaY + hp.y) };
      const w = h.weapon;
      const low = fx ? M.Fx.ammoLabel(game) : null;
      const values = {
        weapon: { name: M.Weapons.of(game, w).name.toUpperCase(), ammo: low ? low.text : 'AMMO ' + ammoText(game) },
        hero_tag: { ammo: ammoText(game) },
      };
      const hs0 = heroSprite(game), own = heroArt(game);
      // The hero's body, not the padded sprite frame.
      const heroBox = own ? { x: hero.x + own.body_box.x, y: hero.y + own.body_box.y - hs0.h, w: own.body_box.w, h: own.body_box.h } : { x: hero.x - 8, y: hero.y - 24 - hs0.h, w: 16, h: 26 };
      const fb = game.features.hudFeedback;
      if (fb) {
        for (const k of game.killScores) {
          const q = M.project(k.x, k.y, 0), t = k.age / k.life;
          g2.globalAlpha = t > 0.6 ? Math.max(0, (1 - t) / 0.4) : 1;
          outlined('+' + k.points, layout.arenaX + q.x, layout.arenaY + q.y - 30 - Math.round(14 * t), fx && fx.large(k) ? 'ps' : 'skb', 8, GOLD, 'center');
          g2.globalAlpha = 1;
        }
      }
      const next = extras ? M.Hud.comboTag(game) : null;
      const hq = M.Surround.place(H9.hotbar, VW, VH);
      const rectOf = (p) => { const q = M.Surround.place(p, VW, VH); return { x: q.x, y: q.y, w: p.frame_size.w, h: p.frame_size.h }; };
      const bottom = [rectOf(HE.pieces.weapon)];
      const pearl = game.variety && game.variety.pearl;
      const pearlRect = pearl ? rectOf(A23.hud) : null;
      if (pearlRect) bottom.push(pearlRect);
      if (fb) {
        bottom.push({ x: hq.x, y: hq.y, w: H9.hotbar.frame_size.w, h: H9.hotbar.frame_size.h });
        if (M.Hud.boss(game)) bottom.push(rectOf(H9.boss_bar));
      }
      const F = M.Fx.LOOK, edge = fx ? fx.edge() : 0;
      if (edge > 0) {
        const e = F.edge;
        g2.globalAlpha = edge;
        box(0, 0, VW, e, F.hurt); box(0, VH - e, VW, e, F.hurt); box(0, e, e, VH - 2 * e, F.hurt); box(VW - e, e, e, VH - 2 * e, F.hurt);
        g2.globalAlpha = 1;
      }
      let tagRect = null;
      for (const name of hudOrder) {
        const p = HE.pieces[name];
        if (name === 'hero_tag' && game.state !== 'playing') continue;
        if (name === 'wave') { drawTop(game, VW, fx); continue; }
        if (name === 'score' || name === 'multiplier' || name === 'hearts') continue;
        let { x, y } = M.Surround.place(p, VW, VH, hero);
        if (name === 'hero_tag') {
          const fill = Math.round(M.Hud.TAG.bar * Math.max(0, h.hp) / h.maxHp);
          const tag = tagBitmap(values.hero_tag.ammo, fill);
          ({ x, y } = M.Hud.tagPosition(hero.x, hero.y, tag.width, tag.height, next, bottom, own && own.hero_tag));
          g2.drawImage(tag, x, y);
          tagRect = { x, y, w: tag.width, h: tag.height };
          const fl = fx && extras ? fx.floats() : [];
          if (fl.length) {
            const walls = bottom.concat([tagRect, next && Object.assign({}, next, { h: next.h + 1 }), pearlRect && M.Fx.keyAt(pearlRect)]);
            const S = M.Fx.stackAt(fl.map((f) => { const b = textBitmap(f.text, 'skb', 8, f.color); return Object.assign(f, { w: b.w, h: b.h }); }), hero.x, hero.y, VW, VH, walls);
            if (S.dropped) fx.dropFloats(S.dropped);
            for (const q of S.at) outlined(q.f.text, q.x, q.y, 'skb', 8, q.f.color);
          }
          continue;
        }
        if (name === 'weapon') {
          if (bare) continue;
          const r = { x, y, w: p.frame_size.w, h: p.frame_size.h };
          faded(r, heroBox, (px, py) => drawPiece(name, p, px, py, 0));
          continue;
        }
        drawPiece(name, p, x, y, 0);
      }
      if (bare) return;
      if (pearlRect) {
        const H = A23.hud, ic = H.icon, full = M.ticks(M.TUNING.progression.pearl.cooldown);
        const progress = Math.max(0, Math.min(1, 1 - pearl.cooldown / full)), rows = Math.round(ic.h * progress);
        const key = fx ? fx.pearl() : null, K = M.Fx.keyAt(pearlRect), up = pearlRect.y - K.y;
        const area = key ? { x: pearlRect.x, y: K.y, w: K.x + K.w - pearlRect.x, h: pearlRect.h + up } : pearlRect;
        faded(area, heroBox, (ax, ay) => {
          const px = ax, py = ay + (key ? up : 0);
          g2.drawImage(images[progress >= 1 ? H.ready_file : H.file], px, py);
          g2.drawImage(images[ic.empty], px + ic.x, py + ic.y);
          if (rows > 0) g2.drawImage(images[ic.filled], 0, ic.h - rows, ic.w, rows, px + ic.x, py + ic.y + ic.h - rows, ic.w, rows);
          if (!key) return;
          const kx = px + K.x - pearlRect.x, ky = py - up;
          if (key.flash) { box(px, py, pearlRect.w, 1, F.trail); box(px, py + pearlRect.h - 1, pearlRect.w, 1, F.trail); box(px, py, 1, pearlRect.h, F.trail); box(px + pearlRect.w - 1, py, 1, pearlRect.h, F.trail); }
          g2.globalAlpha = key.alpha;
          framed(kx, ky, K.w, K.h, key.flash ? F.lost : LK.cream, key.flash ? F.keyFlash : LK.cap);
          text(key.key, kx + 3, ky + 3, 'skb', 8, key.flash ? GOLD : LK.cream);
          g2.globalAlpha = 1;
        });
      }
      if (next) drawCombo(next, heroBox);
      if (fb) {
        const hb = H9.hotbar, hp9 = M.Surround.place(hb, VW, VH);
        faded({ x: hp9.x, y: hp9.y, w: hb.frame_size.w, h: hb.frame_size.h }, heroBox, (px, py) => drawHotbar(game, px, py, fx));
        const b = M.Hud.boss(game);
        if (b) {
          const bb = H9.boss_bar, bp = M.Surround.place(bb, VW, VH);
          faded({ x: bp.x, y: bp.y, w: bb.frame_size.w, h: bb.frame_size.h }, heroBox, (px, py) => drawBoss(b, px, py, fx));
        }
      }
      function drawPiece(name, p, x, y, grow) {
        if (p.tile === 'x') {
          const img = images[p.file];
          for (let xx = 0; xx < VW; xx += img.width) g2.drawImage(img, xx, y);
          return;
        }
        if (p.file) {
          const img = images[p.file];
          if (grow) nine(img, x, y, img.width + grow, img.height, name === 'hero_tag' ? 1 : 2);
          else g2.drawImage(img, x, y);
        }
        const mid = name === 'multiplier' || name === 'hero_tag' ? Math.floor(grow / 2) : 0;
        for (const t of p.text || []) {
          const v = values[name][t.id];
          if (v.endsWith('∞')) {
            const pre = v.slice(0, -1), pb = textBitmap(pre, 'skb', t.size, t.color);
            glyph(pre, x + t.x, y + t.y, t);
            g2.drawImage(infinity(t.color).c, x + t.x + 1 + pb.adv, y + t.y + 1);
            continue;
          }
          glyph(v, x + t.x + mid, y + t.y, low && name === 'weapon' && t.id === 'ammo' ? Object.assign({}, t, { color: low.color }) : t);
        }
        if (p.hearts) {
          const hs = p.hearts, row = M.Hud.hearts(h.maxHp, p);
          for (let k = 0; k < row.count; k++) {
            const v = h.hp - k * 2;
            g2.drawImage(v >= 2 ? hFull : v === 1 ? hHalf : hEmpty, x + hs.x + k * row.spacing, y + hs.y);
          }
        }
        if (p.icons) {
          const va = variantArt(game, w), ic = va ? va.weapon_icon : p.icons[w] || art.weapon_icons_a7[w];
          g2.drawImage(skinImg(game.look, M.Weapons.variantOf(game, w) || w, ic.file), x + ic.x, y + ic.y);
        }
        if (p.health_bar) {
          const hb = p.health_bar;
          const bx = x + hb.x + mid, by = y + hb.y;
          if (grow) {
            g2.fillStyle = INK; g2.fillRect(x, by, p.frame_size.w + grow, hb.h);
            g2.fillStyle = hb.empty_color; g2.fillRect(bx, by, hb.w, hb.h);
          }
          const fill = Math.round(hb.w * Math.max(0, h.hp) / h.maxHp);
          if (fill > 0) g2.drawImage(images[hb.fill], 0, 0, fill, hb.h, bx, by, fill, hb.h);
        }
      }

      if (extras && prompt) drawPrompt(M.Hud.prompt(VW, VH, M.Hud.bottomPanels(VW, VH)), heroBox);
      const msg = extras && game.state === 'playing' ? game.notices[0] : null;
      if (msg) easeBanner(M.Hud.banner(msg, game, VW, next), fx ? M.Fx.bannerEase(game) : { dy: 0, alpha: 1 });
    }

    function dim(opacity = P.dim_overlay.opacity) {
      g2.globalAlpha = opacity;
      g2.drawImage(piece('dim_overlay'), 0, 0, layout.viewW, layout.viewH);
      g2.globalAlpha = 1;
    }
    const fill = box;
    const ring = (x, y, w, h, c) => { box(x, y, w, 1, c); box(x, y + h - 1, w, 1, c); box(x, y + 1, 1, h - 2, c); box(x + w - 1, y + 1, 1, h - 2, c); };
    // MY-109: the button art is flat inside its border, so one fill covers both baked arrows at any width.
    function feel(app, it, on, st, x, y, w, h) {
      const b = M.Fx.button(app, it, on);
      if (b.plain) { box(x + 2, y + 2, w - 4, h - 4, st.background); ring(x + 2, y + 2, w - 4, h - 4, st.color); }
      if (b.border) { ring(x + 1, y + 1, w - 2, h - 2, b.border); ring(x + 2, y + 2, w - 4, h - 4, b.border); }
      return b.dip;
    }
    function menu(app, cx) {
      const top = M.UI.menuTop(app.screen, layout, app);
      app.items().forEach((it, i) => {
        const st = art.screens.menu_states[i === app.sel ? 'selected' : 'normal'];
        const { x, y: yy, w } = M.UI.menuRect(layout, i, top, app.screen);
        const side = app.screen === 'leave_confirm', on = i === app.sel, danger = it.danger || it.leave;
        if (danger) {
          fill(x, yy, w, 24, on ? GOLD : '#c0504a');
          fill(x + (on ? 2 : 1), yy + (on ? 2 : 1), w - (on ? 4 : 2), 24 - (on ? 4 : 2), on ? '#5a1c20' : '#3a1418');
        } else nine(piece(st.piece), x, yy, w, 24, 3);
        const dip = feel(app, it.leave ? { id: it.id, danger: true } : it, on, st, x, yy, w, 24);
        if (it.volume) { drawVolume(it, app.save.volume[it.volume], { x, y: yy }, st.color, dip, app.pressed ? app.pressed() : null, M.UI.PAUSE, !!app.hover && app.overLabel === it.id); return; }
        const font = it.label.length > 16 ? 'skb' : 'ps';
        const ink = danger ? '#ffd0c4' : st.color, b = textBitmap(it.label, font, 8, ink);
        text(it.label, side ? x + w / 2 : cx, yy + Math.floor((24 - b.h) / 2) + dip, font, 8, ink, 'center');
      });
    }
    // MY-86: label, minus, ten steps, percent, plus.
    function drawVolume(it, v, r, color, dip = 0, held = null, V = M.UI.PAUSE, over = false) {
      const ty = V.mid || 9, o = V.mid ? -1 : 0, cw = V.cell || 6;
      // MY-135: hover underlines the label.
      const lx = r.x + V.label, ly = r.y + ty + (held && held.kind === 'vol_mute' && held.id === it.id ? 1 : dip);
      const lb = text(M.UI.VOLUME[it.id][1], lx, ly, 'skb', 8, color);
      if (over) box(lx, ly + lb.h + 2, lb.w, 1, color);
      for (const b of M.UI.volumeButtons(r, V)) {
        const up = b.kind === 'vol_up', c = (it.off ? !up : up ? v >= 100 : v <= 0) ? LK.bevel : color;
        framed(b.x, b.y, b.w, b.h, c, LK.fill);
        const d = held && held.kind === b.kind && held.id === it.id ? 1 : 0;
        box(b.x + 4 + o, b.y + 7 + o + d, 8, 2, c);
        if (up) box(b.x + 7 + o, b.y + 4 + o + d, 2, 8, c);
      }
      for (let k = 0; k < 10; k++) {
        const sx = r.x + V.bar + k * V.step;
        box(sx, r.y + ty - 2, cw, 10, LK.shadow);
        if (it.off && k < v / 10) { box(sx + 1, r.y + ty - 1, cw - 2, 8, LK.bar); box(sx + 2, r.y + ty, cw - 4, 6, LK.shadow); }
        else box(sx + 1, r.y + ty - 1, cw - 2, 8, k < v / 10 ? LK.bar : LK.cap);
      }
      text(it.off ? 'MUTED' : v + '%', r.x + V.pct, r.y + ty, 'skb', 8, color, 'right');
    }

    function drawArenaSelect(app) {
      const AS = M.UI.arenaSelect(art, app), ox = layout.arenaX, oy = layout.arenaY;
      const CR = AS.curses && AS.layout.elements.some((e) => e.type === 'curse_toggle') ? M.UI.curseRow(app) : null;
      const img = (k) => images[AS.pieces[k].file];
      const label = (t, s, color) => glyph(s, ox + t.x, oy + t.y, color ? Object.assign({}, t, { color }) : t);
      for (const e of AS.layout.elements) {
        if (e.type === 'image') g2.drawImage(img(e.piece), ox + e.x, oy + e.y);
        else if (CR && e.id === 'curse_count') label(e, CR.count, CR.countColor);
        else if (CR && e.id === 'curse_effect') label(e, CR.effect, CR.effectColor);
        else if (CR && e.type === 'curse_bonus') {
          g2.drawImage(img(e.icon.piece), ox + e.icon.x, oy + e.icon.y);
          label(e.value, CR.bonus, CR.bonusColor);
        } else if (CR && e.type === 'curse_toggle') {
          const T2 = CR.toggles[e.curse], st = AS.curses.states[T2.state];
          g2.drawImage(img(st.piece), ox + e.x, oy + e.y);
          g2.drawImage(img(AS.curses.items[e.curse][st.icon]), ox + e.icon.x, oy + e.icon.y);
          label(e.label, T2.name, st.color);
        } else if (e.type === 'text') label(e, e.text);
        else if (e.type === 'arena_card') {
          const chosen = e.arena === app.choice.arena;
          const lock = e.locked && app.isOpen && !app.isOpen(e.arena) ? e.locked : null;
          const st = AS.card_states[lock ? (chosen ? 'locked_focused' : 'locked') : (chosen ? 'selected' : 'normal')];
          g2.drawImage(img(st.piece), ox + e.x, oy + e.y);
          const th = lock ? lock.thumbnail : e.thumbnail;
          g2.drawImage(images[th.file], ox + th.x, oy + th.y);
          const card = M.UI.arenaCard(app, e, !!lock);
          if (card.isNew) {
            const N = M.UI.newTag(th, images[th.file].width), b = textBitmap(N.text, 'skb', 8, N.color);
            framed(ox + N.x - 1, oy + N.y - 1, N.w + 2, N.h + 2, N.color, N.fill);
            text(N.text, ox + N.x + N.w / 2, oy + N.y + Math.floor((N.h - b.h) / 2), 'skb', 8, N.color, 'center');
          }
          glyph(e.name.text, ox + e.name.x, oy + card.nameY, Object.assign({}, e.name, { font: card.font, color: st.color }));
          if (lock) {
            g2.drawImage(img(lock.lock.piece), ox + lock.lock.x, oy + lock.lock.y);
            g2.drawImage(img(lock.requirement_box.piece), ox + lock.requirement_box.x, oy + lock.requirement_box.y);
            const PA = M.TUNING.progression.path;
            for (const r of lock.requirement) label(r, fillIn(r.text, { path_nether_wave: PA.nether.wave, path_end_wave: PA.end.wave }));
            label(lock.status, card.text, st.best_color);
          } else label(e.best, card.text, card.color || st.best_color);
          if (e.medal) {
            const rank = !lock && app.medalFor ? app.medalFor(e.arena, app.choice.difficulty) : 0;
            g2.drawImage(img(e.medal.socket.piece), ox + e.medal.socket.x, oy + e.medal.socket.y);
            g2.drawImage(img(AS.medal_states[rank > 0 ? M.Progression.MEDALS[rank - 1] : 'none']), ox + e.medal.x, oy + e.medal.y);
          }
          if (app.hover ? app.hover === 'arena:' + e.arena : app.sel === 0 && e.arena === app.choice.arena) {
            g2.fillStyle = GOLD;
            g2.fillRect(ox + e.x - 2, oy + e.y - 2, e.w + 4, 2); g2.fillRect(ox + e.x - 2, oy + e.y + e.h, e.w + 4, 2);
            g2.fillRect(ox + e.x - 2, oy + e.y, 2, e.h); g2.fillRect(ox + e.x + e.w, oy + e.y, 2, e.h);
          }
        } else if (e.type === 'difficulty_option') {
          const on = e.id === app.choice.difficulty, focus = app.hover ? app.hover === 'difficulty:' + e.id : app.sel === 1;
          const st = AS.difficulty_states[on ? (focus ? 'selected_focused' : 'selected') : (focus ? 'hover' : 'normal')];
          g2.drawImage(img(st.piece), ox + e.x, oy + e.y);
          glyph(e.label, ox + e.text_x, oy + e.text_y, Object.assign({}, e, { color: st.color }));
        } else if (e.type === 'menu_item') {
          const off = e.id === 'start' && AS.menu_states.disabled && app.isOpen && !app.isOpen(app.choice.arena);
          const st = AS.menu_states[off ? 'disabled' : app.items()[app.sel].id === e.id ? 'selected' : 'normal'];
          g2.drawImage(img(st.piece), ox + e.x, oy + e.y);
          if (off && app.items()[app.sel].id === e.id) {
            g2.fillStyle = GOLD;
            g2.fillRect(ox + e.x - 2, oy + e.y - 2, e.w + 4, 2); g2.fillRect(ox + e.x - 2, oy + e.y + e.h, e.w + 4, 2);
            g2.fillRect(ox + e.x - 2, oy + e.y, 2, e.h); g2.fillRect(ox + e.x + e.w, oy + e.y, 2, e.h);
          }
          glyph(e.id === 'back' && app.arenaFrom === 'home_base' ? 'HOME BASE' : off ? 'LOCKED' : e.label, ox + e.text_x, oy + e.text_y, Object.assign({}, e, { color: st.color }));
        }
      }
      for (const l of M.UI.difficultyInfo(app) || []) text(l.text, ox + l.x, oy + l.y, 'skb', 8, l.color, l.align);
      const brief = M.UI.arenaBrief(app);
      if (brief) {
        text(brief.boss, ox + brief.x, oy + brief.y1, 'skb', 8, LK.cream, 'left');
        if (brief.floor) text(brief.floor, ox + brief.x, oy + brief.y2, 'skb', 8, LK.body, 'left');
      }
      const info = M.UI.arenaInfo(app);
      if (info) {
        const a = text(info.title, ox + info.x, oy + info.y1, 'skb', 8, info.color, 'right');
        const b = text(info.goal, ox + info.x, oy + info.y2, 'skb', 8, LK.body, 'right');
        if (info.icon) g2.drawImage(images[info.icon.file], ox + info.x - Math.max(a.w, b.w) - M.UI.INFO.gap - info.icon.w, oy + info.icon.y);
      }
      if (app.pearlReveal) {
        const R = M.UI.PEARL_REVEAL, ic = art.pearl_a23.unlock_icon.small;
        g2.drawImage(images[ic.file], ox + R.iconX, oy + R.iconY);
        text(app.pearlReveal, ox + R.x, oy + R.y, 'skb', 8, '#aaf0a0', 'left');
      } else if (app.challengeReveal) {
        const R = art.challenge_a36.reveals[app.challengeReveal];
        g2.drawImage(images[R.icon.file], ox + R.icon.x, oy + R.icon.y);
        text(R.text, ox + R.x, oy + R.y, 'skb', 8, R.color, 'left');
      } else if (app.hazardReveal) {
        const R = A29.reveal;
        g2.drawImage(images[R.icon.file], ox + R.icon.x, oy + R.icon.y);
        text(app.hazardReveal, ox + R.x, oy + R.y, 'skb', 8, R.color, 'left');
      }
    }

    // A weapon's hotbar icon, centred on cx, cy.
    function weaponIcon(game, w, cx, cy) {
      const s = H9.hotbar.slots.find((q) => q.weapon === w), va = variantArt(game, w), ic = va ? va.hotbar_icon : s.icon;
      const im = skinImg(game.look, M.Weapons.variantOf(game, w) || w, ic.file);
      g2.drawImage(im, Math.round(cx - im.width / 2), Math.round(cy - im.height / 2));
    }
    function drawUpgrades(app) {
      const U = art.upgrades_screen, K = M.UI.COMBO, ox = layout.arenaX, oy = layout.arenaY, game = app.game();
      const img = (k) => images[U.pieces[k].file];
      nine(img('panel_upgrades'), ox + K.x, oy + K.y, K.w, K.h, 8);
      text(K.title, ox + 320, oy + K.titleY, 'ps', 16, GOLD, 'center');
      const ws = K.subs.map(M.UI.silkWidth);
      let sx = ox + 320 - Math.floor((ws[0] + K.gap + ws[1]) / 2);
      text(K.subs[0], sx, oy + K.subY, 'skb', 8, LK.cream);
      sx += ws[0];
      box(sx + K.gap / 2 - 1, oy + K.subY + 2, 2, 2, LK.edge);
      text(K.subs[1], sx + K.gap, oy + K.subY, 'skb', 8, LK.gold);
      for (const r of M.UI.comboRows(game)) {
        const x = ox + r.x, y = oy + r.y, got = r.state === 'earned', lit = r.state === 'next' || r.state === 'ground';
        const mark = r.state === 'ground' ? '#aaf0a0' : GOLD;
        framed(x, y, r.w, r.h, got ? '#2e6a38' : lit ? mark : '#3a3444', got ? '#182c1c' : '#16121c');
        if (r.weapon) weaponIcon(game, r.weapon, x + 16, y + 16);
        else if (r.icon) g2.drawImage(images[r.icon], x + 8, y + 8);
        const ink = got || lit ? LK.cream : LK.body, b = text('x' + r.at, x + 32, y + 6, 'ps', 8, got || lit ? GOLD : LK.body);
        text(r.name, x + 32 + Math.max(32, b.w + 8), y + 6, 'ps', 8, ink);
        text(r.status, x + r.w - 7, y + 7, 'skb', 8, got ? LK.bar : lit ? mark : LK.body, 'right');
        text(r.effect, x + 32, y + 19, 'skb', 8, LK.body);
      }
      const strip = M.UI.stripLayout(app, layout), items = app.items(), sel = items[app.sel] ? items[app.sel].id : 'back';
      if (strip) drawStrip(app, strip, sel);
      const st = U.menu_states[sel === 'back' ? 'selected' : 'normal'], B = K.back;
      g2.drawImage(img(st.piece), ox + B.x, oy + B.y);
      const dip = feel(app, { id: 'back' }, sel === 'back', st, ox + B.x, oy + B.y, B.w, B.h);
      glyph('BACK', ox + 320, oy + B.y + 8 + dip, { align: 'center', font: 'MobyardPress', size: 8, color: st.color });
    }

    const A15 = art.progression_a15;
    const p15 = (k) => images[A15.pieces[k].file];
    const fillIn = (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k]));
    function drawEmeralds(e, ox, oy, n) {
      g2.drawImage(p15(e.piece), ox + e.x, oy + e.y);
      g2.drawImage(p15(e.icon.piece), ox + e.icon.x, oy + e.icon.y);
      glyph(e.label.text, ox + e.label.x, oy + e.label.y, e.label);
      glyph(fillIn(e.value.text, { emeralds: n }), ox + e.value.x, oy + e.value.y, e.value);
    }
    function drawUnlock(r, ox, oy, it, game) {
      const UV = M.UI.unlockView(it, game);
      g2.drawImage(p15(r.piece), ox + r.x, oy + r.y);
      const icon = A15.unlock_icons[it.id] && typeof A15.unlock_icons[it.id] === 'string' ? A15.unlock_icons[it.id] : A15.unlock_icons.other;
      const pc4 = it.cosmetic ? art.trades_a31.pieces[art.trades_a31.items[it.cosmetic].icon] : it.weapon ? art.journal_a30.pieces[UV.icon || art.journal_a30.mastery.slots[it.weapon].icon] : null;
      if (pc4) {
        const b = r.icon.box, k = Math.min(1, b.w / pc4.frame_size.w, b.h / pc4.frame_size.h);
        const w = Math.round(pc4.frame_size.w * k), h = Math.round(pc4.frame_size.h * k);
        g2.drawImage(images[pc4.file], ox + b.x + Math.floor((b.w - w) / 2), oy + b.y + Math.floor((b.h - h) / 2), w, h);
      } else if (it.adv && art.journal_a24) {
        const pc = art.journal_a24.pieces[art.journal_a24.advancements[it.adv].icon], b = r.icon.box;
        g2.drawImage(images[pc.file], ox + b.x + Math.floor((b.w - pc.frame_size.w) / 2), oy + b.y + Math.floor((b.h - pc.frame_size.h) / 2));
      } else g2.drawImage(it.id === 'pearl' ? images[A23.unlock_icon.icon.file] : p15(icon), ox + r.icon.box.x, oy + r.icon.box.y);
      glyph(UV.label, ox + r.name.x, oy + r.name.y, r.name);
      if (UV.tag) glyph(UV.tag, ox + r.reward.value.x, oy + r.reward.value.y, Object.assign({}, r.reward.value, { color: '#ece2cc' }));
      if (it.reward > 0) {
        const v = r.reward.value, s = '+' + it.reward, ic = r.reward.icon;
        glyph(s, ox + v.x, oy + v.y, v);
        const b = textBitmap(s, v.font.includes('MobyardPress') ? 'ps' : 'skb', v.size, v.color);
        g2.drawImage(p15(ic.piece), ox + v.x - (b.adv + 2) - ic.gap - A15.pieces[ic.piece].frame_size.w, oy + ic.y);
      }
    }
    function drawStats(app, x, y, w, pitch, font) {
      const S = M.UI.endStats(app);
      S.rows.forEach(([k, v], i) => {
        const c = i === 4 ? GOLD : CREAM;
        text(k, x, y + i * pitch, font, 8, c);
        text(v, x + w, y + i * pitch, font, 8, c, 'right');
      });
      return S.over;
    }
    function drawNextGoal(R, x, y, w) {
      const lines = M.UI.wrap2(R.requirement, w - 40), top = Math.max(16, lines.length * 11 - 4), h = 10 + top + 44;
      framed(x, y, w, h, R.border, R.fill);
      g2.drawImage(images[R.file], x + 8, y + 10 + Math.floor((top - 16) / 2));
      lines.forEach((s, i) => text(s, x + 32, y + 10 + Math.floor((top - (lines.length * 11 - 4)) / 2) + i * 11, 'skb', 8, R.titleColor));
      const by = y + 10 + top + 10, bw = 140, fw = Math.round((bw - 2) * R.progress / R.goal);
      framed(x + 8, by, bw, 7, '#4a4258', '#0e0c12');
      if (fw > 0) fill(x + 9, by + 1, fw, 5, R.barColor);
      text(R.count, x + w - 8, by, 'skb', 8, '#ece2cc', 'right');
      const rb = text(R.rewardText, x + 8, by + 18, 'skb', 8, R.rewardColor);
      if (R.emeralds) {
        g2.drawImage(p24('emerald_inline'), x + 8 + rb.w + 5, by + 17);
        text(R.reward, x + 8 + rb.w + 15, by + 18, 'skb', 8, R.rewardColor);
      }
    }
    function drawUnlockList(app) {
      const U = M.UI, B = U.listLayout(app), list = app.runEnd.unlocks, top = app.unlockList.top, ox = layout.arenaX, oy = layout.arenaY;
      dim();
      nine(p15('panel_victory'), ox + B.x, oy + B.y, B.w, B.h, 8);
      text('ALL ' + list.length + ' UNLOCKS', ox + 320, oy + B.y + 18, 'ps', 8, GOLD, 'center');
      const r = A15.run_end_rows.new_unlocks.rows[0], x = ox + 320 - 110, y = oy + B.y + U.LIST.top;
      list.slice(top, top + B.n).forEach((it, i) => drawUnlock(r, x - r.x, y + i * U.LIST.step - r.y, it, app.game()));
      if (list.length > B.n) {
        const th = B.n * U.LIST.step - 4, sh = Math.max(12, Math.round(th * B.n / list.length));
        fill(x + 228, y, 4, th, LK.track);
        fill(x + 228, y + Math.round((th - sh) * top / (list.length - B.n)), 4, sh, LK.edge);
      }
      const st = A15.victory.menu_states_narrow.selected;
      g2.drawImage(p15(st.piece), ox + B.back.x, oy + B.back.y);
      const dip = feel(app, { id: 'list_back' }, true, st, ox + B.back.x, oy + B.back.y, B.back.w, B.back.h);
      glyph('BACK', ox + 320, oy + B.back.y + 8 + dip, Object.assign({}, B.back, { align: 'center', font: 'MobyardPress', size: 8, color: st.color }));
    }
    // MY-95: Game Over and Victory share this frame.
    function drawEnd(app) {
      if (app.unlockList) { drawUnlockList(app); return; }
      const U = M.UI, K = U.END, E = U.endLayout(app), V = A15.victory, ox = layout.arenaX, oy = layout.arenaY, y = oy + E.y;
      const g = app.game(), end = app.runEnd, won = app.screen === 'victory', items = app.items(), sel = items[app.sel] ? items[app.sel].id : null;
      const goal = U.nextGoal(app), x = ox + K.left + (end.unlocks.length || goal ? 0 : V.no_unlocks_shift_x), rx = ox + K.right;
      nine(p15('panel_victory'), ox + E.x, y, E.w, E.h, 8);
      text(won ? 'VICTORY' : 'GAME OVER', ox + 320, y + 16, 'ps', 16, GOLD, 'center');
      const cause = won ? null : U.causeText(g, app.cause);
      if (cause) text(cause, ox + 320, y + K.cause, 'ps', 8, LK.salmon, 'center');
      const over = drawStats(app, x, y + K.top, K.col, K.pitch, 'ps');
      if (over) text(over, x + K.col, y + K.over, 'skb', 8, GOLD, 'right');
      drawEmeralds(A15.run_end_rows.emeralds_earned, x, y + K.emeralds, end.emeralds);
      if (!won) U.wrap2(U.emeraldLine(g, end), K.col).forEach((s, i) => text(s, x + K.col / 2, y + K.source + i * 11, 'skb', 8, LK.body, 'center'));
      const N = A15.run_end_rows.new_unlocks;
      if (end.unlocks.length) {
        glyph(N.heading.text, rx, y + K.top - 1, N.heading);
        end.unlocks.slice(0, M.TUNING.progression.shared.unlocksShown).forEach((it, i) => drawUnlock(N.rows[i], rx - N.rows[i].x, y + K.top + K.rows - N.rows[0].y, it, g));
        const more = items.find((q) => q.id === 'more');
        if (more) {
          const c = U.SMALL_BUTTON[sel === 'more' ? 'focused' : 'normal'], m = E.more;
          framed(ox + m.x, oy + m.y, m.w, m.h, c.border, c.fill);
          text(more.label, ox + m.x + m.w / 2, oy + m.y + 5 + M.Fx.button(app, more, sel === 'more').dip, 'skb', 8, c.color, 'center');
        }
      } else if (goal) {
        text('NEXT GOAL', rx + 1, y + K.top, 'ps', 8, GOLD);
        drawNextGoal(goal, rx, y + K.top + K.rows, K.col);
      }
      g2.drawImage(p15('divider_victory'), ox + 56, y + K.divider);
      for (const e of E.buttons) {
        const st = (e.states ? V[e.states] : V.menu_states)[sel === e.id ? 'selected' : 'normal'], it = items.find((q) => q.id === e.id);
        g2.drawImage(p15(st.piece), ox + e.x, oy + e.y);
        const dip = feel(app, { id: e.id }, sel === e.id, st, ox + e.x, oy + e.y, e.w, e.h);
        glyph(it ? it.label : e.label, ox + e.text_x, oy + e.text_y + dip, Object.assign({}, e, { color: st.color }));
      }
      const help = U.victoryHelp(app);
      if (help) text(help, ox + 320, y + K.help, 'ps', 8, LK.body, 'center');
    }

    const A16 = art.home_base_a16;
    const p16 = (k) => images[A16.pieces[k].file];
    // MY-72: the shared buy button; b comes from M.UI.buyButton().
    function drawBuy(b, x, y) {
      const im = images[art.home_a39.pieces[b.piece].file];
      if (b.progress) {
        const K = b.progress, L = K.lock, tw = textBitmap(b.text, 'skb', 8, b.color).w, sx = x + Math.floor((b.w - (L.w + K.gap + tw)) / 2);
        box(x, y, b.w, b.h, K.edge); box(x + 1, y + 1, b.w - 2, b.h - 2, b.background);
        g2.drawImage(im, L.x, L.y, L.w, L.h, sx, y + L.y, L.w, L.h);
        text(b.text, sx + L.w + K.gap, y + b.dy, 'skb', 8, b.color);
        return;
      }
      g2.drawImage(im, x, y);
      if (!b.live) return;
      if (b.state !== 'buy') { text(b.text, x + b.w / 2, y + b.dy, 'skb', 8, b.color, 'center'); return; }
      const gem = images[art.progression_a15.pieces.emerald_inline.file], cost = String(b.cost);
      const w1 = textBitmap('BUY', 'skb', 8, b.color).w, w2 = textBitmap(cost, 'skb', 8, b.color).w;
      const sx = x + Math.floor((b.w - (w1 + 6 + gem.width + 3 + w2)) / 2), gx = sx + w1 + 6;
      text('BUY', sx, y + b.dy, 'skb', 8, b.color);
      g2.drawImage(gem, gx, y + b.dy - 2);
      text(cost, gx + gem.width + 3, y + b.dy, 'skb', 8, b.color);
    }
    const A24 = art.journal_a24;
    const p24 = (k) => images[A24.pieces[k].file];
    function drawHome(app) {
      let ox = layout.arenaX; const oy = layout.arenaY, PR = M.Progression, B = M.TUNING.progression.beacon, s = app.save;
      const items = app.items(), menuOpen = app.screen === 'home_base' && !!app.settings;
      const sel = app.screen === 'home_base' && !menuOpen && items[app.sel] ? items[app.sel].id : null;
      const EN = M.TUNING.progression.enchants;
      const v = { emeralds: app.shownBalance ? app.shownBalance() : s.emeralds, beacon_level: PR.level(s.beacon), beacon_spent: PR.spent(s.beacon), table_owned: s.enchants.length, table_cost: EN.tableCost, earned: (s.advancements || []).length };
      const put = (k, x, y) => g2.drawImage(p16(k), ox + x, oy + y);
      const say = (t, str, color) => glyph(str, ox + t.x, oy + t.y, color ? Object.assign({}, t, { color }) : t);
      const A39 = art.home_a39, q39 = (k, x, y) => g2.drawImage(images[A39.pieces[k].file], ox + x, oy + y);
      const rect = (x, y, w, h, fill, edge, t = 1) => {
        g2.fillStyle = edge || fill; g2.fillRect(ox + x, oy + y, w, h);
        if (edge) { g2.fillStyle = fill; g2.fillRect(ox + x + t, oy + y + t, w - 2 * t, h - 2 * t); }
      };
      // MY-128: a piece drawn in three parts, without the two plain columns (or rows) named in cut.
      const cut39 = (k, x, y, cut, rows) => {
        const im = images[A39.pieces[k].file], n = rows ? im.height : im.width;
        let to = 0;
        for (const [a, b] of [[0, cut[0]], [cut[0] + 1, cut[1]], [cut[1] + 1, n]]) {
          if (rows) g2.drawImage(im, 0, a, im.width, b - a, ox + x, oy + y + to, im.width, b - a);
          else g2.drawImage(im, a, 0, b - a, im.height, ox + x + to, oy + y, b - a, im.height);
          to += b - a;
        }
      };
      const gear = (state) => { const b = M.UI.HOME.gear; cut39(A39.buttons.gear.states[state], b.x, b.y, b.cut, true); };
      const tab = (k, x, y) => cut39(k, x, y, M.UI.HOME.tabs.cut, false);
      const button = (e, focus) => {
        if (e.live) {
          if (e.id === 'settings') { gear(focus || app.settings || app.screen === 'reset_confirm' ? 'focused' : 'normal'); return; }
          if (e.id === 'play') { q39(A39.buttons.play.states[app.playPress ? 'pressed' : focus ? 'selected' : 'normal'], e.x, e.y); return; }
          if (e.small) { const c = M.UI.SMALL_BUTTON[focus ? 'focused' : 'normal']; rect(e.x, e.y, e.w, e.h, c.fill, c.border); text(e.label, ox + e.x + e.w / 2, oy + e.y + 6, 'skb', 8, c.color, 'center'); return; }
          if (e.danger) rect(e.x, e.y, e.w, e.h, focus ? '#5a1c20' : '#3a1418', focus ? GOLD : '#c0504a', focus ? 2 : 1);
          else rect(e.x, e.y, e.w, e.h, focus ? '#3a2c14' : PANEL, focus ? GOLD : '#e8dcc0', focus ? 2 : 1);
          glyph(e.label, ox + e.text_x, oy + e.text_y, Object.assign({}, e, { color: e.danger ? '#ffd0c4' : focus ? GOLD : CREAM }));
          return;
        }
        const st = (e.states ? A16[e.states] : A16.menu_states)[focus ? 'selected' : 'normal'];
        put(st.piece, e.x, e.y);
        glyph(e.label, ox + e.text_x, oy + e.text_y, Object.assign({}, e, { color: st.color }));
      };
      const A27 = art.loadout_a27;
      const trades = M.UI.inTrades(app), A30 = art.journal_a30, A31 = art.trades_a31;
      if (app.trades) Object.assign(v, M.UI.homeCounts(s));
      const q30 = (k, x, y) => g2.drawImage(images[A30.pieces[k].file], ox + x, oy + y);
      const q31 = (k, x, y) => g2.drawImage(images[A31.pieces[k].file], ox + x, oy + y);
      const width = (t, str) => textBitmap(str, t.font.includes('MobyardPress') ? 'ps' : 'skb', t.size, t.color).adv + 2;
      const at = (t, str, x, color) => glyph(str, ox + x, oy + t.y, Object.assign({}, t, { color }));
      const bar = (b, fill, p, g) => { const fw = Math.round(b.w * Math.max(0, Math.min(1, p / g))); if (fw > 0) g2.drawImage(images[A30.pieces[fill].file], 0, 0, fw, b.h, ox + b.x, oy + b.y, fw, b.h); };
      const shown = (c, key) => !c.show_in || c.show_in.includes(key);
      const q33 = (k, x, y) => g2.drawImage(images[A33.pieces[k].file], ox + x, oy + y);
      const ink = (str, x, y, color, align) => text(str, ox + x, oy + y, 'skb', 8, color, align);
      let lookDetail = null;
      const frameEls = M.UI.homeFrame(app), current = M.UI.activeTab(app);
      const hovered = app.screen === 'home_base' && !menuOpen ? M.UI.hoverTab(app) : null;
      const drawStations = () => {
        const S = A39.stations, now = Date.now();
        const blit = (p) => { if (p) g2.drawImage(images[p.file], M.UI.stationFrame(p, now) * p.w, 0, p.w, p.h, ox + p.x, oy + p.y, p.w, p.h); };
        const cut = (k, r) => { const p = A39.pieces[k]; slice(images[p.file], ox + r.x, oy + r.y, r.w, r.h, p.slice); };
        for (const st of M.UI.yardStations(app)) {
          if (st.locked) {
            blit(st.sprite);
            rect(st.x, st.y, st.w, st.h, 'rgba(16,12,24,0.59)');
            const lock = images[A27.pieces.lock.file];
            g2.drawImage(lock, ox + st.x + ((st.w - lock.width) >> 1), oy + st.y + ((st.h - lock.height) >> 1));
            cut(S.sign.pieces.locked, st.sign);
            text(st.label, ox + st.sign.x + 4, oy + st.sign.y + 2, 'skb', 8, A39.pieces[S.sign.pieces.locked].text_color);
            continue;
          }
          const on = st.id === current, hot = !on && (hovered === st.id || sel === st.id);
          blit(st.sprite); blit(st.sparkles);
          if (on || hot) cut(on ? S.brackets.selected : S.brackets.hover, st);
          if (on) blit(st.marker);
          const k = on ? S.sign.pieces.selected : S.sign.pieces.normal;
          cut(k, st.sign);
          text(st.label, ox + st.sign.x + 4, oy + st.sign.y + 2, 'skb', 8, A39.pieces[k].text_color);
          if (!on && badges.includes(st.id)) q39(S.badge.piece, st.badge.x, st.badge.y);
        }
        if (TP && TP.views) {
          rect(TP.x + 2, TP.y + 2, TP.w, TP.h, TP.shadow);
          rect(TP.x, TP.y, TP.w, TP.h, TP.fill, TP.border);
          rect(TP.x + 1, TP.y + 1, TP.w - 2, TP.h - 2, TP.fill, TP.inner);
          drawLook(TP, TP.worn);
          text(TP.title, ox + TP.tx, oy + TP.y + 13, 'ps', 8, GOLD, 'center');
          ink(TP.name, TP.tx, TP.y + 28, CREAM, 'center');
        }
        const W = M.UI.welcomeCard(app);
        if (W) {
          rect(W.x + 2, W.y + 2, W.w, W.h, W.shadow);
          rect(W.x, W.y, W.w, W.h, W.fill, W.border);
          rect(W.x + 1, W.y + 1, W.w - 2, W.h - 2, W.fill, W.inner);
          for (const l of W.lines) text(l.text, ox + W.x + W.w / 2, oy + W.y + l.dy, l.font, 8, l.color, 'center');
          if (W.arrow) {
            const { x, y, h } = W.arrow, head = 7;
            for (const [c, p] of [[INK, 1], [GOLD, 0]]) {
              for (let d = 0; d + 16 < h - head; d += 14) rect(x - 1 - p, y + d - p, 3 + 2 * p, 8 + 2 * p, c);
              rect(x - 2 - p, y + h - head - 12 - p, 5 + 2 * p, 12 + 2 * p, c);
              for (let i = 0; i < head; i++) rect(x - (head - 1 - i) - p, y + h - head + i - p, 2 * (head - 1 - i) + 1 + 2 * p, 1 + 2 * p, c);
            }
          }
        }
      };
      const badges = app.badges ? app.badges() : [];
      const TP = menuOpen ? null : M.UI.tradePreview(app), panelEls = M.UI.homePanel(app);
      const drawLook = (e, W2) => {
        const F = A32.heroes[PR.loadoutOf(s).hero].hero_idle.frames.base;
        for (const vw of e.views) {
          const file = F.hero[vw.facing], x = ox + vw.x - F.anchor.x, y = oy + vw.y - F.anchor.y;
          g2.drawImage(images[file], x, y);
          for (const l of layers(file, { armor: W2.armor, cape: W2.cape })) g2.drawImage(l, x, y);
        }
        if (W2.pet) { const I = A34.pets[W2.pet].idle; g2.drawImage(images[I.facings[e.pet.facing]], ox + e.pet.x - I.anchor.x, oy + e.pet.y - I.anchor.y); }
      };
      for (const e of frameEls.concat(panelEls)) {
        ox = layout.arenaX + (app.shake && e.id ? M.UI.shakeX(app.shake, e.id) : 0);
        if (trades && ((e.id === A31.reveal.id && !app.tradesReveal) || (e.id === A31.reveal.hint && app.tradesReveal))) continue;
        if (e.type === 'hero_preview') {
          const hero = PR.loadoutOf(s).hero, W2 = M.UI.lookPreview(app).worn;
          q33(e.piece, e.x, e.y);
          drawLook(e, W2);
          const pv = { hero: A27.heroes[hero].name, armor: W2.armor ? A33.items[W2.armor].name : e.none, cape: W2.cape ? A33.items[W2.cape].name : e.none };
          for (const t of [e.hero, e.armor, e.cape]) say(t, fillIn(t.text, pv));
          continue;
        }
        if (e.type === 'mastery_row') {
          const R = M.UI.masteryRow(s, e.item, sel === e.id), st = M.UI.journalStates().mastery[R.state];
          q30(st.piece, e.x, e.y);
          const ic = A30.pieces[R.icon].frame_size, bx = e.icon.box;
          q30(R.icon, e.icon.x + Math.floor((bx.w - ic.w) / 2), e.icon.y + Math.floor((bx.h - ic.h) / 2));
          say(e.name, R.name, st.name_color);
          say(e.kills, fillIn(R.kills === 1 ? e.kills.template_one : e.kills.text, { kills: R.kills }), st.count_color);
          bar(e.bar, st.bar_fill, R.progress, R.goal);
          say(e.count, fillIn(e.count.text, R), st.count_color);
          say(e.status, R.status, st.status_color);
          if (shown(e.check, R.state)) q30(e.check.piece, e.check.x, e.check.y);
          for (const L of e.levels) {
            const k = R.marks[L.index];
            if (!k) continue;
            q30(k.reached ? L.marker.reached : L.marker.open, L.marker.x, L.marker.y);
            at(L.kills, k.kills, L.kills.x, k.reached ? st.reached_color : st.level_open_color);
            let x = L.kills.x + width(L.kills, k.kills) + L.gap;
            if (k.emeralds) {
              q30(L.emerald.piece, x, L.y + L.emerald.dy);
              x += A30.pieces[L.emerald.piece].frame_size.w + L.emerald.gap;
              at(L.reward, k.reward, x, st.emerald_color);
            } else at(L.reward, k.reward, x, k.reached ? st.reached_color : st.reward_color);
          }
          continue;
        }
        if (e.type === 'biome_header') {
          const R = M.UI.biomeHeader(s, e.item), st = M.UI.journalStates().biome[R.state];
          q30(st.piece, e.x, e.y); q30(R.icon, e.icon.x, e.icon.y);
          say(e.name, R.name, st.name_color);
          say(e.completion, fillIn(e.completion.text, R), st.count_color);
          say(e.reward_tag, e.reward_tag.text);
          say(e.reward, R.banner, st.reward_color);
          if (shown(e.check, R.state)) q30(e.check.piece, e.check.x, e.check.y);
          continue;
        }
        if (e.type === 'mob_row') {
          const R = M.UI.mobRow(s, e.item, sel === e.id), st = M.UI.journalStates().mob[R.state];
          q30(st.piece, e.x, e.y); q30(R.icon, e.icon.x, e.icon.y);
          say(e.name, R.name, st.name_color);
          say(e.kind, R.kind, st.count_color);
          if (shown(e.bar, R.state)) bar(e.bar, st.bar_fill, R.progress, R.goal);
          if (shown(e.count, R.state)) say(e.count, fillIn(e.count.text, R), st.count_color);
          say(e.status, st.status, st.status_color);
          if (shown(e.check, R.state)) q30(e.check.piece, e.check.x, e.check.y);
          if (shown(e.unknown_hint, R.state)) say(e.unknown_hint, e.unknown_hint.text, st.count_color);
          continue;
        }
        if (e.type === 'chip') {
          const c = M.UI.chipLook(e, sel === e.id);
          slice(images[c.file], ox + e.x, oy + e.y, e.w, e.h, c.slice);
          text(e.text, ox + e.x + e.w / 2, oy + e.y + 5, 'skb', 8, c.color, 'center');
          if (e.badge) q39('badge', e.x + e.w - 6, e.y - 3);
          continue;
        }
        if (e.type === 'scrollbar') {
          if (e.vertical) { rect(e.x, e.y, e.w, e.h, e.border); rect(e.x, e.thumb.y, e.w, e.thumb.h, e.fill); continue; }
          rect(e.x, e.y, e.w, e.h, e.track, e.border); rect(e.thumb.x, e.y + 1, e.thumb.w, e.h - 2, e.fill); continue;
        }
        if (e.type === 'goal_row') {
          const U = M.UI.GOAL, R = M.UI.goalView(s, e.item, sel === e.id), B = U.bar, q = (k, x, y) => g2.drawImage(p24(k), ox + x, oy + y);
          rect(e.x, e.y, e.w, e.h, R.fill, R.border, R.thick);
          g2.drawImage(images[R.file], ox + e.x + U.icon.dx, oy + e.y + U.icon.dy);
          ink(R.title, e.x + U.title.dx, e.y + U.title.dy, R.titleColor);
          rect(e.x + B.dx, e.y + B.dy, B.w, B.h, '#0e0c12', '#4a4258');
          const fw = Math.round((B.w - 2) * R.progress / R.goal);
          if (fw > 0) rect(e.x + B.dx + 1, e.y + B.dy + 1, fw, B.h - 2, R.barColor);
          ink(R.count, e.x + U.count.dx, e.y + U.count.dy, '#ece2cc');
          ink(R.status, e.x + U.status.right, e.y + U.status.dy, R.statusColor, 'right');
          if (R.earned) q('check', e.x + U.status.right - M.UI.silkWidth(R.status) - 11, e.y + U.status.dy);
          const rb = ink(R.rewardText, e.x + U.reward.dx, e.y + U.reward.dy, R.rewardColor);
          if (R.emeralds) {
            const ex = e.x + U.reward.dx + rb.w + 5;
            q('emerald_inline', ex, e.y + U.reward.dy - 1);
            ink(R.reward, ex + 10, e.y + U.reward.dy, R.rewardColor);
          }
          if (R.later) { q('coming_later', e.x + 227, e.y + 30); ink('COMING LATER', e.x + 242, e.y + U.reward.dy, '#deceff'); }
          continue;
        }
        if (e.type === 'hero_card' || e.type === 'weapon_card') {
          const I = M.UI.cardView(s, e, sel === e.id), img = (f, x, y) => g2.drawImage(images[f], ox + x, oy + y);
          if (I.outline) { const t = I.outline.t; rect(e.x - t, e.y - t, e.w + 2 * t, e.h + 2 * t, I.outline.color); }
          rect(e.x, e.y, e.w, e.h, I.fill, I.border, I.thick);
          const B = I.badge;
          if (B) { rect(e.x + B.x, e.y + B.y, B.w, B.h, B.fill); g2.drawImage(checkMark(I.mark, B.check), ox + e.x + B.x + B.dx, oy + e.y + B.y + B.dy); }
          if (e.type === 'hero_card') {
            const U = M.UI.HERO, cx = e.x + e.w / 2;
            img(I.icon, e.x + U.icon.dx, e.y + U.icon.dy);
            if (I.locked) img(I.mark, e.x + 68, e.y + 5);
            ink(I.name, cx, e.y + U.name, I.nameColor, 'center');
            I.lines.forEach((l, i) => ink(l, cx, e.y + U.lines + i * U.pitch, I.lineColor, 'center'));
          } else {
            const U = M.UI.PAIR;
            img(I.icon, e.x + U.icon.dx + ((U.icon.w - I.iw) >> 1), e.y + ((e.h - I.ih) >> 1));
            if (I.locked) img(I.mark, e.x + e.w - 12, e.y + 5);
            ink(I.name, e.x + U.text, e.y + U.name, I.nameColor);
            ink(I.lines[0], e.x + U.text, e.y + U.line, I.lineColor);
          }
          continue;
        }
        if (e.type === 'look_head') {
          const b = ink(e.text, e.x, e.y + 11, GOLD);
          rect(e.x + b.w + 6, e.y + 14, e.w - b.w - 6, 1, '#5a5068');
          continue;
        }
        if (e.type === 'look_row') {
          const U = M.UI.LOOK, I = M.UI.lookView(app, e, sel === e.id), ty = e.y + U.value.dy;
          rect(e.x, e.y, e.w, e.h, I.fill, I.border, I.thick);
          if (e.pick) {
            ink(I.label, 274, ty, sel === e.id ? GOLD : CREAM);
            if (I.arrows) for (let i = 0; i < 4; i++) { rect(e.x + 9 - i, e.y + 9 + i, 1, 7 - 2 * i, I.color); rect(e.x + e.w - 10 + i, e.y + 9 + i, 1, 7 - 2 * i, I.color); }
          }
          const ix = e.x + (e.pick ? U.icon.dx : 8), vx = e.x + (e.pick ? U.value.dx : 32);
          if (I.icon) g2.drawImage(images[I.icon], ox + ix, oy + e.y + U.icon.dy);
          ink(I.value, vx, ty, I.color);
          ink(I.side, e.x + e.w - (e.pick ? U.right : 8), ty, I.sideColor, 'right');
          if (sel === e.id) lookDetail = I;
          continue;
        }
        if (e.type === 'look_detail') { if (lookDetail || e.empty) ink(lookDetail ? lookDetail.detail : e.empty, e.x, e.y, lookDetail ? lookDetail.detailColor : '#ece2cc'); continue; }
        if (e.type === 'shop_row') {
          const U = M.UI.TRADE, I = M.UI.tradeView(s, e.item, sel === e.id, app.buyPress, e.id);
          rect(e.x, e.y, e.w, e.h, I.fill, I.border, I.thick);
          if (I.stripe) rect(e.x + 1, e.y + 1, 2, e.h - 2, I.stripe);
          const fl = M.UI.flashAlpha(app.flash, e.id);
          if (fl > 0) { g2.fillStyle = 'rgba(255,236,160,' + fl.toFixed(3) + ')'; g2.fillRect(ox + e.x + I.thick, oy + e.y + I.thick, e.w - 2 * I.thick, e.h - 2 * I.thick); }
          g2.drawImage(images[I.icon], ox + e.x + U.icon.dx, oy + e.y + U.icon.dy);
          text(I.name, ox + e.x + U.name.dx, oy + e.y + U.name.dy, 'skb', 8, I.nameColor);
          text(I.sub, ox + e.x + U.sub.dx, oy + e.y + U.sub.dy, 'skb', 8, I.subColor);
          drawBuy(I.button, ox + U.button.x, oy + e.y + U.button.dy);
          continue;
        }
        if (e.type === 'trade_row') {
          const R = M.UI.tradeRow(s, e.item, sel === e.id), st = A31.row_states[R.state];
          q31(st.piece, e.x, e.y); q31(R.icon, e.icon.x, e.icon.y);
          say(e.name, R.name, st.name_color);
          say(e.detail, R.detail, st.detail_color);
          say(e.status, st.status, st.status_color);
          if (R.cost !== null) {
            const c = e.cost, str = String(R.cost), ic = c.icon;
            say(c, str, st.cost_color);
            q31(ic.piece, c.x - width(c, str) - ic.gap - A31.pieces[ic.piece].frame_size.w, c.y + ic.dy);
          }
          const mk = e.marker;
          if (R.base === 'earned_locked') q31(mk.earned_locked, mk.x, mk.y);
          if (R.base === 'owned') q31(mk.owned, e.status.x - width(e.status, st.status) - mk.gap - A31.pieces[mk.owned].frame_size.w, mk.owned_y);
          continue;
        }
        if (e.type === 'image') {
          put(e.piece, e.x, e.y);
          // MY-145: the hero a run would start with goes on with the scene itself, under everything drawn after it.
          if (e.piece === 'scene') {
            const YH = art.yard_a55.heroes, spot = (app.journal && YH[PR.loadoutOf(s).hero]) || YH.steve, hs = sprite(spot.file, {});
            g2.drawImage(hs.img, ox + spot.x - hs.ax, oy + spot.y - hs.ay);
          }
        }
        else if (e.type === 'text') say(e, fillIn(e.text, v));
        else if (e.type === 'balance') {
          put(e.piece, e.x, e.y); put(e.icon.piece, e.icon.x, e.icon.y);
          say(e.label, e.label.text); say(e.value, fillIn(e.value.text, v));
        } else if (e.type === 'beacon_glow') {
          const G = art.beacon_a17.glow_levels;
          g2.drawImage(images[G[Math.min(G.length - 1, v.beacon_level)].file], ox + e.x, oy + e.y);
          if (app.trades) {
            const on = (M.Cosmetics.worn(s).decor || []).concat(TP && TP.decor ? [TP.decor] : []);
            for (const id of A35.decor_layout.draw_order) if (on.includes(id)) { const D = A35.decor[id]; g2.drawImage(images[D.file], ox + D.x, oy + D.y); }
          }
          drawStations();
        } else if (e.type === 'upgrade_row') {
          const U = M.UI.ROW, I = M.UI.upgradeRow(s, e, sel === e.id, app.buyPress);
          rect(e.x, e.y, e.w, e.h, I.fill, I.border, I.thick);
          if (I.stripe) rect(e.x + 1, e.y + 1, 2, e.h - 2, I.stripe);
          const fl = M.UI.flashAlpha(app.flash, e.id);
          if (fl > 0) { g2.fillStyle = 'rgba(255,236,160,' + fl.toFixed(3) + ')'; g2.fillRect(ox + e.x + I.thick, oy + e.y + I.thick, e.w - 2 * I.thick, e.h - 2 * I.thick); }
          g2.drawImage(images[e.icon], ox + U.icon.x, oy + e.y + U.icon.dy);
          const nb = text(e.name, ox + U.name.x, oy + e.y + U.name.dy, 'ps', 8, I.nameColor);
          for (let i = 0; i < I.of; i++) put(i < I.rank ? 'pip_on' : 'pip_off', U.name.x + nb.w + U.pips.gap + i * U.pips.step, e.y + U.pips.dy);
          const F = U.effect, fy = e.y + F.dy, eb = text(I.effect.now, ox + F.x, oy + fy, 'skb', 8, I.effectColor);
          if (I.effect.next) {
            const ax = F.x + eb.w + F.gap;
            for (let i = 0; i < F.arrow; i++) rect(ax + i, fy - 1 + i, 1, 7 - 2 * i, I.arrowColor);
            text(I.effect.next, ox + ax + F.arrow + F.gap, oy + fy, 'skb', 8, I.nextColor);
          }
          drawBuy(I.button, ox + U.button.x, oy + e.y + U.button.dy);
        } else if (e.type === 'menu_item') button(e, sel === e.id);
      }
      ox = layout.arenaX;
      for (const q of M.UI.sparks(app.sparks, panelEls)) { g2.globalAlpha = q.alpha; rect(q.x, q.y, q.w, q.h, q.color); }
      g2.globalAlpha = 1;
      // Tabs go over the panel so the active one joins it.
      for (const e of frameEls) {
        if (e.type === 'later_tab') { tab(A39.tabs[e.id].locked.piece, e.x + M.UI.shakeX(app.shake, e.id), e.y); continue; }
        if (e.type !== 'tab') continue;
        const T = A39.tabs[e.id], on = current === e.id, focus = sel === e.id;
        tab((on ? T.selected : focus || hovered === e.id ? T.hover : T.normal).piece, e.x, e.y);
        if (!on && badges.includes(e.id)) q39('badge', e.x + M.UI.HOME.tabs.badge, 49);
        if (on && focus) {
          g2.fillStyle = GOLD;
          g2.fillRect(ox + e.x + 1, oy + e.y + 1, e.w - 2, 1); g2.fillRect(ox + e.x + 1, oy + e.y + 2, 1, e.h - 2); g2.fillRect(ox + e.x + e.w - 2, oy + e.y + 2, 1, e.h - 2);
        }
      }
      const FL = app.float && M.UI.balanceFloat(app.float, frameEls.find((e) => e.type === 'balance'));
      if (FL) {
        const b = textBitmap(FL.text, 'skb', 8, FL.color), fx = FL.right - b.w;
        g2.globalAlpha = FL.alpha;
        rect(fx - 4, FL.y - 3, b.w + 8, b.h + 6, INK, FL.color);
        text(FL.text, ox + fx, oy + FL.y, 'skb', 8, FL.color);
        g2.globalAlpha = 1;
      }
      const HM = M.UI.HOME;
      if (app.hint) say(HM.hint, app.hint());
      if (menuOpen) {
        g2.fillStyle = 'rgba(10,8,14,0.47)'; g2.fillRect(0, 0, layout.viewW, layout.viewH);
        gear('focused');
        const m = HM.menu;
        rect(m.x + 2, m.y + 2, m.w, m.h, '#06040a');
        rect(m.x, m.y, m.w, m.h, PANEL, '#e8dcc0');
        rect(m.x + 1, m.y + 1, m.w - 2, m.h - 2, PANEL, '#3a3444');
        rect(m.x + m.w - 14, m.y - 4, 6, 4, PANEL);
        const r0 = HM.items[0];
        text('SETTINGS', ox + r0.x, oy + 60, 'ps', 8, GOLD);
        rect(r0.x, HM.divider, r0.w, 1, '#4a4258');
        text('DANGER ZONE', ox + r0.x, oy + HM.divider + 8, 'skb', 8, '#ffc4b0');
        HM.items.forEach((e, i) => {
          const it = items[i], f = i === app.sel;
          if (it.danger) rect(e.x, e.y, e.w, e.h, '#3a1418', f ? GOLD : '#c0504a');
          else rect(e.x, e.y, e.w, e.h, f ? '#3a2c14' : PANEL, f ? GOLD : '#bfb4a0');
          if (it.volume) { drawVolume(it, s.volume[it.volume], { x: ox + e.x, y: oy + e.y }, f ? GOLD : CREAM, 0, app.pressed ? app.pressed() : null, M.UI.GEAR_VOL, !!app.hover && app.overLabel === it.id); return; }
          text(it.label, ox + e.x + e.w / 2, oy + e.y + 6, 'skb', 8, it.danger ? '#ffd0c4' : f ? GOLD : CREAM, 'center');
        });
      }
      if (app.screen === 'reset_confirm') {
        dim();
        const f = items[app.sel].id;
        for (const e of M.UI.resetDialog()) {
          if (e.type === 'image') put(e.piece, e.x, e.y);
          else if (e.type === 'text') say(e, e.text);
          else if (e.type === 'menu_item') button(e, f === e.id);
        }
      }
    }

    const A19 = art.enchants_a19;
    const p19 = (k) => images[A19.pieces[k].file];
    function drawPick(app) {
      const ox = layout.arenaX, oy = layout.arenaY, game = app.game(), offer = game.variety.offer, P = M.UI.PICK;
      const els = A19.pick.layout.elements, el = (id) => els.find((e) => e.id === id);
      nine(p19('panel_pick'), ox + P.x, oy + P.y, P.w, app.pickReveal ? P.h : P.short, 8);
      const head = el('heading');
      glyph(head.text, ox + head.x, oy + P.titleY, head);
      const C0 = M.UI.pickContext(game), tw = C0.text.length * 8, all = tw + (C0.held.length ? 8 + C0.held.length * 20 - 4 : 0), cx0 = ox + 320 - Math.floor(all / 2);
      text(C0.text, cx0, oy + P.countY, 'ps', 8, LK.cream);
      C0.held.forEach((id, i) => g2.drawImage(p19(A19.enchantments[id].small.piece), cx0 + tw + 8 + i * 20, oy + P.countY - 4));
      for (const e of M.UI.pickCards()) {
        if (!offer[e.index]) continue;
        const id = offer[e.index], C = A19.enchantments[id], D = M.UI.enchantCard(id, game), st = A19.pick.card_states[app.sel === e.index ? 'selected' : 'normal'];
        const x = ox + e.x, y = oy + e.y, cx = x + e.w / 2;
        slice(p19(st.piece), x, y, e.w, e.h, { left: 8, right: 8, top: 70, bottom: 8 });
        g2.drawImage(p19(C.card.piece), cx - 16, y + P.icon);
        text(C.name, cx, y + P.name, 'ps', 8, st.name_color, 'center');
        D.lines.forEach((line, j) => text(line, cx, y + P.desc + j * 12, 'skb', 8, st.description_color, 'center'));
        if (D.detail) text(D.detail, cx, y + P.detail, 'skb', 8, LK.bar, 'center');
        D.weapons.forEach((w, j) => {
          g2.globalAlpha = w.owned ? 1 : P.dim;
          weaponIcon(game, w.weapon, cx + (j - (D.weapons.length - 1) / 2) * 28, y + P.weapons + 12);
          g2.globalAlpha = 1;
        });
        if (D.note) text(D.note, cx, y + (D.weapons.length ? P.note : P.detail), 'skb', 8, LK.salmon, 'center');
      }
      if (!app.pickReveal) return;
      g2.drawImage(p19('divider_pick'), ox + 56, oy + P.dividerY);
      const rev = el('reveal');
      glyph(rev.text, ox + rev.x, oy + P.aloneY, rev);
    }
    function drawStrip(app, B, sel) {
      const S = A19.upgrades_strip, owned = app.game().variety.owned;
      nine(p19(S.panel.piece), B.x, B.y, B.w, B.h, 6);
      glyph(S.label.text, B.x + 10, B.y + 8, S.label);
      glyph(owned.length + '/' + M.TUNING.progression.enchants.maxPerRun, B.x + 10, B.y + 20, S.count);
      for (const e of B.slots) {
        const st = S.slot_states[e.id ? 'filled' : 'empty'], on = !!e.id && e.id === sel;
        if (on) framed(e.x, e.y, e.w, e.h, GOLD, '#3a2c14');
        else g2.drawImage(p19(st.piece), e.x, e.y);
        if (!e.id) continue;
        const C = A19.enchantments[e.id];
        g2.drawImage(p19(C.small.piece), e.x + 5, e.y + 4);
        text(C.name, e.x + 26, e.y + 9, 'skb', 8, on ? GOLD : st.color);
      }
      const L = M.UI.stripLine(app);
      if (!L) return;
      const w1 = M.UI.silkWidth(L.text), w2 = L.detail ? M.UI.silkWidth(L.detail) + 16 : 0, x = B.x + Math.floor((B.w - w1 - w2) / 2), y = B.y + 39;
      text(L.text, x, y, 'skb', 8, LK.cream);
      if (L.detail) { box(x + w1 + 7, y + 2, 2, 2, LK.edge); text(L.detail, x + w1 + 16, y, 'skb', 8, LK.bar); }
    }

    function drawScreen(app) {
      const VW = layout.viewW, VH = layout.viewH;
      const cx = Math.floor(VW / 2), cy = Math.floor(VH / 2);
      dim(app.screen === 'title' && app.demo ? 0.3 : undefined);
      const box = (w, h) => { const x = cx - w / 2, y = cy - h / 2; panel(x, y, x + w - 1, y + h - 1); return { x, y }; };
      if (app.screen === 'title') {
        const top = M.UI.titleTop(layout, app), logo = M.UI.logoRect(layout, app);
        g2.drawImage(piece('logo'), logo.x, logo.y);
        const end = top + 64 + 30 + 30 * app.items().length;
        panel(cx - 110, top + 64, cx + 109, end);
        menu(app, cx);
      } else if (app.screen === 'arenas') {
        drawArenaSelect(app);
      } else if (app.screen === 'controls') {
        const K = M.UI.controlsLayout(app, layout);
        panel(K.x, K.y, K.x + K.w - 1, K.y + K.h - 1);
        text('CONTROLS', cx, K.y + 14, 'ps', 16, GOLD, 'center');
        for (const grp of K.groups) {
          text(grp.title, grp.x, grp.y, 'ps', 8, GOLD);
          fill(grp.x, grp.y + 12, grp.w, 1, LK.bevel);
          for (const r of grp.rows) {
            text(r.label, r.x, r.y + (r.font === 'ps' ? 3 : 4), r.font, 8, LK.body);
            for (const c of r.caps) {
              framed(c.x, c.y, c.w, c.h, '#8a8098', LK.cap);
              text(c.text, c.x + 4, c.y + 3, 'ps', 8, LK.cream);
            }
          }
        }
        menu(app, cx);
      } else if (app.screen === 'upgrades') {
        drawUpgrades(app);
      } else if (app.screen === 'pause') {
        const PZ = M.UI.PAUSE, b = box(PZ.w, PZ.h), sum = M.UI.pauseSummary(app.game());
        text('PAUSED', cx, b.y + 16, 'ps', 16, GOLD, 'center');
        text(sum[0], cx, b.y + 42, 'skb', 8, LK.cream, 'center');
        text(sum[1], cx, b.y + 54, 'skb', 8, LK.body, 'center');
        fill(cx - PZ.row / 2, b.y + PZ.top + PZ.split * M.UI.MENU_STEP, PZ.row, 1, LK.bevel);
        menu(app, cx);
      } else if (app.screen === 'leave_confirm') {
        const LV = M.UI.LEAVE, b = box(LV.w, LV.h), t = M.UI.leaveText(app);
        text(t.title, cx, b.y + 18, 'ps', 16, GOLD, 'center');
        t.lines.forEach((s, i) => {
          const font = s.length * 8 <= LV.w - 32 ? 'ps' : 'skb';
          text(s, cx, b.y + 50 + i * 16, font, 8, i ? LK.bar : LK.cream, 'center');
        });
        menu(app, cx);
      } else if (app.screen === 'home_base' || app.screen === 'reset_confirm') {
        drawHome(app);
      } else if (app.screen === 'enchant') {
        drawPick(app);
      } else if (app.screen === 'victory' || (app.screen === 'gameover' && app.runEnd)) {
        drawEnd(app);
      } else if (app.screen === 'gameover') {
        const o = M.UI.gameOverLayout(app, layout);
        panel(o.x, o.y, o.x + o.w - 1, o.y + o.h - 1);
        text('GAME OVER', cx, o.y + 16, 'ps', 16, GOLD, 'center');
        const over = drawStats(app, o.x + o.inset, o.y + 48, 220, 16, 'skb');
        if (over) text(over, o.x + o.inset + 220, o.y + 128, 'skb', 8, GOLD, 'right');
        menu(app, cx);
      }
    }

    let fadeLayer = null;
    function draw(app) {
      const game = app.game();
      const demo = !game && app.demo ? app.demo.game : null;
      const want = game ? game.arenaId : 'open';
      if (want !== sceneId) { sceneId = want; backdrop = null; }
      if (!backdrop) buildBackdrop();
      g2 = vctx;
      vctx.drawImage(backdrop, 0, 0);
      if (game) {
        const extras = app.hudExtras ? app.hudExtras() : true, fx = M.Fx.of(game).update();
        drawGame(game, extras, extras ? fx : null);
        drawWorld(extras ? fx.shake() : null);
        const alpha = app.hudAlpha ? app.hudAlpha() : 1;
        if (alpha >= 1) drawHud(game, extras, !!app.promptOn && app.promptOn(), app.screen === 'upgrades', fx);
        else if (alpha > 0) {
          if (!fadeLayer || fadeLayer.width !== view.width || fadeLayer.height !== view.height) {
            fadeLayer = makeCanvas(view.width, view.height);
            fadeLayer.getContext('2d').imageSmoothingEnabled = false;
          }
          g2 = fadeLayer.getContext('2d');
          g2.clearRect(0, 0, fadeLayer.width, fadeLayer.height);
          drawHud(game, false, false, false, fx);
          g2 = vctx;
          vctx.globalAlpha = alpha; vctx.drawImage(fadeLayer, 0, 0); vctx.globalAlpha = 1;
        }
      } else if (demo) {
        drawGame(demo);
        vctx.drawImage(frame, layout.arenaX, layout.arenaY);
      } else {
        const sc = scenes[sceneId];
        vctx.drawImage(sc.full, layout.arenaX, layout.arenaY);
        vctx.drawImage(sc.edge.img, layout.arenaX + sc.edge.x, layout.arenaY + sc.edge.y);
      }
      if (app.screen !== 'playing') drawScreen(app);
      return view;
    }

    return { frame, draw, drawScene, drawPickups, resize, textBitmap };
  }

  M.Render = { loadArt, createRenderer, makeCanvas };
  if (isNode) module.exports = M;
})();
