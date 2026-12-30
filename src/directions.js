(function () {
  'use strict';
  const isNode = typeof module === 'object' && module.exports && typeof require === 'function';
  
  const M = globalThis.Mobyard || (globalThis.Mobyard = {});

  // Eight facings, clockwise from east. World y grows downward.
  const D = Math.SQRT1_2;
  M.DIRS = Object.freeze([
    { name: 'E', x: 1, y: 0 },
    { name: 'SE', x: D, y: D },
    { name: 'S', x: 0, y: 1 },
    { name: 'SW', x: -D, y: D },
    { name: 'W', x: -1, y: 0 },
    { name: 'NW', x: -D, y: -D },
    { name: 'N', x: 0, y: -1 },
    { name: 'NE', x: D, y: -D },
  ].map(Object.freeze));
  M.dirIndex = (name) => M.DIRS.findIndex((d) => d.name === name);
  M.dirFromSigns = (sx, sy) => {
    if (!sx && !sy) return -1;
    return M.DIRS.findIndex((d) => Math.sign(d.x) === sx && Math.sign(d.y) === sy);
  };
  M.nearestDir = (dx, dy) => {
    const a = Math.atan2(dy, dx);
    return ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8;
  };

  if (isNode) module.exports = M;
})();
