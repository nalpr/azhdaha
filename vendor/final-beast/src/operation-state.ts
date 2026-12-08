import { Schema } from "effect";
import { setup, transition, types } from "xstate";
import type { WorldId } from "./contracts";
import {
  matchesValues,
  operationKey,
  type OperationAlternative,
  type OperationBlocker,
  type OperationGrant,
  type OperationLibrary,
  type OperationOperand,
  type OperationalState,
  type Readiness,
  type Run,
  RunPhase,
  type StageValues,
} from "./operation-contracts";
import { availableQuanta, allows, type Store } from "./resources";
import { compileSemanticQuery, SemanticQueryRejected, type SemanticView } from "./semantic-query";
import type { OperationalMember, OperationalRunRead, OperationalView } from "./operational-query";

export function immutable<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) immutable(child);
    Object.freeze(value);
  }
  return value;
}

const lifecycle = setup({
  schemas: {
    events: {
      RUN: types<Record<never, never>>(),
      BLOCK: types<Record<never, never>>(),
      PAUSE: types<Record<never, never>>(),
      EXTERNAL: types<Record<never, never>>(),
      COMPLETE: types<Record<never, never>>(),
      INTERRUPT: types<Record<never, never>>(),
    },
  },
}).createMachine({
  initial: "running",
  states: {
    running: {
      on: {
        RUN: { target: "running" },
        BLOCK: { target: "blocked" },
        PAUSE: { target: "paused" },
        EXTERNAL: { target: "external" },
        COMPLETE: { target: "completed" },
        INTERRUPT: { target: "interrupted" },
      },
    },
    blocked: {
      on: {
        RUN: { target: "running" },
        BLOCK: { target: "blocked" },
        PAUSE: { target: "paused" },
        INTERRUPT: { target: "interrupted" },
      },
    },
    paused: { on: { RUN: { target: "running" }, INTERRUPT: { target: "interrupted" } } },
    external: {
      on: {
        RUN: { target: "running" },
        PAUSE: { target: "paused" },
        INTERRUPT: { target: "interrupted" },
      },
    },
    completed: { type: "final" },
    interrupted: { type: "final" },
  },
});
type RunEvent = "RUN" | "BLOCK" | "PAUSE" | "EXTERNAL" | "COMPLETE" | "INTERRUPT";
export function moveRun(
  run: Run,
  event: RunEvent,
  blockers: readonly OperationBlocker[] = [],
): Run {
  const snapshot = lifecycle.resolveState({ value: run.phase, context: {} });
  const [next] = transition(lifecycle, snapshot, { type: event });
  if (!Schema.is(RunPhase)(next.value)) throw new Error("Invalid operation phase"); // DEFECT: RunPhase was just checked.
  return { ...run, phase: next.value, blockers };
}

export function currentAlternative(library: OperationLibrary, run: Run) {
  return library
    .get(operationKey(run.definition))
    ?.alternatives.find(({ id }) => id === run.alternative);
}

export function nextStages(alternative: OperationAlternative, run: Run) {
  const completed = new Set(run.results.map(({ stage }) => stage));
  return alternative.stages.filter(
    ({ id, after }) => !completed.has(id) && after.every((step) => completed.has(step)),
  );
}

export const hasWorld = (grant: OperationGrant, world: WorldId) => grant.readWorlds.includes(world);
export const hasDefinition = (grant: OperationGrant, definition: Run["definition"]) =>
  grant.definitions.some((entry) => operationKey(entry) === operationKey(definition));

const allowedStore = (grant: OperationGrant, store: Store) =>
  (store.scope.kind === "shared" || hasWorld(grant, store.scope.world)) &&
  allows(grant.resources, store.id, "read");

