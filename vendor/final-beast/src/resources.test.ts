import { expect, test } from "bun:test";
import {
  ResourceRejected,
  ResourceCatalogSchema,
  ResourceLedgerSchema,
  ResourceAccessSchema,
  availableQuanta,
  convertQuantity,
  expireReservations,
  stageResources,
} from "./resources";
import { Schema } from "effect";

const one = { numerator: "1", denominator: "1" };
const catalog = Schema.decodeSync(ResourceCatalogSchema)({
  units: [
    { id: "g", dimension: "mass", scale: one },
    { id: "kg", dimension: "mass", scale: { numerator: "1000", denominator: "1" } },
    { id: "L", dimension: "volume", scale: one },
  ],
  kinds: [
    { id: "stock", mode: "quantity", dimension: "mass", quantum: one, decimals: 0, properties: {} },
    {
      id: "die",
      mode: "individual",
      dimension: "count",
      quantum: one,
      decimals: 0,
      properties: { profile: "string" },
    },
  ],
});
const existing = (
  id: string,
  resource: string,
  quanta: string,
  properties: Record<string, string> = {},
) => ({
  id,
  resource,
  quanta,
  properties,
  owner: "owner",
  custodian: "handler",
  users: ["operator"],
  location: { kind: "store", store: "stockroom" },
});
const ledger = Schema.decodeUnknownSync(ResourceLedgerSchema)({
  stores: ["stockroom", "receiving"].map((id) => ({ id, scope: { kind: "shared" } })),
  holdings: [
    existing("z-lot", "stock", "9"),
    existing("a-lot", "stock", "4"),
    existing("die-round", "die", "1", { profile: "round" }),
    existing("die-square", "die", "1", { profile: "square" }),
  ],
  issued: ["z-lot", "a-lot", "die-round", "die-square"],
  reservations: [],
  shipments: [],
  events: [],
});
const access = (principal: string) =>
  Schema.decodeUnknownSync(ResourceAccessSchema)({
    principal,
    stores: ["stockroom", "receiving"].map((id) => ({
      id,
      actions: ["use", "read", "deposit", "allocate", "preempt", "transport", "manage"],
    })),
  });
const needs = (resource: string, quanta: string) => ({ resource, quanta, stores: ["stockroom"] });
const reserve = (id: string, requirements: object[], priority = 1) => ({
  kind: "reserve",
  request: {
    id,
    requirements,
    priority,
    preemptible: true,
    expires: 8,
    recovery: "explicit",
    ordering: [],
  },
});
const ok = <T>(value: T | ResourceRejected) => {
  if (value instanceof ResourceRejected) throw value;
  return value;
};

test("unit conversions preserve dimensional agreement and exact residuals", () => {
  expect(
    convertQuantity(catalog, "stock", {
      quantity: { amount: "1.25", unit: "kg" },
      rounding: "exact",
    }),
  ).toMatchObject({ quanta: "1250", residual: { numerator: "0" } });
  expect(
    convertQuantity(catalog, "stock", { quantity: { amount: "1", unit: "L" }, rounding: "exact" }),
  ).toMatchObject({ reason: "dimension" });
  expect(
    convertQuantity(catalog, "stock", {
      quantity: { amount: "1.5", unit: "g" },
      rounding: "exact",
    }),
  ).toMatchObject({ reason: "quantity" });
  const result = ok(
    stageResources(
      catalog,
      ledger,
      access("operator"),
      [
        {
          kind: "convert",
          id: "measurement",
          resource: "stock",
          input: { quantity: { amount: "1.5", unit: "g" }, rounding: "nearest-even" },
        },
      ],
      0,
    ),
  );
  expect(result.events).toEqual([
    {
      kind: "rounding",
      reference: "measurement",
      resource: "stock",
      amount: "2",
      detail: "nearest-even/-5/10",
    },
  ]);
});

