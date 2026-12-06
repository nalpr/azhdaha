import { emptyWorld, readWorld, writeWorld, WorldRejected } from "../engine";
import { Table, node, query } from "./base";

/**
 * Progress is itself a World document: one scale per level that rises into the crown row
 * (y < 50) when the level is won. Saved with writeWorld, restored with readWorld (schema
 * checked), and the won set is read back by a semantic query — never from a side flag.
 */
export const LEVELS = 7;
const KEY = "azhdaha.scales.v1";
export function freshScales() {
  return new Table({ ...emptyWorld("azhdaha-scales"), nodes: Array.from({ length: LEVELS }, (_, i) => node(`scale-${i}`, "scale", 30 + i * 56, 100)) });
}
export function loadScales(store: Pick<Storage, "getItem"> | undefined) {
  const text = store?.getItem(KEY);
  if (!text) return freshScales();
  const doc = readWorld(text);
  return doc instanceof WorldRejected ? freshScales() : new Table(doc);
}
export function saveScales(t: Table, store: Pick<Storage, "setItem"> | undefined) {
  store?.setItem(KEY, writeWorld(t.read().document));
}
export const KEY_NAME = KEY;
export function award(t: Table, level: number) {
  const p = t.at(`scale-${level}`)!;
  return p.y < 50 ? t.read() : t.moveTo(`scale-${level}`, p.x, 20);
}
/** Engine fact: the won levels (scales inside the crown row, left to right). */
export function wonLevels(t: Table) {
  return query(t, { kind: "intersection", terms: [{ kind: "type", name: "scale" }, { kind: "within", operand: { kind: "polygon", points: [{ x: 0, y: 0 }, { x: 420, y: 0 }, { x: 420, y: 50 }, { x: 0, y: 50 }] } }] }, { kind: "axis", coordinate: "x", space: { kind: "world", world: t.world } }).map((id) => Number(id.split("-")[1]));
}
