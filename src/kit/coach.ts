import { Container, Graphics } from "pixi.js";
import { blood, bone, cyan, ember, magenta, venom, violet } from "../style/palette";
import { glow, icon, ring, tube } from "./draw";
import type { P, Stage } from "./stage";

export type Ghost = { kind: "drag"; from: P; to: P } | { kind: "tap"; at: P } | { kind: "pinch"; at: P; out?: boolean };

/**
 * The wordless teacher. A ghost fingertip (or two, for a pinch) performs the gesture from level
 * data until the player touches. Advice = a feeling on the thing that suffered + the ghost
 * showing the fix.
 */
/** How many ghost gestures have been shown (read by the scripted proof). */
export const coachLog: Ghost["kind"][] = [];
export function ghost(stage: Stage, g: Ghost, opts: { untilTouch?: boolean; loops?: number } = {}) {
  coachLog.push(g.kind);
  const root = new Container();
  stage.fx.addChild(root);
  const tip = () => {
    const c = new Container();
    const pad = new Graphics().circle(0, 0, 12).fill({ color: bone, alpha: 0.5 }).stroke({ width: 2, color: cyan, alpha: 0.95 });
    const r = new Graphics().circle(0, 0, 16).stroke({ width: 2, color: cyan });
    c.addChild(glow(cyan, 30, 0.45), r, pad);
    root.addChild(c);
    return { c, r, pad };
  };
  const tips = g.kind === "pinch" ? [tip(), tip()] : [tip()];
  const trail = new Graphics();
  root.addChildAt(trail, 0);
  let t = 0, loops = 0, alive = true;
  const stop = stage.tick((dt) => {
    if (!alive) return;
    t += dt / 1000;
    const cyc = 2.4, k = (t % cyc) / cyc;
    if (t > (loops + 1) * cyc) loops++;
    if (opts.loops && loops >= opts.loops) return kill();
    const press = k < 0.18 ? k / 0.18 : 1;
    const travel = Math.min(1, Math.max(0, (k - 0.2) / 0.5));
    const e = travel < 0.5 ? 2 * travel * travel : 1 - (-2 * travel + 2) ** 2 / 2;
    root.alpha = k > 0.85 ? (1 - k) / 0.15 : Math.min(1, k / 0.1);
    trail.clear();
    if (g.kind === "pinch") {
      const near = 18, far = 70;
      const d = g.out ? far + (near - far) * e : near + (far - near) * e;
      tips.forEach((tp, i) => { const s = i ? 1 : -1; tp.c.position.set(g.at.x + s * d * 0.7, g.at.y - s * d * 0.7); tp.r.scale.set(1 + (1 - press) * 0.8); });
      return;
    }
    const from = g.kind === "drag" ? g.from : g.at, to = g.kind === "drag" ? g.to : g.at;
    const x = from.x + (to.x - from.x) * e, y = from.y + (to.y - from.y) * e;
    const tp = tips[0]!;
    tp.c.position.set(x, y);
    tp.r.scale.set(1 + (g.kind === "tap" ? (k * 3) % 1 : 1 - press) * 0.9);
    tp.r.alpha = 1 - ((k * 3) % 1);
    tp.pad.scale.set(0.85 + 0.15 * (1 - press));
    if (g.kind === "drag" && travel > 0) tube(trail, [from, { x, y }], cyan, 2);
  });
  const kill = () => { if (!alive) return; alive = false; stop(); root.destroy({ children: true }); };
  if (opts.untilTouch !== false) stage.firstTouch.push(kill);
  return kill;
}

/** A feeling on the thing that suffered: ✕ (refused), a cracked ember (sad), a spark (glad). */
export function feel(stage: Stage, at: P, mood: "sad" | "glad" | "no") {
  const c = new Container();
  c.position.set(at.x, at.y);
  const col = mood === "glad" ? venom : blood;
  const r = ring(30, col, 2.5);
  const face = icon(mood === "no" ? "x" : mood === "sad" ? "flame" : "spark", 22, mood === "sad" ? ember : col, 2.4);
  face.y = -50;
  c.addChild(r, face);
  stage.fx.addChild(c);
  let t = 0;
  const stop = stage.tick((dt) => {
    t += dt / 1000;
    r.scale.set(1 + 0.14 * Math.sin(t * 7));
    face.y = -50 + Math.sin(t * 3) * 4;
    face.x = mood === "no" ? Math.sin(t * 40) * Math.max(0, 3 - t * 6) : 0;
    if (t > 3.6) c.alpha = Math.max(0, 1 - (t - 3.6) * 2);
    if (t > 4.2) { stop(); c.destroy({ children: true }); }
  });
}

/** Celebration: shards burst, a drake sigil rises in venom and violet. */
export function celebrate(stage: Stage, at: P = { x: 200, y: 320 }) {
  const parts: { g: Graphics; vx: number; vy: number; s: number }[] = [];
  const cols = [blood, cyan, venom, violet, magenta, ember];
  for (let i = 0; i < 50; i++) {
    const s = 3 + Math.random() * 5;
    const g = new Graphics().poly([0, -s, s * 0.5, 0, 0, s, -s * 0.5, 0]).fill(cols[i % cols.length]!);
    g.position.set(at.x, at.y);
    stage.fx.addChild(g);
    const a = Math.random() * Math.PI * 2, v = 140 + Math.random() * 280;
    parts.push({ g, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 200, s: (Math.random() - 0.5) * 10 });
  }
  const sig = new Container();
  sig.addChild(glow(venom, 80, 0.55), icon("drake", 70, venom, 3));
  sig.position.set(at.x, at.y + 60);
  sig.alpha = 0;
  stage.fx.addChild(sig);
  let t = 0;
  const stop = stage.tick((dt) => {
    const s = dt / 1000;
    t += s;
    for (const p of parts) { p.vy += 500 * s; p.g.x += p.vx * s; p.g.y += p.vy * s; p.g.rotation += p.s * s; p.g.alpha = Math.max(0, 1 - t / 2.2); }
    sig.alpha = Math.min(1, t * 2);
    sig.y = at.y + 60 * Math.max(0, 1 - t * 1.6);
    sig.scale.set(1 + 0.05 * Math.sin(t * 5));
    if (t > 2.4) { for (const p of parts) p.g.destroy(); parts.length = 0; stop(); }
  });
  return sig;
}
