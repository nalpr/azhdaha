import { Schema } from "effect";
import { NodeId, WorldId } from "./contracts";

const Id = Schema.NonEmptyString;
const Positive = Schema.String.check(Schema.isPattern(/^[1-9][0-9]*$/));
const Decimal = Schema.String.check(Schema.isPattern(/^(0|[1-9][0-9]*)(\.[0-9]+)?$/));
const Natural = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0));
const Ratio = Schema.Struct({ numerator: Positive, denominator: Positive });
const Quantity = Schema.Struct({ amount: Decimal, unit: Id });
const Property = Schema.Union([Schema.String, Schema.Boolean, Schema.Finite]);
const Properties = Schema.Record(Id, Property);
const Compatibility = Schema.Struct({ property: Id, equals: Property });

export const ResourceCatalogSchema = Schema.Struct({
  units: Schema.Array(Schema.Struct({ id: Id, dimension: Id, scale: Ratio })),
  kinds: Schema.Array(
    Schema.Struct({
      id: Id,
      mode: Schema.Literals(["quantity", "individual"]),
      dimension: Id,
      quantum: Ratio,
      decimals: Natural.check(Schema.isLessThanOrEqualTo(18)),
      properties: Schema.Record(Id, Schema.Literals(["string", "boolean", "number"])),
    }),
  ),
});
export type ResourceCatalog = typeof ResourceCatalogSchema.Type;
export const StoreBindingSchema = Schema.Struct({ world: WorldId, node: NodeId });
export const StoreSchema = Schema.Struct({
  id: Id,
  scope: Schema.Union([
    Schema.Struct({ kind: Schema.Literal("shared") }),
    Schema.Struct({ kind: Schema.Literal("local"), world: WorldId }),
  ]),
  binding: Schema.optionalKey(StoreBindingSchema),
  capacity: Schema.optionalKey(Schema.Record(Id, Positive)),
  closed: Schema.optionalKey(Schema.Literal(true)),
});
const Location = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("store"), store: Id }),
  Schema.Struct({ kind: Schema.Literal("transit"), shipment: Id }),
]);
const Holding = Schema.Struct({
  id: Id,
  resource: Id,
  quanta: Positive,
  owner: Id,
  custodian: Id,
  users: Schema.Array(Id),
  properties: Properties,
  location: Location,
});
const Stock = Holding.mapFields(({ location: _location, ...fields }) => fields);
const Conversion = Schema.Struct({
  quantity: Quantity,
  rounding: Schema.Literals(["exact", "down", "up", "nearest-even"]),
});
const Requirement = Schema.Struct({
  resource: Id,
  quanta: Positive,
  stores: Schema.NonEmptyArray(Id),
  item: Schema.optionalKey(Id),
  properties: Schema.optionalKey(Schema.Array(Compatibility)),
  // A partial request must give a minimum in the same quanta.
  minimum: Schema.optionalKey(Positive),
});
const Source = Schema.Struct({ store: Id, item: Id, quanta: Positive });
const Allocation = Source.mapFields((fields) => ({ ...fields, requirement: Natural }));
const FutureSupply = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("arrival"), id: Id }),
  Schema.Struct({ kind: Schema.Literal("output"), id: Id }),
]);
const Request = Schema.Struct({
  id: Id,
  requirements: Schema.NonEmptyArray(Requirement),
  priority: Schema.Int,
  preemptible: Schema.Boolean,
  expires: Schema.optionalKey(Natural),
  future: Schema.optionalKey(FutureSupply),
  recovery: Schema.Literals(["explicit", "on-supply"]),
  ordering: Schema.Array(Schema.Literals(["preferred-store", "largest-lot"])),
});
const Reservation = Schema.Struct({
  request: Request,
  holder: Id,
  sequence: Natural,
  phase: Schema.Literals([
    "conditional",
    "allocated",
    "consumed",
    "released",
    "expired",
    "preempted",
    "invalidated",
  ]),
  allocations: Schema.Array(Allocation),
  cause: Schema.optionalKey(Id),
  recovers: Schema.optionalKey(Id),
});
const Shipment = Schema.Struct({
  id: Id,
  item: Id,
  origin: Id,
  destination: Id,
  carrier: Id,
  receivedBy: Id,
  distance: Positive,
  rate: Positive,
  progress: Schema.String.check(Schema.isPattern(/^(0|[1-9][0-9]*)$/)),
  phase: Schema.Literals(["moving", "held", "arrived", "lost"]),
  path: Schema.optionalKey(Schema.Struct({ world: WorldId, frame: NodeId })),
});
const Event = Schema.Struct({
  kind: Schema.Literals(["rounding", "loss", "consumption", "production"]),
  reference: Id,
  resource: Id,
  amount: Schema.String,
  detail: Schema.optionalKey(Id),
});
export const ResourceLedgerSchema = Schema.Struct({
  stores: Schema.Array(StoreSchema),
  holdings: Schema.Array(Holding),
  reservations: Schema.Array(Reservation),
  shipments: Schema.Array(Shipment),
  issued: Schema.Array(Id),
  events: Schema.Array(Event),
});
const Debit = Source.mapFields((fields) => ({ ...fields, reservation: Schema.optionalKey(Id) }));
const Credit = Schema.Struct({ store: Id, holding: Stock });
const Loss = Schema.Struct({ resource: Id, quanta: Positive, reason: Id });
const Trip = Schema.Struct({
  destination: Id,
  receivedBy: Id,
  distance: Positive,
  rate: Positive,
  capacity: Positive,
  path: Schema.optionalKey(Schema.Struct({ world: WorldId, frame: NodeId })),
});
export const ResourceCommandSchema = Schema.Union([
  Schema.Struct({
    kind: Schema.Literal("reserve"),
    request: Request,
    preempt: Schema.optionalKey(Schema.Array(Id)),
  }),
  Schema.Struct({ kind: Schema.Literals(["release", "interrupt"]), id: Id, reason: Id }),
  Schema.Struct({ kind: Schema.Literal("recover"), prior: Id, request: Request }),
  Schema.Struct({
    kind: Schema.Literal("transform"),
    id: Id,
    consume: Schema.Array(Debit),
    produce: Schema.Array(Credit),
    losses: Schema.Array(Loss),
    conserve: Schema.Array(Id),
  }),
  Schema.Struct({ kind: Schema.Literal("convert"), id: Id, resource: Id, input: Conversion }),
  Schema.Struct({ kind: Schema.Literal("properties"), id: Id, properties: Properties }),
  Schema.Struct({
    kind: Schema.Literal("rights"),
    id: Id,
    owner: Id,
    custodian: Id,
    users: Schema.Array(Id),
  }),
  Schema.Struct({ kind: Schema.Literal("depart"), id: Id, item: Id, carrier: Id, trip: Trip }),
  Schema.Struct({ kind: Schema.Literal("travel"), id: Id, steps: Natural }),
  Schema.Struct({ kind: Schema.Literal("hold"), id: Id }),
  Schema.Struct({ kind: Schema.Literals(["reroute", "return"]), id: Id, trip: Trip }),
  Schema.Struct({ kind: Schema.Literal("arrive"), id: Id }),
  Schema.Struct({ kind: Schema.Literal("lose"), id: Id, reason: Id }),
]);
const Action = Schema.Literals([
  "read",
  "use",
  "deposit",
  "allocate",
  "preempt",
  "transport",
  "manage",
]);
export const ResourceAccessSchema = Schema.Struct({
  principal: Id,
  stores: Schema.Array(Schema.Struct({ id: Id, actions: Schema.Array(Action) })),
});
export type ResourceAccess = typeof ResourceAccessSchema.Type;
export type ResourceLedger = typeof ResourceLedgerSchema.Type;
export type ResourceCommand = typeof ResourceCommandSchema.Type;
export type Store = typeof StoreSchema.Type;
export type Holding = typeof Holding.Type;
export type Reservation = typeof Reservation.Type;
export type Shipment = typeof Shipment.Type;
export type Requirement = typeof Requirement.Type;
type Allocation = typeof Allocation.Type;
type Request = typeof Request.Type;
type Action = typeof Action.Type;

