import { checkpoint, emptyWorld, readWorld, writeWorld, WorldRejected } from "../engine";
import { Table, node, query } from "./base";

/**
 * Progress is itself a World document: one scale per level that rises into the crown row
 * (y < 50) when the level is won. Saved with writeWorld, restored with readWorld (schema
 * checked), and the won set is read back by a semantic query — never from a side flag.
 */
export const LEVELS = 11;
const KEY = "azhdaha.scales.v1";
export function freshScales() {
  return new Table({ ...emptyWorld("azhdaha-scales"), nodes: Array.from({ length: LEVELS }, (_, i) => node(`scale-${i}`, "scale", 20 + i * 34, 100)) });
}
export function loadScales(store: Pick<Storage, "getItem"> | undefined) {
  const text = store?.getItem(KEY);
  if (!text) return freshScales();
  const doc = readWorld(text);
  if (doc instanceof WorldRejected) return freshScales();
  const old = new Table(doc);
  if (doc.nodes.filter((n) => n.kind === "scale").length === LEVELS) return old;
  // an older save (7 or 10 levels): keep its wins; its finale UNLEASH is now the last level
  const t = freshScales();
  const finale = doc.nodes.filter((n) => n.kind === "scale").length - 1;
  for (const i of wonLevels(old)) award(t, i === finale ? LEVELS - 1 : i);
  return t;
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

/**
 * Choices the player made along the way (crest colour, scale ore, chest runes, first relic)
 * live in the same World document, as `trait` nodes whose kind carries the value — the prize
 * dragon is built from them.
 */
export function setTrait(t: Table, key: string, value: string) {
  const id = `trait-${key}`;
  const kind = `trait:${key}:${value}`;
  const doc = t.read().document;
  if (doc.nodes.some((n) => n.id === id && n.kind === kind)) return;
  const rest = doc.nodes.filter((n) => n.id !== id);
  const port = checkpoint(t.execution, t.world);
  const prepared = port.replace({ ...doc, nodes: [...rest, node(id, kind, 0, 300)] });
  if (!(prepared instanceof WorldRejected)) port.commit(prepared);
}
export function traits(t: Table): Record<string, string> {
  return Object.fromEntries(t.read().document.nodes.filter((n) => n.kind.startsWith("trait:")).map((n) => { const [, k, ...v] = n.kind.split(":"); return [k!, v.join(":")]; }));
}
