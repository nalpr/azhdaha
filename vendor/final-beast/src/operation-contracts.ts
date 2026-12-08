import { Effect, Schema } from "effect";
import { GrantSchema } from "./authoring-grant";
import { DefinitionVersion, OperationId, WorldId } from "./contracts";
import { compileDependencyEvaluation } from "./dependency-evaluation";
import { OperationalQuerySchema } from "./operational-query";
import { ResourceAccessSchema, ResourceCommandSchema, ResourceLedgerSchema } from "./resources";
import { SemanticQuerySchema } from "./semantic-query";
import { PointSchema } from "./spatial-affine";
import { AuthoringEditSchema } from "./world-construction";

const Id = Schema.NonEmptyString;
const Count = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0));
const Positive = Schema.Int.check(Schema.isGreaterThan(0));
const Value = Schema.Union([Schema.String, Schema.Boolean, Schema.Finite]);
const ValueType = Schema.Literals(["string", "boolean", "number"]);
const Shape = Schema.Record(Id, ValueType);
export const StageValuesSchema = Schema.Record(Id, Value);
export type StageValues = typeof StageValuesSchema.Type;
const Ref = Schema.Struct({ id: OperationId, version: DefinitionVersion });
export type OperationRef = typeof Ref.Type;
export const operationKey = ({ id, version }: OperationRef) => JSON.stringify([id, version]);

const Operand = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("literal"), value: Value }),
  Schema.Struct({ kind: Schema.Literal("input"), field: Id }),
  Schema.Struct({ kind: Schema.Literal("child"), stage: Id, child: Id, field: Id }),
  Schema.Struct({ kind: Schema.Literal("receipt"), field: Id }),
]);
export type OperationOperand = typeof Operand.Type;
const Arguments = Schema.Record(Id, Operand);
const Leaf = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("elapsed"), atLeast: Count }),
  Schema.Struct({ kind: Schema.Literal("signal"), port: Id, value: Schema.optionalKey(Value) }),
  Schema.Struct({
    kind: Schema.Literal("spatial"),
    worlds: Schema.NonEmptyArray(WorldId),
    query: SemanticQuerySchema,
    minimum: Count,
    maximum: Schema.optionalKey(Count),
  }),
  Schema.Struct({
    kind: Schema.Literal("operational"),
    query: OperationalQuerySchema,
    minimum: Count,
    maximum: Schema.optionalKey(Count),
  }),
  Schema.Struct({ kind: Schema.Literal("step"), id: Id }),
  Schema.Struct({ kind: Schema.Literal("equals"), left: Operand, right: Operand }),
]);
type Logic<L> =
  | L
  | Readonly<{ kind: "all" | "any"; terms: readonly Logic<L>[] }>
  | Readonly<{ kind: "not"; term: Logic<L> }>;