export class ResourceRejected extends Schema.TaggedError<
  ResourceRejected,
  { readonly brand: unique symbol }
>()("ResourceRejected", {
  reason: Schema.Literals([
    "schema",
    "access",
    "identity",
    "quantity",
    "dimension",
    "compatibility",
    "unavailable",
    "reservation",
    "capacity",
    "transit",
    "conservation",
  ]),
  subject: Id,
}) {}
const reject = (reason: ResourceRejected["reason"], subject: string) =>
  new ResourceRejected({ reason, subject });

export function allows(access: ResourceAccess, store: string, action: Action) {
  return access.stores.some(({ id, actions }) => id === store && actions.includes(action));
}

type Fraction = readonly [bigint, bigint];
const fraction = ({ numerator, denominator }: typeof Ratio.Type): Fraction => [
  BigInt(numerator),
  BigInt(denominator),
];
const multiply = ([a, b]: Fraction, [c, d]: Fraction): Fraction => [a * c, b * d];
const add = ([a, b]: Fraction, [c, d]: Fraction): Fraction => [a * d + c * b, b * d];
const findKind = (catalog: ResourceCatalog, id: string) =>
  catalog.kinds.find((kind) => kind.id === id);
const byId = (a: string, b: string) => {
  if (a < b) return -1;
  return Number(a > b);
};

