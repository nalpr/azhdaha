import { Container, Graphics } from "pixi.js";
import { sfx } from "../kit/audio";
import { feel, ghost } from "../kit/coach";
import { glow, icon, poly, redraw } from "../kit/draw";
import * as M from "../models/brood";
import { blood, bone, ember, mix, venom, violet, void_ } from "../style/palette";
import type { Level } from "./types";

/** Level 10 · BROOD — a fixed-step simulation session, committed into the nest World. */
export const brood: Level = {
  id: "brood",
  hue: "venom",
  icon: "rune2",
  mount(ctx) {
    const { stage } = ctx;
    const L = stage.layer;
    let t = M.broodWorld();
    const heatG = new Graphics();
    const grid = new Graphics();
    const S = M.N * M.CELL;
    for (let k = 0; k <= M.N; k++) grid.moveTo(M.ORIGIN.x + k * M.CELL, M.ORIGIN.y).lineTo(M.ORIGIN.x + k * M.CELL, M.ORIGIN.y + S).moveTo(M.ORIGIN.x, M.ORIGIN.y + k * M.CELL).lineTo(M.ORIGIN.x + S, M.ORIGIN.y + k * M.CELL);
    grid.stroke({ width: 1, color: violet, alpha: 0.3 });
    L.addChild(heatG, grid);
    const eggViews = M.eggs.map(([c, r]) => {
      const e = new Container();
      e.position.set(M.centre(c, r).x, M.centre(c, r).y);
      const cold = icon("egg", 40, mix(venom, void_, 0.35), 2.2);
      const warm = new Container();
      warm.addChild(glow(venom, 50, 0.6), icon("egg", 42, venom, 2.6));
      warm.visible = false;
      e.addChild(cold, warm);
      L.addChild(e);
      return { e, cold, warm };
    });
    const runeG = new Graphics();
    L.addChild(runeG);
    let runes: number[] = [];
    let heat: number[] = Array(M.N * M.N).fill(0);
    let run: ReturnType<typeof M.breathe> | undefined;
    let tick = 0, clock = 0;
    const paintRunes = () => redraw(runeG, runes.join(), (g) => runes.forEach((i) => { const p = M.centre(i % M.N, (i / M.N) | 0); g.poly(poly(4, 18).flatMap((q) => [p.x + q.x, p.y + q.y])).fill({ color: mix(ember, void_, 0.4) }).stroke({ width: 2.4, color: ember }); }));
    const paintHeat = () => redraw(heatG, `${tick}`, (g) => heat.forEach((h, i) => { if (h < 0.02) return; const c = i % M.N, r = (i / M.N) | 0; g.rect(M.ORIGIN.x + c * M.CELL + 1, M.ORIGIN.y + r * M.CELL + 1, M.CELL - 2, M.CELL - 2).fill({ color: h >= M.WARM ? mix(ember, blood, 0.3) : ember, alpha: Math.min(0.75, h) }); }));
    const showEggs = () => { const w = new Set(M.warm(t)); eggViews.forEach((v, i) => { v.warm.visible = w.has(`egg-${i}`); v.cold.visible = !v.warm.visible; }); };
    for (let i = 0; i < M.N * M.N; i++) {
      const p = M.centre(i % M.N, (i / M.N) | 0);
      stage.taps.push({ at: () => p, r: 30, tap: () => {
        if (run) return;
        if (runes.includes(i)) runes = runes.filter((x) => x !== i);
        else { if (runes.length >= M.RUNES) runes.shift(); runes.push(i); }
        sfx.click();
        paintRunes();
      } });
    }
    stage.tick((dt) => {
      clock += dt / 1000;
      runeG.alpha = 0.8 + 0.2 * Math.sin(clock * 6);
      if (!run) return;
      const snap = run.advance(dt); // the engine's fixed clock decides how many steps this frame is
      heat = snap.state.heat;
      tick = snap.tick;
      paintHeat();
      if (tick < M.STEPS) return;
      const r = run;
      run = undefined;
      r.commit(); // the warm eggs are published into the nest World through the checkpoint
      r.close();
      showEggs();
      const warm = M.warm(t);
      const f = { warm: warm.length, runes: [...runes], tick };
      if (warm.length === M.eggs.length) { ctx.trait("chest", runes.join(",")); ctx.win(f); return; }
      sfx.sad();
      // advice: a working pair that keeps one of your runes if there is one
      const good = M.bestRunes();
      const fix = good.find((g) => g.includes(runes[0]!) || g.includes(runes[1]!)) ?? good[0]!;
      const cold = M.eggs.findIndex((_, i) => !warm.includes(`egg-${i}`));
      if (cold >= 0) feel(stage, eggViews[cold]!.e.position, "sad");
      const moveTo = fix.find((x) => !runes.includes(x)) ?? fix[0]!;
      ghost(stage, { kind: "tap", at: M.centre(moveTo % M.N, (moveTo / M.N) | 0) }, { loops: 3 });
      ctx.lose("cold", { ...f, hint: fix });
    });
    ctx.action({
      glyph: "play",
      run: () => {
        if (run) return;
        if (runes.length < M.RUNES) { sfx.refuse(); ghost(stage, { kind: "tap", at: M.centre(2, 1) }, { loops: 2 }); return; }
        t = M.broodWorld(); // a fresh, cold nest World per breath
        showEggs();
        heat = Array(M.N * M.N).fill(0); tick = 0;
        run = M.breathe(t, [...runes]);
        sfx.whoosh();
      },
    });
    ghost(stage, { kind: "tap", at: M.centre(1, 1) });
    void bone;
    ctx.expose(Object.fromEntries(Array.from({ length: M.N * M.N }, (_, i) => [`cell-${i}`, () => M.centre(i % M.N, (i / M.N) | 0)] as const)), () => ({ runes: [...runes], warm: M.warm(t), tick, simulating: !!run }));
    return () => run?.close();
  },
};