export type Readiness = Logic<typeof Leaf.Type>;
const ReadinessSchema: Schema.Codec<Readiness, Logic<typeof Leaf.Encoded>> = Schema.Union([
  Leaf,
  Schema.Struct({
    kind: Schema.Literals(["all", "any"]),
    terms: Schema.NonEmptyArray(Schema.suspend(() => ReadinessSchema)),
  }),
  Schema.Struct({ kind: Schema.Literal("not"), term: Schema.suspend(() => ReadinessSchema) }),
]);
const Monitor = Schema.Struct({
  id: Id,
  condition: ReadinessSchema,
  cadence: Schema.Literals(["entry", "pending"]),
  onLoss: Schema.Union([
    Schema.Struct({ kind: Schema.Literals(["wait", "pause", "abort"]) }),
    Schema.Struct({ kind: Schema.Literal("switch"), alternative: Id }),
  ]),
});
const Child = Schema.Struct({
  id: Id,
  definition: Ref,
  input: Arguments,
  result: Schema.Literals(["required", "independent"]),
  lifetime: Schema.Literals(["with-parent", "independent"]),
  budget: Positive,
  definitionScope: Schema.Array(Ref),
  stores: Schema.Array(Id),
  worlds: Schema.Array(WorldId),
  effects: Schema.Array(Id),
});
const External = Schema.Struct({
  binding: Id,
  input: Arguments,
  result: Shape,
  compensation: Schema.optionalKey(Id),
});
export const StageSchema = Schema.Struct({
  id: Id,
  after: Schema.Array(Id),
  monitors: Schema.Array(Monitor),
  resources: Schema.Array(ResourceCommandSchema),
  worlds: Schema.Array(
    Schema.Struct({ world: WorldId, edits: Schema.NonEmptyArray(AuthoringEditSchema) }),
  ),
  children: Schema.Array(Child),
  translation: Schema.optionalKey(Schema.Struct({ from: PointSchema, to: PointSchema })),
  external: Schema.optionalKey(External),
  result: Arguments,
});
const Alternative = Schema.Struct({
  id: Id,
  cost: Count,
  when: Schema.optionalKey(ReadinessSchema),
  completion: Schema.optionalKey(ReadinessSchema),
  stages: Schema.NonEmptyArray(StageSchema),
});
const Switch = Schema.Struct({ from: Id, to: Id, completed: Schema.Record(Id, Id) });
export const OperationalDefinitionSchema = Schema.Struct({
  id: OperationId,
  version: DefinitionVersion,
  input: Shape,
  output: Shape,
  selection: Schema.Literals(["lowest-cost", "declared-order"]),
  alternatives: Schema.NonEmptyArray(Alternative),
  switches: Schema.Array(Switch),
});
export const OperationGrantSchema = Schema.Struct({
  resources: ResourceAccessSchema,
  readWorlds: Schema.Array(WorldId),
  authoring: Schema.Array(GrantSchema),
  definitions: Schema.Array(Ref),
  effects: Schema.Array(Id),
  steps: Positive,
  depth: Count,
});
export const SignalEvidenceSchema = Schema.Struct({
  id: Id,
  port: Id,
  at: Count,
  value: Schema.optionalKey(Value),
});
export const BlockerSchema = Schema.Struct({
  kind: Schema.Literals([
    "condition",
    "unknown",
    "child",
    "external",
    "resource",
    "world",
    "authority",
    "budget",
    "binding",
  ]),
  subject: Id,
  cause: Schema.optionalKey(Id),
});
export type OperationBlocker = typeof BlockerSchema.Type;
export const ReceiptSchema = Schema.Struct({
  id: Id,
  binding: Id,
  run: Id,
  stage: Id,
  state: Schema.Literals(["intent", "done", "unknown", "compensated"]),
  output: StageValuesSchema,
});
export type Receipt = typeof ReceiptSchema.Type;
export const ExternalIntentSchema = Schema.Struct({
  id: Id,
  binding: Id,
  run: Id,
  stage: Id,
  input: StageValuesSchema,
  compensates: Schema.optionalKey(Id),
});
export type ExternalIntent = typeof ExternalIntentSchema.Type;
const Result = Schema.Struct({
  stage: Id,
  tick: Count,
  revision: Count,
  ledgerRevision: Count,
  origin: Schema.Struct({ definition: Ref, alternative: Id, stage: Id }),
  worlds: Schema.Array(Schema.Struct({ world: WorldId, revision: Count })),
  stores: Schema.Array(Schema.Struct({ id: Id, revision: Count })),
  values: StageValuesSchema,
  receipt: Schema.optionalKey(Id),
});
export const RunPhase = Schema.Literals([
  "running",
  "blocked",
  "paused",
  "external",
  "completed",
  "interrupted",
]);
export type RunPhase = typeof RunPhase.Type;
const Link = Schema.Struct({ stage: Id, key: Id, run: Id });
export const RunSchema = Schema.Struct({
  id: Id,
  definition: Ref,
  principal: Id,
  authority: Id,
  input: StageValuesSchema,
  alternative: Id,
  phase: RunPhase,
  startedAt: Count,
  remaining: Count,
  depth: Count,
  results: Schema.Array(Result),
  blockers: Schema.Array(BlockerSchema),
  children: Schema.Array(Link),
  parent: Schema.optionalKey(Id),
  output: StageValuesSchema,
  intent: Schema.optionalKey(ExternalIntentSchema),
});
export const OperationalStateSchema = Schema.Struct({
  tick: Count,
  revision: Count,
  ledgerRevision: Count,
  storeRevisions: Schema.Record(Id, Count),
  ledger: ResourceLedgerSchema,
  runs: Schema.Array(RunSchema),
  signals: Schema.Array(SignalEvidenceSchema),
  receipts: Schema.Array(ReceiptSchema),
});
export const AdmissionSchema = Schema.Struct({
  id: Id,
  definition: Ref,
  input: StageValuesSchema,
  alternative: Schema.optionalKey(Id),
});
export const MigrationSchema = Schema.Struct({
  run: Id,
  to: Ref,
  alternative: Id,
  input: StageValuesSchema,
  completed: Schema.Record(Id, Id),
});
export type OperationalDefinition = typeof OperationalDefinitionSchema.Type;
export type OperationAlternative = typeof Alternative.Type;
export type OperationStage = typeof StageSchema.Type;
export type OperationChild = typeof Child.Type;
export type OperationGrant = typeof OperationGrantSchema.Type;
export type SignalEvidence = typeof SignalEvidenceSchema.Type;
export type Run = typeof RunSchema.Type;
export type StageResult = typeof Result.Type;
export type OperationalState = typeof OperationalStateSchema.Type;
export type AdmissionInput = typeof AdmissionSchema.Type;

