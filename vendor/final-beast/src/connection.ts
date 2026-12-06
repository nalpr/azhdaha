import { Data, Schema } from "effect";
import { NodeId } from "./contracts";

const Key = Schema.NonEmptyString;
const Positive = Schema.Int.check(Schema.isGreaterThan(0));

export const ConnectionValueType = Schema.Literals(["number", "string", "boolean"]);
export const ConnectionUnit = Schema.Literals(["millimetre", "count", "ratio", "none"]);

/** A contract is the complete compatibility declaration for one value. */
export const CapabilityContractSchema = Schema.Struct({
  id: Key,
  version: Positive,
  value: ConnectionValueType,
  unit: ConnectionUnit,
});
export type CapabilityContract = typeof CapabilityContractSchema.Type;

export const CapabilityDeclarationSchema = Schema.Struct({
  id: Key,
  node: NodeId,
  name: Key,
  direction: Schema.Literals(["provide", "accept"]),
  contract: CapabilityContractSchema,
});
export type CapabilityDeclaration = typeof CapabilityDeclarationSchema.Type;

export const ConnectionSchema = Schema.Struct({
  id: Key,
  from: Key,
  to: Key,
});
export type Connection = typeof ConnectionSchema.Type;

export const ConnectionGraphSchema = Schema.Struct({
  version: Schema.Literal(1),
  capabilities: Schema.Array(CapabilityDeclarationSchema),
  connections: Schema.Array(ConnectionSchema),
});
export type ConnectionGraph = typeof ConnectionGraphSchema.Type;

export class ConnectionRejected extends Data.TaggedError("ConnectionRejected")<{
  readonly reason:
    | "schema"
    | "identity"
    | "capability"
    | "direction"
    | "contract"
    | "writer"
    | "cycle";
  readonly detail?: string;
}> {}
const reject = (reason: ConnectionRejected["reason"], detail?: string) =>
  new ConnectionRejected({ reason, detail });
const decodeGraph = Schema.decodeUnknownResult(ConnectionGraphSchema, {
  onExcessProperty: "error",
});

export function decodeConnectionGraph(value: unknown): ConnectionGraph | ConnectionRejected {
  const decoded = decodeGraph(value);
  return decoded._tag === "Success" ? decoded.success : reject("schema");
}

const contractKey = (contract: CapabilityContract) =>
  JSON.stringify([contract.id, contract.version, contract.value, contract.unit]);

/**
 * Validate one composition graph without reading a World. Nodes are checked
 * by the authored construction; this function owns capability compatibility,
 * direction, single-writer and acyclic composition.
 */
export function validateConnectionGraph(value: unknown): ConnectionGraph | ConnectionRejected {
  const decoded = decodeConnectionGraph(value);
  if (decoded instanceof ConnectionRejected) return decoded;
  const capabilities = new Map<string, CapabilityDeclaration>();
  for (const capability of decoded.capabilities) {
    if (capabilities.has(capability.id)) return reject("identity", capability.id);
    capabilities.set(capability.id, capability);
  }
  const connections = new Set<string>();
  const incoming = new Map<string, string>();
  const outgoing = new Map<string, string[]>();
  for (const connection of decoded.connections) {
    if (connections.has(connection.id)) return reject("identity", connection.id);
    connections.add(connection.id);
    const from = capabilities.get(connection.from);
    const to = capabilities.get(connection.to);
    if (!from || !to) return reject("capability", connection.id);
    if (from.id === to.id) return reject("capability", connection.id);
    if (from.direction !== "provide" || to.direction !== "accept")
      return reject("direction", connection.id);
    if (contractKey(from.contract) !== contractKey(to.contract))
      return reject("contract", connection.id);
    if (incoming.has(to.id)) return reject("writer", to.id);
    incoming.set(to.id, connection.id);
    const list = outgoing.get(from.id) ?? [];
    list.push(to.id);
    outgoing.set(from.id, list);
  }
  const visiting = new Set<string>();
  const done = new Set<string>();
  const visit = (id: string): string | undefined => {
    if (visiting.has(id)) return id;
    if (done.has(id)) return;
    visiting.add(id);
    for (const next of outgoing.get(id) ?? []) {
      const cycle = visit(next);
      if (cycle !== undefined) return cycle;
    }
    visiting.delete(id);
    done.add(id);
    return;
  };
  for (const id of capabilities.keys()) {
    const cycle = visit(id);
    if (cycle !== undefined) return reject("cycle", cycle);
  }
  return decoded;
}

