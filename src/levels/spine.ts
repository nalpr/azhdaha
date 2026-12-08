import { Container, Graphics } from "pixi.js";
import { sfx } from "../kit/audio";
import { feel, ghost } from "../kit/coach";
import { redraw, glow, ring, skull, tube, vertebra } from "../kit/draw";
import type { P } from "../kit/stage";
import * as M from "../models/spine";
import { blood, cyan, ember, mix, violet, void_ } from "../style/palette";
import type { Level } from "./types";

/** Level 1 · SPINE — attach relationships make a family; an Area is the altar. */
export const spine: Level = {
  id: "spine",
  hue: "blood",
  icon: "bone",
  mount(ctx) {
    const { stage } = ctx;
    const t = M.spineWorld();
    const L = stage.layer;
    // altar (authored Area, drawn from its shape)
    const altar = new Container();
    altar.position.set(M.ALTAR.x, M.ALTAR.y);
    const ell = new Graphics();
    const ep = Array.from({ length: 65 }, (_, i) => ({ x: Math.cos((i / 64) * Math.PI * 2) * M.ALTAR.rx, y: Math.sin((i / 64) * Math.PI * 2) * M.ALTAR.ry }));
    ell.ellipse(0, 0, M.ALTAR.rx, M.ALTAR.ry).fill({ color: mix(violet, void_, 0.8), alpha: 0.5 });
    tube(ell, ep, violet, 2.5);
    const inner = new Graphics();
    tube(inner, ep.map((p) => ({ x: p.x * 0.8, y: p.y * 0.8 })), mix(violet, void_, 0.4), 1.2);
    altar.addChild(glow(violet, 200, 0.25), ell, inner);
    L.addChild(altar);
    const links = new Graphics();
    L.addChild(links);
    const sock = new Container();
    sock.addChild(glow(cyan, 40, 0.6), ring(14, cyan, 2.5));
    L.addChild(sock);
    const views = new Map<string, Container>();
    const sk = skull(blood, ember, 30);
    views.set("skull", sk);
    L.addChild(sk);
    for (const id of M.ids) { const v = vertebra(blood); views.set(id, v); L.addChild(v); }
    // committed poses, plus a local drag offset applied to the dragged bone's family
    let drag: { id: string; family: string[]; from: P; to: P } | undefined;
    const pose = (id: string) => {
      const p = t.at(id)!;
      if (drag && drag.family.includes(id)) return { x: p.x + drag.to.x - drag.from.x, y: p.y + drag.to.y - drag.from.y };
      return p;
    };
    const family = (id: string) => {
      const on = M.attached(t);
      return id === "skull" || on.includes(id) ? ["skull", ...on] : [id];
    };
    let clock = 0;
    let rev: unknown, cache = { socket: M.socket(t), tail: M.tailPiece(t), on: M.attached(t), edges: t.read().document.edges };
    stage.tick((dt) => {
      clock += dt / 1000;
      if (t.read().revision !== rev) { rev = t.read().revision; cache = { socket: M.socket(t), tail: M.tailPiece(t), on: M.attached(t), edges: t.read().document.edges }; }
      for (const [id, v] of views) { const p = pose(id); v.position.set(p.x, p.y); }
      // attachment edges, read from the World document
      const segs = cache.edges.filter((e) => e.kind === "attachment").map((e) => [pose(String(e.a.node)), pose(String(e.b.node))] as const);
      redraw(links, segs.map(([a, b]) => `${a.x | 0},${a.y | 0},${b.x | 0},${b.y | 0}`).join(";"), (g) => { for (const [a, b] of segs) tube(g, [a, b], mix(blood, 0xffffff, 0.2), 2); });
      const s = cache.socket;
      const off = drag && drag.family.includes(cache.tail) ? { x: drag.to.x - drag.from.x, y: drag.to.y - drag.from.y } : { x: 0, y: 0 };
      sock.position.set(s.x + off.x, s.y + off.y);
      sock.scale.set(1 + 0.15 * Math.sin(clock * 6));
      sock.visible = cache.on.length < M.BONES;
      altar.alpha = 0.85 + 0.15 * Math.sin(clock * 2);
    });
    const judge = (moved: string) => {
      const f = M.facts(t);
      if (M.won(f)) {
        sk.children.at(-1)!.scale.set(1.6);
        return ctx.win(f);
      }
      if (moved === "skull" || f.attached === M.BONES) {
        if (M.inAltar(t).includes("skull") && f.attached < M.BONES) {
          // carried an unfinished spine into the altar: the engine counts the missing bones
          const lone = M.ids.find((id) => !M.attached(t).includes(id))!;
          feel(stage, t.at(lone)!, "sad");
          ghost(stage, { kind: "drag", from: t.at(lone)!, to: M.socket(t) }, { loops: 3 });
          ctx.lose("bones", f);
        }
      }
    };
    for (const id of ["skull", ...M.ids]) {
      stage.drags.push({
        at: () => pose(id),
        r: id === "skull" ? 38 : 26,
        down: (p) => { drag = { id, family: family(id), from: p, to: p }; sfx.click(); },
        move: (p) => { if (drag) drag.to = p; },
        up: (p) => {
          if (!drag) return;
          const d = drag;
          drag = undefined;
          const at = t.at(id)!;
          const target = { x: at.x + p.x - d.from.x, y: at.y + p.y - d.from.y };
          const wasLoose = d.family.length === 1 && id !== "skull";
          const r = M.drop(t, id, target);
          if (r.result instanceof Error) { sfx.refuse(); feel(stage, target, "no"); return; }
          if (r.attached) { sfx.attach(); feel(stage, t.at(id)!, "glad"); }
          else if (wasLoose && Math.hypot(target.x - M.socket(t).x, target.y - M.socket(t).y) > M.SNAP) {
            // a bone left lying loose: show where its socket is
            feel(stage, t.at(id)!, "sad");
            ghost(stage, { kind: "drag", from: t.at(id)!, to: M.socket(t) }, { loops: 3 });
            ctx.lose("socket", M.facts(t));
            return;
          }
          judge(id);
        },
      });
    }
    ghost(stage, { kind: "drag", from: t.at("v0")!, to: M.socket(t) });
    ctx.expose(
      { skull: () => pose("skull"), ...Object.fromEntries(M.ids.map((id) => [id, () => pose(id)])), socket: () => M.socket(t), altar: () => ({ x: M.ALTAR.x + 110, y: M.ALTAR.y }) },
      () => M.facts(t),
    );
  },
};
