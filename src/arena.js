(function () {
  'use strict';
  const isNode = typeof module === 'object' && module.exports && typeof require === 'function';
  if (isNode) { require('./features.js'); require('./levels.js'); }
  const M = globalThis.Mobyard || (globalThis.Mobyard = {});

  const B = M.ENGINE.block;
  const W = 40, H = 36;
  const LAYOUT = Object.freeze({
    floor: [2, 3, 37, 29],
    wall: [1, 2, 38, 30],
    gates: [
      { side: 'left', x0: 0, x1: 1, y0: 14, y1: 19, spawnX: 1, line: 2 * B },
      { side: 'right', x0: 38, x1: 39, y0: 14, y1: 19, spawnX: 38, line: 38 * B },
    ],
    posts: [[1, 13], [1, 20], [38, 13], [38, 20]],
    pillars: [[8, 7], [16, 6], [24, 7], [31, 6], [8, 24], [16, 25], [24, 24], [31, 25], [20, 15]],
    cover: [
      { kind: 'C', rect: [12, 11, 13, 11] },
      { kind: 'M', rect: [27, 20, 28, 20] },
      { kind: 'P', rect: [12, 20, 12, 21] },
    ],
    // Fixed TNT cells. Empty floor in R1; R2 places TNT here.
    fixedTnt: [[4, 12], [4, 13], [4, 21], [4, 22], [35, 12], [35, 13], [35, 21], [35, 22]],
    heroStart: { x: 17, y: 16, facing: 'E' },
  });

  function buildGrid() {
    const g = [];
    for (let y = 0; y < H; y++) g.push(new Array(W).fill('G'));
    const rect = (x0, y0, x1, y1, ch) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) g[y][x] = ch; };
    rect(...LAYOUT.floor, '.');
    const [wx0, wy0, wx1, wy1] = LAYOUT.wall;
    rect(wx0, wy0, wx1, wy0, '#');
    rect(wx0, wy1, wx1, wy1, '#');
    rect(wx0, wy0, wx0, wy1, '#');
    rect(wx1, wy0, wx1, wy1, '#');
    for (const [x, y] of [[wx0, wy0], [wx1, wy0], [wx0, wy1], [wx1, wy1]]) g[y][x] = 'O';
    for (const gt of LAYOUT.gates) rect(gt.x0, gt.y0, gt.x1, gt.y1, '~');
    for (const [x, y] of LAYOUT.posts) g[y][x] = 'O';
    for (const [x, y] of LAYOUT.pillars) rect(x, y, x + 1, y + 1, 'S');
    for (const c of LAYOUT.cover) rect(...c.rect, c.kind);
    return g.map((r) => r.join(''));
  }

  const GRID = Object.freeze(buildGrid());
  const cellAt = (cx, cy) => (cx < 0 || cy < 0 || cx >= W || cy >= H) ? 'G' : GRID[cy][cx];
  const isFloor = (cx, cy) => cellAt(cx, cy) === '.';
  const isGate = (cx, cy) => cellAt(cx, cy) === '~';
  const isSolid = (cx, cy) => { const c = cellAt(cx, cy); return c !== '.' && c !== '~'; };
  const center = (c) => c * B + B / 2;
  const toCell = (v) => Math.floor(v / B);

  // Spawn cells are the gate cells touching floor; the exit points onto that floor.
  function makeGate(grid, g) {
    const spawns = [];
    let ex = 0, ey = 0;
    for (let y = g.y0; y <= g.y1; y++) for (let x = g.x0; x <= g.x1; x++) {
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const row = grid[y + dy];
        if (row && row[x + dx] === '.') { spawns.push([x, y]); ex = dx; ey = dy; break; }
      }
    }
    const [sx, sy] = spawns[0];
    const line = ex > 0 ? (sx + 1) * B : ex < 0 ? sx * B : ey > 0 ? (sy + 1) * B : sy * B;
    return Object.freeze(Object.assign({}, g, { spawns, exit: { x: ex, y: ey }, line }));
  }
  function makeLevel(id, title, grid, gates, fixedTnt, heroStart) {
    const kind = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) kind[y * W + x] = grid[y][x] === '.' ? 1 : grid[y][x] === '~' ? 2 : 0;
    return Object.freeze({ id, title, grid: Object.freeze(grid), kind, gates: gates.map((g) => makeGate(grid, g)), fixedTnt, heroStart });
  }
  const LEVELS = {
    open: makeLevel('open', 'Open Arena', GRID, LAYOUT.gates.map((g) => Object.assign({ id: g.side === 'left' ? 'W' : 'E' }, g)), LAYOUT.fixedTnt, LAYOUT.heroStart),
  };
  const BIOMES = ['nether', 'end', 'underwater'];
  for (const id of ['rooms', 'heavy', ...BIOMES]) {
    const L = M.LEVELS[id];
    LEVELS[id] = makeLevel(id, L.title, L.grid.slice(), L.gates, L.fixedTnt, L.heroStart);
  }
  const IDS = Object.freeze(['open', 'rooms', 'heavy', ...(M.FEATURES.biomes ? BIOMES : [])]);
  const levelId = (id) => (IDS.includes(id) ? id : 'open');

  // Arena instances carry extra blockers (TNT and Dispensers).
  function createArena(id = 'open') {
    const L = LEVELS[levelId(id)];
    const kind = L.kind;
    const extra = new Uint8Array(W * H);
    const inside = (cx, cy) => cx >= 0 && cy >= 0 && cx < W && cy < H;
    const arena = {
      id: L.id, level: L, gates: L.gates, fixedTnt: L.fixedTnt, heroStart: L.heroStart,
      w: W, h: H, grid: L.grid, version: 0,
      cellAt(cx, cy) { return inside(cx, cy) ? L.grid[cy][cx] : 'G'; },
      isFloor(cx, cy) { return inside(cx, cy) && kind[cy * W + cx] === 1; },
      isGate(cx, cy) { return inside(cx, cy) && kind[cy * W + cx] === 2; },
      isSolid(cx, cy) { return !inside(cx, cy) || kind[cy * W + cx] === 0; },
      blocked(cx, cy) {
        if (cx < 0 || cy < 0 || cx >= W || cy >= H) return true;
        const i = cy * W + cx;
        return kind[i] === 0 || extra[i] === 1;
      },
      setExtra(cx, cy, on) { extra[cy * W + cx] = on ? 1 : 0; arena.version++; },
      walkable(cx, cy, allowGate) {
        if (cx < 0 || cy < 0 || cx >= W || cy >= H) return false;
        const i = cy * W + cx;
        if (kind[i] === 0 || extra[i] === 1) return false;
        return allowGate || kind[i] === 1;
      },
    };
    return arena;
  }

  // Push a circle out of every blocking cell. Resolving along the contact
  // normal makes actors slide along walls and around corners.
  function resolve(arena, a, allowGate) {
    const r = M.ENGINE.actorRadius;
    for (let iter = 0; iter < 3; iter++) {
      let moved = false;
      const x0 = toCell(a.x - r), x1 = toCell(a.x + r);
      const y0 = toCell(a.y - r), y1 = toCell(a.y + r);
      for (let cy = y0; cy <= y1; cy++) {
        for (let cx = x0; cx <= x1; cx++) {
          if (arena.walkable(cx, cy, allowGate)) continue;
          const bx = cx * B, by = cy * B;
          const px = Math.max(bx, Math.min(a.x, bx + B));
          const py = Math.max(by, Math.min(a.y, by + B));
          let dx = a.x - px, dy = a.y - py;
          const d2 = dx * dx + dy * dy;
          if (d2 >= r * r) continue;
          if (d2 > 1e-12) {
            const d = Math.sqrt(d2);
            const push = r - d;
            a.x += dx / d * push;
            a.y += dy / d * push;
          } else {
            // Center inside the block: exit through the nearest open face.
            const opts = [[a.x - bx, -1, 0], [bx + B - a.x, 1, 0], [a.y - by, 0, -1], [by + B - a.y, 0, 1]]
              .filter((o) => arena.walkable(cx + o[1], cy + o[2], allowGate))
              .sort((p, q) => p[0] - q[0]);
            const o = opts[0] || [r, 1, 0];
            a.x += o[1] * (o[0] + r);
            a.y += o[2] * (o[0] + r);
          }
          moved = true;
        }
      }
      if (!moved) break;
    }
  }

  function moveActor(arena, a, dx, dy, allowGate) {
    const len = Math.hypot(dx, dy);
    const steps = Math.max(1, Math.ceil(len / 4));
    for (let i = 0; i < steps; i++) {
      a.x += dx / steps;
      a.y += dy / steps;
      resolve(arena, a, allowGate);
    }
  }

  // Distance along a unit ray to the first blocking cell (gates block rays),
  // or Infinity if none within maxLen.
  function rayBlock(arena, x, y, ux, uy, maxLen) {
    let cx = toCell(x), cy = toCell(y);
    if (!arena.walkable(cx, cy, false)) return 0;
    const sx = ux > 0 ? 1 : -1, sy = uy > 0 ? 1 : -1;
    const tdx = ux !== 0 ? Math.abs(B / ux) : Infinity;
    const tdy = uy !== 0 ? Math.abs(B / uy) : Infinity;
    let tmx = ux !== 0 ? ((ux > 0 ? (cx + 1) * B : cx * B) - x) / ux : Infinity;
    let tmy = uy !== 0 ? ((uy > 0 ? (cy + 1) * B : cy * B) - y) / uy : Infinity;
    for (;;) {
      let t;
      if (Math.abs(tmx - tmy) < 1e-9) {
        // Exactly through a corner: either side cell blocks.
        t = tmx;
        if (t > maxLen) return Infinity;
        if (!arena.walkable(cx + sx, cy, false) || !arena.walkable(cx, cy + sy, false)) return t;
        cx += sx; cy += sy; tmx += tdx; tmy += tdy;
      } else if (tmx < tmy) { t = tmx; cx += sx; tmx += tdx; }
      else { t = tmy; cy += sy; tmy += tdy; }
      if (t > maxLen) return Infinity;
      if (!arena.walkable(cx, cy, false)) return t;
    }
  }

  function lineClear(arena, x0, y0, x1, y1) {
    const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy);
    if (L < 1e-9) return true;
    return rayBlock(arena, x0, y0, dx / L, dy / L, L) === Infinity;
  }

  // True if a circle of the actor radius can travel straight between points.
  function corridorClear(arena, x0, y0, x1, y1) {
    const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy);
    if (L < 1e-9) return true;
    const r = M.ENGINE.actorRadius;
    const nx = -dy / L * r, ny = dx / L * r;
    return lineClear(arena, x0, y0, x1, y1)
      && lineClear(arena, x0 + nx, y0 + ny, x1 + nx, y1 + ny)
      && lineClear(arena, x0 - nx, y0 - ny, x1 - nx, y1 - ny);
  }

  function reachable(arena, sx, sy) {
    const seen = new Uint8Array(W * H);
    const q = [[sx, sy]];
    seen[sy * W + sx] = 1;
    while (q.length) {
      const [x, y] = q.pop();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (!arena.walkable(nx, ny, false) || seen[ny * W + nx]) continue;
        seen[ny * W + nx] = 1;
        q.push([nx, ny]);
      }
    }
    return seen;
  }

  M.Arena = { W, H, LAYOUT, GRID, LEVELS, IDS, levelId, cellAt, isFloor, isGate, isSolid, center, toCell, createArena,
    resolve, moveActor, rayBlock, lineClear, corridorClear, reachable };
  M.project = (x, y, h = 0) => ({ x, y: y * M.ENGINE.projY - h + M.ENGINE.projTop });

  if (isNode) module.exports = M;
})();