/** Nodes that carry an exposed capability, for authoring footprints. */
export function connectionTargets(graph: ConnectionGraph): readonly NodeId[] {
  return [...new Set(graph.capabilities.map(({ node }) => node))] as NodeId[];
}

/**
 * Add or replace the one writer of an input. The previous connection to the
 * same input is removed first; contract and direction validation still decide
 * whether the result is publishable.
 */
export function withConnection(
  graph: ConnectionGraph,
  connection: Connection,
): ConnectionGraph | ConnectionRejected {
  return validateConnectionGraph({
    ...graph,
    connections: [...graph.connections.filter((entry) => entry.to !== connection.to), connection],
  });
}

export function withoutConnection(
  graph: ConnectionGraph,
  id: string,
): ConnectionGraph | ConnectionRejected {
  return validateConnectionGraph({
    ...graph,
    connections: graph.connections.filter((entry) => entry.id !== id),
  });
}

export type CapabilityValue = Readonly<{
  value: number | string | boolean;
  revision: number;
  source: string;
}>;

export type ConnectionEvaluation = Readonly<{
  values: ReadonlyMap<string, CapabilityValue>;
  issues: readonly string[];
}>;

/**
 * A value is admissible only when it satisfies the declaration it claims to
 * fulfil. Revision and source identify the observation; they are part of the
 * contract, not decorative metadata.
 */
export function capabilityValueIssue(
  contract: CapabilityContract,
  value: CapabilityValue,
): "type" | "finite" | "revision" | "source" | undefined {
  if (typeof value.value !== contract.value) return "type";
  if (contract.value === "number" && !Number.isFinite(value.value)) return "finite";
  if (!Number.isSafeInteger(value.revision) || value.revision < 1) return "revision";
  if (typeof value.source !== "string" || value.source.trim().length === 0) return "source";
  return undefined;
}

const copyValue = (value: CapabilityValue): CapabilityValue =>
  Object.freeze({ value: value.value, revision: value.revision, source: value.source });

/**
 * Evaluate live connections from application-owned values. The composition
 * root supplies each provider capability; the engine does not guess domain
 * meaning, units or conversions. Missing, ill-typed or unidentifiable values
 * are reported and never replace the last valid application state.
 */
export function evaluateConnections(
  graph: ConnectionGraph,
  provide: (capability: string) => CapabilityValue | undefined,
): ConnectionEvaluation {
  const values = new Map<string, CapabilityValue>();
  const issues: string[] = [];
  const capabilities = new Map(graph.capabilities.map((entry) => [entry.id, entry]));
  for (const connection of graph.connections) {
    const from = capabilities.get(connection.from);
    const to = capabilities.get(connection.to);
    if (!from || !to) {
      issues.push(`connection ${connection.id}: capability`);
      continue;
    }
    const current = provide(from.id);
    if (!current) {
      issues.push(`connection ${connection.id}: unavailable ${from.id}`);
      continue;
    }
    const issue = capabilityValueIssue(from.contract, current);
    if (issue) {
      issues.push(`connection ${connection.id}: ${issue} ${from.id}`);
      continue;
    }
    values.set(to.id, copyValue(current));
  }
  return { values, issues };
}

/**
 * The receiver owns domain meaning. It reports whether it accepted the offered
 * value and, when it did, the input it now actually uses. A receiver may
 * transform the value; the effective input is what subsequent actions see.
 */
export type ReceiverResult =
  | Readonly<{ kind: "accepted"; effective?: CapabilityValue }>
  | Readonly<{ kind: "rejected"; detail?: string }>;

export type ConnectionOutcome =
  | "idle"
  | "accepted"
  | "rejected"
  | "unavailable"
  | "invalid"
  | "disconnected";

/** Provenance of the last accepted input for one bound receiver capability. */
export type EffectiveInput = Readonly<{
  connection: string;
  value: number | string | boolean;
  revision: number;
  source: string;
  /** Monotonic delivery attempt that produced this effective input. */
  sequence: number;
}>;

