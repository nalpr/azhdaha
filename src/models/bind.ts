import { Authoring, WorldRejected, emptyWorld, grant, nodeId, openCollectiveTool } from "../engine";
import { Table, must, node, nodeRef, query } from "./base";

/**
 * Level 2 · BIND. The dragon's seven stars are scattered — turned, shrunk, drifted. Bind them
 * into the sigil (seven slots) with the engine's COLLECTIVE tool: one drag moves all, ⟲ ⟳ turn
 * all around their centroid, − + scale all. Every gesture is discover → preflight → preview
 * (live ghost while the finger moves) → confirm. The sigil frame is not yours (outside the
 * grant): trying to drag it makes the tool report `unavailable`.
 * Win (engine fact): for every star a `near` query (identity ∩ near its slot, 16 units) holds.
 */
export const N = 7;
export const C = { x: 200, y: 300 };
/** The sigil: a coiled drake (head at slot 0). */
export const slots = [
  { x: 280, y: 200 }, { x: 225, y: 245 }, { x: 160, y: 235 }, { x: 125, y: 300 }, { x: 165, y: 365 }, { x: 235, y: 375 }, { x: 265, y: 430 },
];
export const TURN = Math.PI / 4, GROW = 1.25, NEAR = 16;
const start = { turn: -2 * TURN, scale: 1 / (GROW * GROW), at: { x: 160, y: 560 } };
const centroid = (pts: { x: number; y: number }[]) => ({ x: pts.reduce((s, p) => s + p.x, 0) / pts.length, y: pts.reduce((s, p) => s + p.y, 0) / pts.length });
export const sigilCentre = centroid(slots);
export const stars = Array.from({ length: N }, (_, i) => `s${i}`);
export function bindWorld() {
  const c = sigilCentre;
  const cos = Math.cos(start.turn), sin = Math.sin(start.turn);
  const placed = slots.map((p) => {
    const dx = (p.x - c.x) * start.scale, dy = (p.y - c.y) * start.scale;
    return { x: start.at.x + dx * cos - dy * sin, y: start.at.y + dx * sin + dy * cos };
  });
  return new Table({ ...emptyWorld("az-bind"), nodes: [node("sigil", "sigil", c.x, c.y), ...placed.map((p, i) => node(stars[i]!, "star", p.x, p.y))] });
}
export type Intent = { kind: "translate"; delta: { x: number; y: number } } | { kind: "rotate"; radians: number } | { kind: "scale"; factor: number };
/** Open the collective tool over a scope; a scope that includes the sigil is refused by the engine. */
export function tool(t: Table, scope: readonly string[] = stars) {
  const authoring = new Authoring(t.execution).reviewedWorlds([grant("az-bind", stars)]);
  const tl = openCollectiveTool({ authoring, bases: [t.read()], scopes: scope.map((id) => ({ world: t.world, id: nodeId(id) })) });
  if (tl instanceof WorldRejected) return { refused: tl.reason } as const;
  const unavailable = tl.discover().find((d) => d.availability === "unavailable");
  if (unavailable) return { refused: "unavailable" } as const;
  return {
    tool: tl,
    /** preflight + preview: the ticket's view holds the would-be star poses (a live ghost). */
    preview(intent: Intent) {
      const pf = tl.preflight(intent);
      if (pf.kind === "blocked") return { refused: "blocked" } as const;
      const ticket = tl.preview(intent);
      if (!ticket || ticket instanceof WorldRejected) return { refused: ticket?.reason ?? "proposal" } as const;
      const view = ticket.worlds[0]!.view;
      const poses = Object.fromEntries(stars.map((id) => { const m = view.poses.find((p) => String(p.id) === id)!.matrix; return [id, { x: m.tx, y: m.ty }]; }));
      return { ticket, poses, confirm: () => tl.confirm(ticket), cancel: () => tl.cancel() } as const;
    },
  };
}
export function apply(t: Table, intent: Intent) {
  const tl = tool(t);
  if ("refused" in tl) return tl.refused;
  const pv = tl.preview(intent);
  if ("refused" in pv) return pv.refused;
  return pv.confirm() ?? "ok";
}
/** Engine fact: the stars sitting on their slots (identity ∩ near slot, per star). */
export function bound(t: Table) {
  return stars.filter((id, i) => query(t, { kind: "intersection", terms: [{ kind: "identity", reference: nodeRef(t, id) }, { kind: "near", operand: { kind: "point", point: slots[i]! }, distance: NEAR }] }).length === 1);
}
/** How far from the sigil the committed constellation is: turn, scale and drift. */
export function misfit(t: Table) {
  const p = stars.map((id) => t.at(id)!);
  const a = Math.atan2(p[6]!.y - p[0]!.y, p[6]!.x - p[0]!.x), b = Math.atan2(slots[6]!.y - slots[0]!.y, slots[6]!.x - slots[0]!.x);
  let turn = b - a;
  turn = Math.atan2(Math.sin(turn), Math.cos(turn));
  const scale = Math.hypot(slots[6]!.x - slots[0]!.x, slots[6]!.y - slots[0]!.y) / Math.hypot(p[6]!.x - p[0]!.x, p[6]!.y - p[0]!.y);
  const c = centroid(p);
  return { turn, scale, drift: { x: sigilCentre.x - c.x, y: sigilCentre.y - c.y } };
}
export function facts(t: Table) {
  return { bound: bound(t).length, ...misfit(t) };
}
export const won = (f: ReturnType<typeof facts>) => f.bound === N;
/** Which control fixes the biggest misfit next. */
export function advice(f: ReturnType<typeof facts>) {
  if (Math.abs(f.turn) > 0.2) return f.turn > 0 ? "cw" : "ccw";
  if (Math.abs(Math.log(f.scale)) > 0.1) return f.scale > 1 ? "grow" : "shrink";
  return "drag";
}
