import { Container, Graphics } from "pixi.js";
import { sfx } from "../kit/audio";
import { feel, ghost } from "../kit/coach";
import { glass, glow, icon, poly, redraw, ring, tube } from "../kit/draw";
import type { P } from "../kit/stage";
import { ENTRY_COVERAGE, WorldNavigation, fitLens, projectLens, unprojectLens, type CameraPort, type Lens, type WorldScene } from "../engine";
import * as M from "../models/lair";
import { STAGE } from "../models/base";
import { bone, cyan, deep, mix, neon, violet, void_ } from "../style/palette";
import type { Level } from "./types";

/**
 * Level 6 · LAIR — final-beast World navigation: three Entrances into chamber Worlds, entered
 * only by approaching (pinch / spread / wheel to coverage), exact Lens Return, a tap never
 * navigates. Our camera port projects the engine's Lens onto a Pixi container.
 */
export const lair: Level = {
  id: "lair",
  hue: "violet",
  icon: "egg",
  mount(ctx) {
    const { stage } = ctx;
    const t = M.lairWorld();
    const viewport = { width: STAGE.w, height: STAGE.h };
    const HOME: Lens = { x: 200, y: 360, zoom: 1 };
    let lens: Lens = { ...HOME };
    const camera: CameraPort = { read: () => lens, write: (l) => { lens = { ...l }; }, viewport: () => viewport, zoomRange: { min: 0.6, max: 6 } };
    const clip = new Container();
    const mask = new Graphics().rect(0, 0, STAGE.w, STAGE.h).fill(0xffffff); // a plain rect mask lets Pixi use a scissor, not a stencil
    const cam = new Container();
    clip.addChild(mask, cam);
    clip.mask = mask;
    stage.layer.addChild(clip);
    let clock = 0;
    // the semantic query runs once per World revision, not once per frame
    let hRev: unknown, hSet = new Set<string>();
    const hatched = () => { const r = t.read().revision; if (r !== hRev) { hRev = r; hSet = new Set(M.hatched(t).map((id) => id.replace("sigil-", ""))); } return hSet; };
    // ── the home World: the shrine floor with three chamber portals
    const portals = new Map<string, Container>();
    const homeScene: WorldScene = {
      id: "az-lair",
      view: () => {
        const c = new Container();
        const floor = new Graphics();
        for (let r = 60; r < 420; r += 60) floor.circle(200, 380, r).stroke({ width: 1, color: violet, alpha: 0.12 });
        for (let a = 0; a < 12; a++) floor.moveTo(200, 380).lineTo(200 + Math.cos((a / 12) * Math.PI * 2) * 420, 380 + Math.sin((a / 12) * Math.PI * 2) * 420);
        floor.stroke({ width: 1, color: violet, alpha: 0.08 });
        c.addChild(floor);
        for (const ch of M.chambers) {
          const p = new Container();
          p.position.set(ch.x, ch.y);
          p.addChild(glow(neon[ch.hue], 110, 0.35), glass(poly(6, 62, Math.PI / 6), neon[ch.hue], 2.6, 0.5));
          c.addChild(p);
          portals.set(ch.id, p);
        }
        return { container: c, sync: () => {} };
      },
      tick: () => {},
      tap: () => {},
    };
    // ── one chamber World per egg
    const eggViews = new Map<string, Container[]>();
    const chamberScene = (ch: (typeof M.chambers)[number]): WorldScene => ({
      id: `az-chamber-${ch.id}`,
      tickPolicy: "entered",
      view: () => {
        const c = new Container();
        const g = new Graphics().rect(-200, -200, 800, 1100).fill(mix(neon[ch.hue], void_, 0.92));
        for (let r = 40; r < 300; r += 34) g.circle(200, 350, r).stroke({ width: 1, color: neon[ch.hue], alpha: 0.18 });
        c.addChild(g, ring(150, mix(neon[ch.hue], void_, 0.2), 2));
        const egg = new Container();
        egg.position.set(200, 350);
        c.addChild(egg);
        const list = eggViews.get(ch.id) ?? [];
        list.push(egg);
        eggViews.set(ch.id, list);
        paintEgg(ch, egg);
        return { container: c, sync: () => {} };
      },
      tick: () => { for (const e of eggViews.get(ch.id) ?? []) e.rotation = Math.sin(clock * 2) * 0.05; },
      tap: (at) => {
        if (Math.hypot(at.x - 200, at.y - 350) > 90 || hatched().has(ch.id)) return;
        if (hatched().size === 0) ctx.trait("crest", ch.hue); // the first egg you wake colours the crest
        M.hatch(t, ch.id); // committed into the lair World
        sfx.crack();
        for (const e of eggViews.get(ch.id) ?? []) paintEgg(ch, e);
        feel(stage, { x: 200, y: 300 }, "glad");
        ghost(stage, { kind: "pinch", at: { x: 200, y: 350 }, out: true }, { loops: 3 });
      },
    });
    function paintEgg(ch: (typeof M.chambers)[number], egg: Container) {
      egg.removeChildren().forEach((x) => x.destroy({ children: true }));
      const col = neon[ch.hue];
      if (hatched().has(ch.id)) egg.addChild(glow(col, 110, 0.6), icon("drake", 120, col, 3));
      else egg.addChild(glow(col, 90, 0.4), icon("egg", 130, col, 3));
    }
    const chambers = M.chambers.map(chamberScene);
    const nav = new WorldNavigation(camera, homeScene, [], chambers);
    const sceneOf = new Map(M.chambers.map((ch, i) => [ch.id, chambers[i]!]));
    for (const ch of M.chambers) {
      // the label must be non-empty and the engine paints it as text: a no-break space keeps it wordless
      const r = nav.admitEntrance({ id: ch.id, label: "\u00a0", source: homeScene, object: portals.get(ch.id)!, radius: 62, apertureRadius: 48, destination: { world: sceneOf.get(ch.id)!, focus: { x: 200, y: 350 }, zoom: 1 } });
      if (r instanceof Error) throw r;
    }
    cam.addChild(nav.root);
    // the crown row of hatched sigils lives on the glass, outside the camera
    const crown = new Graphics();
    stage.layer.addChild(crown);
    const observer = () => nav.observations.foreground();
    let lastVisits = 0, entries = 0, exact: boolean[] = [];
    let entryLens: Lens | undefined;
    const zoomAt = (ratio: number, at: P) => {
      if (nav.transitioning) return;
      // inside a chamber there is nothing deeper to approach: only stepping back moves the Lens
      if (ratio > 1 && nav.snapshot().visits.length > 0) return;
      const before = { ...lens };
      const world = unprojectLens(lens, viewport, at);
      const zoom = Math.max(camera.zoomRange.min, Math.min(camera.zoomRange.max, lens.zoom * ratio));
      lens = { zoom, x: world.x - (at.x - viewport.width / 2) / zoom, y: world.y - (at.y - viewport.height / 2) / zoom };
      nav.zoom(observer(), at, ratio > 1 ? -1 : 1, before);
    };
    stage.pinch = { move: (ratio, centre) => zoomAt(ratio, stage.toStage(centre.x, centre.y)) };
    stage.wheel = (dy, screen) => zoomAt(dy < 0 ? 1.12 : 1 / 1.12, stage.toStage(screen.x, screen.y));
    let pan: P | undefined;
    stage.free = {
      at: () => ({ x: -999, y: -999 }),
      down: (p) => { pan = p; },
      move: (p) => { if (!pan || nav.transitioning) return; lens = { ...lens, x: lens.x - (p.x - pan.x) / lens.zoom, y: lens.y - (p.y - pan.y) / lens.zoom }; pan = p; },
      up: () => { pan = undefined; },
      tap: (p) => {
        // a tap never navigates: on a portal it only Focuses the Lens there and shows the gesture
        const blocked = nav.tap(observer(), p);
        if (blocked && typeof blocked === "object" && "id" in blocked) {
          const ch = M.chambers.find((c) => `az-chamber-${c.id}` === blocked.id)!;
          const target = fitLens({ at: { x: ch.x, y: ch.y }, width: 260, height: 260 }, viewport, camera.zoomRange)!;
          focusTo(target);
          feel(stage, { x: 200, y: 350 }, "no");
          ghost(stage, { kind: "pinch", at: { x: 200, y: 350 } }, { loops: 3 });
          tapped++;
          ctx.lose("approach", facts());
        }
      },
    };
    let tapped = 0;
    let focusing: { from: Lens; to: Lens; k: number } | undefined;
    const focusTo = (to: Lens) => { focusing = { from: { ...lens }, to, k: 0 }; };
    const facts = () => ({ hatched: M.hatched(t), snapshot: nav.snapshot(), entries, exact, tapped, lens });
    stage.tick((dt) => {
      clock += dt / 1000;
      if (focusing && !nav.transitioning) {
        focusing.k = Math.min(1, focusing.k + dt / 380);
        const e = 1 - (1 - focusing.k) ** 3;
        lens = { x: focusing.from.x + (focusing.to.x - focusing.from.x) * e, y: focusing.from.y + (focusing.to.y - focusing.from.y) * e, zoom: focusing.from.zoom + (focusing.to.zoom - focusing.from.zoom) * e };
        if (focusing.k >= 1) focusing = undefined;
      }
      nav.tick(dt);
      cam.scale.set(lens.zoom);
      cam.position.set(viewport.width / 2 - lens.x * lens.zoom, viewport.height / 2 - lens.y * lens.zoom);
      for (const [id, p] of portals) p.rotation = Math.sin(clock + id.length) * 0.08;
      const snap = nav.snapshot();
      if (!snap.transition && snap.visits.length !== lastVisits) {
        if (snap.visits.length > lastVisits) { entries++; entryLens = { ...snap.visits.at(-1)!.sourceLens }; sfx.enter(); }
        else if (entryLens) {
          // exact Return: the camera is back on the very Lens we entered from
          exact.push(lens.x === entryLens.x && lens.y === entryLens.y && lens.zoom === entryLens.zoom);
          sfx.back();
          // the engine restored the exact entry Lens (checked above); then we drift home to the whole shrine
          setTimeout(() => { if (!nav.transitioning && nav.snapshot().visits.length === 0) focusTo({ ...HOME }); }, 350);
          if (M.hatched(t).length === M.EGGS) {
            const f = facts();
            if (!won) { won = true; focusTo({ ...HOME }); ctx.win(f); }
          }
        }
        lastVisits = snap.visits.length;
      }
      const hk = [...hatched()].sort().join();
      redraw(crown, `${lens.x.toFixed(1)},${lens.y.toFixed(1)},${lens.zoom.toFixed(3)},${snap.visits.length},${!!snap.transition},${hk}`, (crown) => {
      // approach meter: each portal's rim fills as its on-screen size nears the engine's ENTRY_COVERAGE
      if (snap.visits.length === 0 && !snap.transition)
        for (const ch of M.chambers) {
          const at = projectLens(lens, viewport, ch);
          const k = Math.min(1, (62 * 2 * lens.zoom) / (ENTRY_COVERAGE * Math.min(viewport.width, viewport.height)));
          crown.arc(at.x, at.y, 62 * lens.zoom + 10, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2).stroke({ width: 4, color: neon[ch.hue], alpha: 0.4 + 0.6 * k });
        }
      M.chambers.forEach((ch, i) => {
        const on = hatched().has(ch.id);
        const x = 140 + i * 60, y = 34;
        crown.poly(poly(4, 11).flatMap((p) => [x + p.x, y + p.y])).fill({ color: on ? neon[ch.hue] : deep, alpha: on ? 1 : 0.6 });
        crown.poly(poly(4, 11).flatMap((p) => [x + p.x, y + p.y])).stroke({ width: 1.5, color: neon[ch.hue] });
      });
      });
    });
    let won = false;
    ghost(stage, { kind: "pinch", at: { x: M.chambers[0]!.x, y: M.chambers[0]!.y } });
    void tube; void bone; void cyan;
    ctx.expose(
      Object.fromEntries([
        ...M.chambers.map((ch) => [`portal-${ch.id}`, () => projectLens(lens, viewport, ch)] as const),
        ["egg", () => projectLens(lens, viewport, { x: 200, y: 350 })] as const,
        ["centre", () => ({ x: 200, y: 350 })] as const,
      ]),
      facts,
    );
    return () => nav.dispose();
  },
};
