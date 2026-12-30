(function () {
  'use strict';
  const isNode = typeof module === 'object' && module.exports && typeof require === 'function';
  if (isNode) { require('./tuning.js'); require('./features.js'); }
  const M = globalThis.Mobyard || (globalThis.Mobyard = {});

  const T = M.TUNING;
  const S = T.score;
  const drainInterval = (mult) => Math.max(S.drainMin, S.drainBase / (S.drainOffset + S.drainPerLevel * (mult - 1)));

  function createScore() {
    return { points: 0, multiplier: S.startMultiplier, best: S.startMultiplier, drain: 0, reached: [] };
  }

  function addKill(game, type) {
    const sc = game.score;
    const gained = Math.round(M.Mobs.stats(type).points * sc.multiplier * (game.diff ? game.diff.score : 1));
    sc.points += gained;
    sc.multiplier += S.multiplierPerKill;
    sc.best = Math.max(sc.best, sc.multiplier);
    game.emit('score', { gained, points: sc.points, multiplier: sc.multiplier });
    checkMilestones(game);
    return gained;
  }

  function checkMilestones(game) {
    const sc = game.score;
    for (const ms of M.Weapons.MILESTONES) {
      if (sc.multiplier < ms.at || sc.reached.includes(ms.at)) continue;
      sc.reached.push(ms.at);
      game.emit('milestone', { at: ms.at, weapon: ms.weapon, upgrade: ms.upgrade });
      if (ms.weapon) M.Pickups.dropWeapon(game, ms.weapon);
      else M.Weapons.applyUpgrade(game, ms);
    }
  }

  function update(game) {
    const sc = game.score;
    if (sc.multiplier <= S.startMultiplier) { sc.drain = 0; return; }
    sc.drain += 1 / M.ENGINE.tickHz;
    const iv = drainInterval(sc.multiplier) * (sc.drainScale || 1);
    if (sc.drain + 1e-9 >= iv) {
      sc.drain = 0;
      sc.multiplier = Math.max(S.startMultiplier, sc.multiplier - S.drainStep);
    }
  }

  M.Score = { createScore, addKill, checkMilestones, update, drainInterval };

  if (isNode) module.exports = M;
})();
