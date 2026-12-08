import { Container, Graphics } from "pixi.js";
import { sfx, note } from "./kit/audio";
import { celebrate } from "./kit/coach";
import { glass, glow, icon, poly, skull, tube, vertebra } from "./kit/draw";
import type { P, Stage } from "./kit/stage";
import { fitLens, makePath, projectLens, type Lens, type PathSpec } from "./engine";
import { STAGE, must } from "./models/base";
import { blood, bone, cyan, ember, magenta, mix, neon, venom, violet, void_, type Neon } from "./style/palette";

/**
 * THE PRIZE. The awakened drake flies the whole shrine: its flight line is a final-beast PATH
 * through the ten level sigils, ending in a coil; the camera is a final-beast LENS — every frame
 * `fitLens` frames the drake's head and the sigil ahead, then pulls out to frame the whole
 * shrine. The drake is built from the player's saved choices (trait nodes in the progress World):
 * crest = first egg woken, scales = the ore you forged with, chest runes = your brood runes,
 * eye = your first hoard relic. It ends on a DRAGON SEAL card the player can save as a PNG.
 */
export type PrizeInput = { traits: Record<string, string>; won: number[]; hues: Neon[]; sigils: P[] };
export type PrizeCtx = { action: (a: { glyph: "save" | "next"; run: () => void } | undefined) => void; done: () => void; expose: (facts: () => unknown) => void };
const hueOf = (v: string | undefined, fallback: number) => (v && v in neon ? neon[v as Neon] : v === "bone" ? bone : fallback);

