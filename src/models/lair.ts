import { emptyWorld, nodeId } from "../engine";
import { Table, node, query } from "./base";

/**
 * Level 6 · LAIR. The shrine holds three egg chambers. Each chamber is a World ENTRANCE: you
 * enter only by approaching it — pinch / spread open (or wheel) until the chamber fills half the
 * screen; a tap never navigates (it just focuses and shows the gesture). Inside, tap the egg to
 * hatch it: its sigil is committed into the lair World (moved into the crown row). Pinch closed
 * to RETURN: World navigation restores the exact Lens you entered from.
 * Win (engine facts): a `within` query counts 3 sigils in the crown row, and the navigation
 * snapshot is back home with no visits.
 */
export const EGGS = 3;
export const chambers = [
  { id: "ember", x: 100, y: 470, hue: "ember" as const },
  { id: "venom", x: 300, y: 470, hue: "venom" as const },
  { id: "cyan", x: 200, y: 250, hue: "cyan" as const },
];
export const CROWN = { x: 0, y: 0, w: 400, h: 70 };
export function lairWorld() {
  return new Table({ ...emptyWorld("az-lair"), nodes: chambers.map((c) => node(`sigil-${c.id}`, "sigil", c.x, c.y)) });
}
/** Hatch: the sigil rises into the crown row (a committed move). */
export function hatch(t: Table, chamber: string) {
  const i = chambers.findIndex((c) => c.id === chamber);
  const id = `sigil-${chamber}`;
  const at = t.at(id)!;
  if (at.y < CROWN.h) return t.read();
  return t.apply([{ kind: "move", id: nodeId(id), edit: { translate: { x: 140 + i * 60 - at.x, y: 34 - at.y } } }]);
}
/** Engine fact: hatched sigils (inside the crown row), left to right. */
export const hatched = (t: Table) =>
  query(t, { kind: "intersection", terms: [{ kind: "type", name: "sigil" }, { kind: "within", operand: { kind: "polygon", points: [{ x: 0, y: 0 }, { x: CROWN.w, y: 0 }, { x: CROWN.w, y: CROWN.h }, { x: 0, y: CROWN.h }] } }] }, { kind: "axis", coordinate: "x", space: { kind: "world", world: t.world } });