export function projectOperations(
  state: OperationalState,
  grant: OperationGrant,
  library: OperationLibrary,
  lineage: object,
  bound: (store: Store) => boolean,
  authority: string,
): OperationalView {
  const stores = state.ledger.stores.filter((store) => allowedStore(grant, store));
  const visible = new Map(stores.map((store) => [store.id, store]));
  const members: OperationalMember[] = [];
  for (const store of stores) {
    let binding: Store["binding"];
    if (store.binding && hasWorld(grant, store.binding.world) && bound(store))
      binding = store.binding;
    const value = { ...store, binding };
    let phase = "open";
    if (store.closed) phase = "closed";
    members.push({ kind: "store", id: store.id, stores: [store.id], phase, binding, value });
  }
  for (const item of state.ledger.holdings) {
    if (item.location.kind !== "store") continue;
    const store = visible.get(item.location.store);
    if (!store) continue;
    let available = "0";
    if ((!store.binding || hasWorld(grant, store.binding.world)) && bound(store))
      available = String(availableQuanta(state.ledger, item.id));
    const binding = members.find(
      (entry) => entry.kind === "store" && entry.id === store.id,
    )?.binding;
    members.push({
      kind: "holding",
      id: item.id,
      stores: [store.id],
      available,
      binding,
      value: item,
    });
  }
  for (const reservation of state.ledger.reservations) {
    const ids = [...new Set(reservation.request.requirements.flatMap((entry) => entry.stores))];
    if (reservation.holder !== grant.resources.principal || !ids.every((id) => visible.has(id)))
      continue;
    members.push({
      kind: "reservation",
      id: reservation.request.id,
      stores: ids,
      phase: reservation.phase,
      value: reservation,
    });
  }
  for (const shipment of state.ledger.shipments) {
    const { origin, destination } = shipment;
    if (!visible.has(origin) || !visible.has(destination)) continue;
    let value = shipment;
    if (shipment.path && !hasWorld(grant, shipment.path.world))
      value = { ...shipment, path: undefined };
    members.push({
      kind: "shipment",
      id: shipment.id,
      stores: [origin, destination],
      phase: shipment.phase,
      value,
    });
    const item = state.ledger.holdings.find(
      ({ id, location }) =>
        id === shipment.item && location.kind === "transit" && location.shipment === shipment.id,
    );
    if (item)
      members.push({
        kind: "holding",
        id: item.id,
        stores: [origin, destination],
        phase: "in-transit",
        available: "0",
        value: item,
      });
  }
  for (const run of state.runs) {
    if (
      run.principal !== grant.resources.principal ||
      run.authority !== authority ||
      !hasDefinition(grant, run.definition)
    )
      continue;
    const alternative = currentAlternative(library, run);
    if (!alternative) continue;
    const allowed = alternative.stages.every(
      ({ worlds, resources, external }) =>
        worlds.every(({ world }) => hasWorld(grant, world)) &&
        resources.every(
          (command) =>
            command.kind !== "transform" ||
            [...command.consume, ...command.produce].every(({ store }) => visible.has(store)),
        ) &&
        (!external || grant.effects.includes(external.binding)),
    );
    if (!allowed) continue;
    const stage = nextStages(alternative, run)[0]?.id;
    const value: OperationalRunRead = {
      definition: run.definition,
      alternative: run.alternative,
      phase: run.phase,
      stage,
      completed: run.results.map((result) => result.stage),
      blockers: run.blockers,
      provenance: run.results.map(({ stage, revision, tick }) => ({ stage, revision, tick })),
      forecast: forecastSummary(state, alternative, run),
    };
    members.push({ kind: "run", id: run.id, stores: [], phase: run.phase, value });
  }
  return immutable({ revision: state.revision, lineage, members });
}

function forecastSummary(
  state: OperationalState,
  alternative: OperationAlternative,
  run: Run,
): OperationalRunRead["forecast"] {
  if (run.phase === "completed")
    return { kind: "bounded", earliest: state.tick, latest: state.tick };
  if (alternative.completion) return { kind: "unknown", cause: "conditional completion" };
  let earliest = state.tick;
  for (const stage of alternative.stages) {
    if (run.results.some(({ stage: id }) => id === stage.id)) continue;
    if (stage.external || stage.children.length || stage.resources.length || stage.worlds.length)
      return { kind: "unknown", cause: stage.id };
    for (const { condition, id } of stage.monitors) {
      if (condition.kind !== "elapsed") return { kind: "unknown", cause: id };
      earliest = Math.max(earliest, run.startedAt + condition.atLeast);
    }
  }
  return { kind: "bounded", earliest, latest: earliest };
}

type Evaluation = Readonly<{
  state: OperationalState;
  run: Run;
  view: SemanticView;
  grant: OperationGrant;
  receipt?: StageValues;
}>;

