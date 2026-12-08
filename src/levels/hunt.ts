import { Container, Graphics } from "pixi.js";
import { sfx } from "../kit/audio";
import { celebrate, feel, ghost } from "../kit/coach";
import { glow, icon, redraw, tube } from "../kit/draw";
import type { P } from "../kit/stage";
import * as M from "../models/hunt";
import { blood, bone, ember, mix, venom, violet, void_ } from "../style/palette";
import type { Level } from "./types";

/** Level 10 · HUNT — motion + motion blocking: flick to glide; the engine sweeps every step. */
export const hunt: Level = {
  id: "hunt",
  hue: "venom",
  icon: "wing",
  mount(ctx) {
    const { stage } = ctx;
    const L = stage.layer;
    const t = M.huntWorld();
    const b = M.blocking();
    // the cave: drawn once
    const cave = new Graphics();
    for (const r of M.rocks) {
      cave.roundRect(r.x - r.hw, r.y - r.hh, r.hw * 2, r.hh * 2, 6).fill({ color: mix(violet, void_, 0.8) });
      if (r.id.startsWith("ledge")) tube(cave, [{ x: r.x - r.hw, y: r.y - r.hh }, { x: r.x + r.hw, y: r.y - r.hh }, { x: r.x + r.hw, y: r.y + r.hh }, { x: r.x - r.hw, y: r.y + r.hh }], violet, 2, true);
    }
    L.addChild(cave);
    // the ember moth
    const moth = new Container();
    moth.position.set(M.MOTH.x, M.MOTH.y);
    moth.addChild(glow(ember, 70, 0.5), icon("flame", 26, mix(ember, bone, 0.3), 2.2));
    const halo = new Graphics().circle(0, 0, M.CATCH).stroke({ width: 1.5, color: ember, alpha: 0.35 });
    moth.addChild(halo);
    L.addChild(moth);
    // aim + preview + trail
    const aimG = new Graphics(), trail = new Graphics();
    L.addChild(trail, aimG);
    // the hatchling
    const drake = new Container();
    drake.addChild(glow(venom, 64, 0.45), icon("drake", 36, mix(venom, bone, 0.2), 2.4));
    const home = () => t.at("drake")!;
    drake.position.set(home().x, home().y);
    L.addChild(drake);

    let glides = 0, blocked = 0, clock = 0;
    let finger: { from: P; to: P } | undefined;
    let shown: ReturnType<typeof M.preview>;
    let lastPreview = 0;
    let flight: { g: M.Glide; d: P; path: P[] } | undefined;
    const paintAim = () => redraw(aimG, finger ? `${finger.to.x | 0},${finger.to.y | 0},${shown ? shown.at.x | 0 : -1},${shown?.hit}` : "-", (g) => {
      if (!finger) return;
      const p = home(), d = M.aim({ x: finger.to.x - finger.from.x, y: finger.to.y - finger.from.y });
      g.moveTo(p.x, p.y).lineTo(p.x + d.x, p.y + d.y).stroke({ width: 2, color: bone, alpha: 0.35 });
      if (shown) {
        const c = shown.hit ? blood : venom;
        g.moveTo(p.x, p.y).lineTo(shown.at.x, shown.at.y).stroke({ width: 3.4, color: c, alpha: 0.85 });
        g.circle(shown.at.x, shown.at.y, M.R).stroke({ width: 2.4, color: c });
      }
    });
    const flickTo = (target: P) => { const p = home(); return { x: p.x + (target.x - p.x) / M.FLICK, y: p.y + (target.y - p.y) / M.FLICK }; };
    stage.drags.push({
      at: () => (flight ? { x: -999, y: -999 } : home()),
      r: 44,
      down: (q) => { finger = { from: q, to: q }; shown = undefined; sfx.click(); },
      move: (q) => {
        if (!finger) return;
        finger.to = q;
        const now = performance.now();
        if (now - lastPreview > 80) { lastPreview = now; shown = M.preview(t, b, M.aim({ x: q.x - finger.from.x, y: q.y - finger.from.y })); }
        paintAim();
      },
      up: (q) => {
        if (!finger) return;
        const flick = { x: q.x - finger.from.x, y: q.y - finger.from.y };
        finger = undefined; shown = undefined; paintAim();
        if (Math.hypot(flick.x, flick.y) < 10) return;
        const d = M.aim(flick);
        flight = { g: M.glide(t, b, d), d, path: [home()] };
        sfx.whoosh();
      },
    });
    stage.tick((dt) => {
      clock += dt / 1000;
      moth.rotation = Math.sin(clock * 5) * 0.25;
      moth.y = M.MOTH.y + Math.sin(clock * 2.3) * 4;
      if (!flight) return;
      const s = flight.g.advance(dt);
      drake.position.set(s.at.x, s.at.y);
      drake.rotation = Math.atan2(flight.d.y, flight.d.x) + Math.PI / 2;
      flight.path.push(s.at);
      redraw(trail, `${flight.path.length}`, (g) => { g.moveTo(flight!.path[0]!.x, flight!.path[0]!.y); for (const p of flight!.path) g.lineTo(p.x, p.y); g.stroke({ width: 3, color: venom, alpha: 0.4 }); });
      if (!s.done) return;
      const f = flight;
      flight = undefined;
      if (s.hit) {
        // refused: the session closes without a commit, so the World never moved
        f.g.close();
        blocked++;
        sfx.refuse();
        feel(stage, s.at, "no");
        const p = home();
        drake.position.set(p.x, p.y);
        drake.rotation = 0;
        const hop = M.nextHop(t, b);
        ghost(stage, { kind: "drag", from: p, to: flickTo(hop) }, { loops: 3 });
        ctx.lose("blocked", { ...M.facts(t, glides, blocked), rock: s.hit });
        return;
      }
      f.g.commit(); // one checkpoint: the glide's end pose becomes the World's
      f.g.close();
      glides++;
      redraw(trail, "-", () => {});
      sfx.attach();
      const fx = M.facts(t, glides, blocked);
      if (fx.caught) {
        ctx.trait("flight", String(glides));
        celebrate(stage, M.MOTH);
        moth.visible = false;
        ctx.win(fx);
      }
    });
    ghost(stage, { kind: "drag", from: M.START, to: flickTo(M.route[0]!) });
    void ember;
    ctx.expose({
      drake: home,
      hop: () => flickTo(M.nextHop(t, b)),
      up: () => ({ x: home().x, y: home().y - 60 }),
    }, () => ({ ...M.facts(t, glides, blocked), flying: !!flight }));
  },
};
