import { Container, Graphics } from "pixi.js";
import { sfx } from "../kit/audio";
import { celebrate, feel, ghost } from "../kit/coach";
import { glass, glow, icon, poly, redraw, ring, tube } from "../kit/draw";
import * as M from "../models/forge";
import { blood, bone, ember, mix, neon, void_ } from "../style/palette";
import type { Level } from "./types";

/** Level 9 · FORGE — a resource ledger: every strike is a conserving transform the engine may refuse. */
export const forge: Level = {
  id: "forge",
  hue: "cyan",
  icon: "spark",
  mount(ctx) {
    const { stage } = ctx;
    const L = stage.layer;
    const f = M.forge();
    const colOf = (id: string) => (id === "bone" ? bone : neon[M.veins.find((v) => v.id === id)!.hue as keyof typeof neon]);
    const VY = 170, CRU = { x: 200, y: 400 }, HOARD_Y = 600;
    // veins: crystal columns, drawn once; their stock pips redraw only when the ledger changes
    const pips = new Graphics();
    for (const v of M.veins) {
      const c = new Container();
      c.position.set(v.x, VY);
      const col = colOf(v.id);
      if (v.id === "bone") c.addChild(glow(bone, 80, 0.35));
      c.addChild(glass([{ x: 0, y: -70 }, { x: 24, y: -30 }, { x: 18, y: 50 }, { x: -18, y: 50 }, { x: -24, y: -30 }], col, v.id === "bone" ? 3 : 2.2, 0.6));
      if (v.id === "bone") { const lock = icon("lock", 18, mix(bone, void_, 0.3), 1.6); lock.position.set(0, -10); c.addChild(lock); }
      L.addChild(c);
    }
    L.addChild(pips);
    const cru = new Container();
    cru.position.set(CRU.x, CRU.y);
    cru.addChild(glow(ember, 120, 0.35), ring(70, mix(ember, void_, 0.2), 3));
    for (let k = 0; k < M.SCALE; k++) { const a = -Math.PI / 2 + (k / M.SCALE) * Math.PI * 2; const m = new Graphics().circle(Math.cos(a) * 40, Math.sin(a) * 40, 13).stroke({ width: 1.4, color: ember, alpha: 0.5 }); cru.addChild(m); }
    L.addChild(cru);
    const orbs = new Graphics();
    orbs.position.set(CRU.x, CRU.y);
    L.addChild(orbs);
    const hoardG = new Graphics();
    L.addChild(hoardG);
    let pick: string[] = [];
    const chunks = () => Object.fromEntries(M.veins.map((v) => [v.id, pick.filter((p) => p === v.id).length]));
    const paint = () => {
      const fx = M.facts(f);
      redraw(pips, JSON.stringify(fx.left) + pick.join(), (g) => {
        for (const v of M.veins) {
          const n = fx.left[v.id]! - pick.filter((p) => p === v.id).length;
          for (let k = 0; k < Math.min(9, v.stock); k++) g.circle(v.x - 12 + (k % 3) * 12, VY + 70 + ((k / 3) | 0) * 12, 4).fill({ color: k < n ? colOf(v.id) : mix(colOf(v.id), void_, 0.85) });
        }
      });
      redraw(orbs, pick.join(), (g) => pick.forEach((id, k) => { const a = -Math.PI / 2 + (k / Math.max(M.SCALE, pick.length)) * Math.PI * 2; g.circle(Math.cos(a) * 40, Math.sin(a) * 40, 11).fill({ color: colOf(id) }); }));
      redraw(hoardG, String(fx.scales), (g) => {
        for (let k = 0; k < M.GOAL; k++) {
          const x = 200 + (k - 1) * 70, on = k < fx.scales;
          g.poly(poly(6, 24, Math.PI / 6).flatMap((p) => [x + p.x, HOARD_Y + p.y])).fill({ color: on ? mix(ember, bone, 0.3) : mix(ember, void_, 0.88) }).stroke({ width: 2, color: on ? ember : mix(ember, void_, 0.5) });
        }
      });
    };
    paint();
    let clock = 0;
    stage.tick((dt) => { clock += dt / 1000; orbs.rotation = clock * 0.6; cru.scale.set(1 + 0.02 * Math.sin(clock * 4)); });
    for (const v of M.veins) stage.taps.push({ at: () => ({ x: v.x, y: VY }), r: 40, tap: () => { if (pick.length >= 6) return; pick.push(v.id); sfx.click(); paint(); } });
    stage.taps.push({ at: () => CRU, r: 50, tap: () => { if (!pick.length) return; pick = []; sfx.whoosh(); paint(); } });
    const advise = (reason: string) => {
      sfx.refuse();
      if (reason === "access") {
        feel(stage, { x: 340, y: VY }, "no");
        ghost(stage, { kind: "tap", at: CRU }, { loops: 2 });
      } else if (reason === "conservation") {
        feel(stage, CRU, "sad");
        const short = pick.length < M.SCALE;
        const v = M.veins.find((x) => x.id !== "bone" && M.facts(f).left[x.id]! - chunks()[x.id]! > 0) ?? M.veins[0]!;
        ghost(stage, { kind: "tap", at: short ? { x: v.x, y: VY } : CRU }, { loops: 3 });
      } else {
        feel(stage, CRU, "sad");
        ghost(stage, { kind: "tap", at: CRU }, { loops: 2 });
      }
    };
    ctx.action({
      glyph: "fire",
      run: () => {
        const r = M.strike(f, chunks()); // one conserving transform in the ledger
        if (r) { advise(r.reason); ctx.lose(r.reason, { ...M.facts(f), reason: r.reason, subject: r.subject }); return; }
        if (f.strikes === 1) { const c = chunks(); ctx.trait("scale", Object.keys(c).sort((a, b) => c[b]! - c[a]!)[0]!); }
        pick = [];
        sfx.crack();
        celebrate(stage, { x: 200, y: HOARD_Y });
        paint();
        const fx = M.facts(f);
        if (M.won(fx)) ctx.win(fx);
      },
    });
    ghost(stage, { kind: "tap", at: { x: 70, y: VY } });
    void blood; void tube;
    ctx.expose(Object.fromEntries([...M.veins.map((v) => [`vein-${v.id}`, () => ({ x: v.x, y: VY })] as const), ["crucible", () => CRU] as const]), () => ({ ...M.facts(f), pick: [...pick] }));
  },
};
