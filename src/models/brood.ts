import { Effect, Exit, Scope } from "effect";
import { checkpoint, compileSimulation, emptyWorld, startSimulationSession, SimulationRejected } from "../engine";
import { Table, must, node, query } from "./base";

/**
 * Level 10 · BROOD. Five cold eggs lie in a 5×5 nest. Set two heat runes, then breathe: a
 * final-beast fixed-step SIMULATION session spreads the heat (each step derives the next state
 * from the last, deterministic, never mutating). When it ends, the session COMMITS through a
 * World checkpoint: every egg warm enough becomes a `warm-egg` node in the nest World.
 * Win (engine facts): a semantic query counts 5 warm eggs in the committed World.
 */
export const N = 5, CELL = 64, ORIGIN = { x: 40, y: 150 }, RUNES = 2, STEPS = 48, WARM = 0.25, STEP_MS = 50;
export const eggs: [number, number][] = [[0, 0], [4, 0], [2, 2], [0, 4], [4, 3]];
export type Nest = { heat: number[]; runes: number[] };
const idx = (c: number, r: number) => r * N + c;
export const centre = (c: number, r: number) => ({ x: ORIGIN.x + c * CELL + CELL / 2, y: ORIGIN.y + r * CELL + CELL / 2 });
export function broodWorld() {
  return new Table({ ...emptyWorld("az-brood"), nodes: eggs.map(([c, r], i) => node(`egg-${i}`, "cold-egg", centre(c, r).x, centre(c, r).y)) });
}
/** One heat step: diffuse to 4-neighbours, runes glow, the stone floor cools a little. */
export function step(s: Nest): Nest {
  const heat = s.heat.map((h, i) => {
    const c = i % N, r = (i / N) | 0;
    const nb = [[c + 1, r], [c - 1, r], [c, r + 1], [c, r - 1]].filter(([x, y]) => x! >= 0 && y! >= 0 && x! < N && y! < N).map(([x, y]) => s.heat[idx(x!, y!)]!);
    const avg = nb.reduce((a, b) => a + b, 0) / nb.length;
    return Math.min(1, (h + 0.45 * (avg - h)) * 0.95 + (s.runes.includes(i) ? 0.35 : 0));
  });
  return { heat, runes: s.runes };
}
const program = (runes: number[]) => ({
  initial: () => ({ heat: Array(N * N).fill(0), runes }),
  step: (s: Nest) => (s.heat.some((h) => !Number.isFinite(h)) ? new SimulationRejected({ reason: "number" }) : step(s)),
});
/** Open a simulation session for these runes; `advance(ms)` steps it on the fixed clock. */
export function breathe(t: Table, runes: number[]) {
  const compiled = must(compileSimulation({ id: "brood", version: 1, fixedStepMs: STEP_MS, maxStepsPerAdvance: 8 }, program(runes)), "simulation");
  const port = checkpoint(t.execution, t.world);
  const binding = {
    port,
    // commit = the warm eggs change kind in the nest World (one replace through the checkpoint)
    prepare: (s: Nest) => {
      const doc = t.read().document;
      return port.replace({ ...doc, nodes: doc.nodes.map((n, i) => { const [c, r] = eggs[i]!; return { ...n, kind: s.heat[idx(c, r)]! >= WARM ? "warm-egg" : "cold-egg" }; }) });
    },
  };
  const scope = Effect.runSync(Scope.make());
  const session = Effect.runSync(Scope.provide(startSimulationSession(compiled, binding as never), scope)) as {
    start: () => unknown; advance: (ms: number) => unknown; commit: () => unknown; snapshot: () => { tick: number; state: Nest };
  };
  session.start();
  return {
    session,
    advance(ms: number) { session.advance(ms); return session.snapshot(); },
    commit() { return session.commit(); },
    close() { Effect.runSync(Scope.close(scope, Exit.void)); },
  };
}
/** Engine fact: warm eggs in the committed nest World. */
export const warm = (t: Table) => query(t, { kind: "type", name: "warm-egg" });
/** Offline helper for advice: the best second rune given the first (pure, same step function). */
export function bestRunes(): number[][] {
  const good: number[][] = [];
  for (let a = 0; a < N * N; a++) for (let b = a + 1; b < N * N; b++) {
    let s: Nest = { heat: Array(N * N).fill(0), runes: [a, b] };
    for (let k = 0; k < STEPS; k++) s = step(s);
    if (eggs.every(([c, r]) => s.heat[idx(c, r)]! >= WARM)) good.push([a, b]);
  }
  return good;
}
