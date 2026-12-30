(function () {
  'use strict';
  const isNode = typeof module === 'object' && module.exports && typeof require === 'function';
  
  const M = globalThis.Mobyard || (globalThis.Mobyard = {});

  // Seeded PRNG (mulberry32). All gameplay randomness goes through this.
  function createRng(seed) {
    let a = (Number(seed) >>> 0) || 0x9e3779b9;
    if (Number(seed) === 0) a = 0;
    const next = () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    return {
      seed: Number(seed),
      next,
      int(n) { return Math.floor(next() * n); },
      range(lo, hi) { return lo + Math.floor(next() * (hi - lo + 1)); },
      shuffle(arr) {
        for (let i = arr.length - 1; i > 0; i--) {
          const j = Math.floor(next() * (i + 1));
          const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
        }
        return arr;
      },
    };
  }
  M.createRng = createRng;

  if (isNode) module.exports = M;
})();
