import { Container, Graphics, Sprite, Texture } from "pixi.js";
import { bone, mix, void_ } from "../style/palette";

/**
 * Our own neon geometry (final-beast ships no renderer-free icon kit; headless Chrome has no
 * emoji font). Everything on screen is Pixi Graphics: no images, no fonts, no words.
 */
let glowTex: Texture | undefined;
/** One soft radial gradient, rendered once and tinted: a glow is a single batched quad. */
function glowTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const x = c.getContext("2d")!;
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [o, a] of [[0, 1], [0.25, 0.62], [0.5, 0.3], [0.75, 0.1], [1, 0]] as const) g.addColorStop(o, `rgba(255,255,255,${a})`);
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  return (glowTex = Texture.from(c));
}
export function glow(color: number, r: number, a = 0.5) {
  const s = new Sprite(glowTexture());
  s.anchor.set(0.5);
  s.width = s.height = r * 2;
  s.tint = color;
  s.alpha = Math.min(1, a * 0.8);
  return s;
}
/** Redraw a Graphics only when its inputs (`key`) changed — never rebuild geometry per frame for nothing. */
export function redraw(g: Graphics, key: string, draw: (g: Graphics) => void) {
  const m = g as Graphics & { __key?: string };
  if (m.__key === key) return;
  m.__key = key;
  draw(g.clear());
}
/** A line drawn as a neon tube: wide faint halo, mid glow, white-hot core. */
export function tube(g: Graphics, pts: { x: number; y: number }[], color: number, w = 3, closed = false) {
  if (pts.length < 2) return g;
  const path = () => { g.moveTo(pts[0]!.x, pts[0]!.y); for (const p of pts.slice(1)) g.lineTo(p.x, p.y); if (closed) g.closePath(); };
  path(); g.stroke({ width: w * 5, color, alpha: 0.08, cap: "round", join: "round" });
  path(); g.stroke({ width: w * 2.4, color, alpha: 0.22, cap: "round", join: "round" });
  path(); g.stroke({ width: w, color, alpha: 0.95, cap: "round", join: "round" });
  path(); g.stroke({ width: Math.max(1, w * 0.35), color: mix(color, 0xffffff, 0.7), alpha: 0.9, cap: "round", join: "round" });
  return g;
}
export function ring(r: number, color: number, w = 3) {
  const pts = Array.from({ length: 49 }, (_, i) => ({ x: Math.cos((i / 48) * Math.PI * 2) * r, y: Math.sin((i / 48) * Math.PI * 2) * r }));
  return tube(new Graphics(), pts, color, w);
}
export function poly(n: number, r: number, rot = 0) {
  return Array.from({ length: n }, (_, i) => ({ x: Math.cos(rot + (i / n) * Math.PI * 2) * r, y: Math.sin(rot + (i / n) * Math.PI * 2) * r }));
}
/** A neon-filled shape: dark glass body with a glowing rim. */
export function glass(pts: { x: number; y: number }[], color: number, w = 2.5, fill = 0.55) {
  const g = new Graphics();
  g.poly(pts.flatMap((p) => [p.x, p.y])).fill({ color: mix(color, void_, 0.78), alpha: fill });
  return tube(g, pts, color, w, true);
}

