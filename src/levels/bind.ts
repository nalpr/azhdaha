import { Container, Graphics } from "pixi.js";
import { sfx } from "../kit/audio";
import { feel, ghost } from "../kit/coach";
import { redraw, glass, glow, icon, poly, ring, tube } from "../kit/draw";
import type { P } from "../kit/stage";
import * as M from "../models/bind";
import { bone, cyan, mix, venom, violet, void_ } from "../style/palette";
import type { Level } from "./types";

/** Level 2 · BIND — the collective tool (move / turn / scale all) and a refused scope. */
export const bind: Level = {
  id: "bind",
  hue: "cyan",
  icon: "star",
  mount(ctx) {
    const { stage } = ctx;
    const t = M.bindWorld();
    const L = stage.layer;
    // the sigil: ghost slots + a rune frame (not yours)
    const sig = new Graphics();
    tube(sig, M.slots, mix(violet, void_, 0.45), 1.5);
    for (const s of M.slots) sig.poly(poly(4, 10).flatMap((p) => [s.x + p.x, s.y + p.y])).stroke({ width: 1.5, color: violet, alpha: 0.7 });
    const frame = new Container();
    frame.position.set(M.sigilCentre.x, M.sigilCentre.y);
    frame.addChild(glow(violet, 150, 0.18), ring(140, mix(violet, void_, 0.3), 1.5));
    const lock = new Container();
    lock.addChild(glass(poly(6, 22, Math.PI / 6), violet, 2), icon("lock", 18, violet, 2));
    lock.position.set(-99, -99);
    frame.addChild(lock);
    L.addChild(frame, sig);
    const lines = new Graphics();
    L.addChild(lines);
    const starViews = M.stars.map((_, i) => {
      const c = new Container();
      c.addChild(glow(cyan, 30, 0.5), icon("star", i === 0 ? 26 : 18, i === 0 ? venom : cyan, 2.2));
      L.addChild(c);
      return c;
    });
    let preview: Record<string, P> | undefined;
    const at = (id: string) => preview?.[id] ?? t.at(id)!;
    let clock = 0;
    stage.tick((dt) => {
      clock += dt / 1000;
      M.stars.forEach((id, i) => { const p = at(id); starViews[i]!.position.set(p.x, p.y); starViews[i]!.rotation = clock * 0.4; });
      const pts = M.stars.map(at);
      redraw(lines, pts.map((p) => `${p.x | 0},${p.y | 0}`).join(";"), (g) => tube(g, pts, mix(cyan, void_, 0.3), 1.6));
      frame.rotation = Math.sin(clock * 0.5) * 0.02;
    });
    // controls: ⟲ ⟳ − +
    const controls: { id: "ccw" | "cw" | "shrink" | "grow"; x: number; intent: M.Intent }[] = [
      { id: "ccw", x: 58, intent: { kind: "rotate", radians: -M.TURN } },
      { id: "cw", x: 138, intent: { kind: "rotate", radians: M.TURN } },
      { id: "shrink", x: 262, intent: { kind: "scale", factor: 1 / M.GROW } },
      { id: "grow", x: 342, intent: { kind: "scale", factor: M.GROW } },
    ];
    const Y = 650;
    for (const c of controls) {
      const b = new Container();
      b.position.set(c.x, Y);
      b.addChild(glass(poly(6, 28, Math.PI / 6), cyan, 2, 0.7));
      const g = new Graphics();
      if (c.id === "ccw" || c.id === "cw") {
        const s = c.id === "cw" ? 1 : -1;
        const arc = Array.from({ length: 13 }, (_, k) => { const a = -Math.PI / 2 + s * (k / 12) * Math.PI * 1.4; return { x: Math.cos(a) * 12, y: Math.sin(a) * 12 }; });
        tube(g, arc, bone, 2.2);
        const e = arc.at(-1)!;
        g.poly([e.x - 5, e.y - 1, e.x + 5, e.y - 1, e.x, e.y + 7 * s]).fill(bone);
      } else {
        tube(g, [{ x: -11, y: 0 }, { x: 11, y: 0 }], bone, 2.6);
        if (c.id === "grow") tube(g, [{ x: 0, y: -11 }, { x: 0, y: 11 }], bone, 2.6);
      }
      b.addChild(g);
      L.addChild(b);
      stage.taps.push({ at: () => ({ x: c.x, y: Y }), r: 30, tap: () => gesture(c.intent, c.id) });
    }
    let busy = false;
    const tweenTo = async (from: Record<string, P>) => {
      const to = Object.fromEntries(M.stars.map((id) => [id, t.at(id)!]));
      const k = { v: 0 };
      preview = { ...from };
      await stage.tween(k, { v: 1 }, 260);
      preview = undefined;
      void to;
    };
    const animate = (from: Record<string, P>) => {
      const k = { v: 0 };
      const to = Object.fromEntries(M.stars.map((id) => [id, t.at(id)!]));
      preview = { ...from };
      const stop = stage.tick(() => {
        preview = Object.fromEntries(M.stars.map((id) => [id, { x: from[id]!.x + (to[id]!.x - from[id]!.x) * k.v, y: from[id]!.y + (to[id]!.y - from[id]!.y) * k.v }]));
      });
      return stage.tween(k, { v: 1 }, 280).then(() => { stop(); preview = undefined; });
    };
    void tweenTo;
    function after(kind: string, before: ReturnType<typeof M.facts>) {
      const f = M.facts(t);
      if (M.won(f)) return ctx.win(f);
      const worse = kind === "rotate" ? Math.abs(f.turn) > Math.abs(before.turn) + 1e-6 : kind === "scale" ? Math.abs(Math.log(f.scale)) > Math.abs(Math.log(before.scale)) + 1e-6 : false;
      if (worse) {
        const a = M.advice(f);
        feel(stage, centroid(), "sad");
        const c = controls.find((x) => x.id === a);
        if (c) ghost(stage, { kind: "tap", at: { x: c.x, y: Y } }, { loops: 3 });
        ctx.lose(a, f);
      }
    }
    const centroid = () => { const ps = M.stars.map((id) => t.at(id)!); return { x: ps.reduce((s, p) => s + p.x, 0) / 7, y: ps.reduce((s, p) => s + p.y, 0) / 7 }; };
    async function gesture(intent: M.Intent, _id: string) {
      if (busy) return;
      const before = M.facts(t);
      const from = Object.fromEntries(M.stars.map((id) => [id, t.at(id)!]));
      const tl = M.tool(t);
      if ("refused" in tl) return;
      const pv = tl.preview(intent);
      if ("refused" in pv) { sfx.refuse(); feel(stage, centroid(), "no"); return; }
      if (pv.confirm() instanceof Error) { sfx.refuse(); return; }
      sfx.whoosh();
      void animate(from); // the engine already committed; the tween is only the eye's catch-up
      after(intent.kind, before);
    }
    // drag anywhere = move all (live preview ticket while the finger moves, confirm on release)
    let live: { from: P; tool: ReturnType<typeof M.tool> } | undefined;
    const snapDelta = (d: P) => {
      const c = centroid(), want = { x: M.sigilCentre.x - c.x, y: M.sigilCentre.y - c.y };
      return Math.hypot(d.x - want.x, d.y - want.y) < 26 ? want : d;
    };
    stage.free = {
      at: () => ({ x: -999, y: -999 }),
      down: (p) => { if (!busy) live = { from: p, tool: M.tool(t) }; },
      move: (p) => {
        if (!live || "refused" in live.tool) return;
        const pv = live.tool.preview({ kind: "translate", delta: snapDelta({ x: p.x - live.from.x, y: p.y - live.from.y }) });
        preview = "refused" in pv ? undefined : pv.poses;
      },
      up: (p) => {
        const l = live;
        live = undefined;
        if (!l || "refused" in l.tool) return;
        const before = M.facts(t);
        const d = snapDelta({ x: p.x - l.from.x, y: p.y - l.from.y });
        if (Math.hypot(d.x, d.y) < 3) { preview = undefined; return; }
        const pv = l.tool.preview({ kind: "translate", delta: d });
        preview = undefined;
        if ("refused" in pv) return;
        pv.confirm();
        sfx.whoosh();
        after("translate", before);
      },
    };
    // the sigil frame is not in the grant: the collective tool reports it unavailable
    stage.drags.push({
      at: () => ({ x: M.sigilCentre.x - 99, y: M.sigilCentre.y - 99 }),
      r: 26,
      move: () => {},
      up: () => {
        const r = M.tool(t, ["sigil", ...M.stars]);
        if ("refused" in r) {
          sfx.refuse();
          feel(stage, { x: M.sigilCentre.x - 99, y: M.sigilCentre.y - 99 }, "no");
          ghost(stage, { kind: "drag", from: centroid(), to: { x: centroid().x, y: centroid().y - 60 } }, { loops: 2 });
          refusal = r.refused;
        }
      },
    });
    let refusal: string | undefined;
    ghost(stage, { kind: "tap", at: { x: 138, y: Y } });
    ctx.expose(
      { ...Object.fromEntries(controls.map((c) => [c.id, () => ({ x: c.x, y: Y })])), lock: () => ({ x: M.sigilCentre.x - 99, y: M.sigilCentre.y - 99 }), centroid, sigil: () => M.sigilCentre },
      () => ({ ...M.facts(t), refusal }),
    );
  },
};
