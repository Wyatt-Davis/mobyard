(function () {
  'use strict';
  const isNode = typeof module === 'object' && module.exports && typeof require === 'function';
  if (isNode) { require('./game.js'); }
  const M = globalThis.Mobyard || (globalThis.Mobyard = {});
  const A = M.Arena;

  // A simple bot for the silent Title demo. It owns its own game and RNG.
  function createBot(seed) {
    const rng = M.createRng(seed ^ 0x2f6e2b1);
    let flow = null, aim = 0, move = -1, next = 0, miss = 0;
    const toward = (g, x, y) => {
      const h = g.hero;
      if (!flow) flow = M.FlowField.createFlowField(g.arena);
      flow.update(A.toCell(x), A.toCell(y));
      const n = flow.nextCell(A.toCell(h.x), A.toCell(h.y));
      const tx = n ? A.center(n.x) : x, ty = n ? A.center(n.y) : y;
      return Math.hypot(tx - h.x, ty - h.y) < 2 ? -1 : M.nearestDir(tx - h.x, ty - h.y);
    };
    function decide(g) {
      const h = g.hero;
      let target = null, td = Infinity, ax = 0, ay = 0;
      for (const m of g.mobs) {
        if (m.dead) continue;
        const d = Math.hypot(m.x - h.x, m.y - h.y);
        if (d < td) { td = d; target = m; }
        if (d < 56 && d > 1e-6) { const w = (56 - d) / 56; ax += (h.x - m.x) / d * w; ay += (h.y - m.y) / d * w; }
      }
      for (const w of ['crossbow', 'sword', 'bow']) if (M.Weapons.usable(g, w)) { if (h.weapon !== w) g.selectWeapon(w); break; }
      if (target) {
        if (rng.next() < 0.2) miss = rng.next() < 0.5 ? -1 : 1; else miss = 0;
        aim = (M.nearestDir(target.x - h.x, target.y - h.y) + miss + 8) % 8;
      }
      move = -1;
      if (ax || ay) {
        // Lean toward a side of the arena that the menu does not cover.
        const hx = h.x < 320 ? 150 : 490;
        ax += (hx - h.x) / 320; ay += (300 - h.y) / 400;
        move = M.nearestDir(ax, ay);
        return;
      }
      let pk = null, pd = 160;
      for (const p of g.pickups) {
        if (p.kind === 'apple' && h.hp >= h.maxHp) continue;
        const d = Math.hypot(p.x - h.x, p.y - h.y);
        if (d < pd) { pd = d; pk = p; }
      }
      if (pk) { move = toward(g, pk.x, pk.y); return; }
      // Keep the fight beside the Title menu.
      const side = h.x < 320 ? 150 : 490;
      if (Math.abs(h.x - 320) < 130 && h.y > 170 && h.y < 420) { move = toward(g, side, h.y); return; }
      if (!target) { if (Math.hypot(side - h.x, 300 - h.y) > 40) move = toward(g, side, 300); return; }
      if (!A.lineClear(g.arena, h.x, h.y, target.x, target.y)) { move = toward(g, target.x, target.y); return; }
      const d = M.DIRS[(aim - miss + 8) % 8];
      const rx = target.x - h.x, ry = target.y - h.y, along = rx * d.x + ry * d.y;
      const ox = rx - d.x * along, oy = ry - d.y * along;
      if (Math.hypot(ox, oy) > 4) move = M.nearestDir(ox, oy);
      else if (td > 120) move = M.nearestDir(rx, ry);
    }
    return (g) => {
      if (g.tick >= next) { decide(g); next = g.tick + 12; }
      const mv = move >= 0 ? M.DIRS[move] : null;
      const live = g.mobs.length > 0;
      if (live) g.hero.facing = aim;
      return { x: mv ? Math.sign(mv.x) : 0, y: mv ? Math.sign(mv.y) : 0, attack: live, strafe: live, held: [], pressed: [] };
    };
  }

  function createDemo(seed = 7) {
    const demo = { seed, restarts: 0, game: null, bot: null };
    const begin = () => {
      demo.game = M.createGame({ seed: demo.seed, arena: 'open', difficulty: 'normal' });
      demo.bot = createBot(demo.seed);
      // Skip the empty opening so the fight is already under way.
      for (let i = 0; i < M.ticks(10) && demo.game.state === 'playing'; i++) demo.game.step(demo.bot(demo.game));
    };
    begin();
    demo.step = () => {
      const g = demo.game;
      if (g.state !== 'playing') { demo.seed++; demo.restarts++; begin(); return; }
      g.step(demo.bot(g));
    };
    return demo;
  }

  M.Demo = { createDemo, createBot };
  if (isNode) module.exports = M;
})();
