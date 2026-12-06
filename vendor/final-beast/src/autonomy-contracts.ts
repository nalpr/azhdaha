import { Effect, Schema } from "effect";
import { AreaId, NodeId, WorldId, OperationId, DefinitionVersion } from "./contracts";
import { OperationalQuerySchema } from "./operational-query";
import { SemanticQuerySchema } from "./semantic-query";
import { StageValuesSchema } from "./operation-contracts";

export const AutonomyId = Schema.NonEmptyString;
export const AutonomyTick = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0));
const Positive = Schema.Int.check(Schema.isGreaterThan(0));
const Confidence = Schema.Finite.check(Schema.isBetween({ minimum: 0, maximum: 1 }));
const Id = AutonomyId;
export const FactValue = Schema.Union([Schema.Boolean, Schema.Finite, Schema.String]);
export const Fact = Schema.Struct({ key: Id, value: FactValue });
export type Fact = typeof Fact.Type;
export const AutonomyScope = Schema.Struct({ worlds: Schema.Array(WorldId) });
export const AutonomyBinding = Schema.Union([
  Schema.Struct({ kind: Schema.Literals(["object", "group"]), world: WorldId, node: NodeId }),
  Schema.Struct({ kind: Schema.Literal("area"), world: WorldId, area: AreaId }),
  Schema.Struct({ kind: Schema.Literal("world"), world: WorldId }),
]);
const SourceFields = {
  id: Id,
  key: Id,
  ttl: Positive,
  trust: AutonomyTick,
  confidence: Confidence,
};
const Coverage = Schema.Literals(["complete", "partial"]);
const QueryTest = Schema.Struct({
  minimum: Positive,
  coverage: Coverage,
  matched: FactValue,
  unmatched: Schema.optionalKey(FactValue),
});
export const PerceptionSource = Schema.Union([
  Schema.Struct({
    ...SourceFields,
    kind: Schema.Literal("spatial"),
    scope: AutonomyScope,
    query: SemanticQuerySchema,
    test: QueryTest,
  }),
  Schema.Struct({
    ...SourceFields,
    kind: Schema.Literal("operational"),
    scope: AutonomyScope,
    query: OperationalQuerySchema,
    test: QueryTest,
  }),
  Schema.Struct({ ...SourceFields, kind: Schema.Literal("signal"), port: Id }),
]);
export type PerceptionSource = typeof PerceptionSource.Type;
export const SignalSample = Schema.Struct({
  port: Id,
  value: FactValue,
  at: AutonomyTick,
  revision: AutonomyTick,
  sequence: AutonomyTick,
});
export type SignalSample = typeof SignalSample.Type;
export const Action = Schema.Struct({
  id: Id,
  definition: Schema.Struct({ id: OperationId, version: DefinitionVersion }),
  input: StageValuesSchema,
  requires: Schema.Array(Fact),
  predicts: Schema.Array(Fact),
  cost: Positive,
  ticks: Positive,
  claims: Schema.Array(Id),
  admission: Schema.Literals(["automatic", "approval"]),
  spatial: Schema.optionalKey(Schema.Boolean),
  travel: Schema.optionalKey(
    Schema.Struct({
      from: Id,
      to: Id,
      clearance: Positive,
      capability: Id,
      risk: AutonomyTick,
    }),
  ),
});
export type Action = typeof Action.Type;
export const Goal = Schema.Struct({
  id: Id,
  priority: AutonomyTick,
  complete: Schema.NonEmptyArray(Fact),
  actions: Schema.Array(Id),
  derives: Schema.Array(Id),
  spatial: Schema.optionalKey(Schema.Boolean),
});
export type Goal = typeof Goal.Type;
export const Horizon = Schema.Struct({
  actions: Positive.pipe(Schema.withDecodingDefaultKey(Effect.succeed(4))),
  ticks: Positive.pipe(Schema.withDecodingDefaultKey(Effect.succeed(8))),
  expansions: Positive.pipe(Schema.withDecodingDefaultKey(Effect.succeed(64))),
  replans: Positive.pipe(Schema.withDecodingDefaultKey(Effect.succeed(1))),
});
export type Horizon = typeof Horizon.Type;
export const defaultHorizon: Horizon = Object.freeze({
  actions: 4,
  ticks: 8,
  expansions: 64,
  replans: 1,
});
export const Adaptation = Schema.Struct({
  next: Id,
  window: Positive.pipe(Schema.withDecodingDefaultKey(Effect.succeed(4))),
  denials: Positive.pipe(Schema.withDecodingDefaultKey(Effect.succeed(2))),
  cooldown: Positive.pipe(Schema.withDecodingDefaultKey(Effect.succeed(4))),
});
export const Uncertainty = Schema.Struct({
  minimum: Confidence,
  below: Schema.Literals(["gather", "defer", "assist"]),
});
export const AutonomousEntity = Schema.Struct({
  id: Id,
  binding: Schema.optionalKey(AutonomyBinding),
  width: Schema.optionalKey(Positive),
  capabilities: Schema.Array(Id),
  goals: Schema.Array(Goal),
  assignable: Schema.Array(Id),
  actions: Schema.Array(Action),
  sources: Schema.Array(PerceptionSource),
  strategy: Id,
  horizon: Schema.optionalKey(Horizon),
  adaptation: Schema.optionalKey(Adaptation),
  uncertainty: Uncertainty,
});
export type AutonomousEntity = typeof AutonomousEntity.Type;
const Objective = Schema.Struct({
  id: Id,
  coordinator: Id,
  participants: Schema.NonEmptyArray(
    Schema.Struct({
      actor: Id,
      goal: Id,
      eligibility: Schema.Array(Fact),
      compensate: Schema.optionalKey(Id),
      compensatedWhen: Schema.optionalKey(Schema.NonEmptyArray(Fact)),
    }),
  ),
  dependents: Schema.optionalKey(Schema.Array(Id)),
  expiresAfter: Positive,
  automatic: Schema.optionalKey(Schema.Boolean),
});
export type Objective = typeof Objective.Type;
export const AutonomyDefinition = Schema.Struct({
  entities: Schema.NonEmptyArray(AutonomousEntity),
  objectives: Schema.Array(Objective),
  sharing: Schema.Array(Schema.Struct({ from: Id, to: Id, facts: Schema.NonEmptyArray(Id) })),
  approvalTtl: Positive,
});
export type AutonomyDefinition = typeof AutonomyDefinition.Type;

export class AutonomyRejected extends Schema.TaggedError<
  AutonomyRejected,
  { readonly brand: unique symbol }
>()("AutonomyRejected", {
  reason: Schema.Literals([
    "schema",
    "identity",
    "authority",
    "lifecycle",
    "stale",
    "strategy",
    "budget",
  ]),
  subject: Id,
}) {}
export const rejectAutonomy = (reason: AutonomyRejected["reason"], subject: string) =>
  new AutonomyRejected({ reason, subject });

export function decodeAutonomy<S extends Schema.ConstraintDecoder<unknown, never>>(
  schema: S,
  input: unknown,
  subject: string,
): S["Type"] | AutonomyRejected {
  const decoded = Schema.decodeUnknownResult(schema)(input, { onExcessProperty: "error" });
  if (decoded._tag === "Success") return decoded.success;
  return rejectAutonomy("schema", subject);
}
