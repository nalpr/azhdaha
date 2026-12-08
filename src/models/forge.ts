import { Schema } from "effect";
import { ResourceAccessSchema, ResourceCatalogSchema, ResourceLedgerSchema, ResourceRejected, availableQuanta, stageResources, type ResourceLedger } from "../engine";

/**
 * Level 9 · FORGE. The dragon's scales are forged from essence. Four veins hold ore — ember,
 * venom, cyan, and a fat glowing BONE vein. Tap veins to drop chunks into the crucible, then
 * strike. Each strike is one final-beast RESOURCE `transform`: consume the chunks, produce one
 * scale of 3 essence into the hoard, with `conserve: ["essence"]`. The ledger decides:
 * the wrong amount is refused (`conservation`), the bone vein belongs to the shrine and the
 * drake may only look at it (`access`), an emptied vein can't give more (`quantity`).
 * Win (engine facts): the hoard store holds 3 scales (9 essence).
 */
const one = { numerator: "1", denominator: "1" };
export const veins = [
  { id: "ember", hue: "ember" as const, stock: 3, x: 70 },
  { id: "venom", hue: "venom" as const, stock: 3, x: 160 },
  { id: "cyan", hue: "cyan" as const, stock: 3, x: 250 },
  { id: "bone", hue: "bone" as const, stock: 9, x: 340 },
];
export const SCALE = 3, GOAL = 3;
const kind = (id: string) => ({ id, mode: "quantity", dimension: "essence", quantum: one, decimals: 0, properties: {} });
export const catalog = Schema.decodeUnknownSync(ResourceCatalogSchema)({
  units: [{ id: "e", dimension: "essence", scale: one }],
  kinds: [...veins.map((v) => kind(v.id)), kind("scale")],
});
const access = Schema.decodeUnknownSync(ResourceAccessSchema)({
  principal: "drake",
  stores: [
    ...veins.filter((v) => v.id !== "bone").map((v) => ({ id: v.id, actions: ["read", "use"] })),
    { id: "bone", actions: ["read"] }, // the shrine's vein: look, don't take
    { id: "hoard", actions: ["read", "deposit"] },
  ],
});
export function freshLedger(): ResourceLedger {
  return Schema.decodeUnknownSync(ResourceLedgerSchema)({
    stores: [...veins.map((v) => ({ id: v.id, scope: { kind: "shared" } })), { id: "hoard", scope: { kind: "shared" } }],
    holdings: veins.map((v) => ({ id: `lot-${v.id}`, resource: v.id, quanta: String(v.stock), properties: {}, owner: v.id === "bone" ? "shrine" : "drake", custodian: v.id === "bone" ? "shrine" : "drake", users: v.id === "bone" ? [] : ["drake"], location: { kind: "store", store: v.id } })),
    issued: veins.map((v) => `lot-${v.id}`),
    reservations: [],
    shipments: [],
    events: [],
  });
}
export type Forge = { ledger: ResourceLedger; strikes: number };
export const forge = (): Forge => ({ ledger: freshLedger(), strikes: 0 });
/** Strike: one conserving transform. `chunks` = how many essence from each vein. */
export function strike(f: Forge, chunks: Record<string, number>) {
  const consume = Object.entries(chunks).filter(([, n]) => n > 0).map(([v, n]) => ({ store: v, item: `lot-${v}`, quanta: String(n) }));
  if (!consume.length) return new ResourceRejected({ reason: "conservation", subject: "essence" });
  const id = `scale-${f.strikes + 1}`;
  const next = stageResources(catalog, f.ledger, access, [{ kind: "transform", id: `strike-${f.strikes + 1}`, consume, produce: [{ store: "hoard", holding: { id, resource: "scale", quanta: String(SCALE), owner: "drake", custodian: "drake", users: ["drake"], properties: {} } }], losses: [], conserve: ["essence"] }], f.strikes);
  if (next instanceof ResourceRejected) return next;
  f.ledger = next as ResourceLedger;
  f.strikes++;
  return undefined;
}
/** Engine facts read from the ledger. */
export function facts(f: Forge) {
  const left = Object.fromEntries(veins.map((v) => [v.id, Number(availableQuanta(f.ledger, `lot-${v.id}`) ?? 0)]));
  const scales = f.ledger.holdings.filter((h) => h.resource === "scale" && h.location.kind === "store" && h.location.store === "hoard").length;
  return { left, scales };
}
export const won = (x: ReturnType<typeof facts>) => x.scales >= GOAL;
