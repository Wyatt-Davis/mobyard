(function () {
  'use strict';
  const isNode = typeof module === 'object' && module.exports && typeof require === 'function';
  const M = globalThis.Mobyard || (globalThis.Mobyard = {});

  // Original synthesized effects for every §2.11 event.
  // Each layer: [wave, startHz, endHz, seconds, volume, delay]
  const SOUNDS = {
    bow: [['triangle', 520, 180, 0.12, 0.5], ['noise', 3000, 1200, 0.08, 0.25]],
    sword: [['noise', 5000, 900, 0.14, 0.45], ['square', 900, 600, 0.05, 0.12]],
    crossbow: [['square', 300, 90, 0.14, 0.35], ['noise', 2500, 600, 0.1, 0.35]],
    tnt: [['square', 160, 110, 0.1, 0.35], ['noise', 800, 300, 0.08, 0.3]],
    potion: [['sine', 400, 900, 0.14, 0.35], ['noise', 2000, 3500, 0.1, 0.15]],
    dispenser: [['square', 120, 80, 0.14, 0.4], ['square', 240, 200, 0.06, 0.2, 0.08]],
    potionSplash: [['noise', 6000, 1500, 0.25, 0.45], ['sine', 1400, 700, 0.12, 0.2], ['sine', 1900, 1100, 0.1, 0.15, 0.05]],
    dispenserShot: [['triangle', 700, 260, 0.08, 0.3], ['noise', 3500, 1500, 0.05, 0.15]],
    hit: [['square', 220, 140, 0.07, 0.25]],
    mobDeath: [['sawtooth', 260, 60, 0.22, 0.25], ['noise', 1200, 300, 0.18, 0.2]],
    heroHurt: [['square', 330, 110, 0.2, 0.4], ['noise', 900, 300, 0.12, 0.25]],
    creeperHiss: [['noise', 4000, 7000, 0.9, 0.3]],
    ravagerRoar: [['sawtooth', 110, 55, 0.9, 0.45], ['sawtooth', 117, 58, 0.9, 0.35], ['noise', 600, 200, 0.8, 0.3]],
    explosion: [['noise', 1800, 80, 0.7, 0.7], ['sine', 120, 30, 0.5, 0.6]],
    pickup: [['square', 660, 660, 0.06, 0.25], ['square', 990, 990, 0.1, 0.25, 0.06]],
    chest: [['triangle', 392, 392, 0.1, 0.4], ['triangle', 523, 523, 0.1, 0.4, 0.09], ['triangle', 784, 784, 0.2, 0.4, 0.18]],
    weaponUnlock: [['square', 523, 523, 0.08, 0.25], ['square', 659, 659, 0.08, 0.25, 0.08], ['square', 784, 784, 0.08, 0.25, 0.16], ['square', 1047, 1047, 0.2, 0.25, 0.24]],
    upgrade: [['triangle', 440, 880, 0.25, 0.45], ['sine', 1320, 1320, 0.2, 0.25, 0.2]],
    waveStart: [['sawtooth', 196, 196, 0.18, 0.3], ['sawtooth', 262, 262, 0.3, 0.3, 0.18]],
    waveClear: [['triangle', 523, 523, 0.12, 0.4], ['triangle', 659, 659, 0.12, 0.4, 0.12], ['triangle', 784, 784, 0.3, 0.4, 0.24]],
    gameOver: [['square', 392, 392, 0.2, 0.3], ['square', 330, 330, 0.2, 0.3, 0.2], ['square', 262, 196, 0.5, 0.3, 0.4]],
    victory: [['square', 523, 523, 0.12, 0.25], ['square', 659, 659, 0.12, 0.25, 0.12], ['square', 784, 784, 0.12, 0.25, 0.24], ['triangle', 1047, 1047, 0.5, 0.4, 0.36], ['triangle', 784, 784, 0.5, 0.25, 0.36]],
    purchase: [['triangle', 784, 784, 0.08, 0.35], ['triangle', 1175, 1175, 0.1, 0.35, 0.08], ['sine', 1568, 1568, 0.25, 0.3, 0.16]],
    enchantPick: [['sine', 660, 990, 0.18, 0.3], ['triangle', 990, 1320, 0.22, 0.25, 0.1], ['sine', 1320, 1760, 0.3, 0.2, 0.2]],
    pearl: [['sine', 300, 1200, 0.12, 0.35], ['triangle', 1200, 400, 0.16, 0.3, 0.1]],
    elite: [['square', 330, 330, 0.1, 0.25], ['square', 495, 495, 0.1, 0.25, 0.1], ['triangle', 660, 880, 0.25, 0.3, 0.2]],
    mace: [['sine', 180, 45, 0.22, 0.6], ['noise', 1400, 200, 0.16, 0.45], ['square', 140, 70, 0.08, 0.2]],
    trident: [['triangle', 1200, 500, 0.16, 0.35], ['sine', 2400, 1800, 0.2, 0.15, 0.03], ['noise', 4000, 2000, 0.1, 0.2]],
    windCharge: [['noise', 600, 3500, 0.18, 0.4], ['sine', 250, 600, 0.14, 0.2]],
    windBurst: [['noise', 4000, 300, 0.35, 0.55], ['sine', 220, 70, 0.25, 0.35]],
    witherAttack: [['sawtooth', 200, 70, 0.35, 0.35], ['square', 150, 60, 0.3, 0.2, 0.05], ['noise', 1500, 300, 0.3, 0.3]],
    elderAttack: [['sine', 900, 300, 0.4, 0.4], ['square', 450, 150, 0.35, 0.15], ['triangle', 1350, 450, 0.3, 0.2, 0.04]],
    dragonAttack: [['noise', 300, 2500, 0.5, 0.5], ['sawtooth', 90, 160, 0.45, 0.3], ['sawtooth', 95, 170, 0.45, 0.25]],
    menuMove: [['square', 440, 520, 0.04, 0.18]],
  };
  const MAX_VOICES = 12, MIN_GAP_MS = 50;
  const duration = (name) => Math.max(...SOUNDS[name].map((l) => l[3] + (l[5] || 0)));

  // Game events mapped to sounds.
  const EVENTS = {
    shoot: (d) => d.weapon, tntPlaced: 'tnt', potionThrown: 'potion', dispenserPlaced: 'dispenser',
    potionSplash: 'potionSplash', dispenserShot: 'dispenserShot', mobHit: 'hit', mobKilled: 'mobDeath',
    heroHurt: 'heroHurt', fuseStart: 'creeperHiss', ravagerRoar: 'ravagerRoar', explosion: 'explosion',
    pickup: (d) => (d.kind === 'weapon' ? 'weaponUnlock' : d.kind === 'chest' ? null : 'pickup'), chest: 'chest',
    bossAttack: (d) => ({ wither: 'witherAttack', elder: 'elderAttack', dragon: 'dragonAttack' })[d.pattern] || null,
    pearl: 'pearl', elite: 'elite', upgrade: 'upgrade', waveStart: 'waveStart', waveClear: 'waveClear', gameOver: 'gameOver',
  };
  function soundFor(type, d = {}, game = null) {
    if (type === 'shoot' && (d.weapon === 'tnt' || d.weapon === 'potion' || d.weapon === 'dispenser')) return null;
    if (game) {
      const v = (w) => M.Weapons.variantOf(game, w);
      if (type === 'shoot' && v(d.weapon)) return v(d.weapon);
      if (type === 'potionThrown' && v('potion') === 'windCharge') return 'windCharge';
      if (type === 'potionSplash' && v('potion') === 'windCharge') return 'windBurst';
    }
    const e = EVENTS[type];
    return typeof e === 'function' ? e(d) : e || null;
  }

  // R20 audio keys (AUDIO_AUDIT.md) for each game event. Each entry: [key, playbackRate].
  const VOICE = { zombie: ['mob.zombie', 1], skeleton: ['mob.skeleton', 1], spider: ['mob.spider', 1], ravager: ['mob.ravager', 1],
    zombified_piglin: ['mob.piglin', 1], magma_cube: ['mob.slime', 0.8], blaze: ['mob.blaze', 1], hoglin: ['mob.hoglin', 1], wither: ['mob.wither', 1],
    enderman: ['mob.enderman', 1], endermite: ['mob.slime', 1.6], shulker: ['mob.shulker', 1], phantom: ['mob.phantom', 1], ender_dragon: ['mob.dragon', 1],
    drowned: ['mob.zombie', 0.85], pufferfish: ['mob.puffer', 1], guardian: ['mob.guardian', 1], zombie_nautilus: ['mob.nautilus', 1], elder_guardian: ['mob.guardian', 0.7] };
  const SHOOT = { bow: 'sfx.bow', sword: 'sfx.sword', crossbow: 'sfx.crossbow', mace: 'sfx.mace', trident: 'sfx.trident' };
  const STATUS = { poison: 'sfx.poison', slowness: 'sfx.slow', fire: 'sfx.burn' };
  const BOSS = { wither: ['sfx.witherShoot'], elder: ['sfx.beam'], dragon: ['sfx.dragonBreath'] };
  const UI = { menuMove: 'ui.move', toggle: 'ui.toggle', tab: 'ui.tab', deny: 'ui.deny', notice: 'ui.notice', medal: 'ui.medal', purchase: 'ui.purchase', enchantPick: 'sfx.enchant', victory: 'music.victory', gameOver: 'music.gameOver' };
  // The synth key each audio key falls back to when its file is missing.
  const FALLBACK = { 'sfx.bow': 'bow', 'sfx.sword': 'sword', 'sfx.crossbow': 'crossbow', 'sfx.tntPlace': 'tnt', 'sfx.potionThrow': 'potion', 'sfx.glassBreak': 'potionSplash',
    'sfx.dispenserPlace': 'dispenser', 'sfx.dispenserShot': 'dispenserShot', 'sfx.mace': 'mace', 'sfx.trident': 'trident', 'sfx.windCharge': 'windCharge', 'sfx.windBurst': 'windBurst',
    'sfx.hit': 'hit', 'sfx.poof': 'mobDeath', 'sfx.heroHurt': 'heroHurt', 'sfx.explosion': 'explosion', 'sfx.hiss': 'creeperHiss', 'mob.ravager': 'ravagerRoar',
    'sfx.witherShoot': 'witherAttack', 'sfx.beam': 'elderAttack', 'sfx.dragonBreath': 'dragonAttack', 'sfx.elite': 'elite', 'sfx.pickup': 'pickup', 'sfx.emerald': 'pickup',
    'sfx.chestOpen': 'chest', 'sfx.unlock': 'weaponUnlock', 'sfx.levelUp': 'upgrade', 'sfx.teleport': 'pearl', 'sfx.waveStart': 'waveStart', 'sfx.waveClear': 'waveClear',
    'music.victory': 'victory', 'music.gameOver': 'gameOver', 'ui.move': 'menuMove', 'ui.toggle': 'menuMove', 'ui.tab': 'menuMove', 'ui.purchase': 'purchase', 'sfx.fireball': 'bow', 'sfx.shulkerShot': 'bow', 'sfx.enchant': 'enchantPick', 'sfx.enchantOffer': 'enchantPick' };
  // MY-125 (A19): the three loudest menu files, about 5 dB down.
  const LEVEL = { 'ui.confirm': 0.56, 'ui.pause': 0.56, 'ui.toggle': 0.56 };
  const BACK = ['controls>home_base', 'arenas>home_base', 'home_base>gameover', 'home_base>victory', 'upgrades>pause', 'controls>pause', 'leave_confirm>pause'];
  // MY-129 (A20-A22): key sounds take a voice from the oldest other sound; jingles sit outside the pool.
  const KEY_SOUNDS = ['sfx.heroHurt', 'sfx.unlock', 'sfx.weaponDrop', 'sfx.levelUp', 'sfx.waveStart', 'sfx.waveClear', 'sfx.enchantOffer', 'sfx.enchant'];
  const isKey = (k) => k.startsWith('ui.') || KEY_SOUNDS.includes(k);
  const JINGLE_GAIN = 1 / 1.4; // the music bus runs at 1.4 at the default 70%
  // MY-130 (A23-A31): caps in seconds and the short fade of every cut.
  const CAP = { 'sfx.burn': 0.8, 'sfx.fireball': 0.6 }, MOST = { 'sfx.burn': 2 }, CUT = 0.05;
  const mobKind = (game, d) => { const m = game && game.mobs && game.mobs.find((q) => q.id === d.id); return (m && m.kind) || d.type || null; };
  // Every audio key an event plays, as [key, rate] pairs.
  function route(type, d = {}, game = null) {
    const v = (w) => (game ? M.Weapons.variantOf(game, w) : null);
    const voice = (k) => (VOICE[k] ? [VOICE[k]] : []);
    switch (type) {
      case 'shoot': { if (d.weapon === 'tnt' || d.weapon === 'potion' || d.weapon === 'dispenser') return []; const k = SHOOT[v(d.weapon) || d.weapon]; return k ? [[k, 1]] : []; }
      case 'tntPlaced': return [['sfx.tntPlace', 1]];
      case 'tntLit': return [['sfx.fuse', 1]];
      case 'potionThrown': return [[v('potion') === 'windCharge' ? 'sfx.windCharge' : 'sfx.potionThrow', 1]];
      case 'potionSplash': return [[v('potion') === 'windCharge' ? 'sfx.windBurst' : 'sfx.glassBreak', 1]];
      case 'dispenserPlaced': return [['sfx.dispenserPlace', 1]];
      case 'dispenserShot': return [['sfx.dispenserShot', 1]];
      case 'dispenserHit': return [['sfx.blockHit', 1]];
      case 'dispenserRemoved': return [['sfx.blockBreak', 1]];
      case 'tridentReturn': return [['sfx.tridentReturn', 1]];
      case 'projectileStop': return d.reason === 'block' ? [['sfx.arrowThud', 1]] : [];
      case 'mobHit': return [['sfx.hit', 1]];
      case 'mobKilled': { const k = mobKind(game, d); return [['sfx.poof', 1]].concat(k === 'creeper' ? [] : voice(k), k === 'drowned' ? [['sfx.splash', 1]] : []); }
      case 'heroHurt': return [['sfx.heroHurt', 1]];
      case 'explosion': return [['sfx.explosion', 1]];
      case 'fuseStart': return [['sfx.hiss', 1]];
      case 'skeletonShoot': { const k = mobKind(game, d); return k === 'guardian' ? [['sfx.beam', 1.2, 0.5]] : k === 'blaze' ? [['sfx.fireball', 1]] : k === 'shulker' ? [['sfx.shulkerShot', 1]] : [['sfx.bow', 0.9]]; }
      case 'spawn': { const k = mobKind(game, d); if (d.type === 'ravager') return []; return (k === 'zombie' || k === 'drowned') && ((d.id * 2654435761) >>> 0) % 4 === 0 ? voice(k).concat(k === 'drowned' ? [['sfx.splash', 1]] : []) : []; }
      case 'ravagerRoar': { const k = mobKind(game, d); return VOICE[k] ? voice(k) : [['mob.ravager', 1]]; } // the boss's one arrival voice
      case 'teleport': return [['sfx.teleport', 1]];
      case 'chargeWindup': return [['sfx.chargeWindup', 1]];
      case 'chargeStart': return [['sfx.whoosh', 1]];
      case 'bossWindup': return [['sfx.bossWindup', 1]];
      case 'bossAttack': return (BOSS[d.pattern] || []).map((k) => [k, 1]);
      case 'elite': return [['sfx.elite', 1]];
      case 'status': return STATUS[d.kind] ? [[STATUS[d.kind], 1]] : [];
      case 'regen': return [['sfx.heal', 1]];
      case 'drop': return [['sfx.drop', 1]];
      case 'pickup': return d.kind === 'weapon' ? [['sfx.unlock', 1]] : d.kind === 'chest' ? [] : [[d.kind === 'emerald' ? 'sfx.emerald' : 'sfx.pickup', 1]];
      case 'chestSpawned': return [['sfx.chestAppear', 1]];
      case 'chest': return [['sfx.chestOpen', 1]];
      case 'weaponDropped': return [['sfx.weaponDrop', 1]];
      case 'weaponSelected': return [['ui.select', 1]];
      case 'upgrade': return [['sfx.levelUp', 1]];
      case 'pearl': return [['sfx.teleport', 1]];
      case 'waveStart': return [['sfx.waveStart', 1]];
      case 'waveClear': return [['sfx.waveClear', 1]];
      case 'enchantOffer': return [['sfx.enchantOffer', 1]];
      case 'gameOver': return [['music.gameOver', 1]];
      default: return [];
    }
  }
  // The legacy synth name for a key, used as its log name and fallback.
  const synthOf = (key) => FALLBACK[key] || null;
  const COMBAT = /^(sfx\.(bow|sword|crossbow|mace|trident|hit|poof|arrowThud|dispenserShot|explosion)|mob\.)/;
  // Which music track fits the app right now.
  function musicFor(app) {
    if (!app) return null;
    const s = app.screen;
    if (s === 'victory' || s === 'gameover') return null;
    if (s === 'home_base' || s === 'reset_confirm' || (s === 'controls' && app.settings)) return 'music.home';
    const g = app.game && app.game();
    if (g && (s === 'playing' || s === 'pause' || s === 'enchant' || s === 'upgrades' || s === 'leave_confirm' || (s === 'controls' && app.controlsFrom))) {
      if (M.Hud && M.Hud.boss(g)) return 'music.boss';
      return 'music.' + ({ heavy: 'cover' }[g.arenaId] || g.arenaId);
    }
    return 'music.menu';
  }

  function createSound(opts = {}) {
    const now = opts.now || (() => performance.now());
    const makeCtx = opts.createContext || (() => {
      const C = globalThis.AudioContext || globalThis.webkitAudioContext;
      return C ? new C() : null;
    });
    const fetcher = opts.fetch || ((u) => globalThis.fetch(u));
    const base = opts.base || 'audio/';
    const warn = opts.warn || ((m) => { try { console.warn(m); } catch (e) { /* none */ } });
    const rand = opts.random || Math.random;
    const s = { ctx: null, master: null, sfxGain: null, musicGain: null, muted: !!opts.muted, started: false, voices: [], last: {}, log: [], noise: null,
      away: false, live: [], fuses: {}, run: { game: null, status: {}, slow: false }, tune: null, volume: { music: 70, sfx: 100 }, manifest: null, manifestState: 'idle', raw: {}, buffers: {}, failed: {}, music: null, track: null, want: null };
    const gainOf = (k) => s.volume[k] / 100;
    s.start = () => {
      if (s.started) { if (!s.away && s.ctx && s.ctx.state === 'suspended' && s.ctx.resume) s.ctx.resume().catch(() => {}); return; }
      s.started = true;
      try { s.ctx = makeCtx(); } catch (e) { s.ctx = null; }
      if (!s.ctx) return;
      s.master = s.ctx.createGain();
      s.master.gain.value = level();
      s.master.connect(s.ctx.destination);
      s.sfxGain = s.ctx.createGain(); s.sfxGain.gain.value = gainOf('sfx'); s.sfxGain.connect(s.master);
      s.musicGain = s.ctx.createGain(); s.musicGain.gain.value = gainOf('music') * 2; s.musicGain.connect(s.master);
      const len = Math.floor(s.ctx.sampleRate);
      s.noise = s.ctx.createBuffer(1, len, s.ctx.sampleRate);
      const ch = s.noise.getChannelData(0);
      let seed = 0x1234567;
      for (let i = 0; i < len; i++) { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; ch[i] = seed / 2147483648 - 1; }
      if (s.away) hold('suspend');
      else if (s.ctx.state === 'suspended' && s.ctx.resume) s.ctx.resume().catch(() => {});
      for (const k of Object.keys(s.raw)) decode(k);
    };
    function level() { return s.muted || s.away ? 0 : 0.35; }
    function hold(how) {
      if (!s.ctx || !s.ctx[how]) return;
      try { const p = s.ctx[how](); if (p && p.catch) p.catch(() => {}); } catch (e) { /* closed */ }
    }
    s.setMuted = (m) => {
      s.muted = !!m;
      if (s.master) s.master.gain.value = level();
    };
    // MY-124: silence while the tab or window is away. resume is always asked for, since a suspend may still be pending.
    s.setAway = (on) => {
      on = !!on;
      if (on === s.away) return;
      s.away = on;
      if (s.master) s.master.gain.value = level();
      if (on) hold('suspend'); else if (s.ctx && s.ctx.suspend) hold('resume');
    };
    s.listen = (win, doc) => {
      const shown = () => !doc.hidden;
      win.addEventListener('blur', () => s.setAway(true));
      win.addEventListener('focus', () => { if (shown()) s.setAway(false); });
      doc.addEventListener('visibilitychange', () => { if (!shown()) s.setAway(true); else if (doc.hasFocus()) s.setAway(false); });
    };
    // Any key or press on a visible page ends the away state, then starts audio.
    s.wake = (doc) => { if (!doc || !doc.hidden) s.setAway(false); s.start(); };
    s.setVolume = (v) => {
      for (const k of ['music', 'sfx']) if (v && Number.isFinite(v[k])) s.volume[k] = Math.max(0, Math.min(100, v[k]));
      if (s.sfxGain) s.sfxGain.gain.value = gainOf('sfx');
      if (s.musicGain) s.musicGain.gain.value = gainOf('music') * 2;
    };
    s.output = () => (s.master ? s.master.gain.value : 0);

    // Manifest and files load in the background after the game starts; nothing awaits them.
    async function get(url, retry = true) {
      try { const r = await fetcher(url); if (!r || !r.ok) throw new Error('HTTP ' + (r ? r.status : '?')); return r; }
      catch (e) { if (!retry) throw e; await new Promise((ok) => setTimeout(ok, opts.retryMs === undefined ? 500 : opts.retryMs)); return get(url + (url.includes('?') ? '&' : '?') + 'retry=1', false); }
    }
    s.load = async () => {
      s.manifestState = 'loading';
      try {
        const r = await get(base + 'manifest.json');
        const m = await r.json();
        if (!m || typeof m.files !== 'object') throw new Error('bad manifest');
        s.manifest = m; s.manifestState = 'ready';
      } catch (e) { s.manifestState = 'missing'; warn('Mobyard audio: no manifest, using fallback sounds (' + e.message + ')'); return s; }
      const keys = Object.keys(s.manifest.files);
      let i = 0;
      const worker = async () => {
        while (i < keys.length) {
          const k = keys[i++], f = s.manifest.files[k];
          try { const r = await get(f.file.startsWith('audio/') ? base + f.file.slice(6) : base + f.file); s.raw[k] = await r.arrayBuffer(); decode(k); }
          catch (e) { s.failed[k] = e.message; warn('Mobyard audio: ' + k + ' falls back (' + e.message + ')'); }
        }
      };
      await Promise.all([worker(), worker(), worker(), worker()]);
      return s;
    };
    function decode(k) {
      if (!s.ctx || !s.raw[k] || s.buffers[k]) return;
      const data = s.raw[k]; delete s.raw[k];
      const done = (b) => { s.buffers[k] = b; if (s.want === k && !s.music) s.setMusic(k, true); };
      const fail = (e) => { s.failed[k] = 'decode'; warn('Mobyard audio: ' + k + ' did not decode, falls back'); };
      try { const p = s.ctx.decodeAudioData(data, done, fail); if (p && p.catch) p.catch(fail); } catch (e) { fail(e); }
    }
    s.has = (k) => !!s.buffers[k];

    s.play = (name, rate = 1, cap = CAP[name], tag = null) => {
      const key = name, file = s.buffers[key], synth = SOUNDS[name] ? name : synthOf(name);
      const logName = synth || key;
      if ((!file && !synth) || !s.started || s.muted || s.away) return false;
      const t = now();
      // Voices end by their own clock, never by an end handler, so a stopped one can't free another's slot.
      s.live = s.live.filter((v) => v.end > t); s.voices = s.live.map((v) => v.end);
      if (s.last[key] !== undefined && t - s.last[key] < MIN_GAP_MS) return false;
      if (MOST[key] && s.live.filter((v) => v.key === key).length >= MOST[key]) return false;
      const top = isKey(key);
      if (s.live.length >= MAX_VOICES) {
        const i = top ? s.live.findIndex((v) => !v.top) : -1;
        if (i < 0) return false;
        for (const n of s.live[i].nodes) try { n.src.stop(); if (n.g.disconnect) n.g.disconnect(); } catch (e) { /* stopped */ }
        s.live.splice(i, 1);
      }
      s.last[key] = t;
      const r = COMBAT.test(key) ? rate * (0.95 + rand() * 0.1) : rate;
      const full = file ? file.duration / r : duration(synth), len = cap ? Math.min(full, cap) : full;
      const voice = { key, end: t + len * 1000, top, nodes: [] };
      if (tag) { for (const k of Object.keys(s.fuses)) if (s.fuses[k].end <= t) delete s.fuses[k]; s.fuses[tag] = voice; }
      s.live.push(voice); s.voices = s.live.map((v) => v.end);
      note(logName, key, file, t);
      if (s.ctx) { if (file) { const vol = (s.manifest.files[key] || {}).volume; voice.nodes.push(playBuffer(file, r, s.sfxGain, LEVEL[key] ? (vol === undefined ? 1 : vol) * LEVEL[key] : vol)); } else if (synth) voice.nodes = synthNote(synth); }
      if (cap && full > cap) for (const n of voice.nodes) fadeOut(n, s.ctx.currentTime + cap - CUT, !file);
      return true;
    };
    function fadeOut(n, at, synth) {
      try {
        if (synth) { if (n.g.gain.cancelScheduledValues && n.g.gain.setTargetAtTime) { n.g.gain.cancelScheduledValues(at); n.g.gain.setTargetAtTime(0, at, CUT / 4); } }
        else { n.g.gain.setValueAtTime(n.g.gain.value, at); n.g.gain.linearRampToValueAtTime(0, at + CUT); }
        n.src.stop(at + CUT);
      } catch (e) { /* stopped */ }
    }
    function cut(tag) {
      const v = s.fuses[tag];
      if (!v) return;
      delete s.fuses[tag];
      const i = s.live.indexOf(v);
      if (i < 0 || v.end <= now()) return;
      s.live.splice(i, 1); s.voices = s.live.map((q) => q.end);
      for (const n of v.nodes) fadeOut(n, s.ctx.currentTime, !n.src.buffer || n.src.buffer === s.noise);
    }
    const cutAll = () => { for (const tag of Object.keys(s.fuses)) cut(tag); };
    const runOf = (game) => { if (s.run.game !== game) { cutAll(); s.run = { game, status: {}, slow: false }; } return s.run; };
    function note(name, key, file, t) {
      s.log.push({ name, key: key.includes('.') ? key : null, src: file ? 'file' : 'synth', t: Math.round(t) });
      if (s.log.length > 200) s.log.shift();
    }
    function playBuffer(buf, rate, out, vol, loop) {
      const c = s.ctx, src = c.createBufferSource(), g = c.createGain();
      src.buffer = buf; src.playbackRate.value = rate; src.loop = !!loop;
      g.gain.value = vol === undefined ? 1 : vol;
      src.connect(g); g.connect(out); src.start();
      return { src, g };
    }
    function synthNote(name, out) {
      const c = s.ctx, t0 = c.currentTime, nodes = [];
      for (const [wave, f0, f1, len, vol, delay = 0] of SOUNDS[name]) {
        const a = t0 + delay, b = a + len;
        const g = c.createGain();
        g.gain.setValueAtTime(0.0001, a);
        g.gain.exponentialRampToValueAtTime(vol, a + Math.min(0.01, len / 4));
        g.gain.exponentialRampToValueAtTime(0.0001, b);
        g.connect(out || s.sfxGain || s.master);
        let src;
        if (wave === 'noise') {
          src = c.createBufferSource();
          src.buffer = s.noise;
          const f = c.createBiquadFilter();
          f.type = 'lowpass';
          f.frequency.setValueAtTime(f0, a);
          f.frequency.exponentialRampToValueAtTime(f1, b);
          src.connect(f); f.connect(g);
        } else {
          src = c.createOscillator();
          src.type = wave;
          src.frequency.setValueAtTime(f0, a);
          src.frequency.exponentialRampToValueAtTime(f1, b);
          src.connect(g);
        }
        src.start(a);
        src.stop(b + 0.02);
        nodes.push({ src, g });
      }
      return nodes;
    }
    // One music track at a time with a 0.8 s crossfade; a missing track is silence.
    const FADE = 0.8;
    function stopMusic() {
      if (!s.music) return;
      const m = s.music, c = s.ctx;
      try { m.g.gain.setValueAtTime(m.g.gain.value, c.currentTime); m.g.gain.linearRampToValueAtTime(0, c.currentTime + FADE); m.src.stop(c.currentTime + FADE + 0.05); } catch (e) { /* stopped */ }
      s.music = null;
    }
    s.setMusic = (key, force) => {
      if (key === s.want && !force) return;
      s.want = key; s.track = key;
      if (s.ctx) stopMusic();
      if (!key || !s.ctx || !s.buffers[key]) return;
      fadeTune();
      const vol = (s.manifest.files[key] || {}).volume;
      const m = playBuffer(s.buffers[key], 1, s.musicGain, 0, true), target = vol === undefined ? 1 : vol;
      m.g.gain.setValueAtTime(0, s.ctx.currentTime); m.g.gain.linearRampToValueAtTime(target, s.ctx.currentTime + FADE);
      s.music = m;
    };
    // Victory and Game Over: stop the loop and play the jingle once.
    function fadeTune() {
      const m = s.tune;
      if (!m) return;
      s.tune = null;
      const c = s.ctx;
      try {
        m.g.gain.setValueAtTime(m.g.gain.value, c.currentTime); m.g.gain.linearRampToValueAtTime(0, c.currentTime + FADE);
        for (const n of m.nodes) n.src.stop(c.currentTime + FADE + 0.05);
      } catch (e) { /* stopped */ }
    }
    s.jingle = (key) => {
      s.want = null; s.track = key; if (s.ctx) stopMusic();
      const file = s.buffers[key], synth = SOUNDS[key] ? key : synthOf(key);
      if ((!file && !synth) || !s.started || s.muted || s.away) return false;
      const t = now();
      if (s.last[key] !== undefined && t - s.last[key] < MIN_GAP_MS) return false;
      s.last[key] = t;
      fadeTune();
      note(synth || key, key, file, t);
      if (!s.ctx) return true;
      if (file) {
        const vol = (s.manifest.files[key] || {}).volume, m = playBuffer(file, 1, s.musicGain, (vol === undefined ? 1 : vol) * JINGLE_GAIN);
        const tune = (s.tune = { key, g: m.g, nodes: [m] });
        m.src.onended = () => { if (s.tune === tune) s.tune = null; };
      } else {
        const g = s.ctx.createGain(); g.gain.value = JINGLE_GAIN; g.connect(s.musicGain);
        s.tune = { key, g, nodes: synthNote(synth, g) };
      }
      return true;
    };
    s.event = (type, d, game) => {
      if (type === 'gameOver') { cutAll(); s.jingle('music.gameOver'); return; }
      if (type === 'enchantOffer') return; // the app sounds it when the pick opens
      if (game) {
        const run = runOf(game);
        if (type === 'status') {
          // The engine keeps one object per active status and makes a new one when it starts again.
          const a = d.hero ? game.hero : game.mobs && game.mobs.find((q) => q.id === d.id), e = a && a.status && a.status[d.kind], id = (d.hero ? 'hero' : d.id) + ':' + d.kind;
          if (e) { if (run.status[id] === e) return; run.status[id] = e; }
        } else if (type === 'fuseCancel' || type === 'creeperExploded' || type === 'mobKilled') {
          cut('c' + d.id);
          if (type !== 'fuseCancel') for (const k of Object.keys(STATUS)) delete run.status[d.id + ':' + k];
        } else if (type === 'fuseStart') { cut('c' + d.id); s.play('sfx.hiss', 1, undefined, 'c' + d.id); return; }
        else if (type === 'tntLit') { const T = M.TUNING.tnt; s.play('sfx.fuse', 1, d.chain ? T.chainFuse : T.fuse, 't' + d.id); return; }
      }
      for (const [k, r, cap] of route(type, d, game)) s.play(k, r, cap);
    };
    s.ui = (name) => { const k = UI[name] || name; if (k === 'music.victory') { cutAll(); s.jingle(k); } else s.play(k); };
    s.attach = (game) => { runOf(game); return game.on((type, d) => s.event(type, d, game)); };
    // MY-130: fuses end with the run; the hero's entry into a slow hazard sounds once.
    function followRun(app) {
      if (!app || typeof app.game !== 'function') return;
      const g = app.game() || null;
      if (g !== s.run.game || app.screen === 'gameover' || app.screen === 'victory') cutAll();
      if (!g || app.screen !== 'playing' || !g.hazards || !M.Hazards) return;
      const run = runOf(g), c = M.Hazards.at(g, g.hero.x, g.hero.y), slow = !!c && M.Hazards.EFFECT[c.type] === 'slow';
      if (slow && !run.slow) s.play('sfx.slow', 0.8);
      run.slow = slow;
    }
    // Screen changes in the menus: pause, back to the title, or a confirm.
    s.follow = (app) => {
      const scr = app && app.screen, prev = s.lastScreen;
      s.lastScreen = scr;
      followRun(app);
      if (prev && scr !== prev && prev !== 'playing' && scr !== 'enchant' && prev !== 'enchant') {
        const back = scr === 'title' || BACK.includes(prev + '>' + scr) || (prev === 'reset_confirm' && scr === 'home_base' && app.settings) || (scr === 'playing' && prev === 'pause');
        s.play(back ? 'ui.back' : scr === 'pause' ? 'ui.pause' : 'ui.confirm');
      }
      else if (prev === 'playing' && scr === 'pause') s.play('ui.pause');
      s.watch(app);
      if ((prev === 'victory' || prev === 'gameover') && scr !== 'victory' && scr !== 'gameover') fadeTune();
      s.setMusic(musicFor(app));
    };
    // Medals earned, advancements, run-end unlock rows and in-game unlock notices (AUDIO_AUDIT 77, 78).
    // Repeats inside 50 ms are dropped by play's same-sound gap.
    const UNLOCK_TEXT = /UNLOCK|ADVANCEMENT|NEW /;
    s.watch = (app) => {
      if (!app || !app.save) return;
      const sv = app.save, medals = Object.values(sv.medals || {}).reduce((a, b) => a + (+b || 0), 0);
      const adv = (sv.advancements || []).length, end = app.runEnd || null;
      const g = typeof app.game === 'function' ? app.game() : null, notes = g && g.notices ? g.notices : null;
      const w = s.watched, n = notes ? notes.length : 0;
      s.watched = { medals, adv, end, notes, n };
      if (!w) return;
      let medal = medals > w.medals, news = adv > w.adv || !!(end && end !== w.end && end.unlocks && end.unlocks.length);
      // MY-125 (A17): Victory sounds its preview once; banking the same run sounds only what is new.
      const real = !!(end && end.key && end.unlocks && M.Progression);
      if (real && app.screen === 'victory' && app.finished === false && end !== w.end) {
        s.shown = { g, ids: end.unlocks.map((u) => u.id), adv: (end.advancements || []).slice() };
        if (s.shown.ids.some((id) => M.Progression.MEDALS.includes(id))) medal = true;
      } else if (s.shown && s.shown.g && s.shown.g.run && s.shown.g.run.banked) {
        // Read from the run itself: Quit and Restart leave it in the same step.
        const got = s.shown.g.run.banked, fresh = got.unlocks.map((u) => u.id).filter((id) => !s.shown.ids.includes(id));
        medal = medal && fresh.some((id) => M.Progression.MEDALS.includes(id));
        news = fresh.length > 0 || (adv > w.adv && (got.advancements || []).some((a) => !s.shown.adv.includes(a)));
        s.shown = null;
      } else if (s.shown && s.shown.g !== g) s.shown = null;
      if (medal) s.play('ui.medal');
      if (news) s.play('ui.notice');
      if (notes && notes === w.notes && n > w.n && notes.slice(w.n).some((t) => UNLOCK_TEXT.test(String(t)) && !String(t).startsWith('NEW WEAPON DROPPED'))) s.play('ui.notice');
    };
    s.snapshot = () => ({ started: s.started, muted: s.muted, away: s.away, output: s.output(), voices: s.voices.filter((v) => v > now()).length, volume: Object.assign({}, s.volume),
      manifest: s.manifestState, loaded: Object.keys(s.buffers).sort(), failed: Object.keys(s.failed).sort(), track: s.track, music: !!s.music, jingle: s.tune ? s.tune.key : null, log: s.log.map((e) => Object.assign({}, e)) });
    return s;
  }
  M.Sound = { SOUNDS, EVENTS, soundFor, route, musicFor, FALLBACK, VOICE, UI, createSound, MAX_VOICES, MIN_GAP_MS, duration };
  if (isNode) module.exports = M;
})();
