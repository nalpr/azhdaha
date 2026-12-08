import { Container, Graphics } from "pixi.js";
import { sfx } from "../kit/audio";
import { feel, ghost } from "../kit/coach";
import { glow, icon, tube } from "../kit/draw";
import type { P } from "../kit/stage";
import * as M from "../models/hoard";
import { bone, mix, neon, violet, void_ } from "../style/palette";
import type { Level } from "./types";

/** Level 8 · HOARD — grid occupancy: every drop is judged by the engine's four-neighbour map. */
export const hoard: Level = {
  id: "hoard",
  hue: "ember",
  icon: "chain",
  mount(ctx) {
    const { stage } = ctx;
    const L = stage.layer;
    const t = M.hoardWorld();
    const board = new Graphics();
    const W = M.COLS * M.C, H = M.ROWS * M.C;
    board.roundRect(M.BOARD.x - 8, M.BOARD.y - 8, W + 16, H + 16, 10).fill({ color: mix(violet, void_, 0.88) });
    for (let c = 0; c <= M.COLS; c++) board.moveTo(M.BOARD.x + c * M.C, M.BOARD.y).lineTo(M.BOARD.x + c * M.C, M.BOARD.y + H);
    for (let r = 0; r <= M.ROWS; r++) board.moveTo(M.BOARD.x, M.BOARD.y + r * M.C).lineTo(M.BOARD.x + W, M.BOARD.y + r * M.C);
    board.stroke({ width: 1, color: violet, alpha: 0.35 });
    tube(board, [{ x: M.BOARD.x - 8, y: M.BOARD.y - 8 }, { x: M.BOARD.x + W + 8, y: M.BOARD.y - 8 }, { x: M.BOARD.x + W + 8, y: M.BOARD.y + H + 8 }, { x: M.BOARD.x - 8, y: M.BOARD.y + H + 8 }], violet, 2, true);
    L.addChild(board);
    // a dim drake skull watches the hoard
    const watcher = icon("skull", 60, mix(violet, void_, 0.4), 2);
    watcher.position.set(200, 650);
    L.addChild(watcher);
    // each relic is one cached container (drawn once), moved by its committed pose or the finger
    const views = new Map<string, Container>();
    for (const p of M.pieces) {
      const c = new Container();
      const g = new Graphics();
      const col = neon[p.hue];
      for (const [x, y] of p.cells) g.roundRect(x! * M.C + 3, y! * M.C + 3, M.C - 6, M.C - 6, 8).fill({ color: mix(col, void_, 0.55) }).stroke({ width: 2.4, color: col });
      for (const [x, y] of p.cells) g.circle(x! * M.C + M.C / 2, y! * M.C + M.C / 2, 5).fill({ color: mix(col, bone, 0.5) });
      c.addChild(g);
      L.addChild(c);
      views.set(p.id, c);
    }
    let drag: { id: string; from: P; to: P; origin: P } | undefined;
    const origin = (id: string) => t.at(`relic-${id}`)!;
    const sync = () => { for (const [id, v] of views) { const o = origin(id); v.position.set(o.x, o.y); } };
    sync();
    const hitCentre = (id: string) => { const p = M.pieces.find((x) => x.id === id)!; const o = origin(id); const cx = p.cells.reduce((a, c) => a + c[0]!, 0) / p.cells.length, cy = p.cells.reduce((a, c) => a + c[1]!, 0) / p.cells.length; return { x: o.x + (cx + 0.5) * M.C, y: o.y + (cy + 0.5) * M.C }; };
    let clock = 0;
    stage.tick((dt) => {
      clock += dt / 1000;
      watcher.alpha = 0.6 + 0.3 * Math.sin(clock * 1.5);
      if (drag) views.get(drag.id)!.position.set(drag.origin.x + drag.to.x - drag.from.x, drag.origin.y + drag.to.y - drag.from.y);
    });
    for (const p of M.pieces) {
      stage.drags.push({
        at: () => hitCentre(p.id),
        r: 40,
        down: (q) => { drag = { id: p.id, from: q, to: q, origin: origin(p.id) }; views.get(p.id)!.zIndex = 10; L.sortableChildren = true; sfx.click(); },
        move: (q) => { if (drag) drag.to = q; },
        up: (q) => {
          if (!drag) return;
          const d = drag;
          drag = undefined;
          const r = M.drop(t, p.id, { x: d.origin.x + q.x - d.from.x, y: d.origin.y + q.y - d.from.y });
          views.get(p.id)!.zIndex = 0;
          sync();
          if ("refused" in r) {
            const at = { x: M.BOARD.x + r.cell.column * M.C + M.C / 2, y: M.BOARD.y + r.cell.row * M.C + M.C / 2 };
            sfx.refuse();
            feel(stage, at, "no");
            // the fix: where this relic belongs
            const [sc, sr] = M.solution[p.id]!;
            ghost(stage, { kind: "drag", from: hitCentre(p.id), to: { x: M.BOARD.x + (sc + 0.5) * M.C, y: M.BOARD.y + (sr + 0.5) * M.C } }, { loops: 3 });
            ctx.lose(r.refused, { ...M.facts(t), refused: r.refused, cell: r.cell });
            return;
          }
          if (r.placed && M.facts(t).placed === 1) ctx.trait("gem", p.hue);
          if (r.placed) { sfx.attach(); feel(stage, hitCentre(p.id), "glad"); }
          const f = M.facts(t);
          if (M.won(f)) ctx.win(f);
        },
      });
    }
    const [c0, r0] = M.solution.c!;
    ghost(stage, { kind: "drag", from: hitCentre("c"), to: { x: M.BOARD.x + (c0 + 2) * M.C, y: M.BOARD.y + (r0 + 0.5) * M.C } });
    void glow;
    ctx.expose(
      Object.fromEntries([
        ...M.pieces.map((p) => [`relic-${p.id}`, () => hitCentre(p.id)] as const),
        ...M.pieces.map((p) => [`slot-${p.id}`, () => { const [c, r] = M.solution[p.id]!; const o = origin(p.id); const h = hitCentre(p.id); return { x: M.BOARD.x + c * M.C + (h.x - o.x), y: M.BOARD.y + r * M.C + (h.y - o.y) }; }] as const),
      ]),
      () => M.facts(t),
    );
  },
};