export class OperationRejected extends Schema.TaggedError<
  OperationRejected,
  { readonly brand: unique symbol }
>()("OperationRejected", {
  reason: Schema.Literals([
    "schema",
    "definition",
    "input",
    "authority",
    "stale",
    "blocked",
    "identity",
    "lifecycle",
    "binding",
    "checkpoint",
    "migration",
  ]),
  subject: Id,
  blockers: Schema.optionalKey(Schema.Array(BlockerSchema)),
}) {}

export const operationRejection = (
  reason: OperationRejected["reason"],
  subject: string,
  blockers?: readonly OperationBlocker[],
) => new OperationRejected({ reason, subject, ...(blockers && { blockers }) });

export function matchesValues(values: StageValues, shape: typeof Shape.Type) {
  return (
    Object.keys(values).length === Object.keys(shape).length &&
    Object.entries(shape).every(
      ([key, type]) => Object.hasOwn(values, key) && typeof values[key] === type,
    )
  );
}

const decode = Schema.decodeUnknownResult(Schema.Array(OperationalDefinitionSchema));
export type OperationLibrary = ReadonlyMap<string, OperationalDefinition>;

function orderedStages(alternative: OperationAlternative) {
  const stages = new Map(alternative.stages.map((stage) => [stage.id, stage]));
  if (
    stages.size !== alternative.stages.length ||
    alternative.stages.some(({ after }) => after.some((id) => !stages.has(id)))
  )
    return operationRejection("definition", alternative.id);
  // SAFETY: pure compile at construction time; no services, and failure is returned as a Result.
  const compiled = Effect.runSync(
    Effect.result(
      compileDependencyEvaluation({
        operations: alternative.stages.map(({ id, after }) => ({ id, reads: after, writes: [id] })),
      }),
    ),
  );
  if (compiled._tag === "Failure")
    return operationRejection("definition", alternative.id, [
      { kind: "condition", subject: alternative.id, cause: compiled.failure.reason },
    ]);
  return compiled.success.order.map(({ id }) => stages.get(id)!);
}

function childDefinitions(definition: OperationalDefinition) {
  return definition.alternatives.flatMap(({ stages }) =>
    stages.flatMap(({ children }) => children.map(({ definition: child }) => operationKey(child))),
  );
}

