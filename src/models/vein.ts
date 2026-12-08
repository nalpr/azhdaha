import { Authoring, WorldRejected, emptyWorld, grant, makePath, nodeId, type PathSpec } from "../engine";
import { compileColliders, compileSignals, openNapeCollisionQueries, openSignalNetwork, signalPoint, type SignalDelivery } from "../engine-runtime";
import { Table, must, node } from "./base";

/**
 * Level 5 · VEIN. A spark must run from the dragon's heart up a vein (a final-beast PATH) to the
 * shrine gate, through a gap between four firewalls. Drag the vein's two control points: each drop is a
 * REVIEWED `path` edit (preview → confirm; only the vein is in the grant). Before a spark
 * leaves, the engine's COLLISION QUERIES cast rays along the sampled vein against the firewall
 * colliders: the first hit is where the spark would burn. A clean vein carries a TYPED SIGNAL
 * (`pulse`, live geometry) that the signal network delivers to the gate's port.
 * Win (engine facts): zero ray hits and one signal delivery at the gate.
 */
export const HEART = { x: 200, y: 640 };
export const GATE = { x: 200, y: 64 };
export const walls = [
  { id: "fw-0", x: 200, y: 480, hw: 62, hh: 11 },
  { id: "fw-1", x: 80, y: 310, hw: 92, hh: 11 },
  { id: "fw-2", x: 320, y: 310, hw: 92, hh: 11 },
  { id: "fw-3", x: 200, y: 165, hw: 52, hh: 11 },
];
export const GAP = { x: 200, y: 310 };
const END = { x: GATE.x - HEART.x, y: GATE.y - HEART.y };
const MID = { x: GAP.x - HEART.x, y: GAP.y - HEART.y };
/** The vein in the heart's frame: two quadratic arcs, heart → gap → gate. Controls start straight. */
export const spec = (first: { x: number; y: number }, second: { x: number; y: number }): PathSpec => ({ start: { x: 0, y: 0 }, segments: [{ kind: "quadratic", control: first, to: MID }, { kind: "quadratic", control: second, to: END }] });
export const START = { first: { x: 0, y: -165 }, second: { x: 0, y: -453 } };
export function veinWorld() {
  return new Table({
    ...emptyWorld("az-vein"),
    nodes: [node("vein", "vein", HEART.x, HEART.y), node("gate", "gate", GATE.x, GATE.y), ...walls.map((w) => node(w.id, "firewall", w.x, w.y))],
    paths: [{ frame: nodeId("vein"), spec: spec(START.first, START.second), anchors: [{ id: nodeId("end"), at: { kind: "proportion", value: 1 }, policy: "clamp" }] }],
  });
}
/** The committed vein controls (world frame), read back from the World document. */
export function controls(t: Table) {
  const [a, b] = t.read().document.paths[0]!.spec.segments as unknown as { control: { x: number; y: number } }[];
  return { first: { x: HEART.x + a!.control.x, y: HEART.y + a!.control.y }, second: { x: HEART.x + b!.control.x, y: HEART.y + b!.control.y } };
}
export function sample(first: { x: number; y: number }, second: { x: number; y: number }, n = 40) {
  const m = must(must(makePath(spec({ x: first.x - HEART.x, y: first.y - HEART.y }, { x: second.x - HEART.x, y: second.y - HEART.y })), "path").in({ kind: "local" }), "metric");
  return Array.from({ length: n + 1 }, (_, i) => { const p = must(m.sample({ kind: "proportion", value: i / n }, "clamp"), "sample").position; return { x: p.x + HEART.x, y: p.y + HEART.y }; });
}
/** Reviewed edit of one control point. Only the vein is granted; firewalls are not yours. */
export function reshape(t: Table, which: "first" | "second", to: { x: number; y: number }) {
  const c = controls(t);
  const next = { ...c, [which]: { x: Math.max(10, Math.min(390, to.x)), y: Math.max(40, Math.min(660, to.y)) } };
  const path = t.read().document.paths[0]!;
  const { authoring, review } = new Authoring(t.execution).reviewed(grant("az-vein", ["vein", "end"]));
  const base = t.read();
  const r = review(base);
  const ticket = r.preview(() => authoring.stageEdits([{ kind: "path", path: { ...path, spec: spec({ x: next.first.x - HEART.x, y: next.first.y - HEART.y }, { x: next.second.x - HEART.x, y: next.second.y - HEART.y }) } }], base));
  if (!ticket || ticket instanceof WorldRejected) return ticket ?? new WorldRejected({ world: "az-vein", reason: "proposal" });
  return r.confirm(ticket);
}
const colliders = (t: Table) =>
  must(compileColliders({ world: "az-vein", version: 1, colliders: walls.map((w) => ({ id: w.id, space: { kind: "node", node: w.id }, center: { x: 0, y: 0 }, shape: { kind: "box", halfWidth: w.hw, halfHeight: w.hh }, participation: "block", category: 1, mask: 1 })) }), "colliders");
const queries = openNapeCollisionQueries();
/** Engine fact: ray casts along the committed vein; the first firewall hit (if any). */
export function burns(t: Table) {
  const c = controls(t);
  const pts = sample(c.first, c.second);
  const scene = must(queries.scene(colliders(t), t.read()), "scene");
  try {
    for (let i = 1; i < pts.length; i++) {
      const hits = must(scene.ray(pts[i - 1]!, pts[i]!, { category: 1, mask: 1 }), "ray");
      if (hits.length) return { wall: hits[0]!.collider, at: hits[0]!.point, segment: i };
    }
    return undefined;
  } finally {
    scene.dispose();
  }
}
export const signals = {
  id: "vein",
  version: 1 as const,
  world: "az-vein",
  ports: [
    { node: "vein", name: "beat", accepts: ["pulse" as const] },
    { node: "gate", name: "lock", accepts: ["pulse" as const] },
  ],
  routes: [{ id: "spark", from: { node: "vein", port: "beat" }, to: { node: "gate", port: "lock" }, path: "vein", arrival: "end", payload: "pulse" as const, policy: "live" as const, unitsPerSecond: 420 }],
  bindings: [],
};
/** Send the spark along the committed vein; the network delivers it on our clock. */
export function spark(t: Table) {
  const net = openSignalNetwork(must(compileSignals(signals, t.read()), "signals"), t.execution, t.world);
  const delivered: SignalDelivery[] = [];
  must(net.send("spark", { kind: "pulse", value: 1 }, 0), "send");
  return {
    advance(at: number) { delivered.push(...net.advance(at)); return delivered; },
    at(now: number) { const f = net.inFlight()[0]; return f ? signalPoint(f, now) : undefined; },
    delivered,
    close: () => net.close(),
  };
}
export const won = (burn: ReturnType<typeof burns>, delivered: number) => !burn && delivered === 1;