export function valueOf(operand: OperationOperand, { state, run, receipt }: Evaluation) {
  switch (operand.kind) {
    case "literal":
      return operand.value;
    case "input":
      return run.input[operand.field];
    case "receipt":
      return receipt?.[operand.field];
    case "child": {
      const link = run.children.find(
        ({ stage, key }) => stage === operand.stage && key === operand.child,
      );
      const child = state.runs.find(({ id }) => id === link?.run);
      if (child?.phase === "completed") return child.output[operand.field];
    }
  }
}
export function bindValues(
  operands: Readonly<Record<string, OperationOperand>>,
  evaluation: Evaluation,
) {
  const result: [string, StageValues[string]][] = [];
  for (const [field, operand] of Object.entries(operands)) {
    const value = valueOf(operand, evaluation);
    if (value === undefined) return;
    result.push([field, value]);
  }
  return Object.fromEntries(result);
}

type Truth = "ready" | "blocked" | "unknown";
const spatialQueries = new WeakMap<object, ReturnType<typeof compileSpatial>>();
const operationalQueries = new WeakMap<object, ReturnType<typeof compileOperational>>();
const compileSpatial = (query: unknown) => compileSemanticQuery(query);
const compileOperational = (query: unknown) => compileSemanticQuery(query, "operational");

function cached<A>(
  cache: WeakMap<object, A>,
  key: object,
  compile: (query: unknown) => A,
  source: unknown,
) {
  const saved = cache.get(key);
  if (saved) return saved;
  const compiled = compile(source);
  cache.set(key, compiled);
  return compiled;
}

function membership(count: number, minimum: number, maximum?: number): Truth {
  if (count < minimum || (maximum !== undefined && count > maximum)) return "blocked";
  return "ready";
}

export function readiness(condition: Readiness, evaluation: Evaluation): Truth {
  const { state, run, view, grant } = evaluation;
  switch (condition.kind) {
    case "all":
    case "any": {
      let unknown = false;
      for (const term of condition.terms) {
        const value = readiness(term, evaluation);
        if (condition.kind === "all" && value === "blocked") return value;
        if (condition.kind === "any" && value === "ready") return value;
        if (value === "unknown") unknown = true;
      }
      if (unknown) return "unknown";
      if (condition.kind === "any") return "blocked";
      return "ready";
    }
    case "not": {
      const value = readiness(condition.term, evaluation);
      if (value === "unknown") return value;
      if (value === "ready") return "blocked";
      return "ready";
    }
    case "elapsed":
      if (state.tick - run.startedAt >= condition.atLeast) return "ready";
      return "blocked";
    case "signal":
      if (
        state.signals.some(
          ({ port, at, value }) =>
            port === condition.port &&
            at >= run.startedAt &&
            at <= state.tick &&
            (condition.value === undefined || condition.value === value),
        )
      )
        return "ready";
      return "blocked";
    case "step":
      if (run.results.some(({ stage }) => stage === condition.id)) return "ready";
      return "blocked";
    case "equals": {
      const left = valueOf(condition.left, evaluation);
      const right = valueOf(condition.right, evaluation);
      if (left === undefined || right === undefined) return "unknown";
      if (left === right) return "ready";
      return "blocked";
    }
    case "spatial": {
      const requested = new Set(condition.worlds);
      const worlds = view.worlds.filter(({ document }) => requested.has(document.id));
      if (
        worlds.length !== requested.size ||
        condition.worlds.some((world) => !hasWorld(grant, world))
      )
        return "unknown";
      const query = cached(spatialQueries, condition, compileSpatial, condition.query);
      if (query instanceof SemanticQueryRejected) return "unknown";
      const result = query.evaluate({ worlds });
      if (result.issues.length) return "unknown";
      return membership(result.members.length, condition.minimum, condition.maximum);
    }
    case "operational": {
      const query = cached(operationalQueries, condition, compileOperational, condition.query);
      if (query instanceof SemanticQueryRejected || !view.operational) return "unknown";
      const result = query.evaluate(view);
      if (result.issues.length) return "unknown";
      return membership(result.members.length, condition.minimum, condition.maximum);
    }
  }
}

export function operationOutput(
  run: Run,
  definition: NonNullable<ReturnType<OperationLibrary["get"]>>,
) {
  const values = Object.assign({}, ...run.results.map(({ values }) => values));
  const selected = Object.fromEntries(
    Object.keys(definition.output).flatMap((key) => {
      if (Object.hasOwn(values, key)) return [[key, values[key]]];
      return [];
    }),
  );
  if (matchesValues(selected, definition.output)) return selected;
}
