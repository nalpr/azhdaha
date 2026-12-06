import { Effect, Schema } from "effect";
import { setup, transition, types, type SnapshotFrom } from "xstate";
import {
  AutonomyDefinition,
  AutonomyTick,
  SignalSample,
  AutonomyRejected,
  decodeAutonomy,
  defaultHorizon,
  rejectAutonomy,
  type Action,
  type AutonomousEntity,
  type Fact,
  type Goal,
  type Objective,
} from "./autonomy-contracts";
import {
  autonomyStrategies,
  compareId,
  satisfies,
  StrategyResult,
  validStrategyResult,
  type KnownFacts,
  type StrategyBinding,
} from "./autonomy-planning";
import { openPerception, type Belief } from "./autonomy-perception";
import { OperationRejected, type Run } from "./operation-contracts";
import { immutable } from "./operation-state";
import type { OperationWorkspace } from "./operations";

export type AutonomousOperations = Pick<
  Exclude<ReturnType<OperationWorkspace["issue"]>, OperationRejected>,
  "reader" | "preflight" | "admit" | "inspect" | "advance" | "interrupt" | "resume"
>;
type Participant = Objective["participants"][number];
const goalChart = setup({
  schemas: {
    events: {
      WORK: types<Record<never, never>>(),
      BLOCK: types<Record<never, never>>(),
      COMPLETE: types<Record<never, never>>(),
      WITHDRAW: types<Record<never, never>>(),
    },
  },
}).createMachine({
  initial: "ready",
  states: {
    ready: {
      on: {
        WORK: { target: "running" },
        BLOCK: { target: "blocked" },
        COMPLETE: { target: "completed" },
        WITHDRAW: { target: "withdrawn" },
      },
    },
    running: {
      on: {
        BLOCK: { target: "blocked" },
        COMPLETE: { target: "completed" },
        WITHDRAW: { target: "withdrawn" },
      },
    },
    blocked: {
      on: {
        WORK: { target: "running" },
        COMPLETE: { target: "completed" },
        WITHDRAW: { target: "withdrawn" },
      },
    },
    completed: { type: "final" },
    withdrawn: { type: "final" },
  },
});
const commitmentChart = setup({
  schemas: {
    events: {
      ACCEPT: types<Record<never, never>>(),
      RETIRE: types<Record<never, never>>(),
      FULFILL: types<Record<never, never>>(),
      WITHDRAW: types<Record<never, never>>(),
      RELEASE: types<Record<never, never>>(),
    },
  },
}).createMachine({
  initial: "offered",
  states: {
    offered: { on: { ACCEPT: { target: "active" }, RETIRE: { target: "retired" } } },
    active: { on: { FULFILL: { target: "fulfilled" }, WITHDRAW: { target: "withdrawing" } } },
    withdrawing: { on: { RELEASE: { target: "withdrawn" } } },
    fulfilled: { type: "final" },
    retired: { type: "final" },
    withdrawn: { type: "final" },
  },
});

type Flight = Readonly<{ id: string; action: Action }>;
export type GoalOrigin =
  | { kind: "assigned" }
  | { kind: "derived"; parent: string }
  | { kind: "commitment"; commitment: string };
type GoalState = {
  id: string;
  goal: Goal;
  origin: GoalOrigin;
  phase: SnapshotFrom<typeof goalChart>["value"];
  flight?: Flight;
  avoid: Map<string, number>;
  completed: Set<string>;
};
type Commitment = {
  id: string;
  objective: Objective;
  party: Participant;
  awaiting: string;
  deadline: number;
  phase: SnapshotFrom<typeof commitmentChart>["value"];
  prior?: string;
  goal?: string;
  compensation?: Flight;
};
export type Approval = Readonly<{
  id: string;
  actor: string;
  goal: string;
  action: string;
  expiresAt: number;
}>;
type Decision =
  | {
      kind: "prediction";
      tick: number;
      goal: string;
      strategy: string;
      version: number;
      path: readonly Readonly<{ action: string; effects: readonly Fact[] }>[];
      alternatives: StrategyResult["alternatives"];
      excluded: readonly Readonly<{ action: string; reason: string }>[];
      basis: readonly Readonly<{ fact: Fact; evidence: readonly string[] }>[];
      expansions: number;
    }
  | {
      kind: "verified";
      tick: number;
      goal: string;
      action: string;
      outcome: "completed" | "denied";
      run?: string;
      blockers?: readonly string[];
      results?: Run["results"];
    }
  | {
      kind: "status";
      tick: number;
      goal: string;
      outcome: string;
      blockers?: readonly string[];
    };