export function mountPrize(stage: Stage, input: PrizeInput, ctx: PrizeCtx) {
  const crest = hueOf(input.traits.crest, venom), scales = hueOf(input.traits.scale, ember), eye = hueOf(input.traits.gem, cyan);
  const chest = (input.traits.chest ?? "6,18").split(",").map(Number);
  const viewport = { width: STAGE.w, height: STAGE.h };
  const range = { min: 0.5, max: 3 };
  // ── the shrine world, seen through our camera container
  const clip = new Container();
  const mask = new Graphics().rect(0, 0, STAGE.w, STAGE.h).fill(0xffffff);
  const cam = new Container();
  clip.addChild(mask, cam);
  clip.mask = mask;
  stage.layer.addChild(clip);
  const floor = new Graphics();
  for (let i = 0; i < 70; i++) { const x = (i * 97) % 400, y = (i * 61) % 700; floor.circle(x, y, 1 + (i % 3) * 0.6).fill({ color: bone, alpha: 0.25 + (i % 4) * 0.08 }); }
  for (let r = 80; r < 420; r += 70) floor.circle(200, 380, r).stroke({ width: 1, color: violet, alpha: 0.1 });
  cam.addChild(floor);
  const sigils = input.sigils.map((p, i) => {
    const c = new Container();
    c.position.set(p.x, p.y);
    const col = neon[input.hues[i]!];
    const flare = glow(col, 90, 0.9);
    flare.alpha = 0;
    c.addChild(flare, glass(poly(6, 30, Math.PI / 6), col, 2.4, 0.7));
    cam.addChild(c);
    return { c, flare, lit: 0 };
  });
  // ── the flight line: an engine PATH (Catmull-Rom → cubic segments), closing in a coil
  const pts = [...input.sigils, { x: 200, y: 250 }, { x: 320, y: 380 }, { x: 200, y: 510 }, { x: 80, y: 380 }, { x: 200, y: 260 }];
  const segments: PathSpec["segments"][number][] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)]!, p1 = pts[i]!, p2 = pts[i + 1]!, p3 = pts[Math.min(pts.length - 1, i + 2)]!;
    segments.push({ kind: "cubic", first: { x: p1.x + (p2.x - p0.x) / 6 - pts[0]!.x, y: p1.y + (p2.y - p0.y) / 6 - pts[0]!.y }, second: { x: p2.x - (p3.x - p1.x) / 6 - pts[0]!.x, y: p2.y - (p3.y - p1.y) / 6 - pts[0]!.y }, to: { x: p2.x - pts[0]!.x, y: p2.y - pts[0]!.y } });
  }
  const metric = must(must(makePath({ start: { x: 0, y: 0 }, segments } as PathSpec), "flight").in({ kind: "local" }), "metric");
  const at = (u: number) => { const s = must(metric.sample({ kind: "proportion", value: Math.max(0, Math.min(1, u)) }, "clamp"), "sample"); return { x: s.position.x + pts[0]!.x, y: s.position.y + pts[0]!.y }; };
  // pre-sample the line once so the per-frame cost is a table lookup
  const TABLE = 900;
  const line = Array.from({ length: TABLE + 1 }, (_, i) => at(i / TABLE));
  const look = (u: number) => { const f = Math.max(0, Math.min(1, u)) * TABLE, i = Math.floor(f), k = f - i, a = line[i]!, b = line[Math.min(TABLE, i + 1)]!; return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }; };
  const trail = new Graphics();
  cam.addChild(trail);
  // ── the drake, built once from the saved traits
  const SEGS = 16, GAP = 0.011;
  const body = Array.from({ length: SEGS }, (_, i) => { const v = vertebra(i % 2 ? scales : mix(scales, bone, 0.25), 15 - i * 0.6); cam.addChild(v); return v; });
  chest.forEach((cell, k) => { const seg = body[2 + ((cell * 7 + k * 3) % 9)]!; seg.addChild(Object.assign(new Graphics().poly(poly(4, 7).flatMap((p) => [p.x, p.y])).fill(ember).stroke({ width: 1.5, color: bone }), {})); });
  const wings = [2, 4, 6].map((s) => { const l = icon("wing", 36, mix(crest, bone, 0.15), 2), r = icon("wing", 36, mix(crest, bone, 0.15), 2); r.scale.x = -1; body[s]!.addChild(l, r); l.position.set(0, -20); r.position.set(0, 20); l.alpha = r.alpha = 0.85; return { l, r }; });
  const head = skull(crest, eye, 26);
  cam.addChild(head);
  // ── timeline
  let lens: Lens = fitLens({ at: input.sigils[0]!, width: 160, height: 160 }, viewport, range)!;
  let t = 0, flown = 0, cardShown = false, saved = 0;
  const T_FLY = 11, T_PULL = 13.2;
  const card = sealCard(input, { crest, scales, eye, chest });
  card.visible = false;
  stage.fx.addChild(card);
  let last = performance.now();
  const stop = stage.tick(() => {
    // the show runs on the wall clock (a slow phone drops frames, not seconds)
    const now = performance.now(), dt = Math.min(100, now - last);
    last = now;
    t += dt / 1000;
    const u = t < 0.8 ? 0 : Math.min(1, ((t - 0.8) / T_FLY) ** 0.92);
    flown = u;
    const hp = look(u), ahead = look(u + 0.02);
    head.position.set(hp.x, hp.y);
    head.rotation = Math.atan2(ahead.y - hp.y, ahead.x - hp.x);
    for (let i = 0; i < SEGS; i++) { const a = look(u - (i + 1) * GAP), b = look(u - i * GAP); body[i]!.position.set(a.x, a.y); body[i]!.rotation = Math.atan2(b.y - a.y, b.x - a.x); }
    const flap = Math.sin(t * 10) * 0.5;
    for (const w of wings) { w.l.rotation = flap; w.r.rotation = -flap; }
    // sigils flare as the drake passes them
    sigils.forEach((s, i) => {
      const p = input.sigils[i]!;
      if (!s.lit && Math.hypot(hp.x - p.x, hp.y - p.y) < 34) { s.lit = 1; note(220 * 2 ** (i / 6), 380, 0.12); }
      if (s.lit) { s.lit = Math.max(0.35, s.lit - dt / 1400); s.flare.alpha = s.lit; }
    });
    // camera: the engine frames the head and what is ahead; at the end, the whole shrine
    const target = t < T_FLY + 0.8
      ? fitLens({ at: { x: (hp.x + look(u + 0.06).x) / 2, y: (hp.y + look(u + 0.06).y) / 2 }, width: 200, height: 200 }, viewport, range)!
      : fitLens({ at: { x: 200, y: 400 }, width: 420, height: 640 }, viewport, range)!;
    const k = 1 - Math.exp(-dt / (t < T_FLY + 0.8 ? 260 : 700));
    lens = { x: lens.x + (target.x - lens.x) * k, y: lens.y + (target.y - lens.y) * k, zoom: lens.zoom + (target.zoom - lens.zoom) * k };
    cam.scale.set(lens.zoom);
    cam.position.set(viewport.width / 2 - lens.x * lens.zoom, viewport.height / 2 - lens.y * lens.zoom);
    // a short fading trail (fixed length: bounded cost)
    trail.clear();
    tube(trail, Array.from({ length: 10 }, (_, i) => look(u - (SEGS + i) * GAP)), mix(crest, void_, 0.3), 2);
    if (!cardShown && t > T_PULL) {
      cardShown = true;
      celebrate(stage, { x: 200, y: 300 });
      sfx.win();
      card.visible = true;
      card.alpha = 0;
      card.position.set(50, 160);
      stage.tween(card, { alpha: 1, y: 120 }, 700);
      ctx.action({ glyph: "save", run: saveSeal });
    }
  });
  function saveSeal() {
    const r = stage.app.renderer;
    void r.extract.base64({ target: card.getChildAt(0) as Container, resolution: 2 }).then((url) => {
      saved = url.length;
      const a = document.createElement("a");
      a.href = url;
      a.download = "azhdaha-seal.png";
      document.body.appendChild(a);
      a.click();
      a.remove();
      sfx.attach();
      ctx.action({ glyph: "next", run: ctx.done });
    });
  }
  ctx.expose(() => ({ t, flown, cardShown, saved, lens, traits: input.traits, head: projectLens(lens, viewport, head.position) }));
  return () => { stop(); card.destroy({ children: true }); };
}