const decodeConversion = Schema.decodeUnknownResult(Conversion);

/** The residual is in exact resource quanta, signed as requested minus posted. */
export function convertQuantity(catalog: ResourceCatalog, resource: string, input: unknown) {
  const decoded = decodeConversion(input, { onExcessProperty: "error" });
  if (decoded._tag === "Failure") return reject("schema", resource);
  const { quantity, rounding } = decoded.success;
  const kind = findKind(catalog, resource);
  const unit = catalog.units.find(({ id }) => id === quantity.unit);
  if (!kind || unit?.dimension !== kind.dimension) return reject("dimension", resource);
  const [whole, part = ""] = quantity.amount.split(".");
  const [quantumNumerator, quantumDenominator] = fraction(kind.quantum);
  const [numerator, denominator] = multiply(
    multiply([BigInt(whole + part), 10n ** BigInt(part.length)], fraction(unit.scale)),
    [quantumDenominator, quantumNumerator],
  );
  let quanta = numerator / denominator;
  const rest = numerator % denominator;
  if (rest) {
    if (rounding === "exact" || kind.mode === "individual") return reject("quantity", resource);
    if (
      rounding === "up" ||
      (rounding === "nearest-even" &&
        (rest * 2n > denominator || (rest * 2n === denominator && quanta % 2n !== 0n)))
    )
      quanta++;
  }
  return {
    quanta: String(quanta),
    residual: {
      numerator: String(numerator - quanta * denominator),
      denominator: String(denominator),
    },
  };
}

function validProperties(
  catalog: ResourceCatalog,
  item: Pick<Holding, "resource" | "properties" | "quanta">,
) {
  const kind = findKind(catalog, item.resource);
  return (
    !!kind &&
    (kind.mode === "quantity" || item.quanta === "1") &&
    Object.entries(item.properties).every(([key, value]) => kind.properties[key] === typeof value)
  );
}

function compatible(item: Holding, requirement: Requirement) {
  return (
    item.resource === requirement.resource &&
    (!requirement.item || requirement.item === item.id) &&
    (requirement.properties ?? []).every(
      ({ property, equals }) => item.properties[property] === equals,
    )
  );
}

export const emptyResourceLedger: ResourceLedger = Object.freeze({
  stores: [],
  holdings: [],
  reservations: [],
  shipments: [],
  issued: [],
  events: [],
});

