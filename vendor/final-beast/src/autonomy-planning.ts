import { Schema } from "effect";
import {
  AutonomyId,
  AutonomyTick,
  type Action,
  type Fact,
  type Horizon,
} from "./autonomy-contracts";

export type KnownFacts = ReadonlyMap<string, Fact["value"]>;
export type StrategyInput = Readonly<{
  known: KnownFacts;
  desired: readonly Fact[];
  actions: readonly Action[];
  horizon: Horizon;
}>;
const Alternative = Schema.Struct({
  action: AutonomyId,
  cost: AutonomyTick,
  outcome: Schema.Literals(["candidate", "condition", "horizon"]),
});
export const StrategyResult = Schema.Struct({
  path: Schema.Array(AutonomyId),
  alternatives: Schema.Array(Alternative),
  expansions: AutonomyTick,
  outcome: Schema.Literals(["planned", "condition", "horizon"]),
});
export type StrategyResult = typeof StrategyResult.Type;
export type DecisionStrategy = (input: StrategyInput) => StrategyResult;
export type StrategyBinding = Readonly<{ id: string; version: number; decide: DecisionStrategy }>;

export function compareId(a: string, b: string) {
  if (a < b) return -1;
  return Number(a > b);
}

export const satisfies = (facts: readonly Fact[], knowledge: KnownFacts) =>
  facts.every(({ key, value }) => knowledge.get(key) === value);

export function predict(known: KnownFacts, action: Action) {
  const next = new Map(known);
  for (const { key, value } of action.predicts) next.set(key, value);
  return next;
}

const helps = (action: Action, desired: readonly Fact[]) =>
  action.predicts.some(({ key, value }) =>
    desired.some((fact) => fact.key === key && fact.value === value),
  );
const costOf = (action: Action, riskWeight: number) =>
  action.cost + riskWeight * (action.travel?.risk ?? 0);

function alternatives({ actions, known, horizon }: StrategyInput, risk: number) {
  return actions
    .map((action) => {
      let outcome: StrategyResult["alternatives"][number]["outcome"] = "candidate";
      if (!satisfies(action.requires, known)) outcome = "condition";
      else if (action.ticks > horizon.ticks) outcome = "horizon";
      return { action: action.id, cost: costOf(action, risk), outcome };
    })
    .sort((a, b) => a.cost - b.cost || compareId(a.action, b.action));
}

const ranked: DecisionStrategy = (input) => {
  const options = alternatives(input, 0).slice(0, input.horizon.expansions);
  const selected = options.find(
    ({ action, outcome }) =>
      outcome === "candidate" &&
      helps(
        input.actions.find(({ id }) => id === action)!,
        input.desired,
      ),
  );
  if (selected)
    return {
      path: [selected.action],
      alternatives: options,
      expansions: options.length,
      outcome: "planned",
    };
  return { path: [], alternatives: options, expansions: options.length, outcome: "condition" };
};

type Node = { path: readonly string[]; known: KnownFacts; ticks: number; cost: number };
const order = (a: Node, b: Node) =>
  a.cost - b.cost || a.ticks - b.ticks || compareId(JSON.stringify(a.path), JSON.stringify(b.path));

/** Uniform-cost search over the finite authored transitions, including waypoint edges. */
function search(input: StrategyInput, risk: number): StrategyResult {
  const { known, horizon, desired } = input;
  const options = alternatives(input, risk);
  const actions = new Map(input.actions.map((action) => [action.id, action]));
  const queue: Node[] = [{ path: [], known, ticks: 0, cost: 0 }];
  const visited = new Map<string, number>();
  let expansions = 0;
  let outcome: StrategyResult["outcome"] = "condition";
  while (queue.length) {
    queue.sort(order);
    const current = queue.shift()!;
    if (satisfies(desired, current.known))
      return { path: current.path, alternatives: options, expansions, outcome: "planned" };
    if (current.path.length >= horizon.actions) {
      outcome = "horizon";
      continue;
    }
    const key = JSON.stringify([
      [...current.known].sort(([a], [b]) => compareId(a, b)),
      current.ticks,
      current.path.length,
    ]);
    if ((visited.get(key) ?? Infinity) <= current.cost) continue;
    if (expansions >= horizon.expansions) {
      outcome = "horizon";
      break;
    }
    expansions++;
    visited.set(key, current.cost);
    for (const { action: id, cost } of options) {
      const action = actions.get(id)!;
      if (!satisfies(action.requires, current.known)) continue;
      const ticks = current.ticks + action.ticks;
      if (ticks > horizon.ticks) {
        outcome = "horizon";
        continue;
      }
      queue.push({
        path: [...current.path, action.id],
        known: predict(current.known, action),
        ticks,
        cost: current.cost + cost,
      });
    }
  }
  return { path: [], alternatives: options, expansions, outcome };
}

export const autonomyStrategies: readonly StrategyBinding[] = Object.freeze([
  Object.freeze({ id: "ranked", version: 1, decide: ranked }),
  Object.freeze({
    id: "lowest-cost",
    version: 1,
    decide: (input: StrategyInput) => search(input, 0),
  }),
  Object.freeze({ id: "low-risk", version: 1, decide: (input: StrategyInput) => search(input, 5) }),
]);

/** Validate strategy output against its fixed input, including speculative prerequisites. */
export function validStrategyResult(input: StrategyInput, result: StrategyResult) {
  if (result.expansions > input.horizon.expansions || result.path.length > input.horizon.actions)
    return false;
  const actions = new Map(input.actions.map((action) => [action.id, action]));
  const described = new Set<string>();
  for (const option of result.alternatives) {
    if (!actions.has(option.action) || described.has(option.action)) return false;
    described.add(option.action);
  }
  let knowledge = input.known;
  let ticks = 0;
  for (const id of result.path) {
    const action = actions.get(id);
    if (!action || !satisfies(action.requires, knowledge)) return false;
    ticks += action.ticks;
    knowledge = predict(knowledge, action);
  }
  return (
    ticks <= input.horizon.ticks &&
    (result.path.length === 0 || result.outcome === "planned") &&
    (result.path.length > 0 || result.outcome !== "planned")
  );
}
