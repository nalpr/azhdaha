import { Container, Graphics } from "pixi.js";
import { sfx } from "../kit/audio";
import { feel, ghost } from "../kit/coach";
import { glass, glow, icon, poly, skull, tube } from "../kit/draw";
import * as M from "../models/breath";
import { bone, cyan, ember, mix, violet, void_ } from "../style/palette";
import type { Level } from "./types";

/** Level 4 · BREATH — motor aim, fluid mist, elastic material, sensor halos, runtime fracture. */
export const breath: Level = {
  id: "breath",
  hue: "ember",
  icon: "flame",
  mount(ctx) {
    const { stage } = ctx;
    const L = stage.layer;
    const t = M.breathWorld();
    const b = M.breath(t);
    // elastic walls shimmer
    const walls = new Graphics();
    L.addChild(walls);
    // mist (fluid)
    const mist = new Container();
    mist.position.set(M.MIST.x, M.MIST.y);
    const mg = new Graphics().roundRect(-M.MIST.hw, -M.MIST.hh, M.MIST.hw * 2, M.MIST.hh * 2, 18).fill({ color: mix(violet, void_, 0.6), alpha: 0.55 });
    mist.addChild(glow(violet, 120, 0.35), mg);
    const bubbles = Array.from({ length: 16 }, () => ({ x: (Math.random() - 0.5) * M.MIST.hw * 1.8, y: (Math.random() - 0.5) * M.MIST.hh * 1.8, s: Math.random() }));
    const bg = new Graphics();
    mist.addChild(bg);
    L.addChild(mist);
    const shelves = new Graphics();
    for (const s of M.seals) tube(shelves, [{ x: s.x - 34, y: s.y + 26 }, { x: s.x + 34, y: s.y + 26 }], mix(cyan, void_, 0.3), 2);
    L.addChild(shelves);
    const bodies = new Graphics();
    L.addChild(bodies);
    const aimLine = new Graphics();
    L.addChild(aimLine);
    const head = new Container();
    const sk = skull(ember, cyan, 26);
    sk.rotation = -Math.PI / 2;
    head.addChild(sk);
    head.position.set(M.HUB.x, M.HUB.y - 20);
    L.addChild(head);
    const pips = new Graphics();
    L.addChild(pips);
    const trails = new Map<string, { x: number; y: number }[]>();
    let acc = 0, clock = 0, judged = 0, drownedSeen = 0;
    const draw = () => {
      const s = b.trial.trial.snapshot();
      bodies.clear();
      for (const body of s.bodies) {
        if (body.id.startsWith("seal") && !s.fractured.includes(body.id)) {
          const c = Math.cos(body.rotation), si = Math.sin(body.rotation);
          const pts = [[-26, -16], [26, -16], [30, 0], [26, 16], [-26, 16], [-30, 0]].map(([x, y]) => ({ x: body.x + x! * c - y! * si, y: body.y + x! * si + y! * c }));
          bodies.poly(pts.flatMap((p) => [p.x, p.y])).fill({ color: mix(ember, void_, 0.7), alpha: 0.8 });
          tube(bodies, pts, ember, 2.2, true);
          bodies.circle(body.x, body.y, 34).stroke({ width: 1, color: ember, alpha: 0.25 + 0.15 * Math.sin(clock * 4) });
        } else if (body.id.startsWith("@fracture")) {
          const r = 9;
          const pts = poly(3, r, body.rotation).map((p) => ({ x: body.x + p.x, y: body.y + p.y }));
          tube(bodies, pts, ember, 1.6, true);
        } else if (body.id.startsWith("ember") && b.isFlying(body.id)) {
          const tr = trails.get(body.id) ?? [];
          tr.push({ x: body.x, y: body.y });
          if (tr.length > 12) tr.shift();
          trails.set(body.id, tr);
          if (tr.length > 1) tube(bodies, tr, ember, 3);
          bodies.circle(body.x, body.y, 9).fill({ color: 0xffd08a });
        }
      }
      const a = b.aim();
      head.rotation = a;
      aimLine.clear();
      for (let k = 1; k < 9; k++) {
        const d = 40 + k * 22;
        aimLine.circle(M.MOUTH.x + Math.sin(a) * d, M.MOUTH.y + 30 - Math.cos(a) * d, 2.2).fill({ color: cyan, alpha: 0.8 - k * 0.08 });
      }
      pips.clear();
      for (let k = 0; k < M.EMBERS; k++) {
        const x = 200 + (k - (M.EMBERS - 1) / 2) * 16;
        pips.poly([x, 682, x + 5, 688, x, 694, x - 5, 688]).fill({ color: k < b.left ? ember : mix(ember, void_, 0.8) });
      }
      walls.clear();
      const shimmer = 0.4 + 0.3 * Math.sin(clock * 5);
      tube(walls, [{ x: 2, y: 20 }, { x: 2, y: 640 }], mix(cyan, void_, 1 - shimmer), 2);
      tube(walls, [{ x: 398, y: 20 }, { x: 398, y: 640 }], mix(cyan, void_, 1 - shimmer), 2);
      bg.clear();
      for (const p of bubbles) { p.y -= 0.3 + p.s * 0.4; if (p.y < -M.MIST.hh) p.y = M.MIST.hh; bg.circle(p.x, p.y, 1.5 + p.s * 2).fill({ color: violet, alpha: 0.6 }); }
    };
    let over = false;
    stage.tick((dt) => {
      clock += dt / 1000;
      acc += dt;
      let n = 0;
      while (acc >= 1000 / 60 && n < 4) {
        acc -= 1000 / 60;
        n++;
        const r = b.step();
        for (const id of r.broke) { sfx.crack(); feel(stage, M.seals.find((s) => s.id === id)!, "glad"); }
      }
      draw();
      // judge after each ember is done
      const done = M.embers.slice(0, b.shots).filter((id) => b.isSpent(id)).length;
      if (b.drowned().length > drownedSeen) {
        drownedSeen = b.drowned().length;
        sfx.burn();
        feel(stage, { x: M.MIST.x, y: M.MIST.y }, "sad");
        // a bank or diagonal shot avoids the mist: show turning the head
        ghost(stage, { kind: "tap", at: { x: 70, y: 650 } }, { loops: 3 });
        ctx.lose("mist", facts());
      }
      if (!over && done > judged) {
        judged = done;
        const f = b.fractured();
        if (M.won(f)) { over = true; ctx.action(undefined); return ctx.win(facts()); }
        if (b.left === 0 && !b.busy) {
          over = true;
          ctx.action(undefined);
          ghost(stage, { kind: "tap", at: { x: 330, y: 650 } }, { loops: 4 });
          ctx.lose("embers", facts());
        }
      }
    });
    const facts = () => ({ aim: b.aim(), target: b.target, fractured: b.fractured(), drowned: b.drowned().length, left: b.left, settled: b.settled, busy: b.busy });
    // ⟲ ⟳: tap = one step; hold = keep turning
    for (const [x, dir] of [[70, -1], [330, 1]] as const) {
      const c = new Container();
      c.position.set(x, 650);
      c.addChild(glass(poly(6, 30, Math.PI / 6), cyan, 2, 0.7));
      const g = new Graphics();
      const arc = Array.from({ length: 13 }, (_, k) => { const a = -Math.PI / 2 + dir * (k / 12) * Math.PI * 1.4; return { x: Math.cos(a) * 12, y: Math.sin(a) * 12 }; });
      tube(g, arc, bone, 2.2);
      const e = arc.at(-1)!;
      g.poly([e.x - 5, e.y - 1, e.x + 5, e.y - 1, e.x, e.y + 7 * dir]).fill(bone);
      c.addChild(g);
      L.addChild(c);
      let hold: (() => void) | undefined;
      stage.drags.push({
        at: () => ({ x, y: 650 }),
        r: 32,
        down: () => {
          b.nudge(dir);
          sfx.click();
          let t0 = 0;
          hold = stage.tick((dt) => { t0 += dt; if (t0 > 380) { t0 -= 90; b.nudge(dir); } });
        },
        move: () => {},
        up: () => { hold?.(); hold = undefined; },
      });
    }
    ctx.action({ glyph: "fire", run: () => { if (over) return; const id = b.fire(); if (id) { sfx.whoosh(); } } });
    ghost(stage, { kind: "tap", at: { x: 70, y: 650 } });
    const head0 = icon("flame", 1, ember);
    head0.destroy();
    ctx.expose({ ccw: () => ({ x: 70, y: 650 }), cw: () => ({ x: 330, y: 650 }), mist: () => ({ x: M.MIST.x, y: M.MIST.y }) }, facts);
    return () => b.stop();
  },
};