function validatePorts(
  library: OperationLibrary,
  definition: OperationalDefinition,
  alternative: OperationAlternative,
) {
  const stages = new Map(alternative.stages.map((stage) => [stage.id, stage]));
  const outputs = new Map<string, typeof ValueType.Type>();
  const operandType = (operand: OperationOperand, stage: OperationStage, receipt: boolean) => {
    switch (operand.kind) {
      case "literal": {
        const type = typeof operand.value;
        if (type === "string" || type === "number" || type === "boolean") return type;
        return;
      }
      case "input":
        return definition.input[operand.field];
      case "receipt":
        if (receipt) return stage.external?.result[operand.field];
        return;
      case "child": {
        const source = stages.get(operand.stage);
        const child = source?.children.find(({ id }) => id === operand.child);
        if (
          !child ||
          child.result !== "required" ||
          (operand.stage !== stage.id && !stage.after.includes(operand.stage))
        )
          return;
        return library.get(operationKey(child.definition))?.output[operand.field];
      }
    }
  };
  for (const stage of alternative.stages) {
    for (const [field, operand] of Object.entries(stage.result)) {
      const type = operandType(operand, stage, true);
      if (!type || outputs.has(field)) return operationRejection("definition", stage.id);
      outputs.set(field, type);
    }
    if (
      stage.external &&
      Object.values(stage.external.input).some((operand) => !operandType(operand, stage, false))
    )
      return operationRejection("definition", stage.id);
    for (const child of stage.children) {
      const input = library.get(operationKey(child.definition))?.input;
      if (
        !input ||
        Object.keys(input).length !== Object.keys(child.input).length ||
        Object.entries(child.input).some(
          ([field, operand]) =>
            (operand.kind === "child" && operand.stage === stage.id) ||
            !input[field] ||
            input[field] !== operandType(operand, stage, false),
        )
      )
        return operationRejection("definition", child.id);
    }
  }
  if (Object.entries(definition.output).some(([field, type]) => outputs.get(field) !== type))
    return operationRejection("definition", alternative.id);
}

export function compileOperations(input: unknown): OperationLibrary | OperationRejected {
  const decoded = decode(input, { onExcessProperty: "error" });
  if (decoded._tag === "Failure") return operationRejection("schema", "operation library");
  const entries = new Map<string, OperationalDefinition>();
  for (const definition of decoded.success) {
    const key = operationKey(definition);
    const alternatives = new Map<string, OperationAlternative>();
    if (entries.has(key)) return operationRejection("identity", key);
    for (const alternative of definition.alternatives) {
      if (alternatives.has(alternative.id)) return operationRejection("identity", alternative.id);
      const stages = orderedStages(alternative);
      if (stages instanceof OperationRejected) return stages;
      for (const stage of stages) {
        if (stage.translation) {
          const driver = stage.worlds[0]?.edits[0];
          if (
            stage.worlds.length !== 1 ||
            stage.worlds[0]?.edits.length !== 1 ||
            driver?.kind !== "move" ||
            !driver.edit.translate ||
            Object.keys(driver.edit).length !== 1 ||
            stage.external ||
            stage.children.length
          )
            return operationRejection("definition", stage.id);
        }
        if (
          new Set(stage.children.map(({ id }) => id)).size !== stage.children.length ||
          new Set(stage.monitors.map(({ id }) => id)).size !== stage.monitors.length ||
          stage.monitors.some(
            ({ onLoss }) =>
              onLoss.kind === "switch" &&
              !definition.switches.some(
                ({ from, to }) => from === alternative.id && to === onLoss.alternative,
              ),
          )
        )
          return operationRejection("definition", stage.id);
      }
      const [first, ...rest] = stages;
      if (!first) return operationRejection("definition", alternative.id);
      alternatives.set(alternative.id, { ...alternative, stages: [first, ...rest] });
    }
    const [first, ...rest] = alternatives.values();
    if (!first) return operationRejection("definition", key);
    for (const rule of definition.switches) {
      const from = alternatives.get(rule.from);
      const to = alternatives.get(rule.to);
      if (
        !from ||
        !to ||
        from === to ||
        Object.entries(rule.completed).some(
          ([a, b]) =>
            !from.stages.some(({ id }) => id === a) || !to.stages.some(({ id }) => id === b),
        )
      )
        return operationRejection("definition", key);
    }
    entries.set(key, { ...definition, alternatives: [first, ...rest] });
  }
  const graph = [];
  for (const [id, definition] of entries) {
    const children = [...new Set(childDefinitions(definition))];
    for (const key of children) if (!entries.has(key)) return operationRejection("definition", key);
    for (const alternative of definition.alternatives) {
      const invalid = validatePorts(entries, definition, alternative);
      if (invalid) return invalid;
    }
    graph.push({ id, reads: children, writes: [id] });
  }
  // SAFETY: pure compile at construction time; no services, and failure is returned as a Result.
  const schedule = Effect.runSync(
    Effect.result(compileDependencyEvaluation({ operations: graph })),
  );
  if (schedule._tag === "Failure")
    return operationRejection("definition", "operation composition", [
      { kind: "condition", subject: "operation composition", cause: schedule.failure.reason },
    ]);
  return entries;
}
