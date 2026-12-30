(function () {
  'use strict';
  const isNode = typeof module === 'object' && module.exports && typeof require === 'function';
  if (isNode) { require('./arena.js'); require('./directions.js'); }
  const M = globalThis.Mobyard || (globalThis.Mobyard = {});

  const A = M.Arena;
  const N = A.W * A.H;
  const STEPS = M.DIRS.map((d) => [Math.sign(d.x), Math.sign(d.y)]);

  function canStep(arena, x, y, dx, dy) {
    if (!arena.walkable(x + dx, y + dy, true)) return false;
    if (dx && dy) return arena.walkable(x + dx, y, true) && arena.walkable(x, y + dy, true);
    return true;
  }

  // One 8-direction flow field toward a target cell.
  function createFlowField(arena) {
    const dist = new Float64Array(N);
    const next = new Int8Array(N);
    const field = { dist, next, tx: -1, ty: -1, version: -1, builds: 0 };

    field.update = (tx, ty) => {
      if (tx === field.tx && ty === field.ty && arena.version === field.version) return;
      field.tx = tx; field.ty = ty; field.version = arena.version; field.builds++;
      dist.fill(Infinity);
      next.fill(-1);
      // Binary heap of [cost, index].
      const heap = [];
      const push = (c, i) => {
        heap.push([c, i]);
        let k = heap.length - 1;
        while (k > 0) {
          const p = (k - 1) >> 1;
          if (heap[p][0] <= heap[k][0]) break;
          [heap[p], heap[k]] = [heap[k], heap[p]]; k = p;
        }
      };
      const pop = () => {
        const top = heap[0], last = heap.pop();
        if (heap.length) {
          heap[0] = last;
          let k = 0;
          for (;;) {
            const l = 2 * k + 1, r = l + 1;
            let m = k;
            if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
            if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
            if (m === k) break;
            [heap[m], heap[k]] = [heap[k], heap[m]]; k = m;
          }
        }
        return top;
      };
      const start = ty * A.W + tx;
      dist[start] = 0;
      push(0, start);
      while (heap.length) {
        const [c, i] = pop();
        if (c > dist[i]) continue;
        const x = i % A.W, y = (i / A.W) | 0;
        for (let d = 0; d < 8; d++) {
          const [dx, dy] = STEPS[d];
          const nx = x + dx, ny = y + dy;
          if (!canStep(arena, x, y, dx, dy)) continue;
          const j = ny * A.W + nx;
          const nc = c + (dx && dy ? Math.SQRT2 : 1);
          if (nc < dist[j] - 1e-9) {
            dist[j] = nc;
            next[j] = (d + 4) % 8; // step from j back toward i
            push(nc, j);
          }
        }
      }
    };

    field.nextCell = (cx, cy) => {
      const d = next[cy * A.W + cx];
      if (d < 0) return null;
      return { x: cx + STEPS[d][0], y: cy + STEPS[d][1], dir: d };
    };
    return field;
  }
  M.FlowField = { createFlowField, canStep, STEPS };

  if (isNode) module.exports = M;
})();