export function validateResourceLedger(catalog: ResourceCatalog, ledger: ResourceLedger) {
  const groups = [
    catalog.units,
    catalog.kinds,
    ledger.stores,
    ledger.holdings,
    ledger.shipments,
    ledger.reservations.map(({ request }) => request),
  ];
  if (
    groups.some((group) => new Set(group.map(({ id }) => id)).size !== group.length) ||
    new Set(ledger.issued).size !== ledger.issued.length
  )
    return reject("identity", "ledger");
  const stores = new Set(ledger.stores.filter(({ closed }) => !closed).map(({ id }) => id));
  const issued = new Set(ledger.issued);
  for (const item of ledger.holdings) {
    if (!issued.has(item.id) || !validProperties(catalog, item)) return reject("identity", item.id);
    if (item.location.kind === "store") {
      if (!stores.has(item.location.store)) return reject("identity", item.id);
    } else {
      const shipment = item.location.shipment;
      if (
        !ledger.shipments.some(
          (trip) =>
            trip.id === shipment &&
            trip.item === item.id &&
            trip.carrier === item.custodian &&
            (trip.phase === "moving" || trip.phase === "held"),
        )
      )
        return reject("transit", item.id);
    }
  }
  for (const trip of ledger.shipments) {
    if (
      BigInt(trip.progress) > BigInt(trip.distance) ||
      ((trip.phase === "moving" || trip.phase === "held") &&
        (!stores.has(trip.origin) || !stores.has(trip.destination)))
    )
      return reject("transit", trip.id);
    if (
      (trip.phase === "moving" || trip.phase === "held") &&
      !ledger.holdings.some(
        (item) =>
          item.id === trip.item &&
          item.location.kind === "transit" &&
          item.location.shipment === trip.id,
      )
    )
      return reject("transit", trip.id);
  }
  for (const reservation of ledger.reservations) {
    if (reservation.phase !== "allocated") continue;
    for (const allocation of reservation.allocations) {
      const item = ledger.holdings.find(({ id }) => id === allocation.item);
      const requirement = reservation.request.requirements[allocation.requirement];
      if (
        !item ||
        !requirement ||
        item.location.kind !== "store" ||
        item.location.store !== allocation.store ||
        !item.users.includes(reservation.holder) ||
        !compatible(item, requirement) ||
        !requirement.stores.includes(allocation.store) ||
        availableQuanta(ledger, item.id) < 0n
      )
        return reject("reservation", reservation.request.id);
    }
  }
  return checkCapacity(ledger);
}

function checkCapacity(ledger: ResourceLedger) {
  for (const store of ledger.stores) {
    for (const [resource, capacity] of Object.entries(store.capacity ?? {})) {
      let total = 0n;
      for (const item of ledger.holdings) {
        if (
          item.resource === resource &&
          item.location.kind === "store" &&
          item.location.store === store.id
        )
          total += BigInt(item.quanta);
      }
      if (total > BigInt(capacity)) return reject("capacity", store.id);
    }
  }
}

export function availableQuanta(ledger: ResourceLedger, id: string) {
  const item = ledger.holdings.find((record) => record.id === id);
  if (item?.location.kind !== "store") return 0n;
  let amount = BigInt(item.quanta);
  for (const record of ledger.reservations) {
    if (record.phase !== "allocated") continue;
    for (const allocation of record.allocations)
      if (allocation.item === id) amount -= BigInt(allocation.quanta);
  }
  return amount;
}

/** Include transit and claims so a declared store read invalidates when either changes. */
export function changedStores(before: ResourceLedger, after: ResourceLedger) {
  const contents = (ledger: ResourceLedger, store: string) => {
    const shipments = ledger.shipments.filter(
      ({ origin, destination }) => origin === store || destination === store,
    );
    const transit = new Set(shipments.map(({ id }) => id));
    return [
      ledger.stores.find(({ id }) => id === store),
      ...ledger.holdings.filter(({ location }) => {
        if (location.kind === "transit") return transit.has(location.shipment);
        return location.store === store;
      }),
      ...ledger.reservations.filter(({ request }) =>
        request.requirements.some(({ stores }) => stores.includes(store)),
      ),
      ...shipments,
    ];
  };
  return after.stores.flatMap(({ id }) => {
    const previous = contents(before, id);
    const next = contents(after, id);
    if (previous.length !== next.length || next.some((record, index) => record !== previous[index]))
      return [id];
    return [];
  });
}
type Draft = { -readonly [K in keyof ResourceLedger]: ResourceLedger[K][number][] };
const draftOf = (ledger: ResourceLedger): Draft => ({
  stores: [...ledger.stores],
  holdings: [...ledger.holdings],
  reservations: [...ledger.reservations],
  shipments: [...ledger.shipments],
  issued: [...ledger.issued],
  events: [...ledger.events],
});
const put = <T>(records: T[], index: number, entry: T) => {
  records[index] = entry;
};

