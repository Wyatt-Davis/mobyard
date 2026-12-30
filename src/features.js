(function () {
  'use strict';
  const isNode = typeof module === 'object' && module.exports && typeof require === 'function';
  
  const M = globalThis.Mobyard || (globalThis.Mobyard = {});

  // Feature switches. R2/R3 turn these on as each system lands.
  M.FEATURES = Object.freeze({
    skeleton: true,
    creeper: true,
    score: true,
    weapons: true,
    pickups: true,
    tnt: true,
    screens: true,
    sound: true,
    save: true,
    arenas: true,
    difficulty: true,
    potion: true,
    dispenser: true,
    spider: true,
    ravager: true,
    chests: true,
    hudFeedback: true,
    biomes: true,
    progression1: true,
    progression2: true,
    progression3: true,
    progression4: true,
    progression5: true,
  });
  // Engine constants outside the §2.4–§2.9 tuning tables.
  M.ENGINE = Object.freeze({
    tickHz: 60,
    block: 16,
    actorRadius: 5,
    viewW: 640,
    viewH: 400,
    projY: 0.75,
    projTop: 22,
    gameOverDelay: 0.5,
    poofTime: 0.4,
    poofFrames: 4,
    attackFrame: 0.1,
    walkFps: 6,
    arrowHeight: 12,
    explosionTime: 0.4,
    sparkTime: 0.1,
    noticeTime: 2,
    creeperFlash: 0.15,
    killScoreTime: 0.8,
    maxKillScores: 20,
    scorchTime: 20,
    maxScorch: 30,
  });
  M.ticks = (seconds) => Math.round(seconds * M.ENGINE.tickHz);

  if (isNode) module.exports = M;
})();
