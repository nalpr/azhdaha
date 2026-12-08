import { Result } from "effect";
import { emptyWorld, gridOccupancy, nodeId, type Cell } from "../engine";
import { Table, node } from "./base";

/**
 * Level 8 · HOARD. Six relics must be packed into the dragon's 6×4 hoard. Every drop asks
 * final-beast's GRID OCCUPANCY to build the four-neighbour map of all placed footprints plus a
 * ring of wall cells around the hoard: an overlap — with another relic or with the wall — is
 * refused (`occupied`) and the relic flies back. Win (engine facts): 24 cells owned and the
 * relics form ONE connected component.
 */
export const COLS = 6, ROWS = 4, C = 44;
export const BOARD = { x: 68, y: 440 };
export const pieces = [
  { id: "a", hue: "blood" as const, cells: [[0, 0], [1, 0], [2, 0], [0, 1]], tray: { x: 20, y: 76 } },
  { id: "b", hue: "ember" as const, cells: [[0, 0], [1, 0], [2, 0], [2, 1]], tray: { x: 236, y: 76 } },
  { id: "c", hue: "cyan" as const, cells: [[0, 0], [1, 0], [2, 0], [3, 0]], tray: { x: 20, y: 200 } },
  { id: "d", hue: "venom" as const, cells: [[0, 0], [1, 0], [0, 1], [1, 1]], tray: { x: 236, y: 190 } },
  { id: "e", hue: "violet" as const, cells: [[0, 0], [1, 0], [0, 1], [1, 1]], tray: { x: 60, y: 300 } },
  { id: "f", hue: "magenta" as const, cells: [[0, 0], [1, 0], [0, 1], [1, 1]], tray: { x: 240, y: 300 } },
];
export const solution: Record<string, [number, number]> = { a: [0, 0], b: [3, 0], c: [1, 1], d: [0, 2], e: [2, 2], f: [4, 2] };
const walls: Cell[] = [
  ...Array.from({ length: COLS + 2 }, (_, i) => [{ column: i - 1, row: -1 }, { column: i - 1, row: ROWS }]).flat(),
  ...Array.from({ length: ROWS }, (_, r) => [{ column: -1, row: r }, { column: COLS, row: r }]).flat(),
];
export function hoardWorld() {
  return new Table({ ...emptyWorld("az-hoard"), nodes: pieces.map((p) => node(`relic-${p.id}`, "relic", p.tray.x, p.tray.y)) });
}
/** Board cell of a relic's committed origin, or undefined while it lies in the tray. */
export function cellOf(t: Table, id: string): [number, number] | undefined {
  const a = t.at(`relic-${id}`)!;
  const c = (a.x - BOARD.x) / C, r = (a.y - BOARD.y) / C;
  return Number.isInteger(Math.round(c * 1e6) / 1e6) && a.y >= BOARD.y - 1 ? [Math.round(c), Math.round(r)] : undefined;
}
const footprint = (id: string, at: [number, number]) => ({ owner: id, cells: pieces.find((p) => p.id === id)!.cells.map(([c, r]) => ({ column: at[0] + c!, row: at[1] + r! })) });
function map(t: Table, extra?: { id: string; at: [number, number] }, withWalls = true) {
  const placed = pieces.filter((p) => p.id !== extra?.id).flatMap((p) => { const at = cellOf(t, p.id); return at ? [footprint(p.id, at)] : []; });
  return gridOccupancy([...(withWalls ? [{ owner: "wall", cells: walls }] : []), ...placed, ...(extra ? [footprint(extra.id, extra.at)] : [])]);
}
/** Drop a relic with its origin near `p`. On the hoard: the engine's occupancy map decides. */
export type Drop = { refused: "occupied" | "coordinate"; cell: Cell } | { placed: boolean };
export function drop(t: Table, id: string, p: { x: number; y: number }): Drop {
  const at: [number, number] = [Math.round((p.x - BOARD.x) / C), Math.round((p.y - BOARD.y) / C)];
  const piece = pieces.find((x) => x.id === id)!;
  const onBoard = p.y > BOARD.y - C * 1.2 && p.x > BOARD.x - C * 1.5 && p.x < BOARD.x + COLS * C;
  const target = onBoard ? { x: BOARD.x + at[0] * C, y: BOARD.y + at[1] * C } : piece.tray;
  if (onBoard) {
    const m = map(t, { id, at });
    if (Result.isFailure(m)) {
      t.moveTo(`relic-${id}`, piece.tray.x, piece.tray.y);
      return { refused: m.failure.reason, cell: m.failure.cell };
    }
  }
  t.moveTo(`relic-${id}`, target.x, target.y);
  return { placed: onBoard };
}
export function facts(t: Table) {
  const m = map(t, undefined, false);
  if (Result.isFailure(m)) return { filled: 0, components: 0, placed: 0 };
  return { filled: m.success.cells.length, components: m.success.components.length, placed: pieces.filter((p) => cellOf(t, p.id)).length };
}
export const won = (f: ReturnType<typeof facts>) => f.filled === COLS * ROWS && f.components === 1;
void nodeId;