type Entity = {
  definition: AutonomousEntity;
  port: AutonomousOperations;
  perception: Exclude<ReturnType<typeof openPerception>, AutonomyRejected>;
  beliefs: readonly Belief[];
  goals: Map<string, GoalState>;
  decisions: Decision[];
  strategy: StrategyBinding;
  samples: Extract<Decision, { kind: "verified" }>[];
  adjustedAt: number;
};
type ApprovalEntry = { actor: Entity; goal: GoalState; action: Action; evidence: string };
type AutonomyOptions = Readonly<{
  operations: Readonly<Record<string, AutonomousOperations>>;
  strategies?: readonly StrategyBinding[];
}>;

const unique = (ids: readonly string[]) => ids.length === new Set(ids).size;
const idsOf = (items: readonly { id: string }[]) => items.map(({ id }) => id);
const lookup = <T>(record: Readonly<Record<string, T>>, key: string) => {
  if (Object.hasOwn(record, key)) return record[key];
};
function moveGoal(goal: GoalState, type: "WORK" | "BLOCK" | "COMPLETE" | "WITHDRAW") {
  goal.phase = transition(goalChart, goalChart.resolveState({ value: goal.phase, context: {} }), {
    type,
  })[0].value;
}
function moveCommitment(
  entry: Commitment,
  type: "ACCEPT" | "RETIRE" | "FULFILL" | "WITHDRAW" | "RELEASE",
) {
  entry.phase = transition(
    commitmentChart,
    commitmentChart.resolveState({ value: entry.phase, context: {} }),
    { type },
  )[0].value;
}
const isOpen = ({ phase }: GoalState) => phase !== "completed" && phase !== "withdrawn";

function known(actor: Entity): KnownFacts {
  const values = new Map<string, Fact["value"]>();
  for (const { key, status, value, confidence } of actor.beliefs)
    if (
      status === "known" &&
      value !== undefined &&
      (confidence ?? 0) >= actor.definition.uncertainty.minimum
    )
      values.set(key, value);
  return values;
}

function checkEntity(entity: AutonomousEntity, strategies: ReadonlyMap<string, StrategyBinding>) {
  const { id, goals, actions, sources, assignable, adaptation } = entity;
  const goalMap = new Map(goals.map((goal) => [goal.id, goal]));
  if (
    !unique(idsOf(goals)) ||
    !unique(idsOf(actions)) ||
    !unique(idsOf(sources)) ||
    !unique(assignable)
  )
    return rejectAutonomy("identity", id);
  if (!strategies.has(entity.strategy)) return rejectAutonomy("strategy", id);
  if (
    adaptation &&
    (!strategies.has(adaptation.next) ||
      adaptation.next === entity.strategy ||
      adaptation.denials > adaptation.window)
  )
    return rejectAutonomy("strategy", id);
  for (const action of actions) {
    if (
      !unique(action.requires.map(({ key }) => key)) ||
      !unique(action.predicts.map(({ key }) => key))
    )
      return rejectAutonomy("schema", action.id);
    const edge = action.travel;
    if (
      edge &&
      (!entity.width ||
        !action.spatial ||
        edge.from === edge.to ||
        !action.requires.some(({ key, value }) => key === "position" && value === edge.from) ||
        !action.predicts.some(({ key, value }) => key === "position" && value === edge.to))
    )
      return rejectAutonomy("schema", action.id);
  }
  if (assignable.some((key) => !goalMap.has(key))) return rejectAutonomy("authority", id);
  const visiting = new Set<string>();
  const visited = new Set<string>();
  function visit(key: string): boolean {
    if (visiting.has(key)) return false;
    if (visited.has(key)) return true;
    const goal = goalMap.get(key);
    if (
      !goal ||
      !unique(goal.actions) ||
      !unique(goal.derives) ||
      !goal.actions.every((action) => actions.some(({ id }) => id === action))
    )
      return false;
    visiting.add(key);
    if (!goal.derives.every(visit)) return false;
    visiting.delete(key);
    visited.add(key);
    return true;
  }
  if (!goals.every(({ id }) => visit(id))) return rejectAutonomy("authority", id);
}

