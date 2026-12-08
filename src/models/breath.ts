import { emptyWorld } from "../engine";
import { type PhysicalCommand, type PhysicalDefinition } from "../engine-runtime";
import { Table, node } from "./base";
import { openTrial, type Trial } from "./trial";

/**
 * Level 4 · BREATH. Three crystal seals guard the shrine roof. The dragon's head turns on a
 * MOTOR joint (each ⟲ / ⟳ moves an aim target; the motor's rate servos the head there and the
 * engine's head rotation IS the aim). Fire launches the next ember with a velocity command along that rotation.
 * A violet MIST pool is a FLUID shape: embers that cross it drown. The side walls are an
 * elastic MATERIAL, so a bank shot reaches the seal hidden above the mist. Each seal wears a
 * SENSOR halo: an ember entering it FRACTURES that seal at runtime.
 * Win (engine fact): the trial's `fractured` list holds all three seals before embers run out.
 */
export const EMBERS = 6;
export const MOUTH = { x: 200, y: 600 };
export const HUB = { x: 200, y: 640 };
export const SPEED = 640;
/** One tap moves the aim target by STEP; the motor servos the head there (rate ∝ error). */
export const STEP = 0.05;
export const MAX_AIM = 1.2;
export const seals = [
  { id: "seal-l", x: 70, y: 150 },
  { id: "seal-c", x: 200, y: 120 },
  { id: "seal-r", x: 330, y: 150 },
] as const;
export const MIST = { x: 200, y: 330, hw: 48, hh: 70 };
export const embers = Array.from({ length: EMBERS }, (_, i) => `ember-${i}`);
export function breathWorld() {
  return new Table({
    ...emptyWorld("az-breath"),
    nodes: [
      node("hub", "hub", HUB.x, HUB.y),
      node("head", "head", HUB.x, HUB.y),
      node("wall-l", "wall", -10, 350),
      node("wall-r", "wall", 410, 350),
      node("roof", "wall", 200, -10),
      node("mist", "mist", MIST.x, MIST.y),
      ...seals.flatMap((s) => [node(s.id, "seal", s.x, s.y), node(`${s.id}-shelf`, "shelf", s.x, s.y + 26)]),
      ...embers.map((id) => node(id, "ember", MOUTH.x, MOUTH.y)),
    ],
  });
}
const EMBER = 2, SOLID = 1, HEAD = 4;
/** Upward velocity that cancels one step of gravity (g = 140, step 1/60 s) for parked embers. */
const HOLD = -140 / 60;
/** Downward speed for fracture shards, so they leave the shrine within a few steps. */
const SHARD_FALL = 3000;
export const definition: PhysicalDefinition = {
  id: "breath",
  version: 1,
  world: "az-breath",
  gravity: { x: 0, y: 140 },
  bodies: [
    { id: "hub", node: "hub", type: "static", shapes: [{ shape: { kind: "circle", radius: 6 }, filter: { category: HEAD, mask: 0 } }] },
    // the head: a heavy dynamic jaw pinned to the hub; only its motor turns it
    { id: "head", node: "head", type: "dynamic", shapes: [{ shape: { kind: "box", halfWidth: 14, halfHeight: 40 }, center: { x: 0, y: -20 }, material: { density: 4 }, filter: { category: HEAD, mask: 0 } }] },
    ...(["wall-l", "wall-r"] as const).map((id) => ({ id, node: id, type: "static" as const, shapes: [{ shape: { kind: "box" as const, halfWidth: 10, halfHeight: 400 }, material: { elasticity: 1, dynamicFriction: 0, staticFriction: 0 }, filter: { category: SOLID, mask: EMBER } }] })),
    { id: "roof", node: "roof", type: "static", shapes: [{ shape: { kind: "box", halfWidth: 220, halfHeight: 10 }, material: { elasticity: 0.6 }, filter: { category: SOLID, mask: EMBER | SOLID } }] },
    { id: "mist", node: "mist", type: "static", shapes: [{ shape: { kind: "box", halfWidth: MIST.hw, halfHeight: MIST.hh }, fluid: { density: 6, viscosity: 1 }, filter: { category: SOLID, mask: EMBER } }] },
    ...seals.flatMap((s) => [
      { id: s.id, node: s.id, type: "dynamic" as const, shapes: [
        { shape: { kind: "box" as const, halfWidth: 26, halfHeight: 16 }, material: { density: 2 }, filter: { category: SOLID, mask: SOLID | EMBER } },
        { shape: { kind: "circle" as const, radius: 34 }, sensor: true, filter: { category: SOLID, mask: EMBER } },
      ] },
      { id: `${s.id}-shelf`, node: `${s.id}-shelf`, type: "static" as const, shapes: [{ shape: { kind: "box" as const, halfWidth: 34, halfHeight: 6 }, filter: { category: SOLID, mask: SOLID } }] },
    ]),
    ...embers.map((id) => ({ id, node: id, type: "dynamic" as const, allowRotation: false, shapes: [{ shape: { kind: "circle" as const, radius: 7 }, material: { elasticity: 0.95, density: 1, dynamicFriction: 0 }, filter: { category: EMBER, mask: SOLID } }] })),
  ],
  joints: [
    { id: "neck", kind: "pivot", body1: "hub", body2: "head", anchor1: { x: 0, y: 0 }, anchor2: { x: 0, y: 0 } },
    { id: "turn", kind: "motor", body1: "hub", body2: "head", rate: 0 },
  ],
};

