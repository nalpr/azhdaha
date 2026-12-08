import { Container, Graphics } from "pixi.js";
import { note, sfx } from "../kit/audio";
import { feel, ghost } from "../kit/coach";
import { glass, glow, icon, poly, tube, type Icon } from "../kit/draw";
import * as M from "../models/heart";
import { blood, bone, cyan, magenta, mix, void_ } from "../style/palette";
import type { Level } from "./types";

/** Level 3 · HEART — behavior timeline cues guarded by conditions, voiced by the audio device. */
export const heart: Level = {
  id: "heart",
  hue: "magenta",
  icon: "heart",
  mount(ctx) {
    const { stage } = ctx;
    const L = stage.layer;
    const X = (b: number) => 80 + b * 80, Y = (r: number) => 560 - r * 80;
    const pattern: (number | undefined)[] = [undefined, undefined, undefined, undefined];
    let call: Awaited<ReturnType<typeof M.play>> | undefined;
    let busy = false, runs = 0;
    // the dormant heart
    const h = new Container();
    h.position.set(200, 130);
    const hg = glow(blood, 120, 0.4);
    h.addChild(hg, icon("heart", 90, blood, 3.2));
    L.addChild(h);
    let beat = 0;
    // rune rail on the left: which rune is which row
    for (let r = 0; r < M.RUNES; r++) { const ic = icon(`rune${r}` as Icon, 20, mix(magenta, void_, 0.2), 2); ic.position.set(26, Y(r)); L.addChild(ic); }
    const grid = new Graphics();
    L.addChild(grid);
    const cells: Container[][] = [];
    for (let b = 0; b < M.BEATS; b++) {
      cells[b] = [];
      for (let r = 0; r < M.RUNES; r++) {
        const c = new Container();
        c.position.set(X(b), Y(r));
        L.addChild(c);
        cells[b]![r] = c;
        stage.taps.push({ at: () => ({ x: X(b), y: Y(r) }), r: 34, tap: () => { if (busy) return; pattern[b] = pattern[b] === r ? undefined : r; if (pattern[b] !== undefined) note(M.FREQ[r]!, 200, 0.12); paint(); } });
      }
    }
    const flash = new Map<string, number>();
    let head = -1;
    // each cell is built once in its three looks (dark, lit by the call, chosen); paint only flips
    // visibility and alpha, so a flashing beat costs no allocation
    type Look = { off: Container; flash: Container; flashGlow: Container; on: Container };
    const looks: Look[][] = cells.map((row) => row.map((c, r) => {
      const off = new Container(), flash = new Container(), on = new Container();
      off.addChild(glass(poly(6, 27, Math.PI / 6), mix(magenta, void_, 0.55), 1.4, 0.5), icon(`rune${r}` as Icon, 22, mix(magenta, void_, 0.4), 1.6));
      const flashGlow = glow(cyan, 46, 0.5);
      flash.addChild(flashGlow, glass(poly(6, 27, Math.PI / 6), cyan, 1.4, 0.5), icon(`rune${r}` as Icon, 22, cyan, 1.6));
      on.addChild(glow(magenta, 46, 0.5), glass(poly(6, 27, Math.PI / 6), magenta, 2.6, 0.85), icon(`rune${r}` as Icon, 22, bone, 2.4));
      c.addChild(off, flash, on);
      return { off, flash, flashGlow, on };
    }));
    function paint() {
      for (let b = 0; b < M.BEATS; b++) for (let r = 0; r < M.RUNES; r++) {
        const k = looks[b]![r]!;
        const on = pattern[b] === r;
        const f = flash.get(`${b}-${r}`) ?? 0;
        k.on.visible = on;
        k.flash.visible = !on && f > 0;
        k.flashGlow.alpha = f;
        k.off.visible = !on && f <= 0;
      }
      grid.clear();
      if (head >= 0) tube(grid, [{ x: X(head), y: Y(3) - 44 }, { x: X(head), y: Y(0) + 44 }], cyan, 1.5);
    }
    paint();
    // every fired cue also sends a shock ring out of the heart, so the rhythm reads with sound off
    const shock = new Graphics().circle(0, 0, 100).stroke({ width: 5, color: 0xffffff });
    shock.position.set(200, 130);
    shock.alpha = 0;
    stage.layer.addChild(shock);
    let ringK = 0, ringCol = magenta;
    stage.tick((dt) => {
      beat += dt / 1000;
      if (ringK > 0) {
        ringK = Math.max(0, ringK - dt / 520);
        shock.scale.set(0.4 + (1 - ringK) * 1.5);
        shock.tint = ringCol;
        shock.alpha = ringK;
      }
      h.scale.set(1 + (runs ? 0.04 : 0.015) * Math.sin(beat * (runs ? 7 : 2.5)));
      let changed = false;
      for (const [k, v] of flash) { const n = v - dt / 900; if (n <= 0) flash.delete(k); else flash.set(k, n); changed = true; }
      if (changed) paint();
    });
    const cue = (who: "call" | "you") => (b: M.Beat) => {
      note(M.FREQ[b.rune]!, 300, 0.16);
      head = b.beat;
      if (who === "call") flash.set(`${b.beat}-${b.rune}`, 1);
      ringK = 1;
      ringCol = who === "call" ? magenta : cyan;
      h.scale.set(1.12);
      paint();
    };
    async function listen() {
      if (busy) return;
      busy = true;
      call = await M.play(`call-${runs++}`, M.CALL, cue("call"));
      head = -1;
      busy = false;
      paint();
    }
    // the ear: replay the dragon's call
    const ear = new Container();
    ear.position.set(330, 130);
    ear.addChild(glass(poly(6, 26, Math.PI / 6), cyan, 2, 0.7), icon("eye", 26, cyan, 2.2));
    L.addChild(ear);
    stage.taps.push({ at: () => ({ x: 330, y: 130 }), r: 30, tap: () => void listen() });
    let lastJudge: ReturnType<typeof M.judge> | undefined;
    ctx.action({
      glyph: "play",
      run: async () => {
        if (busy) return;
        if (!call) await listen();
        busy = true;
        const you = await M.play(`you-${runs++}`, pattern, cue("you"));
        head = -1;
        busy = false;
        paint();
        lastJudge = M.judge(call!, you);
        if (lastJudge.ok) {
          h.removeChildren().forEach((x) => x.destroy({ children: true }));
          h.addChild(glow(magenta, 140, 0.6), icon("heart", 96, magenta, 3.4));
          return ctx.win({ ...lastJudge, outcomes: you.outcomes.length });
        }
        const b = lastJudge.wrong;
        feel(stage, { x: X(b), y: 200 }, "sad");
        sfx.sad();
        ghost(stage, { kind: "tap", at: { x: X(b), y: Y(M.CALL[b]!) } }, { loops: 3 });
        ctx.lose(`beat-${b}`, lastJudge);
      },
    });
    setTimeout(() => void listen().then(() => ghost(stage, { kind: "tap", at: { x: X(0), y: Y(M.CALL[0]) } })), 500);
    ctx.expose(
      { ear: () => ({ x: 330, y: 130 }), ...Object.fromEntries(Array.from({ length: 16 }, (_, k) => [`c${k >> 2}-${k & 3}`, () => ({ x: X(k >> 2), y: Y(k & 3) })])) },
      () => ({ pattern, call: M.CALL, busy, judge: lastJudge }),
    );
  },
};