function build(input: unknown, options: AutonomyOptions) {
  const decoded = decodeAutonomy(AutonomyDefinition, input, "autonomy");
  if (decoded instanceof AutonomyRejected) return decoded;
  const definition = immutable(decoded);
  const strategies = new Map(autonomyStrategies.map((strategy) => [strategy.id, strategy]));
  for (const strategy of options.strategies ?? []) {
    if (
      !strategy.id ||
      !Number.isSafeInteger(strategy.version) ||
      strategy.version < 1 ||
      typeof strategy.decide !== "function" ||
      strategies.has(strategy.id)
    )
      return rejectAutonomy("strategy", strategy.id || "strategy");
    strategies.set(strategy.id, Object.freeze({ ...strategy }));
  }
  if (!unique(idsOf(definition.entities)) || !unique(idsOf(definition.objectives)))
    return rejectAutonomy("identity", "autonomy");
  const entities = new Map<string, Entity>();
  for (const entity of definition.entities) {
    const failure = checkEntity(entity, strategies);
    if (failure) return failure;
    const port = lookup(options.operations, entity.id);
    if (!port) return rejectAutonomy("authority", entity.id);
    const perception = openPerception(entity, port.reader);
    if (perception instanceof AutonomyRejected) return perception;
    entities.set(entity.id, {
      definition: entity,
      port,
      perception,
      goals: new Map(),
      beliefs: [],
      decisions: [],
      strategy: strategies.get(entity.strategy)!,
      samples: [],
      adjustedAt: 0,
    });
  }
  for (const objective of definition.objectives) {
    if (
      !entities.has(objective.coordinator) ||
      !unique(objective.participants.map(({ actor }) => actor)) ||
      objective.dependents?.some((dependent) => !entities.has(dependent))
    )
      return rejectAutonomy("authority", objective.id);
    for (const party of objective.participants) {
      const entity = entities.get(party.actor);
      if (!entity?.definition.goals.some(({ id }) => id === party.goal))
        return rejectAutonomy("authority", objective.id);
      if (
        party.compensate &&
        !entity.definition.actions.some(
          ({ id, admission }) => id === party.compensate && admission === "automatic",
        )
      )
        return rejectAutonomy("authority", objective.id);
    }
  }
  if (
    definition.sharing.some(
      ({ from, to }) => !entities.has(from) || !entities.has(to) || from === to,
    )
  )
    return rejectAutonomy("authority", "sharing");

  const commitments = new Map<string, Commitment>();
  const tickets = new Map<Approval, ApprovalEntry>();
  const signals = new Map<string, SignalSample>();
  const pendingSignals = new Map<string, SignalSample[]>();
  const observers = new Set<{ notify: () => void }>();
  const sourcePorts = new Set(
    definition.entities.flatMap(({ sources }) =>
      sources.flatMap((source) => {
        if (source.kind === "signal") return [source.port];
        return [];
      }),
    ),
  );
  const notifications: Readonly<{
    objective: string;
    commitment: string;
    at: number;
    reason: string;
  }>[] = [];
  let tick = -1;
  let sequence = 0;
  let closed = false;
  let stepping = false;
  const now = () => Math.max(0, tick);
  const identifier = (kind: string, subject: string) => JSON.stringify([kind, subject, ++sequence]);
  const publish = () => {
    const enrolled = [...observers];
    queueMicrotask(() => {
      for (const observer of enrolled) {
        if (!observers.has(observer)) continue;
        try {
          observer.notify();
        } catch {
          /* An observer has no lifecycle authority. */
        }
      }
    });
  };
  const sample = (actor: Entity) => {
    actor.perception.sample(now(), signals);
    actor.beliefs = actor.perception.beliefs(now());
  };
  const remember = (actor: Entity, decision: Decision) => {
    actor.decisions.push(immutable(decision));
    if (actor.decisions.length > 128) actor.decisions.shift();
    if (decision.kind === "verified") {
      const action = actor.definition.actions.find(({ id }) => id === decision.action);
      if (!action?.travel || !actor.definition.adaptation) return;
      if (
        decision.outcome === "denied" &&
        !decision.blockers?.some((cause) => cause.includes("collision:"))
      )
        return;
      actor.samples.push(decision);
      if (actor.samples.length > actor.definition.adaptation.window) actor.samples.shift();
    }
  };
  const status = (
    actor: Entity,
    goal: GoalState,
    outcome: string,
    blockers?: readonly string[],
  ) => {
    remember(actor, { kind: "status", tick: now(), goal: goal.id, outcome, blockers });
  };
  const clearTickets = (goal: GoalState) => {
    for (const [ticket, entry] of tickets) if (entry.goal === goal) tickets.delete(ticket);
  };
  const goalFor = (actor: Entity, key: string, origin: GoalOrigin) => {
    const goal = actor.definition.goals.find(({ id }) => id === key);
    if (!goal) return rejectAutonomy("authority", key);
    if ([...actor.goals.values()].some((state) => isOpen(state) && state.goal.id === key))
      return rejectAutonomy("lifecycle", key);
    const state: GoalState = {
      id: identifier("goal", actor.definition.id),
      goal,
      origin,
      phase: "ready",
      avoid: new Map(),
      completed: new Set(),
    };
    actor.goals.set(state.id, state);
    return state.id;
  };
  const notifyGoalLoss = (actor: Entity, goal: GoalState) => {
    if (!isOpen(goal)) return;
    if (goal.flight) actor.port.interrupt(goal.flight.id);
    goal.flight = undefined;
    clearTickets(goal);
    moveGoal(goal, "WITHDRAW");
    for (const child of actor.goals.values())
      if (child.origin.kind === "derived" && child.origin.parent === goal.id)
        notifyGoalLoss(actor, child);
  };
  const eligible = (party: Participant) => {
    const actor = entities.get(party.actor)!;
    if (!satisfies(party.eligibility, known(actor))) return false;
    return ![...actor.goals.values()].some((goal) => isOpen(goal) && goal.goal.id === party.goal);
  };
  const objectiveBusy = (objective: Objective) =>
    [...commitments.values()].some(
      (entry) =>
        entry.objective === objective &&
        ["offered", "active", "withdrawing", "fulfilled"].includes(entry.phase),
    );
  const offer = (
    objective: Objective,
    party: Participant,
    deadline: number,
    awaiting: string,
    prior?: string,
  ) => {
    const id = identifier("commitment", objective.id);
    const entry: Commitment = { id, objective, party, deadline, awaiting, phase: "offered", prior };
    commitments.set(id, entry);
    return id;
  };
  const accept = (entry: Commitment, actor: string) => {
    if (entry.awaiting !== actor) return rejectAutonomy("authority", entry.id);
    if (entry.phase !== "offered" || now() >= entry.deadline)
      return rejectAutonomy("stale", entry.id);
    if (!eligible(entry.party)) return rejectAutonomy("lifecycle", entry.id);
    const goal = goalFor(entities.get(entry.party.actor)!, entry.party.goal, {
      kind: "commitment",
      commitment: entry.id,
    });
    if (goal instanceof AutonomyRejected) return goal;
    entry.goal = goal;
    moveCommitment(entry, "ACCEPT");
    return goal;
  };
  const withdraw = (entry: Commitment, reason: string) => {
    if (entry.phase !== "active") return rejectAutonomy("lifecycle", entry.id);
    const actor = entities.get(entry.party.actor)!;
    const goal = actor.goals.get(entry.goal!);
    sample(actor);
    if (goal && satisfies(goal.goal.complete, known(actor)))
      return rejectAutonomy("lifecycle", entry.id);
    moveCommitment(entry, "WITHDRAW");
    if (goal) notifyGoalLoss(actor, goal);
    notifications.push(
      immutable({ objective: entry.objective.id, commitment: entry.id, at: now(), reason }),
    );
    return entry.id;
  };
  const errorReasons = (error: OperationRejected) =>
    error.blockers?.map(({ kind, subject, cause }) =>
      [kind, subject, cause].filter((part) => part !== undefined).join(": "),
    ) ?? [error.reason];
  const launch = (actor: Entity, action: Action) => {
    const id = identifier("action", actor.definition.id);
    const report = actor.port.preflight({ id, definition: action.definition, input: action.input });
    if (report instanceof OperationRejected) return report;
    if (report.blockers.length)
      return new OperationRejected({
        reason: "blocked",
        subject: action.id,
        blockers: report.blockers,
      });
    const admitted = actor.port.admit(report);
    if (admitted instanceof OperationRejected) return admitted;
    return { id, action };
  };
  const conflicts = (action: Action) =>
    [...entities.values()].some(({ goals }) =>
      [...goals.values()].some(({ flight }) =>
        flight?.action.claims.some((key) => action.claims.includes(key)),
      ),
    );
  const canTravel = (actor: Entity, action: Action) => {
    if (action.spatial && actor.perception.binding() !== "bound") return false;
    const edge = action.travel;
    return (
      !edge ||
      (actor.definition.capabilities.includes(edge.capability) &&
        (actor.definition.width ?? Infinity) <= edge.clearance)
    );
  };
  const requiredEvidence = (actor: Entity, action: Action) =>
    JSON.stringify(
      action.requires.map(({ key }) => {
        const belief = actor.beliefs.find((entry) => entry.key === key);
        const sources = new Map<string, string>();
        for (const item of belief?.evidence ?? []) {
          if (item.expiresAt <= now()) continue;
          sources.set(JSON.stringify([item.agent, item.source]), item.origin);
        }
        return [key, belief?.status, belief?.value, belief?.confidence, [...sources]];
      }),
    );
  function deny(
    actor: Entity,
    goal: GoalState,
    action: Action,
    blockers: readonly string[],
    run?: Run,
  ) {
    goal.avoid.set(action.id, now() + 4);
    moveGoal(goal, "BLOCK");
    remember(actor, {
      kind: "verified",
      tick: now(),
      goal: goal.id,
      action: action.id,
      outcome: "denied",
      run: run?.id,
      results: run?.results,
      blockers,
    });
  }
  function advance(actor: Entity, goal: GoalState) {
    const { id, action } = goal.flight!;
    if (action.spatial && actor.perception.binding() !== "bound") {
      actor.port.interrupt(id);
      goal.flight = undefined;
      deny(actor, goal, action, ["binding unavailable"]);
      return;
    }
    const current = actor.port.inspect(id);
    if (!(current instanceof OperationRejected) && current.phase === "paused") {
      moveGoal(goal, "BLOCK");
      status(
        actor,
        goal,
        "operation paused",
        current.blockers.map(({ cause, subject }) => cause ?? subject),
      );
      return;
    }
    const outcome = actor.port.advance(id);
    if (outcome instanceof OperationRejected) {
      if (!(current instanceof OperationRejected) && current.results.length) {
        moveGoal(goal, "BLOCK");
        status(actor, goal, "operation blocked after publication", errorReasons(outcome));
        return;
      }
      actor.port.interrupt(id);
      goal.flight = undefined;
      deny(actor, goal, action, errorReasons(outcome));
      return;
    }
    if (outcome.phase === "running") return;
    if (outcome.phase === "completed") {
      goal.flight = undefined;
      goal.completed.add(action.id);
      remember(actor, {
        kind: "verified",
        tick: now(),
        goal: goal.id,
        action: action.id,
        outcome: "completed",
        run: id,
        results: outcome.results,
      });
      return;
    }
    if (outcome.phase === "external") {
      moveGoal(goal, "BLOCK");
      status(actor, goal, "assist", ["external operation requires its bound execution host"]);
      return;
    }
    if (outcome.phase === "paused" || (outcome.phase === "blocked" && outcome.results.length)) {
      moveGoal(goal, "BLOCK");
      status(
        actor,
        goal,
        "operation waiting",
        outcome.blockers.map(({ cause, subject }) => cause ?? subject),
      );
      return;
    }
    if (outcome.results.length) goal.completed.add(action.id);
    actor.port.interrupt(id);
    goal.flight = undefined;
    deny(
      actor,
      goal,
      action,
      outcome.blockers.map(({ subject, cause }) => cause ?? subject),
      outcome,
    );
  }
  function compensate(entry: Commitment) {
    const actor = entities.get(entry.party.actor)!;
    const action = actor.definition.actions.find(({ id }) => id === entry.party.compensate);
    if (!action) {
      moveCommitment(entry, "RELEASE");
      return;
    }
    const goal = actor.goals.get(entry.goal!)!;
    if (!entry.compensation) {
      if (entry.party.compensatedWhen && satisfies(entry.party.compensatedWhen, known(actor))) {
        moveCommitment(entry, "RELEASE");
        return;
      }
      if (
        !satisfies(action.requires, known(actor)) ||
        !canTravel(actor, action) ||
        conflicts(action)
      ) {
        status(actor, goal, "compensation blocked", ["requirements or claims"]);
        return;
      }
      const flight = launch(actor, action);
      if (flight instanceof OperationRejected) {
        status(actor, goal, "compensation blocked", errorReasons(flight));
        return;
      }
      entry.compensation = flight;
    }
    const current = actor.port.inspect(entry.compensation.id);
    if (!(current instanceof OperationRejected) && current.phase === "paused")
      actor.port.resume(entry.compensation.id);
    const result = actor.port.advance(entry.compensation.id);
    if (result instanceof OperationRejected) {
      status(actor, goal, "compensation blocked", errorReasons(result));
      return;
    }
    if (result.phase === "blocked" || result.phase === "paused" || result.phase === "interrupted") {
      status(
        actor,
        goal,
        "compensation blocked",
        result.blockers.map(({ cause, subject }) => cause ?? subject),
      );
      return;
    }
    if (result.phase !== "completed") return;
    remember(actor, {
      kind: "verified",
      tick: now(),
      goal: goal.id,
      action: action.id,
      outcome: "completed",
      run: result.id,
      results: result.results,
    });
    moveCommitment(entry, "RELEASE");
  }
  function coordinate() {
    for (const entry of commitments.values()) {
      if (entry.phase === "offered" && now() >= entry.deadline) moveCommitment(entry, "RETIRE");
      if (entry.phase === "active") {
        const actor = entities.get(entry.party.actor)!;
        const goal = actor.goals.get(entry.goal!);
        if (goal?.phase === "completed") moveCommitment(entry, "FULFILL");
        else if (now() >= entry.deadline) withdraw(entry, "deadline expired");
      }
      if (entry.phase === "withdrawing") compensate(entry);
      if (entry.phase === "offered" && entry.objective.automatic !== false && eligible(entry.party))
        accept(entry, entry.awaiting);
    }
    for (const objective of definition.objectives) {
      if (objective.automatic === false || objectiveBusy(objective)) continue;
      const prior = [...commitments.values()]
        .filter((entry) => entry.objective === objective)
        .at(-1);
      const party = objective.participants.find(
        (candidate) =>
          eligible(candidate) && !(prior?.phase === "withdrawn" && prior.party === candidate),
      );
      if (party) offer(objective, party, now() + objective.expiresAfter, party.actor, prior?.id);
    }
  }
  function adapt(actor: Entity) {
    const policy = actor.definition.adaptation;
    if (!policy || actor.strategy.id === policy.next || now() - actor.adjustedAt < policy.cooldown)
      return;
    const distinct = new Set(
      actor.samples.flatMap((sample) => {
        if (sample.outcome !== "denied") return [];
        return [JSON.stringify([sample.action, sample.blockers])];
      }),
    );
    if (distinct.size < policy.denials) return;
    actor.strategy = strategies.get(policy.next)!;
    actor.adjustedAt = now();
    remember(actor, {
      kind: "status",
      tick: now(),
      goal: "strategy",
      outcome: `adapted to ${policy.next}`,
      blockers: [...distinct],
    });
  }
  function deliberate(actor: Entity, goal: GoalState) {
    if (!isOpen(goal)) return;
    if (goal.goal.spatial && actor.perception.binding() !== "bound") {
      if (goal.flight) {
        actor.port.interrupt(goal.flight.id);
        goal.flight = undefined;
      }
      clearTickets(goal);
      moveGoal(goal, "BLOCK");
      status(actor, goal, "binding unavailable");
      return;
    }
    if (goal.flight) {
      advance(actor, goal);
      return;
    }
    const knowledge = known(actor);
    if (satisfies(goal.goal.complete, knowledge)) {
      clearTickets(goal);
      moveGoal(goal, "COMPLETE");
      status(actor, goal, "completed from observations");
      for (const child of actor.goals.values())
        if (child.origin.kind === "derived" && child.origin.parent === goal.id)
          notifyGoalLoss(actor, child);
      return;
    }
    for (const [ticket, entry] of tickets) {
      if (entry.goal !== goal) continue;
      if (
        now() < ticket.expiresAt &&
        requiredEvidence(actor, entry.action) === entry.evidence &&
        satisfies(entry.action.requires, knowledge)
      )
        return;
      tickets.delete(ticket);
    }
    const horizon = actor.definition.horizon ?? defaultHorizon;
    for (let attempt = 0; attempt < horizon.replans; attempt++) {
      const excluded: { action: string; reason: string }[] = [];
      const available = actor.definition.actions.filter((action) => {
        if (!goal.goal.actions.includes(action.id)) return false;
        if (!canTravel(actor, action)) {
          excluded.push({ action: action.id, reason: "binding, capability or clearance" });
          return false;
        }
        if (goal.completed.has(action.id)) {
          if (
            action.requires.some(
              ({ key, value }) => knowledge.has(key) && knowledge.get(key) !== value,
            )
          )
            goal.completed.delete(action.id);
          else {
            excluded.push({ action: action.id, reason: "already executed on this evidence" });
            return false;
          }
        }
        if ((goal.avoid.get(action.id) ?? 0) > now()) {
          excluded.push({ action: action.id, reason: "recent execution denial" });
          return false;
        }
        return true;
      });
      const input = {
        known: knowledge,
        desired: goal.goal.complete,
        actions: available,
        horizon,
      };
      let decision: StrategyResult | AutonomyRejected;
      try {
        decision = decodeAutonomy(
          StrategyResult,
          actor.strategy.decide({
            ...input,
            known: new Map(knowledge),
            actions: Object.freeze(available),
          }),
          actor.strategy.id,
        );
      } catch {
        decision = rejectAutonomy("strategy", actor.strategy.id);
      }
      if (decision instanceof AutonomyRejected || !validStrategyResult(input, decision)) {
        moveGoal(goal, "BLOCK");
        status(actor, goal, "strategy rejected");
        return;
      }
      remember(actor, {
        kind: "prediction",
        tick: now(),
        goal: goal.id,
        strategy: actor.strategy.id,
        version: actor.strategy.version,
        expansions: decision.expansions,
        alternatives: decision.alternatives,
        excluded,
        basis: actor.beliefs.flatMap(({ key, evidence }) => {
          const value = knowledge.get(key);
          if (value === undefined) return [];
          return [
            {
              fact: { key, value },
              evidence: evidence
                .filter(
                  (entry) => entry.value === value && entry.expiresAt > now() && !entry.invalid,
                )
                .map(({ id }) => id),
            },
          ];
        }),
        path: decision.path.map((id) => ({
          action: id,
          effects: available.find((action) => action.id === id)!.predicts,
        })),
      });
      const action = available.find(({ id }) => id === decision.path[0]);
      if (!action) {
        for (const key of goal.goal.derives) {
          if (
            ![...actor.goals.values()].some(
              ({ origin, goal: spec }) =>
                origin.kind === "derived" && origin.parent === goal.id && spec.id === key,
            )
          )
            goalFor(actor, key, { kind: "derived", parent: goal.id });
        }
        const uncertain = available.flatMap(({ requires }) =>
          requires.flatMap(({ key }) => {
            if (knowledge.has(key)) return [];
            return [key];
          }),
        );
        moveGoal(goal, "BLOCK");
        let outcome: string = decision.outcome;
        if (uncertain.length) outcome = actor.definition.uncertainty.below;
        status(actor, goal, outcome, [...new Set(uncertain)]);
        return;
      }
      if (conflicts(action)) {
        moveGoal(goal, "BLOCK");
        status(actor, goal, "yield", action.claims);
        return;
      }
      if (action.admission === "approval") {
        const ticket = Object.freeze({
          id: identifier("approval", actor.definition.id),
          actor: actor.definition.id,
          goal: goal.id,
          action: action.id,
          expiresAt: now() + definition.approvalTtl,
        });
        tickets.set(ticket, { actor, goal, action, evidence: requiredEvidence(actor, action) });
        moveGoal(goal, "BLOCK");
        status(actor, goal, "approval required");
        return;
      }
      const launched = launch(actor, action);
      if (launched instanceof OperationRejected) {
        deny(actor, goal, action, errorReasons(launched));
        continue;
      }
      goal.flight = launched;
      moveGoal(goal, "WORK");
      advance(actor, goal);
      return;
    }
  }
  function agent(id: string) {
    const actor = entities.get(id);
    if (!actor || closed) return rejectAutonomy("authority", id);
    const access = (entry: Commitment | undefined) =>
      entry && (entry.party.actor === id || entry.objective.coordinator === id);
    return Object.freeze({
      assign: (key: string) => {
        if (closed || stepping || !actor.definition.assignable.includes(key))
          return rejectAutonomy("authority", key);
        const result = goalFor(actor, key, { kind: "assigned" });
        publish();
        return result;
      },
      offer: (key: string, receiver: string) => {
        const objective = definition.objectives.find(({ id }) => id === key);
        const party = objective?.participants.find(({ actor }) => actor === receiver);
        if (closed || stepping || !objective || objective.coordinator !== id || !party)
          return rejectAutonomy("authority", key);
        if (objectiveBusy(objective)) return rejectAutonomy("lifecycle", key);
        const result = offer(objective, party, now() + objective.expiresAfter, receiver);
        publish();
        return result;
      },
      counter: (key: string, duration: number) => {
        const entry = commitments.get(key);
        if (closed || stepping || !access(entry) || !entry || entry.awaiting !== id)
          return rejectAutonomy("authority", key);
        if (entry.phase !== "offered" || now() >= entry.deadline)
          return rejectAutonomy("stale", key);
        if (
          !Number.isSafeInteger(duration) ||
          duration < 1 ||
          duration > entry.objective.expiresAfter
        )
          return rejectAutonomy("budget", key);
        moveCommitment(entry, "RETIRE");
        let awaiting = entry.objective.coordinator;
        if (entry.objective.coordinator === id) awaiting = entry.party.actor;
        const result = offer(entry.objective, entry.party, now() + duration, awaiting, entry.id);
        publish();
        return result;
      },
      accept: (key: string) => {
        const entry = commitments.get(key);
        if (closed || stepping || !access(entry) || !entry) return rejectAutonomy("authority", key);
        sample(entities.get(entry.party.actor)!);
        const result = accept(entry, id);
        publish();
        return result;
      },
      withdraw: (key: string, reason: string) => {
        const entry = commitments.get(key);
        if (closed || stepping || !access(entry) || !entry || !reason.length)
          return rejectAutonomy("authority", key);
        const result = withdraw(entry, reason);
        publish();
        return result;
      },
      publishEvidence: (to: string, key: string) => {
        if (
          closed ||
          stepping ||
          !definition.sharing.some(
            (rule) => rule.from === id && rule.to === to && rule.facts.includes(key),
          )
        )
          return rejectAutonomy("authority", key);
        const record = actor.perception.privateEvidence(key);
        if (!record || record.expiresAt <= now() || record.invalid || record.value === undefined)
          return rejectAutonomy("stale", key);
        entities.get(to)!.perception.retain(record);
        publish();
        return record.id;
      },
      inspect: () => {
        if (closed) return rejectAutonomy("lifecycle", id);
        return immutable({
          tick: now(),
          id,
          binding: actor.perception.binding(),
          strategy: actor.strategy.id,
          goals: [...actor.goals.values()].map(({ id, goal, origin, phase, flight }) => ({
            id,
            definition: goal.id,
            origin,
            phase,
            run: flight?.id,
          })),
          beliefs: actor.perception.beliefs(now()),
          decisions: [...actor.decisions],
          commitments: [...commitments.values()].filter(access).map((entry) => ({
            id: entry.id,
            objective: entry.objective.id,
            party: entry.party.actor,
            awaiting: entry.awaiting,
            phase: entry.phase,
            deadline: entry.deadline,
            prior: entry.prior,
            goal: entry.goal,
          })),
          notifications: notifications.filter(({ commitment }) => {
            const entry = commitments.get(commitment);
            return access(entry) || entry?.objective.dependents?.includes(id);
          }),
        });
      },
      subscribe: (notify: () => void) => {
        const entry = { notify };
        if (!closed) observers.add(entry);
        return () => observers.delete(entry);
      },
    });
  }
  return {
    api: Object.freeze({
      agent,
      signal(input: unknown) {
        const decoded = decodeAutonomy(SignalSample, input, "signal");
        if (decoded instanceof AutonomyRejected) return decoded;
        if (closed || stepping || !sourcePorts.has(decoded.port))
          return rejectAutonomy("authority", decoded.port);
        const queued = pendingSignals.get(decoded.port) ?? [];
        const prior = queued.at(-1) ?? signals.get(decoded.port);
        if (
          decoded.at < now() ||
          (prior && (decoded.sequence <= prior.sequence || decoded.at < prior.at))
        )
          return rejectAutonomy("stale", decoded.port);
        if (decoded.at === now()) {
          signals.set(decoded.port, immutable(decoded));
          return;
        }
        if (queued.length >= 128) return rejectAutonomy("budget", decoded.port);
        queued.push(immutable(decoded));
        pendingSignals.set(decoded.port, queued);
      },
      approver: Object.freeze({
        pending: () => [...tickets.keys()].filter((candidate) => now() < candidate.expiresAt),
        confirm(ticket: Approval) {
          const entry = tickets.get(ticket);
          if (closed || stepping || !entry) return rejectAutonomy("authority", "approval");
          tickets.delete(ticket);
          const { actor, goal, action, evidence } = entry;
          sample(actor);
          if (
            now() >= ticket.expiresAt ||
            !isOpen(goal) ||
            goal.flight ||
            !canTravel(actor, action) ||
            !satisfies(action.requires, known(actor)) ||
            requiredEvidence(actor, action) !== evidence ||
            conflicts(action)
          )
            return rejectAutonomy("stale", ticket.id);
          const launched = launch(actor, action);
          if (launched instanceof OperationRejected) {
            deny(actor, goal, action, errorReasons(launched));
            publish();
            return launched;
          }
          goal.flight = launched;
          moveGoal(goal, "WORK");
          advance(actor, goal);
          publish();
          return launched.id;
        },
      }),
      step(at: unknown) {
        const next = decodeAutonomy(AutonomyTick, at, "tick");
        if (next instanceof AutonomyRejected) return next;
        if (closed || stepping || next <= tick) return rejectAutonomy("stale", "tick");
        tick = next;
        stepping = true;
        try {
          for (const [port, queued] of pendingSignals) {
            let count = 0;
            for (const message of queued) {
              if (message.at > tick) break;
              signals.set(port, message);
              count++;
            }
            queued.splice(0, count);
            if (!queued.length) pendingSignals.delete(port);
          }
          for (const actor of entities.values()) sample(actor);
          coordinate();
          for (const actor of entities.values()) adapt(actor);
          const schedule = [...entities.values()].flatMap((actor) =>
            [...actor.goals.values()].map((goal) => ({ actor, goal })),
          );
          schedule.sort(
            (a, b) =>
              b.goal.goal.priority - a.goal.goal.priority ||
              compareId(a.actor.definition.id, b.actor.definition.id) ||
              compareId(a.goal.goal.id, b.goal.goal.id),
          );
          for (const { actor, goal } of schedule) deliberate(actor, goal);
          publish();
          return tick;
        } finally {
          stepping = false;
        }
      },
    }),
    close: () => {
      closed = true;
      observers.clear();
      tickets.clear();
      for (const actor of entities.values()) {
        for (const goal of actor.goals.values()) {
          if (goal.flight) actor.port.interrupt(goal.flight.id);
        }
      }
      for (const entry of commitments.values()) {
        if (entry.phase === "withdrawing" && entry.compensation)
          entities.get(entry.party.actor)!.port.interrupt(entry.compensation.id);
      }
    },
  };
}

export const openAutonomy = (input: unknown, options: AutonomyOptions) =>
  Effect.acquireRelease(
    Effect.try({
      try: () => build(input, options),
      catch: () => rejectAutonomy("schema", "autonomy bindings"),
    }).pipe(
      Effect.flatMap((session) => {
        if (session instanceof AutonomyRejected) return Effect.fail(session);
        return Effect.succeed(session);
      }),
    ),
    (session) => Effect.sync(session.close),
  ).pipe(Effect.map(({ api }) => api));

export type AutonomySession = Effect.Success<ReturnType<typeof openAutonomy>>;