function allocate(
  catalog: ResourceCatalog,
  draft: Draft,
  access: ResourceAccess,
  request: Request,
) {
  const allocations: Allocation[] = [];
  for (const [requirementIndex, requirement] of request.requirements.entries()) {
    const { stores, resource, quanta, minimum } = requirement;
    const kind = findKind(catalog, resource);
    if (
      !kind ||
      (kind.mode === "individual" && requirement.item && quanta !== "1") ||
      (minimum && BigInt(minimum) > BigInt(quanta))
    )
      return reject("quantity", resource);
    if (
      (requirement.properties ?? []).some(
        ({ property, equals }) => kind.properties[property] !== typeof equals,
      )
    )
      return reject("compatibility", resource);
    for (const store of stores)
      if (
        !allows(access, store, "allocate") ||
        !allows(access, store, "use") ||
        !draft.stores.some(({ id }) => id === store)
      )
        return reject("access", store);
    const candidates = draft.holdings.flatMap((item) => {
      if (
        item.location.kind !== "store" ||
        !stores.includes(item.location.store) ||
        !item.users.includes(access.principal) ||
        !compatible(item, requirement)
      )
        return [];
      let capacity = availableQuanta(draft, item.id);
      for (const allocation of allocations)
        if (allocation.item === item.id) capacity -= BigInt(allocation.quanta);
      if (capacity <= 0n) return [];
      return [{ id: item.id, store: item.location.store, capacity }];
    });
    candidates.sort((a, b) => {
      for (const policy of request.ordering) {
        if (policy === "preferred-store" && a.store !== b.store)
          return stores.indexOf(a.store) - stores.indexOf(b.store);
        if (policy === "largest-lot" && a.capacity !== b.capacity) {
          if (a.capacity > b.capacity) return -1;
          return 1;
        }
      }
      return byId(a.id, b.id);
    });
    let missing = BigInt(quanta);
    for (const { id, store, capacity } of candidates) {
      if (!missing) break;
      let amount = missing;
      if (capacity < amount) amount = capacity;
      allocations.push({ store, item: id, quanta: String(amount), requirement: requirementIndex });
      missing -= amount;
    }
    if (missing && (!minimum || BigInt(quanta) - missing < BigInt(minimum)))
      return reject("unavailable", resource);
  }
  return allocations;
}

function sourceArrived(draft: Draft, source: NonNullable<Request["future"]>) {
  if (source.kind === "arrival")
    return draft.shipments.some(({ id, phase }) => id === source.id && phase === "arrived");
  return draft.events.some(
    ({ kind, reference }) => kind === "production" && reference === source.id,
  );
}

function reserve(
  catalog: ResourceCatalog,
  draft: Draft,
  access: ResourceAccess,
  request: Request,
  tick: number,
  preempt: readonly string[],
  recovers?: string,
) {
  if (draft.reservations.some((record) => record.request.id === request.id))
    return reject("identity", request.id);
  if (request.expires !== undefined && request.expires <= tick)
    return reject("reservation", request.id);
  for (const requirement of request.requirements) {
    for (const store of requirement.stores) {
      if (
        !allows(access, store, "allocate") ||
        !allows(access, store, "use") ||
        !draft.stores.some(({ id }) => id === store)
      )
        return reject("access", store);
    }
  }
  const base = {
    request,
    holder: access.principal,
    sequence: draft.reservations.length,
    ...(recovers && { recovers }),
  };
  if (request.future && !sourceArrived(draft, request.future)) {
    if (preempt.length) return reject("reservation", request.id);
    draft.reservations.push({ ...base, phase: "conditional", allocations: [] });
    return;
  }
  for (const id of preempt) {
    const index = draft.reservations.findIndex((record) => record.request.id === id);
    const victim = draft.reservations[index];
    if (
      !victim ||
      victim.phase !== "allocated" ||
      !victim.request.preemptible ||
      victim.request.priority >= request.priority
    )
      return reject("reservation", id);
    if (!victim.allocations.every(({ store }) => allows(access, store, "preempt")))
      return reject("access", id);
    put(draft.reservations, index, { ...victim, phase: "preempted", cause: request.id });
  }
  const allocations = allocate(catalog, draft, access, request);
  if (allocations instanceof ResourceRejected) return allocations;
  draft.reservations.push({ ...base, phase: "allocated", allocations });
}

function revalidate(draft: Draft, item: Holding) {
  for (const [index, record] of draft.reservations.entries()) {
    if (record.phase !== "allocated" || !record.allocations.some(({ item: id }) => id === item.id))
      continue;
    const eligible =
      item.users.includes(record.holder) &&
      record.allocations.every((allocation) => {
        if (allocation.item !== item.id) return true;
        const requirement = record.request.requirements[allocation.requirement];
        return !!requirement && compatible(item, requirement);
      });
    if (!eligible)
      put(draft.reservations, index, { ...record, phase: "invalidated", cause: item.id });
  }
}

