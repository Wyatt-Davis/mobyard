(function () {
  'use strict';
  const isNode = typeof module === 'object' && module.exports && typeof require === 'function';
  if (isNode) { require('./features.js'); }
  const M = globalThis.Mobyard || (globalThis.Mobyard = {});

  const E = M.ENGINE;
  const HERO = { bow: 'hero_bow', sword: 'hero_sword', crossbow: 'hero_crossbow', tnt: 'hero_idle', potion: 'hero_idle', dispenser: 'hero_idle' };
  const ATTACKERS = { hero_bow: 1, hero_sword: 1, hero_crossbow: 1, hero_mace: 1, hero_trident: 1, hero_windCharge: 1, zombie: 1, skeleton: 1, spider: 1, ravager: 1 };
  const walkTicks = E.tickHz / E.walkFps;
  function frame(set, a) {
    if (a.attackAnim > 0 && (ATTACKERS[set] || a.name)) return { set, kind: 'attack', frame: 0 };
    if (a.moving) return { set, kind: 'walk', frame: Math.floor(Math.max(0, (a.walk || 1) - 1) / walkTicks) % 2 };
    return { set, kind: 'base', frame: 0 };
  }
  function hero(game) {
    const h = game.hero;
    // Show the attack of the weapon that was just used, even if its last ammo switched to the bow.
    const w = h.attackAnim > 0 && h.lastAttack ? h.lastAttack : h.weapon;
    const v = game.variants && game.variants[w];
    return frame(v ? 'hero_' + v.variant : HERO[w] || 'hero_idle', h);
  }
  // MY-146: Ravager loops at the rates in ravager_a56. Cycle state lives here, off the mob, so gameplay is untouched.
  const RAV = Object.freeze({ walk: 8, charge: 15, frames: 4, hold: 0.25 });
  // MY-155: the Hoglin's charge loop at the rate in hoglin_a59, on the same cycle state.
  const HOG = Object.freeze({ charge: 15, frames: 4 });
  const cycles = new WeakMap();
  function step(game, m) {
    const kind = m.kind || m.type;
    if (kind !== 'ravager' && kind !== 'hoglin') return;
    let c = cycles.get(m);
    if (!c) cycles.set(m, (c = { t: 0, idle: 0, on: false, charge: false }));
    const charge = m.mode === 'charge';
    if (charge !== c.charge) { c.t = 0; c.idle = 0; c.on = false; c.charge = charge; }
    if (m.mode === 'windup') { c.t = 0; c.idle = 0; c.on = false; return; }
    if (m.moving || charge) {
      const slow = (game.variety || game.hazards ? (kind === 'hoglin' ? M.Variety.chargeSpeed(game, m) : M.Variety.speed(game, m)) : 1) * (game.hazards ? M.Hazards.speed(game, m) : 1);
      if (c.on) c.t += slow;
      c.on = true; c.idle = 0;
    } else if (c.on) {
      c.idle++;
      if (m.stagger <= 0 && c.idle >= M.ticks(RAV.hold)) { c.t = 0; c.idle = 0; c.on = false; }
    }
  }
  function ravager(m) {
    const c = cycles.get(m), f = (fps, t) => Math.floor(t * fps / E.tickHz) % RAV.frames, raw = Math.max(0, (m.walk || 1) - 1);
    if (m.mode === 'charge') return { set: 'ravager', kind: 'charge', frame: f(RAV.charge, c ? (c.charge ? c.t : 0) : raw) };
    if (m.mode === 'windup' || m.attackAnim > 0) return null;
    if (m.moving || (c && c.on && !c.charge)) return { set: 'ravager', kind: 'walk', frame: f(RAV.walk, c ? (c.on && !c.charge ? c.t : 0) : raw) };
    return null;
  }
  function mob(m) {
    let set = m.kind || m.type;
    if (set === 'ravager') { const r = ravager(m); if (r) return r; }
    if (set === 'hoglin' && m.mode === 'charge') {
      const c = cycles.get(m), t = c ? (c.charge ? c.t : 0) : Math.max(0, (m.walk || 1) - 1);
      return { set, kind: 'charge', frame: Math.floor(t * HOG.charge / E.tickHz) % HOG.frames };
    }
    if (set === 'creeper' && m.fuse > 0 && Math.floor(m.fuse / M.ticks(E.creeperFlash)) % 2 === 0) set = 'creeper_flash';
    if ((m.type === 'ravager' || m.type === 'creeper') && (m.mode === 'windup' || m.mode === 'charge')) return { set, kind: m.mode, frame: 0 };
    return frame(set, m);
  }
  // MY-151: what a shooter is drawn as. A new pose or facing shows once it has held STEADY ticks and the
  // drawn one has been up that long; aiming shows the real facing at once. State lives here, off the mob.
  const STEADY = 6;
  const steady = new WeakMap();
  const aiming = (m) => m.windup > 0 || m.attackAnim > 0;
  function drawn(game, m) {
    const raw = mob(m);
    if (m.type !== 'skeleton') return { pose: raw, dir: m.facing };
    const now = game.tick, walk = !!m.moving, aim = aiming(m);
    let s = steady.get(m);
    if (!s) steady.set(m, (s = { at: now, walk, dir: m.facing, since: now, cWalk: walk, wAt: now, cDir: m.facing, dAt: now, t: 0, att: false }));
    else if (now !== s.at) {
      const dt = Math.max(1, now - s.at);
      s.at = now;
      if (walk !== s.cWalk) { s.cWalk = walk; s.wAt = now; }
      if (m.facing !== s.cDir) { s.cDir = m.facing; s.dAt = now; }
      const att = raw.kind === 'attack';
      let w2 = s.walk, d2 = s.dir;
      if (aim) d2 = m.facing;
      if (att) w2 = walk;
      else if (s.att) { w2 = walk; s.since = now; }
      else if (now - s.since >= STEADY) {
        const wDue = s.cWalk !== s.walk && now - s.wAt >= STEADY, dDue = !aim && s.cDir !== s.dir && now - s.dAt >= STEADY;
        if (wDue || dDue) { w2 = s.cWalk; d2 = s.cDir; }
      }
      if (w2 !== s.walk || d2 !== s.dir) { if (w2 && !s.walk) s.t = 0; s.walk = w2; s.dir = d2; s.since = now; }
      else if (s.walk) s.t += dt;
    }
    s.att = raw.kind === 'attack';
    const pose = s.att ? raw : s.walk ? { set: raw.set, kind: 'walk', frame: Math.floor(s.t / walkTicks) % 2 } : { set: raw.set, kind: 'base', frame: 0 };
    return { pose, dir: s.dir };
  }
  M.Anim = { hero, mob, step, drawn, aiming, STEADY, HERO, RAV, HOG };

  if (isNode) module.exports = M;
})();
