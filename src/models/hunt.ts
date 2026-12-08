import { Effect, Exit, Scope } from "effect";
import { constructionPoint, emptyWorld, nodeId, stageConstruction, startSimulationSession, WorldRejected } from "../engine";
import { compileColliders, compileMotionSimulation, motionBinding, openNapeCollisionQueries, stageBlockingMove, MotionCollisionRejected, type BlockingMotion, type MotionState } from "../engine-runtime";
import { Table, must, node } from "./base";

/**
 * Level 10 · HUNT. The hatchling glides through a cave to catch the ember moth. Each flick is a
 * final-beast MOTION simulation (fixed-step velocity integration) with MOTION BLOCKING: every
 * step is swept against the cave rock by the collision runtime and clipped at the first hit.
 * A blocked glide is refused: the session closes WITHOUT committing, so the World never moved
 * (the drake snaps back). A clean glide commits once through the World checkpoint.
 * Win (engine facts): a semantic query finds the drake inside the moth's halo.
 */
export const START = { x: 60, y: 600 }, MOTH = { x: 60, y: 175 }, CATCH = 42, R = 16;
export const STEP_MS = 50, STEPS = 16, GLIDE_S = (STEP_MS * STEPS) / 1000, FLICK = 2, MAX = 340;
/** Cave rock (world boxes, centre + half size). Two ledges and the cave walls. */
export const rocks = [
  { id: "ledge-low", x: 150, y: 500, hw: 150, hh: 12 },
  { id: "ledge-high", x: 250, y: 330, hw: 150, hh: 12 },
  { id: "wall-l", x: -10, y: 380, hw: 12, hh: 340 },
  { id: "wall-r", x: 410, y: 380, hw: 12, hh: 340 },
  { id: "roof", x: 200, y: 105, hw: 220, hh: 12 },
  { id: "floor", x: 200, y: 668, hw: 220, hh: 12 },
];
/** The coach's flight plan (advice only): glide ends that thread the ledges. */
export const route = [{ x: 350, y: 600 }, { x: 350, y: 415 }, { x: 50, y: 415 }, MOTH];

export function huntWorld() {
  return new Table({ ...emptyWorld("az-hunt"), nodes: [node("drake", "drake", START.x, START.y), node("moth", "moth", MOTH.x, MOTH.y)] });
}
let queries: ReturnType<typeof openNapeCollisionQueries> | undefined;
export function blocking(): BlockingMotion {
  queries ??= openNapeCollisionQueries();
  const colliders = must(compileColliders({
    world: "az-hunt",
    version: 1,
    colliders: [
      { id: "drake", space: { kind: "node", node: "drake" }, center: { x: 0, y: 0 }, shape: { kind: "circle", radius: R }, participation: "block", category: 1, mask: 1 },
      ...rocks.map((r) => ({ id: r.id, space: { kind: "world" }, center: { x: r.x, y: r.y }, shape: { kind: "box", halfWidth: r.hw, halfHeight: r.hh }, participation: "block", category: 1, mask: 1 })),
    ],
  }), "colliders");
  return { queries, colliders };
}
/** Flick (finger travel) → the glide's displacement, capped. */
export function aim(flick: { x: number; y: number }) {
  const d = { x: flick.x * FLICK, y: flick.y * FLICK }, m = Math.hypot(d.x, d.y);
  return m > MAX ? { x: (d.x * MAX) / m, y: (d.y * MAX) / m } : d;
}
export type Glide = ReturnType<typeof glide>;
/** One glide: a motion session whose velocity carries the drake `d` in GLIDE_S seconds. */
export function glide(t: Table, b: BlockingMotion, d: { x: number; y: number }) {
  const compiled = must(compileMotionSimulation(
    { id: "glide", version: 1, fixedStepMs: STEP_MS, maxStepsPerAdvance: 6 },
    { id: "glide", version: 1, participants: [{ node: "drake", space: { kind: "world" }, velocity: { x: d.x / GLIDE_S, y: d.y / GLIDE_S }, acceleration: { x: 0, y: 0 } }] },
    t.read(),
    b,
  ), "motion");
  const scope = Effect.runSync(Scope.make());
  const session = Effect.runSync(Scope.provide(startSimulationSession(compiled, motionBinding(t.execution, t.world) as never), scope)) as {
    start: () => unknown; step: () => unknown; commit: () => unknown; snapshot: () => { tick: number; state: MotionState } | undefined;
  };
  session.start();
  let hit: string | undefined, acc = 0, tick = 0, at = t.at("drake")!;
  return {
    /** Step on the fixed clock one step at a time; the first rock contact ends the glide. */
    advance(ms: number) {
      acc += ms;
      while (acc >= STEP_MS && !hit && tick < STEPS) {
        acc -= STEP_MS;
        const r = session.step();
        if (r instanceof Error) throw new Error("motion " + JSON.stringify({ ...r, issue: (r as { issue?: { kind: string } }).issue?.kind }));
        const st = r as { state: MotionState; tick: number };
        tick = Number(st.state.tick);
        at = constructionPoint(st.state.construction, nodeId("drake"), { x: 0, y: 0 })!;
        const o = st.state.outcomes.find((x) => x.obstruction);
        if (o?.obstruction) hit = String(o.obstruction.a === "drake" ? o.obstruction.b : o.obstruction.a);
      }
      return { tick, at, hit, done: !!hit || tick >= STEPS };
    },
    commit() { return session.commit(); },
    close() { Effect.runSync(Scope.close(scope, Exit.void)); },
  };
}
/** Engine preview: where would this glide stop (clipped by the first rock), and which rock? */
export function preview(t: Table, b: BlockingMotion, d: { x: number; y: number }) {
  const base = stageConstruction(t.read().document, []);
  if (base instanceof WorldRejected) return undefined;
  const r = stageBlockingMove(b, base, { kind: "move", id: nodeId("drake"), edit: { translate: d } });
  if (r instanceof MotionCollisionRejected || r instanceof WorldRejected) return undefined;
  const at = constructionPoint(r.construction, nodeId("drake"), { x: 0, y: 0 })!;
  return { at, hit: r.obstruction ? String(r.obstruction.a === "drake" ? r.obstruction.b : r.obstruction.a) : undefined };
}
/** Advice: the furthest flight-plan point the engine says is a clean glide from here. */
export function nextHop(t: Table, b: BlockingMotion) {
  const p = t.at("drake")!;
  for (let k = route.length - 1; k >= 0; k--) {
    const d = { x: route[k]!.x - p.x, y: route[k]!.y - p.y };
    if (Math.hypot(d.x, d.y) > MAX || Math.hypot(d.x, d.y) < 8) continue;
    const v = preview(t, b, d);
    if (v && !v.hit) return route[k]!;
  }
  return route[0]!;
}
/** Engine fact: is the committed drake inside the moth's halo? (semantic within query) */
export const caught = (t: Table) => t.within("drake", { x: MOTH.x - CATCH, y: MOTH.y - CATCH, w: 2 * CATCH, h: 2 * CATCH }).length > 0;
export const facts = (t: Table, glides: number, blocked: number) => ({ at: t.at("drake")!, glides, blocked, caught: caught(t) });
