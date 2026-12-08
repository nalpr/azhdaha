import { Container, Graphics } from "pixi.js";
import { sfx } from "../kit/audio";
import { feel, ghost } from "../kit/coach";
import { glass, glow, icon, poly, redraw, tube } from "../kit/draw";
import type { P } from "../kit/stage";
import * as M from "../models/vein";
import { blood, bone, cyan, mix, venom, void_ } from "../style/palette";
import type { Level } from "./types";

/** Level 5 · VEIN — reviewed path edits, collision rays, a typed signal along live geometry. */
export const vein: Level = {
  id: "vein",
  hue: "venom",
  icon: "vein",
  mount(ctx) {
    const { stage } = ctx;
    const L = stage.layer;
    const t = M.veinWorld();
    const fw = new Graphics();
    L.addChild(fw);
    for (const w of M.walls) {
      fw.rect(w.x - w.hw, w.y - w.hh, w.hw * 2, w.hh * 2).fill({ color: mix(blood, void_, 0.6), alpha: 0.8 });
      tube(fw, [{ x: w.x - w.hw, y: w.y - w.hh }, { x: w.x + w.hw, y: w.y - w.hh }, { x: w.x + w.hw, y: w.y + w.hh }, { x: w.x - w.hw, y: w.y + w.hh }], blood, 1.8, true);
      for (let k = 0; k < w.hw * 2; k += 14) fw.moveTo(w.x - w.hw + k + 7, w.y - w.hh + 2).lineTo(w.x - w.hw + k + 1, w.y + w.hh - 2);
      fw.stroke({ width: 1.2, color: blood, alpha: 0.6 });
    }
    const gate = new Container();
    gate.position.set(M.GATE.x, M.GATE.y);
    const gateGlyph = new Container();
    gateGlyph.addChild(glass(poly(6, 30, Math.PI / 6), blood, 2.4, 0.8), icon("lock", 24, blood, 2.2));
    gate.addChild(glow(blood, 60, 0.35), gateGlyph);
    L.addChild(gate);
    const heart = new Container();
    heart.position.set(M.HEART.x, M.HEART.y);
    heart.addChild(glow(venom, 60, 0.5), icon("heart", 40, venom, 2.6));
    L.addChild(heart);
    const gapMark = new Graphics();
    tube(gapMark, poly(4, 7).map((p) => ({ x: M.GAP.x + p.x, y: M.GAP.y + p.y })), venom, 1.5, true);
    L.addChild(gapMark);
    const veinG = new Graphics();
    const handlesG = new Graphics();
    L.addChild(veinG, handlesG);
    const burnMark = new Container();
    burnMark.addChild(glow(blood, 40, 0.6), icon("x", 18, blood, 2.6));
    burnMark.visible = false;
    L.addChild(burnMark);
    const sparkV = new Container();
    sparkV.addChild(glow(venom, 34, 0.9), icon("spark", 18, bone, 2));
    sparkV.visible = false;
    L.addChild(sparkV);
    let live: { which: "first" | "second"; p: P } | undefined;
    let burn = M.burns(t);
    const ctrl = () => { const c = M.controls(t); if (live) c[live.which] = live.p; return c; };
    let clock = 0;
    let spark: { net?: ReturnType<typeof M.spark>; path?: P[]; until?: number; t0: number; start: number } | undefined;
    stage.tick((dt) => {
      clock += dt / 1000;
      fw.x = Math.sin(clock * 13) > 0.93 ? 3 : 0; // glitch: one offset, no redraw
      fw.alpha = 0.8 + 0.2 * Math.sin(clock * 9);
      const c = ctrl();
      const key = `${c.first.x | 0},${c.first.y | 0},${c.second.x | 0},${c.second.y | 0},${live ? 1 : 0},${burn ? burn.segment : -1}`;
      redraw(veinG, key, (g) => {
        const pts = M.sample(c.first, c.second, 60);
        const cut = !live && burn ? Math.max(1, Math.round((burn.segment / 40) * 60)) : pts.length;
        tube(g, pts.slice(0, cut + 1), venom, 3);
        if (cut < pts.length) tube(g, pts.slice(cut), mix(blood, void_, 0.3), 2);
      });
      redraw(handlesG, key, (g) => {
        for (const [h, a, b] of [[c.first, M.HEART, M.GAP], [c.second, M.GAP, M.GATE]] as const) {
          g.moveTo(a.x, a.y).lineTo(h.x, h.y).lineTo(b.x, b.y).stroke({ width: 1, color: cyan, alpha: 0.35 });
          g.poly(poly(4, 13).flatMap((p) => [h.x + p.x, h.y + p.y])).fill({ color: mix(cyan, void_, 0.6), alpha: 0.8 });
          tube(g, poly(4, 13).map((p) => ({ x: h.x + p.x, y: h.y + p.y })), cyan, 2, true);
        }
      });
      handlesG.alpha = 0.85 + 0.15 * Math.sin(clock * 5);
      burnMark.visible = !live && !!burn;
      if (burn) { burnMark.position.set(burn.at.x, burn.at.y); burnMark.scale.set(1 + 0.15 * Math.sin(clock * 8)); }
      heart.scale.set(1 + 0.06 * Math.sin(clock * 6));
      if (spark) try { runSpark(dt); } catch (e) { console.error("spark", e); spark = undefined; }
    });
    function runSpark(dt: number) {
      const s = spark!;
      void dt;
      s.t0 = performance.now() - s.start; // the signal travels on the wall clock
      if (s.net) {
        const d = s.net.advance(s.t0);
        const p = s.net.at(s.t0);
        if (p) sparkV.position.set(p.x, p.y);
        if (d.length) {
          spark = undefined;
          sparkV.visible = false;
          s.net.close();
          gateGlyph.removeChildren().forEach((x) => x.destroy({ children: true }));
          gateGlyph.addChild(glass(poly(6, 30, Math.PI / 6), venom, 2.6, 0.8), icon("unlock", 24, venom, 2.2));
          sfx.attach();
          ctx.win({ burn: null, delivered: d.length, route: d[0]!.route });
        }
      } else if (s.path) {
        const k = Math.min(s.until!, Math.floor(s.t0 / 22));
        const p = s.path[k]!;
        sparkV.position.set(p.x, p.y);
        if (k >= s.until!) {
          spark = undefined;
          sparkV.visible = false;
          sfx.burn();
          feel(stage, burn!.at, "sad");
          const which = burn!.segment <= 20 ? "first" : "second";
          const h = M.controls(t)[which];
          ghost(stage, { kind: "drag", from: h, to: { x: which === "first" ? 360 : 40, y: h.y } }, { loops: 3 });
          ctx.lose("burn", { burn });
        }
      }
    }
    for (const which of ["first", "second"] as const) {
      stage.drags.push({
        at: () => ctrl()[which],
        r: 30,
        down: (p) => { if (!spark) { live = { which, p }; sfx.click(); } },
        move: (p) => { if (live) live.p = { x: Math.max(10, Math.min(390, p.x)), y: Math.max(40, Math.min(660, p.y)) }; },
        up: () => {
          const l = live;
          live = undefined;
          if (!l) return;
          const r = M.reshape(t, which, l.p); // reviewed: preview → confirm
          if (r instanceof Error) { sfx.refuse(); feel(stage, l.p, "no"); }
          burn = M.burns(t); // engine rays along the committed vein
        },
      });
    }
    ctx.action({
      glyph: "spark",
      run: () => {
        if (spark) return;
        sparkV.visible = true;
        burn = M.burns(t);
        if (burn) {
          const c = M.controls(t);
          spark = { path: M.sample(c.first, c.second, 40), until: burn.segment, t0: 0, start: performance.now() };
        } else spark = { net: M.spark(t), t0: 0, start: performance.now() };
        sfx.whoosh();
      },
    });
    ghost(stage, { kind: "drag", from: M.controls(t).first, to: { x: 360, y: M.controls(t).first.y } });
    ctx.expose({ first: () => ctrl().first, second: () => ctrl().second }, () => ({ burn: M.burns(t), controls: M.controls(t), spark: spark ? { t0: spark.t0, net: !!spark.net, path: !!spark.path } : null }));
  },
};
