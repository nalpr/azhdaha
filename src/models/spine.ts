import { areaId, constructionPoint, emptyWorld, nodeId } from "../engine";
import { Table, must, node, nodeRef, query } from "./base";

/**
 * Level 1 · SPINE. A dragon skull and five loose vertebrae on the shrine floor. Drop a vertebra
 * on the glowing socket at the end of the spine and the engine ATTACHES it (an `attach`
 * relationship: socket meets socket). Attached bones are one family: drag any of them and the
 * engine moves the whole spine. Carry the whole dragon into the ALTAR (an authored Area).
 * Win (engine facts): `connected` query from the skull returns all 5 vertebrae, and a `within`
 * query against the altar Area returns all 6 bones.
 */
export const BONES = 5;
export const HEAD = { x: 18, y: 0 }, TAIL = { x: -18, y: 0 }, SKULL_TAIL = { x: -40, y: 6 };
export const ALTAR = { x: 200, y: 190, rx: 170, ry: 78 };
export const SNAP = 34;
const loose = [
  { x: 70, y: 470 }, { x: 330, y: 430 }, { x: 120, y: 610 }, { x: 290, y: 560 }, { x: 210, y: 470 },
];
export const ids = Array.from({ length: BONES }, (_, i) => `v${i}`);
export function spineWorld() {
  return new Table({
    ...emptyWorld("az-spine"),
    nodes: [node("skull", "skull", 290, 640), ...ids.map((id, i) => node(id, "bone", loose[i]!.x, loose[i]!.y))],
    areas: [{ id: areaId("altar"), label: "altar", shape: { kind: "ellipse", ...ALTAR }, intensity: 1, edge: "inclusive" }],
  });
}
/** Engine fact: the bones attached to the skull (connected through attachment relationships). */
export const attached = (t: Table) => query(t, { kind: "connected", reference: nodeRef(t, "skull"), relationship: "attachment" });
/** Engine fact: the bones inside the altar Area. */
export const inAltar = (t: Table) =>
  query(t, { kind: "intersection", terms: [{ kind: "target-kind", target: "node" }, { kind: "within", operand: { kind: "target", reference: { target: { kind: "area", world: t.world, id: areaId("altar") } } } }] });
/** The open socket: the tail of the spine's last piece (read from the World's attachment edges). */
export function tailPiece(t: Table) {
  const edges = t.read().document.edges.filter((e) => e.kind === "attachment") as { a: { node: string }; b: { node: string } }[];
  let end = "skull";
  for (;;) {
    const next = edges.find((e) => String(e.b.node) === end);
    if (!next) return end;
    end = String(next.a.node);
  }
}
export function socket(t: Table) {
  const end = tailPiece(t);
  return must(constructionPoint(t.read(), nodeId(end), end === "skull" ? SKULL_TAIL : TAIL), "socket");
}
/** Drop a bone: on the socket it is attached (engine snaps it), anywhere else it just lies there. */
export function drop(t: Table, id: string, p: { x: number; y: number }) {
  const s = socket(t);
  const isLoose = id !== "skull" && !attached(t).includes(id);
  if (isLoose && Math.hypot(p.x - s.x, p.y - s.y) <= SNAP) {
    const end = tailPiece(t);
    return { attached: true, result: t.apply([{ kind: "attach", a: { node: nodeId(id), scope: nodeId(id), point: HEAD }, b: { node: nodeId(end), scope: nodeId(end), point: end === "skull" ? SKULL_TAIL : TAIL } }]) };
  }
  const at = t.at(id)!;
  // dragging an attached bone drags the family: the engine moves every attached bone with it
  return { attached: false, result: t.apply([{ kind: "move", id: nodeId(id), edit: { translate: { x: p.x - at.x, y: p.y - at.y } } }]) };
}
export function facts(t: Table) {
  return { attached: attached(t).length, inAltar: inAltar(t).length, tail: tailPiece(t) };
}
export const won = (f: ReturnType<typeof facts>) => f.attached === BONES && f.inAltar === BONES + 1;
export const advice = (f: ReturnType<typeof facts>) => (f.attached < BONES ? "bones" : f.inAltar < BONES + 1 ? "altar" : undefined);