type Transform = Extract<ResourceCommand, { kind: "transform" }>;
function transform(
  catalog: ResourceCatalog,
  draft: Draft,
  access: ResourceAccess,
  command: Transform,
) {
  if (draft.events.some(({ reference }) => reference === command.id))
    return reject("identity", command.id);
  const balance = new Map<string, Fraction>();
  const post = (resource: string, amount: bigint) => {
    const kind = findKind(catalog, resource);
    if (!kind) return reject("identity", resource);
    if (command.conserve.includes(kind.dimension))
      balance.set(
        kind.dimension,
        add(
          balance.get(kind.dimension) ?? [0n, 1n],
          multiply([amount, 1n], fraction(kind.quantum)),
        ),
      );
  };
  if (!command.consume.length && !command.produce.length) return reject("quantity", command.id);
  for (const source of command.consume) {
    const index = draft.holdings.findIndex(({ id }) => id === source.item);
    const item = draft.holdings[index];
    if (!item || item.location.kind !== "store" || item.location.store !== source.store)
      return reject("unavailable", source.item);
    if (!allows(access, source.store, "use") || !item.users.includes(access.principal))
      return reject("access", source.item);
    const consumed = BigInt(source.quanta);
    if (source.reservation) {
      const position = draft.reservations.findIndex(
        ({ request }) => request.id === source.reservation,
      );
      const record = draft.reservations[position];
      if (!record || record.holder !== access.principal || record.phase !== "allocated")
        return reject("reservation", source.reservation);
      let required = consumed;
      const allocations = record.allocations.flatMap((entry) => {
        if (entry.item !== item.id || entry.store !== source.store || !required) return [entry];
        const quantity = BigInt(entry.quanta);
        if (quantity > required) {
          const left = quantity - required;
          required = 0n;
          return [{ ...entry, quanta: String(left) }];
        }
        required -= quantity;
        return [];
      });
      if (required) return reject("reservation", source.reservation);
      if (allocations.length) put(draft.reservations, position, { ...record, allocations });
      else put(draft.reservations, position, { ...record, phase: "consumed" });
    } else if (availableQuanta(draft, item.id) < consumed) return reject("unavailable", item.id);
    const left = BigInt(item.quanta) - consumed;
    if (left < 0n) return reject("quantity", item.id);
    if (left) put(draft.holdings, index, { ...item, quanta: String(left) });
    else draft.holdings.splice(index, 1);
    const error = post(item.resource, consumed);
    if (error) return error;
    draft.events.push({
      kind: "consumption",
      reference: command.id,
      resource: item.resource,
      amount: source.quanta,
      detail: item.id,
    });
  }
  for (const { store, holding } of command.produce) {
    if (!allows(access, store, "deposit") || !draft.stores.some(({ id }) => id === store))
      return reject("access", store);
    if (draft.issued.includes(holding.id) || !validProperties(catalog, holding))
      return reject("identity", holding.id);
    if (
      !allows(access, store, "manage") &&
      (holding.owner !== access.principal || holding.custodian !== access.principal)
    )
      return reject("access", holding.id);
    draft.holdings.push({ ...holding, location: { kind: "store", store } });
    draft.issued.push(holding.id);
    const error = post(holding.resource, -BigInt(holding.quanta));
    if (error) return error;
    draft.events.push({
      kind: "production",
      reference: command.id,
      resource: holding.resource,
      amount: holding.quanta,
      detail: holding.id,
    });
  }
  for (const { resource, quanta, reason } of command.losses) {
    const error = post(resource, -BigInt(quanta));
    if (error) return error;
    draft.events.push({
      kind: "loss",
      reference: command.id,
      resource,
      amount: quanta,
      detail: reason,
    });
  }
  for (const [dimension, [remaining]] of balance)
    if (remaining !== 0n) return reject("conservation", dimension);
  return checkCapacity(draft);
}

function destinationAllowed(
  draft: Draft,
  access: ResourceAccess,
  trip: typeof Trip.Type,
  item: Holding,
) {
  return (
    allows(access, trip.destination, "transport") &&
    draft.stores.some(({ id }) => id === trip.destination) &&
    BigInt(item.quanta) <= BigInt(trip.capacity)
  );
}