export type Icon = "skull" | "bone" | "star" | "heart" | "flame" | "vein" | "eye" | "egg" | "wing" | "chain" | "rune0" | "rune1" | "rune2" | "rune3" | "lock" | "unlock" | "spark" | "x" | "drake";
/** Glyphs as neon tubes (size = full height). */
export function icon(kind: Icon, size: number, color: number, w = 2.4): Container {
  const s = size / 2;
  const c = new Container();
  const g = new Graphics();
  c.addChild(g);
  const P = (x: number, y: number) => ({ x: x * s, y: y * s });
  const T = (pts: [number, number][], closed = false) => tube(g, pts.map(([x, y]) => P(x, y)), color, w, closed);
  switch (kind) {
    case "skull":
      T([[-0.9, -0.2], [-0.6, -0.8], [0, -1], [0.6, -0.8], [0.9, -0.2], [0.6, 0.5], [0.3, 1], [-0.3, 1], [-0.6, 0.5]], true);
      T([[-0.6, -0.8], [-1, -1.1]]); T([[0.6, -0.8], [1, -1.1]]);
      g.circle(-0.35 * s, -0.1 * s, 0.17 * s).fill(color); g.circle(0.35 * s, -0.1 * s, 0.17 * s).fill(color);
      break;
    case "bone":
      T([[-1, 0], [-0.4, -0.55], [0.4, -0.55], [1, 0], [0.4, 0.55], [-0.4, 0.55]], true); T([[0, -0.55], [0, -1]]);
      break;
    case "star":
      T(poly(10, 1, -Math.PI / 2).map((p, i) => [p.x * (i % 2 ? 0.45 : 1), p.y * (i % 2 ? 0.45 : 1)] as [number, number]), true);
      break;
    case "heart":
      T([[0, 1], [-0.95, 0], [-0.95, -0.55], [-0.5, -0.95], [0, -0.55], [0.5, -0.95], [0.95, -0.55], [0.95, 0]], true);
      break;
    case "flame":
      T([[0, 1], [-0.7, 0.4], [-0.5, -0.3], [-0.2, 0.1], [0, -1], [0.3, -0.2], [0.55, -0.45], [0.7, 0.4]], true);
      break;
    case "vein":
      T([[-1, 0.9], [-0.3, 0.2], [0.3, 0.5], [1, -0.9]]); g.circle(-s, 0.9 * s, 0.18 * s).fill(color); g.circle(s, -0.9 * s, 0.18 * s).fill(color);
      break;
    case "eye":
      T([[-1, 0], [-0.5, -0.5], [0.5, -0.5], [1, 0], [0.5, 0.5], [-0.5, 0.5]], true); T([[0, -0.4], [0.15, 0], [0, 0.4], [-0.15, 0]], true);
      break;
    case "egg":
      T(Array.from({ length: 24 }, (_, i) => { const a = (i / 24) * Math.PI * 2; return [Math.cos(a) * 0.72, Math.sin(a) * (Math.sin(a) < 0 ? 1 : 0.8) + 0.05] as [number, number]; }), true);
      T([[-0.5, 0.05], [-0.2, -0.2], [0.05, 0.1], [0.3, -0.15], [0.55, 0.1]]);
      break;
    case "wing":
      T([[-1, 0.6], [-0.2, -1], [0.3, -0.5], [1, -0.7], [0.5, 0.1], [0.9, 0.5], [-1, 0.6]]); T([[-0.2, -1], [-0.3, 0.55]]); T([[0.3, -0.5], [0.2, 0.55]]);
      break;
    case "chain":
      T([[-1, -0.3], [-0.2, -0.3], [-0.2, 0.3], [-1, 0.3]], true); T([[0.2, -0.3], [1, -0.3], [1, 0.3], [0.2, 0.3]], true); T([[-0.45, 0], [0.45, 0]]);
      break;
    case "rune0": T([[0, -1], [0, 1]]); T([[0, -0.4], [0.6, -1]]); T([[0, -0.4], [-0.6, -1]]); break;
    case "rune1": T([[-0.6, -1], [0.6, -0.3], [-0.6, 0.3], [0.6, 1]]); break;
    case "rune2": T([[0, -1], [0.8, 0], [0, 1], [-0.8, 0]], true); T([[-0.8, 0], [0.8, 0]]); break;
    case "rune3": T([[-0.7, 1], [-0.7, -1], [0.7, 1], [0.7, -1]]); break;
    case "lock":
      T([[-0.7, -0.1], [0.7, -0.1], [0.7, 1], [-0.7, 1]], true); T([[-0.45, -0.1], [-0.45, -0.6], [0, -1], [0.45, -0.6], [0.45, -0.1]]);
      break;
    case "unlock":
      T([[-0.7, -0.1], [0.7, -0.1], [0.7, 1], [-0.7, 1]], true); T([[-0.45, -0.1], [-0.45, -0.6], [0, -1], [0.45, -0.75]]);
      break;
    case "spark":
      T([[0, -1], [0.2, -0.2], [1, 0], [0.2, 0.2], [0, 1], [-0.2, 0.2], [-1, 0], [-0.2, -0.2]], true);
      break;
    case "x":
      T([[-0.8, -0.8], [0.8, 0.8]]); T([[0.8, -0.8], [-0.8, 0.8]]);
      break;
    case "drake":
      T([[-1, 0.3], [-0.6, -0.2], [-0.2, 0.1], [0.2, -0.3], [0.55, -0.1], [0.75, -0.55], [1, -0.4], [0.85, -0.1], [0.55, 0.15]]);
      T([[-0.2, 0.1], [-0.35, -0.7], [0.1, -0.25]]); g.circle(0.82 * s, -0.4 * s, 0.07 * s).fill(color);
      break;
  }
  return c;
}
/** Dragon vertebra: a horned hex plate (sockets left and right). */
export function vertebra(color: number, r = 18) {
  const c = new Container();
  c.addChild(glow(color, r * 2.2, 0.35));
  c.addChild(glass([{ x: -r, y: 0 }, { x: -r * 0.5, y: -r * 0.7 }, { x: r * 0.5, y: -r * 0.7 }, { x: r, y: 0 }, { x: r * 0.5, y: r * 0.7 }, { x: -r * 0.5, y: r * 0.7 }], color, 2.5));
  const spike = tube(new Graphics(), [{ x: -r * 0.3, y: -r * 0.7 }, { x: r * 0.1, y: -r * 1.5 }, { x: r * 0.3, y: -r * 0.7 }], color, 2);
  c.addChild(spike);
  c.addChild(new Graphics().circle(0, 0, r * 0.22).fill(mix(color, bone, 0.5)));
  return c;
}
/** The dragon skull: angular, horned, one ember eye. */
export function skull(color: number, eye: number, r = 30) {
  const c = new Container();
  c.addChild(glow(color, r * 2, 0.4));
  c.addChild(glass([{ x: r, y: 0 }, { x: r * 0.3, y: -r * 0.6 }, { x: -r * 0.5, y: -r * 0.7 }, { x: -r * 1.2, y: -r * 0.2 }, { x: -r * 1.4, y: r * 0.3 }, { x: -r * 0.6, y: r * 0.25 }, { x: -r * 0.2, y: r * 0.6 }, { x: r * 0.6, y: r * 0.35 }], color, 3));
  c.addChild(tube(new Graphics(), [{ x: r * 0.2, y: -r * 0.6 }, { x: r * 0.9, y: -r * 1.4 }], color, 2.5));
  c.addChild(tube(new Graphics(), [{ x: -r * 0.2, y: -r * 0.68 }, { x: 0.2 * r, y: -r * 1.6 }], color, 2));
  const e = new Container();
  e.addChild(glow(eye, r * 0.8, 0.7), new Graphics().poly([-r * 0.32, 0, 0, -r * 0.13, r * 0.32, 0, 0, r * 0.13]).fill(eye));
  e.position.set(r * 0.02, -r * 0.18);
  c.addChild(e);
  return c;
}
/** A soft neon line between two points (redrawable). */
export function link(g: Graphics, a: { x: number; y: number }, b: { x: number; y: number }, color: number, w = 2) {
  return tube(g, [a, b], color, w);
}
