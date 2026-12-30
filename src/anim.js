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
  function mob(m) {
    let set = m.kind || m.type;
    if (set === 'creeper' && m.fuse > 0 && Math.floor(m.fuse / M.ticks(E.creeperFlash)) % 2 === 0) set = 'creeper_flash';
    if ((m.type === 'ravager' || m.type === 'creeper') && (m.mode === 'windup' || m.mode === 'charge')) return { set, kind: m.mode, frame: 0 };
    return frame(set, m);
  }
  M.Anim = { hero, mob, HERO };

  if (isNode) module.exports = M;
})();