function transport(
  draft: Draft,
  access: ResourceAccess,
  command: Extract<ResourceCommand, { id: string }> & {
    kind: "depart" | "travel" | "hold" | "reroute" | "return" | "arrive" | "lose";
  },
) {
  const index = draft.shipments.findIndex(({ id }) => id === command.id);
  if (command.kind === "depart") {
    const itemIndex = draft.holdings.findIndex(({ id }) => id === command.item);
    const item = draft.holdings[itemIndex];
    if (index >= 0 || !item || item.location.kind !== "store") return reject("transit", command.id);
    const origin = item.location.store;
    if (
      !allows(access, origin, "transport") ||
      item.custodian !== access.principal ||
      !destinationAllowed(draft, access, command.trip, item)
    )
      return reject("access", command.id);
    if (availableQuanta(draft, item.id) !== BigInt(item.quanta))
      return reject("reservation", item.id);
    const { destination, receivedBy, distance, rate, path } = command.trip;
    draft.shipments.push({
      id: command.id,
      item: item.id,
      origin,
      destination,
      carrier: command.carrier,
      receivedBy,
      distance,
      rate,
      ...(path && { path }),
      progress: "0",
      phase: "moving",
    });
    put(draft.holdings, itemIndex, {
      ...item,
      custodian: command.carrier,
      location: { kind: "transit", shipment: command.id },
    });
    return;
  }
  const record = draft.shipments[index];
  if (!record || record.phase === "arrived" || record.phase === "lost")
    return reject("transit", command.id);
  if (record.carrier !== access.principal || !allows(access, record.destination, "transport"))
    return reject("access", command.id);
  const itemIndex = draft.holdings.findIndex(({ id }) => id === record.item);
  const item = draft.holdings[itemIndex];
  if (!item) return reject("transit", record.item);
  switch (command.kind) {
    case "travel": {
      if (record.phase !== "moving") return reject("transit", record.id);
      let progress = BigInt(record.progress) + BigInt(record.rate) * BigInt(command.steps);
      if (progress > BigInt(record.distance)) progress = BigInt(record.distance);
      put(draft.shipments, index, { ...record, progress: String(progress) });
      return;
    }
    case "hold":
      put(draft.shipments, index, { ...record, phase: "held" });
      return;
    case "reroute":
    case "return": {
      const { destination, receivedBy, distance, rate, path } = command.trip;
      if (
        (command.kind === "return" && destination !== record.origin) ||
        !destinationAllowed(draft, access, command.trip, item)
      )
        return reject("access", record.id);
      const { path: _oldPath, ...remaining } = record;
      put(draft.shipments, index, {
        ...remaining,
        destination,
        receivedBy,
        distance,
        rate,
        ...(path && { path }),
        progress: "0",
        phase: "moving",
      });
      return;
    }
    case "arrive":
      if (record.phase !== "moving" || record.distance !== record.progress)
        return reject("transit", record.id);
      put(draft.holdings, itemIndex, {
        ...item,
        custodian: record.receivedBy,
        location: { kind: "store", store: record.destination },
      });
      put(draft.shipments, index, { ...record, phase: "arrived" });
      return checkCapacity(draft);
    case "lose":
      draft.holdings.splice(itemIndex, 1);
      put(draft.shipments, index, { ...record, phase: "lost" });
      draft.events.push({
        kind: "loss",
        reference: record.id,
        resource: item.resource,
        amount: item.quanta,
        detail: command.reason,
      });
      return;
  }
}