/** The dragon seal: a card drawn once (seal hex, the player's drake, ten scales, four trait gems). */
function sealCard(input: PrizeInput, c: { crest: number; scales: number; eye: number; chest: number[] }) {
  const root = new Container();
  const face = new Container();
  root.addChild(face);
  const g = new Graphics();
  g.roundRect(0, 0, 300, 420, 22).fill({ color: mix(violet, void_, 0.9) }).stroke({ width: 2.5, color: c.crest });
  for (let y = 8; y < 420; y += 6) g.rect(8, y, 284, 1).fill({ color: 0x000000, alpha: 0.12 });
  face.addChild(g);
  const seal = new Container();
  seal.position.set(150, 150);
  seal.addChild(glow(c.crest, 150, 0.55), glass(poly(6, 104, Math.PI / 6), c.crest, 3.4, 0.6), glass(poly(6, 88, Math.PI / 6), c.scales, 1.6, 0.25));
  const d = skull(c.crest, c.eye, 34);
  d.rotation = -Math.PI / 2;
  const wl = icon("wing", 92, c.scales, 3), wr = icon("wing", 92, c.scales, 3);
  wr.scale.x = -1; wl.position.set(-48, -6); wr.position.set(48, -6);
  seal.addChild(wl, wr, d);
  face.addChild(seal);
  // eleven scales (a row of six over five), each in its level's colour
  input.hues.forEach((h, i) => {
    const x = i < 6 ? 30 + i * 48 : 54 + (i - 6) * 48, y = i < 6 ? 296 : 334, col = neon[h];
    const on = input.won.includes(i);
    face.addChild(Object.assign(glass(poly(6, 15, Math.PI / 6), on ? col : mix(col, void_, 0.7), 2, on ? 0.8 : 0.3), { x, y }));
  });
  // the traits: crest, scales, eye, and the chest runes on a tiny 5×5
  const gems = new Graphics();
  [c.crest, c.scales, c.eye].forEach((col, i) => gems.poly(poly(4, 9).flatMap((p) => [40 + i * 34 + p.x, 390 + p.y])).fill(col));
  for (let k = 0; k < 25; k++) gems.rect(200 + (k % 5) * 12, 366 + Math.floor(k / 5) * 9, 9, 6).fill({ color: c.chest.includes(k) ? ember : mix(bone, void_, 0.8) });
  face.addChild(gems);
  void blood; void magenta; void cyan;
  return root;
}