/** One long-lived trial: aim, fire, fracture. Fracture is runtime-only, so it all lives here. */
export function breath(t: Table) {
  const trial: Trial = openTrial(t, definition, 11);
  let target = 0, rate = 0, next = 0, tick = 0;
  const parked = new Set(embers);
  const flying = new Map<string, number>();
  const spent = new Set<string>();
  const drowned = new Set<string>();
  const queued: PhysicalCommand[] = [];
  const burn = (id: string) => { if (flying.delete(id)) spent.add(id); };
  return {
    trial,
    get shots() { return next; },
    get left() { return EMBERS - next; },
    get busy() { return flying.size > 0; },
    aim() { return trial.trial.snapshot().bodies.find((b) => b.id === "head")!.rotation; },
    get target() { return target; },
    nudge(dir: -1 | 1) { target = Math.max(-MAX_AIM, Math.min(MAX_AIM, Math.round((target + dir * STEP) / STEP) * STEP)); },
    get settled() { return Math.abs(this.aim() - target) < 0.004; },
    fire() {
      if (next >= EMBERS || !this.settled) return false;
      const a = this.aim();
      const id = embers[next++]!;
      parked.delete(id);
      flying.set(id, tick);
      queued.push({ kind: "velocity", body: id, velocity: { x: Math.sin(a) * SPEED, y: -Math.cos(a) * SPEED } });
      return id;
    },
    /** One fixed step. Parked embers wait at the mouth; spent embers fall out of the shrine. */
    step() {
      tick++;
      const cmds: PhysicalCommand[] = [...queued.splice(0)];
      // Hold parked embers in the mouth against gravity. Zeroing their velocity each step still let
      // gravity sink them ~0.04 units a step, so the launch height — and the shot — depended on
      // how long the player waited. (A static cradle under the mouth held them, but it deflected
      // the bank shot to the centre seal; an upward counter-velocity works without a new collider.)
      for (const id of parked) cmds.push({ kind: "velocity", body: id, velocity: { x: 0, y: HOLD } });
      for (const id of spent) cmds.push({ kind: "velocity", body: id, velocity: { x: 0, y: 700 } });
      // Runtime fracture leaves the seal's fragments as live bodies in the trial; they drift across
      // the flight corridor and deflect later embers (timing-dependent misses). Sweep them straight
      // down out of the shrine so a broken seal can never block the next shot.
      for (const q of trial.sample.bodies) if (q.id.startsWith("@fracture/")) cmds.push({ kind: "velocity", body: q.id, velocity: { x: 0, y: SHARD_FALL } });
      const want = Math.max(-3, Math.min(3, (target - this.aim()) * 12));
      if (Math.abs(want - rate) > 1e-4) { rate = Math.abs(target - this.aim()) < 0.002 ? 0 : want; cmds.push({ kind: "motor", joint: "turn", rate }); }
      const s = trial.step(cmds);
      const broke: string[] = [];
      for (const e of s.events) {
        if (!("phase" in e) || e.phase !== "begin") continue;
        const em = [e.a, e.b].find((x) => flying.has(x));
        if (!em) continue;
        const other = em === e.a ? e.b : e.a;
        if (e.kind === "sensor") {
          const seal = seals.find((x) => x.id === other);
          if (seal && !trial.trial.snapshot().fractured.includes(seal.id)) {
            const r = trial.trial.fracture(seal.id, { fragments: 7, impulse: 30 });
            if (!(r instanceof Error)) broke.push(seal.id);
            burn(em);
          }
        }
        if (e.kind === "fluid" && other === "mist") { drowned.add(em); burn(em); }
        if (e.kind === "contact" && other === "roof") burn(em);
      }
      for (const [id, at] of flying) {
        const b = trial.trial.snapshot().bodies.find((x) => x.id === id)!;
        if (tick - at > 150 || b.y > 700 || b.y < -30) burn(id);
      }
      return { sample: trial.trial.snapshot(), broke };
    },
    /** Engine facts. */
    fractured: () => trial.trial.snapshot().fractured.filter((id) => id.startsWith("seal")),
    drowned: () => [...drowned],
    isSpent: (id: string) => spent.has(id),
    isFlying: (id: string) => flying.has(id),
    stop() { trial.stop(); },
  };
}
export type Breath = ReturnType<typeof breath>;
export const won = (fractured: readonly string[]) => seals.every((s) => fractured.includes(s.id));
export const remaining = (fractured: readonly string[]) => seals.filter((s) => !fractured.includes(s.id)).map((s) => s.id);