function apply(
  catalog: ResourceCatalog,
  draft: Draft,
  access: ResourceAccess,
  command: ResourceCommand,
  tick: number,
) {
  switch (command.kind) {
    case "reserve":
      return reserve(catalog, draft, access, command.request, tick, command.preempt ?? []);
    case "recover": {
      const prior = draft.reservations.find(({ request }) => request.id === command.prior);
      if (
        !prior ||
        prior.holder !== access.principal ||
        !["invalidated", "preempted", "expired", "released", "conditional"].includes(prior.phase)
      )
        return reject("reservation", command.prior);
      if (draft.reservations.some((entry) => entry.recovers === command.prior))
        return reject("reservation", command.prior);
      return reserve(catalog, draft, access, command.request, tick, [], command.prior);
    }
    case "release":
    case "interrupt": {
      const index = draft.reservations.findIndex(({ request }) => request.id === command.id);
      const record = draft.reservations[index];
      if (
        !record ||
        record.holder !== access.principal ||
        !["allocated", "conditional"].includes(record.phase)
      )
        return reject("reservation", command.id);
      if (
        record.request.requirements.some(({ stores }) =>
          stores.some((store) => !allows(access, store, "allocate")),
        )
      )
        return reject("access", command.id);
      let phase: Reservation["phase"] = "released";
      if (command.kind === "interrupt") phase = "invalidated";
      put(draft.reservations, index, { ...record, phase, cause: command.reason });
      return;
    }
    case "transform":
      return transform(catalog, draft, access, command);
    case "convert": {
      if (!access.stores.some(({ actions }) => actions.includes("use")))
        return reject("access", command.id);
      if (draft.events.some(({ reference }) => reference === command.id))
        return reject("identity", command.id);
      const converted = convertQuantity(catalog, command.resource, command.input);
      if (converted instanceof ResourceRejected) return converted;
      const { quanta, residual } = converted;
      draft.events.push({
        kind: "rounding",
        reference: command.id,
        resource: command.resource,
        amount: quanta,
        detail: [command.input.rounding, residual.numerator, residual.denominator].join("/"),
      });
      return;
    }
    case "properties":
    case "rights": {
      const index = draft.holdings.findIndex(({ id }) => id === command.id);
      const item = draft.holdings[index];
      if (!item || item.location.kind !== "store" || !allows(access, item.location.store, "manage"))
        return reject("access", command.id);
      let next: Holding;
      if (command.kind === "properties") next = { ...item, properties: command.properties };
      else {
        if (item.owner !== access.principal) return reject("access", command.id);
        const { owner, custodian, users } = command;
        next = { ...item, owner, custodian, users };
      }
      if (!validProperties(catalog, next)) return reject("compatibility", item.id);
      put(draft.holdings, index, next);
      revalidate(draft, next);
      return;
    }
    default:
      return transport(draft, access, command);
  }
}

function freeze<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}

export function expireReservations(ledger: ResourceLedger, tick: number): ResourceLedger {
  const expired = ledger.reservations.map((entry) => {
    if (
      (entry.phase === "allocated" || entry.phase === "conditional") &&
      entry.request.expires !== undefined &&
      entry.request.expires <= tick
    )
      return { ...entry, phase: "expired" as const, cause: String(tick) };
    return entry;
  });
  if (expired.every((entry, index) => entry === ledger.reservations[index])) return ledger;
  return freeze({ ...ledger, reservations: expired });
}

const decodeCommands = Schema.decodeUnknownResult(Schema.Array(ResourceCommandSchema));

export function stageResources(
  catalog: ResourceCatalog,
  ledger: ResourceLedger,
  access: ResourceAccess,
  input: unknown,
  tick: number,
) {
  const commands = decodeCommands(input, { onExcessProperty: "error" });
  if (commands._tag === "Failure" || !Number.isSafeInteger(tick) || tick < 0)
    return reject("schema", "resource commands");
  const draft = draftOf(expireReservations(ledger, tick));
  for (const command of commands.success) {
    const blocked = apply(catalog, draft, access, command, tick);
    if (blocked) return blocked;
  }
  const waiting = draft.reservations.filter(
    (entry) =>
      entry.holder === access.principal &&
      entry.phase === "conditional" &&
      entry.request.recovery === "on-supply" &&
      entry.request.future &&
      !draft.reservations.some(({ recovers }) => recovers === entry.request.id) &&
      sourceArrived(draft, entry.request.future),
  );
  waiting.sort(
    (a, b) =>
      b.request.priority - a.request.priority ||
      a.sequence - b.sequence ||
      byId(a.request.id, b.request.id),
  );
  for (const entry of waiting) {
    const allocations = allocate(catalog, draft, access, entry.request);
    if (!(allocations instanceof ResourceRejected)) {
      const index = draft.reservations.indexOf(entry);
      put(draft.reservations, index, { ...entry, phase: "allocated", allocations });
    }
  }
  const error = validateResourceLedger(catalog, draft);
  if (error) return error;
  return freeze(draft);
}
