import { Authoring, WorldRejected, definitionId, definitionVersion, emptyWorld, grant, instanceId, nodeId, transformAt, type ReusableDefinition } from "../engine";
import { type PhysicalCommand, type PhysicalDefinition } from "../engine-runtime";
import { Table, must, node } from "./base";
import { openTrial, type Trial } from "./trial";

/**
 * Level 7 · UNLEASH. The dragon is a REUSABLE CONSTRUCTION (definition `drake` v1) chained to
 * the shrine floor. Its public parameter `wings` repeats one wing member per step (1…6): set it
 * to the three eggs you hatched (a reviewed `parameters` edit). While the drake is still an
 * instance of the definition the engine refuses to let you move its body (managed member);
 * DETACH it (detach keeps every pose and identity) and it is yours. Then ROAR: the heart's call
 * plays as a behavior timeline and each fired cue is an upward impulse in a physical trial
 * whose strength is the engine-counted wings. Chains are distance joints that break under force.
 * Win (engine facts): three `break` events, then the body enters the sky SENSOR.
 */
export const WINGS = 3;
export const BODY = { x: 200, y: 430 };
export const anchors = [{ x: 90, y: 640 }, { x: 200, y: 660 }, { x: 310, y: 640 }];
export const SKY_Y = 40;
export const TUNE = { impulse: 5.5e4, maxForce: 7e6 };
export const drakeDef: ReusableDefinition = {
  id: definitionId("drake"),
  version: definitionVersion(1),
  parameters: { inputs: [{ id: "wings", visibility: "public", type: { kind: "integer", min: 1, max: 6 }, default: 1 }], rules: [] },
  construction: {
    nodes: [
      { id: nodeId("body"), kind: "drake-body", parent: null, pose: transformAt(0, 0) },
      { id: nodeId("wingrow"), kind: "frame", parent: null, pose: transformAt(-75, -70) },
    ],
    paths: [],
    edges: [],
  },
  children: [],
  pathExtents: [],
  repeat: { frame: nodeId("wingrow"), kind: "wing", step: { x: 30, y: 0 }, count: { kind: "ref", id: "wings" }, max: 6, anchor: "wing" },
  anchors: [],
} as ReusableDefinition;
export function unleashWorld() {
  const t = new Table({ ...emptyWorld("az-unleash"), nodes: [...anchors.map((a, i) => node(`anchor-${i}`, "anchor", a.x, a.y)), node("sky", "sky", 200, SKY_Y)] });
  must(t.apply([{ kind: "reusable", command: { kind: "instantiate", id: instanceId("drake"), definition: { id: drakeDef.id, version: drakeDef.version }, definitions: [drakeDef], parent: null, pose: transformAt(BODY.x, BODY.y), overrides: {} }, grant: ["drake"] }]), "instantiate");
  return t;
}
const ids = (t: Table) => t.read().document.nodes.map((n) => String(n.id));
export const bodyId = (t: Table) => ids(t).find((id) => id.includes('"body"'))!;
/** Engine fact: the wing members the engine materialized. */
export const wings = (t: Table) => t.read().document.nodes.filter((n) => n.kind === "wing").map((n) => String(n.id));
/** Engine fact: is the drake still an instance of its definition? */
export const linked = (t: Table) => (t.read().document.reusables?.instances ?? []).some((i) => String(i.id) === "drake");
function reviewed(t: Table, edits: Parameters<ReturnType<Authoring["reviewed"]>["authoring"]["stageEdits"]>[0]) {
  const { authoring, review } = new Authoring(t.execution).reviewed(grant("az-unleash", ids(t).filter((id) => id === "drake" || id.startsWith("@reusable")), undefined, [instanceId("drake")]));
  const base = t.read();
  const r = review(base);
  const ticket = r.preview(() => authoring.stageEdits(edits, base));
  if (!ticket || ticket instanceof WorldRejected) return ticket ?? new WorldRejected({ world: "az-unleash", reason: "proposal" });
  return r.confirm(ticket);
}
export const setWings = (t: Table, n: number) =>
  reviewed(t, [{ kind: "reusable", command: { kind: "parameters", id: instanceId("drake"), changes: [{ kind: "set", id: "wings", value: Math.max(1, Math.min(6, Math.round(n))) }] } } as never]);
export const detach = (t: Table) => reviewed(t, [{ kind: "reusable", command: { kind: "detach", id: instanceId("drake") } } as never]);
/** Try to lift the body by hand: refused while linked (`reusable`), allowed once detached. */
export const lift = (t: Table, dy: number) => reviewed(t, [{ kind: "move", id: nodeId(bodyId(t)), edit: { translate: { x: 0, y: dy } } }]);

export function physics(t: Table): PhysicalDefinition {
  const body = bodyId(t);
  const w = wings(t);
  return {
    id: "unleash",
    version: 1,
    world: "az-unleash",
    gravity: { x: 0, y: 300 },
    bodies: [
      { id: "body", node: body, type: "dynamic", allowRotation: false, shapes: [{ shape: { kind: "circle", radius: 26 }, material: { density: 1 }, filter: { category: 2, mask: 1 } }] },
      ...anchors.map((_, i) => ({ id: `anchor-${i}`, node: `anchor-${i}`, type: "static" as const, shapes: [{ shape: { kind: "circle" as const, radius: 8 }, filter: { category: 4, mask: 0 } }] })),
      { id: "sky", node: "sky", type: "static", shapes: [{ shape: { kind: "box", halfWidth: 220, halfHeight: 30 }, sensor: true, filter: { category: 1, mask: 2 } }] },
      ...w.map((id, i) => ({ id: `wing-${i}`, node: id, type: "dynamic" as const, allowRotation: false, shapes: [{ shape: { kind: "circle" as const, radius: 10 }, material: { density: 0.2 }, filter: { category: 8, mask: 0 } }] })),
    ],
    joints: [
      ...anchors.map((a, i) => ({ id: `chain-${i}`, kind: "distance" as const, body1: `anchor-${i}`, body2: "body", anchor1: { x: 0, y: 0 }, anchor2: { x: 0, y: 0 }, jointMin: 0, jointMax: Math.hypot(a.x - BODY.x, a.y - BODY.y), maxForce: TUNE.maxForce, breakUnderForce: true, removeOnBreak: true })),
      ...w.map((_, i) => ({ id: `fold-${i}`, kind: "weld" as const, body1: "body", body2: `wing-${i}`, anchor1: { x: -75 + i * 30, y: -70 }, anchor2: { x: 0, y: 0 } })),
    ],
  };
}
/** The roar: a physical trial; each heart cue is an upward impulse scaled by the wing count. */
export function roar(t: Table) {
  const trial: Trial = openTrial(t, physics(t), 5);
  const n = wings(t).length;
  const queued: PhysicalCommand[] = [];
  let broke = 0, flew = false;
  return {
    trial,
    beat() { queued.push({ kind: "impulse", body: "body", impulse: { x: 0, y: -TUNE.impulse * n } }); },
    step() {
      const s = trial.step(queued.splice(0));
      for (const e of s.events) {
        if (e.kind === "break") broke++;
        if (e.kind === "sensor" && e.phase === "begin" && (e.a === "sky" || e.b === "sky") && s.bodies.find((b) => b.id === "body")!.y < SKY_Y + 80) flew = true;
      }
      return s;
    },
    facts: () => ({ wings: n, breaks: broke, flew }),
    stop: () => trial.stop(),
  };
}
export const won = (f: { breaks: number; flew: boolean }) => f.breaks === anchors.length && f.flew;