export type ConnectionStatus = Readonly<{
  connection: string;
  from: string;
  to: string;
  /** Last provider value observed in this delivery pass. */
  observed?: CapabilityValue;
  /** Last valid value offered to the receiver. */
  attempt?: CapabilityValue;
  outcome: ConnectionOutcome;
  detail?: string;
  /** Last receiver-accepted input, even when a later attempt made it stale. */
  effective?: EffectiveInput;
  /** True when `effective` is not from the latest successful attempt. */
  stale: boolean;
}>;

export type DisconnectedBinding = Readonly<{
  connection: string;
  from: string;
  to: string;
}>;

export type DeliveryReport = Readonly<{
  statuses: readonly ConnectionStatus[];
  /** Inputs whose previous binding ended; the receiver must clear them. */
  cleared: readonly string[];
  disconnected: readonly DisconnectedBinding[];
}>;

export type AcceptExpectation =
  | number
  | string
  | boolean
  | Readonly<{
      value: number | string | boolean;
      revision?: number;
      source?: string;
    }>;

export type ConnectionDelivery = Readonly<{
  graph: () => ConnectionGraph;
  /** Reconcile a committed graph. Removed or replaced inputs are cleared. */
  reconcile: (graph: ConnectionGraph) => DeliveryReport;
  /** Observe providers once and offer valid values to their receivers. */
  deliver: (
    provide: (capability: string) => CapabilityValue | undefined,
    receive: (input: CapabilityDeclaration, value: CapabilityValue) => ReceiverResult,
  ) => DeliveryReport;
  status: () => readonly ConnectionStatus[];
  effective: (input: string) => EffectiveInput | undefined;
  /**
   * Guard a domain action that would consume a connection-derived input. It
   * succeeds only for the current binding and the latest accepted value. Pass
   * the expected value, or value plus revision/source, to pin provenance.
   */
  accept: (input: string, expected: AcceptExpectation) => AcceptGuard;
}>;

export type AcceptGuard =
  | Readonly<{ ok: true; effective: EffectiveInput }>
  | Readonly<{ ok: false; reason: "missing" | "stale" | "mismatch" }>;

type Binding = {
  connection: Connection;
  from: CapabilityDeclaration;
  to: CapabilityDeclaration;
  observed?: CapabilityValue;
  attempt?: CapabilityValue;
  outcome: ConnectionOutcome;
  detail?: string;
  effective?: EffectiveInput;
  sequence: number;
  lastOffered?: string;
};

const sameDeclaration = (a: CapabilityDeclaration, b: CapabilityDeclaration) =>
  a.id === b.id &&
  a.node === b.node &&
  a.direction === b.direction &&
  contractKey(a.contract) === contractKey(b.contract);

const statusOf = (binding: Binding): ConnectionStatus =>
  Object.freeze({
    connection: binding.connection.id,
    from: binding.from.id,
    to: binding.to.id,
    ...(binding.observed && { observed: binding.observed }),
    ...(binding.attempt && { attempt: binding.attempt }),
    outcome: binding.outcome,
    ...(binding.detail !== undefined && { detail: binding.detail }),
    ...(binding.effective && { effective: binding.effective }),
    stale: binding.outcome !== "accepted" && binding.effective !== undefined,
  });

const reportOf = (
  bindings: ReadonlyMap<string, Binding>,
  cleared: readonly string[] = [],
  disconnected: readonly DisconnectedBinding[] = [],
): DeliveryReport =>
  Object.freeze({
    statuses: Object.freeze([...bindings.values()].map(statusOf)),
    cleared: Object.freeze([...new Set(cleared)]),
    disconnected: Object.freeze([...disconnected]),
  });

/**
 * Own the runtime facts of one authored connection graph. The graph and the
 * receiver services remain application authority; this owner records what was
 * observed, attempted, accepted and cleared, and refuses stale acceptance.
 * `initial` must be a graph that already passed `validateConnectionGraph`.
 */
