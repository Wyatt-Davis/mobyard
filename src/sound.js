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

  function createSound(opts = {}) {
    const now = opts.now || (() => performance.now());
    const makeCtx = opts.createContext || (() => {
      const C = globalThis.AudioContext || globalThis.webkitAudioContext;
      return C ? new C() : null;
    });
    const s = { ctx: null, master: null, muted: !!opts.muted, started: false, voices: [], last: {}, log: [], noise: null };
    s.start = () => {
      if (s.started) { if (s.ctx && s.ctx.state === 'suspended' && s.ctx.resume) s.ctx.resume().catch(() => {}); return; }
      s.started = true;
      try { s.ctx = makeCtx(); } catch (e) { s.ctx = null; }
      if (!s.ctx) return;
      s.master = s.ctx.createGain();
      s.master.gain.value = s.muted ? 0 : 0.35;
      s.master.connect(s.ctx.destination);
      const len = Math.floor(s.ctx.sampleRate);
      s.noise = s.ctx.createBuffer(1, len, s.ctx.sampleRate);
      const ch = s.noise.getChannelData(0);
      let seed = 0x1234567;
      for (let i = 0; i < len; i++) { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; ch[i] = seed / 2147483648 - 1; }
      if (s.ctx.state === 'suspended' && s.ctx.resume) s.ctx.resume().catch(() => {});
    };
    s.setMuted = (m) => {
      s.muted = !!m;
      if (s.master) s.master.gain.value = s.muted ? 0 : 0.35;
    };
    s.output = () => (s.master ? s.master.gain.value : 0);
    s.play = (name) => {
      if (!SOUNDS[name] || !s.started || s.muted) return false;
      const t = now();
      s.voices = s.voices.filter((v) => v > t);
      if (s.voices.length >= MAX_VOICES) return false;
      if (s.last[name] !== undefined && t - s.last[name] < MIN_GAP_MS) return false;
      s.last[name] = t;
      s.voices.push(t + duration(name) * 1000);
      s.log.push({ name, t: Math.round(t) });
      if (s.log.length > 200) s.log.shift();
      if (s.ctx) synth(name);
      return true;
    };
    function synth(name) {
      const c = s.ctx, t0 = c.currentTime;
      for (const [wave, f0, f1, len, vol, delay = 0] of SOUNDS[name]) {
        const a = t0 + delay, b = a + len;
        const g = c.createGain();
        g.gain.setValueAtTime(0.0001, a);
        g.gain.exponentialRampToValueAtTime(vol, a + Math.min(0.01, len / 4));
        g.gain.exponentialRampToValueAtTime(0.0001, b);
        g.connect(s.master);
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
      }
    }
    s.attach = (game) => game.on((type, d) => { const n = soundFor(type, d, game); if (n) s.play(n); });
    s.snapshot = () => ({ started: s.started, muted: s.muted, output: s.output(), voices: s.voices.filter((v) => v > now()).length, log: s.log.map((e) => Object.assign({}, e)) });
    return s;
  }

  M.Sound = { SOUNDS, EVENTS, soundFor, createSound, MAX_VOICES, MIN_GAP_MS, duration };
  if (isNode) module.exports = M;
})();
