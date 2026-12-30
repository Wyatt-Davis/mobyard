(function () {
  'use strict';
  const isNode = typeof module === 'object' && module.exports && typeof require === 'function';
  if (isNode) { require('./tuning.js'); require('./features.js'); }
  const M = globalThis.Mobyard || (globalThis.Mobyard = {});

  const T = () => M.TUNING.waves;
  const fl = (v) => Math.floor(v + 1e-9);

  // Real §2.6 composition. R1 maps later mobs to zombies only at spawn time.
  function composition(n) {
    const w = T();
    const total = Math.min(w.baseTotal + w.totalPerWave * (n - 1), w.maxTotal);
    const s = w.skeleton, c = w.creeper;
    const skeletons = n < s.fromWave ? 0 : Math.min(fl(s.share * total), s.base + (n - s.fromWave));
    const creepers = n < c.fromWave ? 0 : Math.min(fl(c.share * total), c.base + fl((n - c.fromWave) / c.wavesPerStep));
    const X = M.TUNING.expansion.mobs, sp = X.spider.waves;
    const spiders = n < sp.fromWave ? 0 : Math.min(fl(sp.share * total), sp.base + (n - sp.fromWave));
    const ravagers = n % X.ravager.everyWaves === 0 ? 1 : 0;
    const zombies = total - skeletons - creepers - spiders - ravagers;
    return {
      wave: n, total, zombies, skeletons, creepers, spiders, ravagers,
      speed: Math.min(w.speedBase + w.speedPerWave * (n - 1), w.maxSpeed),
      spawnInterval: Math.max(w.minSpawnInterval, w.spawnBase - w.spawnPerWave * (n - 1)),
    };
  }

  function spawnOrder(comp, rng) {
    const list = [];
    for (let i = 0; i < comp.zombies; i++) list.push('zombie');
    for (let i = 0; i < comp.skeletons; i++) list.push('skeleton');
    for (let i = 0; i < comp.creepers; i++) list.push('creeper');
    for (let i = 0; i < (comp.spiders || 0); i++) list.push('spider');
    rng.shuffle(list);
    for (let i = 0; i < (comp.ravagers || 0); i++) list.push('ravager');
    return list;
  }

  function spawnType(slot, features) {
    if (slot === 'zombie' || features[slot]) return slot;
    return 'zombie';
  }

  M.Waves = { composition, spawnOrder, spawnType };

  if (isNode) module.exports = M;
})();