test("requests are atomic, repeatable and revalidated against each assigned requirement", () => {
  const request = reserve("first", [needs("stock", "5")]);
  const first = ok(stageResources(catalog, ledger, access("operator"), [request], 0));
  expect(first.reservations[0]?.allocations.map(({ item }) => item)).toEqual(["a-lot", "z-lot"]);
  for (let attempt = 0; attempt < 10; attempt++)
    expect(stageResources(catalog, ledger, access("operator"), [request], 0)).toEqual(first);
  expect(
    stageResources(
      catalog,
      first,
      access("operator"),
      [{ ...reserve("impossible", [needs("stock", "99")], 2), preempt: ["first"] }],
      0,
    ),
  ).toMatchObject({ reason: "unavailable" });
  expect(first.reservations[0]?.phase).toBe("allocated");
  expect(expireReservations(first, 8).reservations[0]?.phase).toBe("expired");
  const dies = ok(
    stageResources(
      catalog,
      first,
      access("operator"),
      [
        reserve("dies", [
          { ...needs("die", "1"), properties: [{ property: "profile", equals: "round" }] },
          { ...needs("die", "1"), properties: [{ property: "profile", equals: "square" }] },
        ]),
      ],
      1,
    ),
  );
  const changed = ok(
    stageResources(
      catalog,
      dies,
      access("operator"),
      [{ kind: "properties", id: "die-round", properties: { profile: "square" } }],
      2,
    ),
  );
  expect(changed.reservations[1]).toMatchObject({ phase: "invalidated", cause: "die-round" });
  expect(changed.holdings.find(({ id }) => id === "die-round")?.properties).toEqual({
    profile: "square",
  });
  expect(availableQuanta(changed, "die-round")).toBe(1n);
});

test("custody, permission to consume, and transfer progress are independent", () => {
  const command = {
    kind: "transform",
    id: "burn",
    conserve: ["mass"],
    consume: [{ store: "stockroom", item: "z-lot", quanta: "9" }],
    produce: [],
    losses: [{ resource: "stock", quanta: "9", reason: "spent material" }],
  };
  expect(stageResources(catalog, ledger, access("handler"), [command], 0)).toMatchObject({
    reason: "access",
  });
  expect(
    stageResources(catalog, ledger, access("operator"), [{ ...command, losses: [] }], 0),
  ).toMatchObject({ reason: "conservation" });
  const trip = {
    destination: "receiving",
    receivedBy: "receiver",
    distance: "10",
    rate: "2",
    capacity: "9",
  };
  const away = ok(
    stageResources(
      catalog,
      ledger,
      access("handler"),
      [{ kind: "depart", id: "move", item: "z-lot", carrier: "carrier", trip }],
      0,
    ),
  );
  expect(away.holdings[0]).toMatchObject({
    owner: "owner",
    custodian: "carrier",
    users: ["operator"],
  });
  expect(availableQuanta(away, "z-lot")).toBe(0n);
  expect(
    stageResources(catalog, away, access("carrier"), [{ kind: "arrive", id: "move" }], 0),
  ).toMatchObject({ reason: "transit" });
  const held = ok(
    stageResources(catalog, away, access("carrier"), [{ kind: "hold", id: "move" }], 1),
  );
  expect(
    stageResources(catalog, held, access("carrier"), [{ kind: "travel", id: "move", steps: 1 }], 2),
  ).toMatchObject({ reason: "transit" });
  const returned = ok(
    stageResources(
      catalog,
      held,
      access("carrier"),
      [
        { kind: "return", id: "move", trip: { ...trip, destination: "stockroom" } },
        { kind: "travel", id: "move", steps: 5 },
        { kind: "arrive", id: "move" },
      ],
      3,
    ),
  );
  expect(returned.holdings[0]).toMatchObject({ owner: "owner", custodian: "receiver" });
  expect(availableQuanta(returned, "z-lot")).toBe(9n);
});
