import { Container, Graphics } from "pixi.js";
import { sfx } from "../kit/audio";
import { celebrate, feel, ghost } from "../kit/coach";
import { glass, glow, icon, link, poly, redraw, tube } from "../kit/draw";
import type { P } from "../kit/stage";
import * as H from "../models/heart";
import * as M from "../models/unleash";
import { blood, bone, cyan, ember, magenta, mix, venom, violet, void_ } from "../style/palette";
import type { Level } from "./types";

/**
 * Level 7 · UNLEASH — a reusable construction (wings = repeat count), managed-member refusal,
 * detach, then the heart's behavior timeline drives impulses into a physical trial whose chains
 * are breakable distance joints. Win = engine facts: 3 breaks + the sky sensor.
 */
/** Advice that survives the reset after a failed roar (the drake can't be re-linked once detached). */
let hint: "wings" | undefined;
export const unleash: Level = {
  id: "unleash",
  hue: "magenta",
  icon: "drake",
  mount(ctx) {
    const { stage } = ctx;
    const L = stage.layer;
    const t = M.unleashWorld();
    const sky = new Graphics();
    const chains = new Graphics();
    const drake = new Container();
    const wingsC = new Container();
    const bodyC = new Container();
    bodyC.addChild(glow(magenta, 90, 0.5), icon("skull", 56, bone, 2.6));
    drake.addChild(wingsC, bodyC);
    for (let i = 0; i < 6; i++) sky.rect(0, 10 + i * 9, 400, 2).fill({ color: magenta, alpha: 0.12 + 0.03 * i });
    tube(sky, [{ x: 0, y: M.SKY_Y + 30 }, { x: 400, y: M.SKY_Y + 30 }], magenta, 1.5);
    L.addChild(sky, chains, drake);
    const lock = new Container();
    const counter = new Container();
    counter.position.set(200, 625);
    L.addChild(lock, counter);
    const minus = new Container(), plus = new Container();
    minus.position.set(70, 625);
    plus.position.set(330, 625);
    minus.addChild(glass(poly(6, 26, Math.PI / 6), cyan, 2, 0.6), icon("wing", 22, cyan, 2));
    plus.addChild(glass(poly(6, 26, Math.PI / 6), cyan, 2, 0.6), icon("wing", 30, cyan, 2.4));
    minus.addChild(new Graphics().moveTo(-10, 16).lineTo(10, 16).stroke({ width: 3, color: cyan }));
    plus.addChild(new Graphics().moveTo(-10, 16).lineTo(10, 16).moveTo(0, 6).lineTo(0, 26).stroke({ width: 3, color: cyan }));
    L.addChild(minus, plus);
    let roaring: ReturnType<typeof M.roar> | undefined;
    let acc = 0, steps = 0, playing = false, clock = 0;
    let lifted = 0, mounted = true, done = false, heard = 0;
    const beats: number[] = [];
    let lastNow = 0;
    const BEAT_STEPS = Math.round(H.STEP_MS / (1000 / 60));
    const snapped = new Set<string>();
    const doc = () => t.read().document.nodes;
    const pos = (): { body: P; wings: P[] } => {
      if (roaring) {
        const s = (roaring as { last?: { bodies: readonly { id: string; x: number; y: number }[] } }).last;
        if (s) return { body: s.bodies.find((b) => b.id === "body")!, wings: s.bodies.filter((b) => b.id.startsWith("wing-")) };
      }
      const nodes = doc();
      const g = nodes.find((n) => String(n.id) === "drake")!.pose;
      const b = nodes.find((n) => n.kind === "drake-body")!.pose;
      const row = nodes.find((n) => n.kind === "frame")!.pose;
      return { body: { x: g.x + b.x, y: g.y + b.y }, wings: nodes.filter((n) => n.kind === "wing").map((n) => ({ x: g.x + row.x + n.pose.x, y: g.y + row.y + n.pose.y })) };
    };
    const paintLock = () => {
      lock.removeChildren().forEach((x) => x.destroy({ children: true }));
      const on = M.linked(t);
      lock.addChild(glow(on ? violet : venom, 50, 0.4), glass(poly(6, 24, Math.PI / 6), on ? violet : venom, 2.2, 0.6), icon(on ? "chain" : "unlock", 22, on ? violet : venom, 2));
    };
    const paintWings = () => {
      wingsC.removeChildren().forEach((x) => x.destroy({ children: true }));
      for (let i = 0; i < M.wings(t).length; i++) {
        for (const side of [-1, 1]) {
          const w = icon("wing", 40, magenta, 2.2);
          w.scale.x = side;
          wingsC.addChild(w);
        }
      }
      counter.removeChildren().forEach((x) => x.destroy({ children: true }));
      const n = M.wings(t).length;
      for (let i = 0; i < n; i++) {
        const d = new Graphics().poly(poly(4, 9).flatMap((p) => [p.x, p.y])).fill(magenta);
        d.position.set((i - (n - 1) / 2) * 24, 0);
        counter.addChild(d);
      }
      // the eggs you hatched hint the right count: three dim diamonds behind
      for (let i = 0; i < 3; i++) {
        const d = new Graphics().poly(poly(4, 12).flatMap((p) => [p.x, p.y])).stroke({ width: 1.2, color: mix(magenta, void_, 0.4) });
        d.position.set((i - 1) * 24, 0);
        counter.addChildAt(d, 0);
      }
    };
    paintLock();
    paintWings();
    const advise = (advice: string, at: P) => { feel(stage, at, "sad"); ghost(stage, { kind: "tap", at }, { loops: 3 }); ctx.lose(advice, { linked: M.linked(t), wings: M.wings(t).length, ...(roaring?.facts() ?? {}) }); };
    const setW = (d: number) => {
      if (roaring || !M.linked(t)) { sfx.refuse(); feel(stage, d > 0 ? plus.position : minus.position, "no"); return; }
      const r = M.setWings(t, M.wings(t).length + d); // reviewed parameters edit on the instance
      if (r) { sfx.refuse(); return; }
      sfx.click();
      paintWings();
    };
    stage.taps.push({ at: () => minus.position, r: 30, tap: () => setW(-1) }, { at: () => plus.position, r: 30, tap: () => setW(1) });
    stage.taps.push({
      at: () => lock.position,
      r: 30,
      tap: () => {
        if (!M.linked(t) || roaring) return;
        if (M.detach(t)) { sfx.refuse(); return; } // reviewed detach: every pose and identity kept
        sfx.crack();
        paintLock();
        feel(stage, lock.position, "glad");
      },
    });
    let grab: P | undefined;
    stage.drags.push({
      at: () => pos().body,
      r: 40,
      down: (p) => { if (!roaring) grab = p; },
      move: (p) => {
        if (!grab) return;
        const dy = Math.max(-24, Math.min(0, p.y - grab.y));
        if (Math.abs(dy - lifted) < 4) return;
        const r = M.lift(t, dy - lifted); // the engine decides: managed member while linked
        if (r && "reason" in r && r.reason === "reusable") { grab = undefined; sfx.refuse(); advise("detach", lock.position); return; }
        if (!r) lifted = dy;
      },
      up: () => { grab = undefined; if (lifted) { M.lift(t, -lifted); lifted = 0; } },
    });
    ctx.action({
      glyph: "roar",
      run: () => {
        if (roaring || playing) return;
        if (M.linked(t)) { sfx.refuse(); advise("detach", lock.position); return; }
        const r = M.roar(t);
        const live = r as typeof r & { last?: ReturnType<typeof r.step> };
        const step = r.step;
        live.step = () => {
          const s = step();
          for (const e of s.events) if (e.kind === "break") { snapped.add(e.joint); sfx.crack(); }
          return (live.last = s);
        };
        snapped.clear();
        roaring = live;
        acc = 0; steps = 0; playing = true;
        beats.length = 0; heard = 0; lastNow = 0;
        H.play("roar", H.CALL, (b) => { heard++; beats.push(b.beat * BEAT_STEPS); sfx.whoosh(); }).then(() => { playing = false; });
      },
    });
    const finish = () => {
      const r = roaring!;
      const f = r.facts();
      r.stop();
      if (M.won(f)) { done = true; celebrate(stage); ctx.win(f); return; }
      advise("wings", M.wings(t).length < 3 ? plus.position : minus.position);
      roaring = undefined;
      paintWings();
      // a detached drake can't grow wings: a fresh one is chained up, with the fix shown
      hint = "wings";
      setTimeout(() => { if (mounted) ctx.restart(); }, 1600);
    };
    stage.tick((dt) => {
      clock += dt / 1000;
      sky.alpha = 0.75 + 0.25 * Math.sin(clock * 3);
      if (roaring && !done) {
        const now = performance.now();
        acc = Math.min(acc + (now - (lastNow || now - dt)), 140);
        lastNow = now;
        // simulation time is slaved to the behavior timeline: each fired cue lands on its own beat
        // step, and the trial waits for the next cue, so slow and fast devices fly the same drake
        while (acc >= 1000 / 60 && steps < 420) {
          while (beats.length && beats[0]! <= steps) { beats.shift(); roaring.beat(); }
          if (playing && heard < H.CALL.length && steps >= heard * BEAT_STEPS) break;
          roaring.step(); steps++; acc -= 1000 / 60;
        }
        // judged from engine facts: free and flying wins at once; otherwise after the roar has coasted out
        if (M.won(roaring.facts()) || steps >= 420) { finish(); if (!roaring) return; }
      }
      const p = pos();
      bodyC.position.set(p.body.x, p.body.y);
      p.wings.forEach((w, i) => {
        const a = wingsC.children[i * 2], b = wingsC.children[i * 2 + 1];
        const flap = Math.sin(clock * (roaring ? 18 : 3) + i) * 0.25;
        if (a) { a.position.set(w.x, w.y + 20); a.rotation = flap; }
        if (b) { b.position.set(2 * p.body.x - w.x, w.y + 20); b.rotation = -flap; }
      });
      lock.position.set(p.body.x + 92, Math.min(560, p.body.y + 30));
      const broke = roaring ? M.anchors.map((_, i) => snapped.has(`chain-${i}`) || roaring!.facts().breaks > i) : [false, false, false];
      const lk = M.linked(t);
      redraw(chains, `${p.body.x | 0},${p.body.y | 0},${broke.join()},${lk}`, (g) => M.anchors.forEach((a, i) => {
        g.circle(a.x, a.y, 9).fill(mix(ember, void_, 0.4)).stroke({ width: 2, color: ember });
        if (!broke[i]) link(g, a, p.body, lk ? violet : blood, 2.4);
      }));
    });
    if (hint === "wings") { feel(stage, { x: 200, y: 600 }, "sad"); ghost(stage, { kind: "tap", at: { x: 330, y: 625 } }, { loops: 4 }); hint = undefined; }
    else ghost(stage, { kind: "tap", at: { x: 330, y: 625 } });
    ctx.expose({ minus: () => minus.position, plus: () => plus.position, lock: () => lock.position, body: () => pos().body }, () => ({ linked: M.linked(t), wings: M.wings(t).length, roar: roaring?.facts() }));
    return () => { mounted = false; if (!done) roaring?.stop(); };
  },
};