export function openConnectionDelivery(initial: ConnectionGraph): ConnectionDelivery {
  let graph = initial;
  let bindings = new Map<string, Binding>();

  const reconcile = (next: ConnectionGraph): DeliveryReport => {
    const capabilities = new Map(next.capabilities.map((entry) => [entry.id, entry]));
    const nextBindings = new Map<string, Binding>();
    const cleared: string[] = [];
    const disconnected: DisconnectedBinding[] = [];
    for (const connection of next.connections) {
      const from = capabilities.get(connection.from);
      const to = capabilities.get(connection.to);
      if (!from || !to) continue; // The authored graph is validated before commit.
      const prior = bindings.get(to.id);
      const keep =
        prior &&
        prior.connection.id === connection.id &&
        prior.from.id === from.id &&
        prior.to.id === to.id &&
        sameDeclaration(prior.from, from) &&
        sameDeclaration(prior.to, to);
      if (keep) {
        nextBindings.set(to.id, prior);
        continue;
      }
      if (prior) {
        cleared.push(prior.to.id);
        disconnected.push({
          connection: prior.connection.id,
          from: prior.from.id,
          to: prior.to.id,
        });
      }
      nextBindings.set(to.id, {
        connection,
        from,
        to,
        outcome: "idle",
        sequence: 0,
      });
    }
    for (const [input, prior] of bindings) {
      if (nextBindings.get(input) === prior) continue;
      if (cleared.includes(input)) continue;
      cleared.push(input);
      disconnected.push({ connection: prior.connection.id, from: prior.from.id, to: prior.to.id });
    }
    bindings = nextBindings;
    graph = next;
    return reportOf(bindings, cleared, disconnected);
  };

  const deliver = (
    provide: (capability: string) => CapabilityValue | undefined,
    receive: (input: CapabilityDeclaration, value: CapabilityValue) => ReceiverResult,
  ): DeliveryReport => {
    for (const binding of bindings.values()) {
      const observed = provide(binding.from.id);
      if (!observed) {
        binding.observed = undefined;
        binding.attempt = undefined;
        binding.lastOffered = undefined;
        binding.outcome = "unavailable";
        binding.detail = `unavailable ${binding.from.id}`;
        continue;
      }
      binding.observed = copyValue(observed);
      const issue = capabilityValueIssue(binding.from.contract, observed);
      if (issue) {
        binding.attempt = undefined;
        binding.lastOffered = undefined;
        binding.outcome = "invalid";
        binding.detail = `${issue} ${binding.from.id}`;
        continue;
      }
      const key = `${String(observed.value)}\u0001${observed.revision}\u0001${observed.source}`;
      if (
        binding.lastOffered === key &&
        (binding.outcome === "accepted" || binding.outcome === "rejected")
      )
        continue;
      binding.lastOffered = key;
      binding.sequence++;
      const attempt = copyValue(observed);
      binding.attempt = attempt;
      binding.detail = undefined;
      let result: ReceiverResult;
      try {
        result = receive(binding.to, attempt);
      } catch {
        result = { kind: "rejected", detail: "receiver" };
      }
      if (result.kind === "rejected") {
        binding.outcome = "rejected";
        binding.detail = result.detail ?? "rejected";
        continue;
      }
      const effective = result.effective ?? attempt;
      const effectiveIssue = capabilityValueIssue(binding.to.contract, effective);
      if (effectiveIssue) {
        binding.outcome = "invalid";
        binding.detail = `effective ${effectiveIssue}`;
        continue;
      }
      binding.effective = Object.freeze({
        connection: binding.connection.id,
        value: effective.value,
        revision: effective.revision,
        source: effective.source,
        sequence: binding.sequence,
      });
      binding.outcome = "accepted";
      binding.detail = undefined;
    }
    return reportOf(bindings);
  };

  const accept = (input: string, expected: AcceptExpectation): AcceptGuard => {
    const binding = bindings.get(input);
    if (!binding?.effective) return Object.freeze({ ok: false, reason: "missing" });
    if (binding.outcome !== "accepted") return Object.freeze({ ok: false, reason: "stale" });
    const wanted = typeof expected === "object" ? expected : { value: expected };
    if (
      binding.effective.value !== wanted.value ||
      (wanted.revision !== undefined && binding.effective.revision !== wanted.revision) ||
      (wanted.source !== undefined && binding.effective.source !== wanted.source)
    )
      return Object.freeze({ ok: false, reason: "mismatch" });
    return Object.freeze({ ok: true, effective: binding.effective });
  };

  reconcile(initial);

  return Object.freeze({
    graph: () => graph,
    reconcile,
    deliver,
    status: () => reportOf(bindings).statuses,
    effective: (input: string) => bindings.get(input)?.effective,
    accept,
  });
}
