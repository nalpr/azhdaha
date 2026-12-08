import { Schema } from "effect";
import type { WorldId } from "./contracts";
import type { Holding, Reservation, Shipment, Store } from "./resources";
import { distinctMembers, excludeMembers, intersectMembers } from "./semantic-set";
import type { SemanticIssue } from "./semantic-records";

const Kind = Schema.Literals(["store", "holding", "reservation", "shipment", "run"]);
const Id = Schema.NonEmptyString;
const Leaf = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("all") }),
  Schema.Struct({ kind: Schema.Literal("target-kind"), target: Kind }),
  Schema.Struct({ kind: Schema.Literal("identity"), target: Kind, id: Id }),
  Schema.Struct({ kind: Schema.Literal("store"), id: Id }),
  Schema.Struct({ kind: Schema.Literal("resource"), id: Id }),
  Schema.Struct({ kind: Schema.Literal("phase"), value: Id }),
  Schema.Struct({
    kind: Schema.Literal("available"),
    atLeast: Schema.String.check(Schema.isPattern(/^[1-9][0-9]*$/)),
  }),
  Schema.Struct({ kind: Schema.Literal("bound-to"), query: Schema.Unknown }),
]);
type ExpressionOf<L> =
  | L
  | Readonly<{ kind: "union" | "intersection"; terms: readonly ExpressionOf<L>[] }>
  | Readonly<{ kind: "exclude"; from: ExpressionOf<L>; without: ExpressionOf<L> }>;
type Expression = ExpressionOf<typeof Leaf.Type>;
const ExpressionSchema: Schema.Codec<Expression, ExpressionOf<typeof Leaf.Encoded>> = Schema.Union([
  Leaf,
  Schema.Struct({
    kind: Schema.Literals(["union", "intersection"]),
    terms: Schema.NonEmptyArray(Schema.suspend(() => ExpressionSchema)),
  }),
  Schema.Struct({
    kind: Schema.Literal("exclude"),
    from: Schema.suspend(() => ExpressionSchema),
    without: Schema.suspend(() => ExpressionSchema),
  }),
]);
export const OperationalQuerySchema = Schema.Struct({
  where: ExpressionSchema,
  order: Schema.optionalKey(Schema.Literal("identity")),
});
const decode = Schema.decodeUnknownResult(OperationalQuerySchema);
export type OperationalQuery = typeof OperationalQuerySchema.Type;
export type OperationalTarget = Readonly<{ kind: typeof Kind.Type; id: string }>;
type StoreBinding = NonNullable<Store["binding"]>;
export type OperationalRunRead = Readonly<{
  definition: Readonly<{ id: string; version: number }>;
  alternative: string;
  phase: string;
  stage?: string;
  completed: readonly string[];
  blockers: readonly Readonly<{ kind: string; subject: string; cause?: string }>[];
  provenance: readonly Readonly<{ stage: string; tick: number; revision: number }>[];
  forecast?: Readonly<
    { kind: "bounded"; earliest: number; latest: number } | { kind: "unknown"; cause: string }
  >;
}>;
type Details =
  | { kind: "store"; value: Store }
  | { kind: "holding"; value: Holding }
  | { kind: "reservation"; value: Reservation }
  | { kind: "shipment"; value: Shipment }
  | { kind: "run"; value: OperationalRunRead };
export type OperationalMember = Readonly<{
  id: string;
  stores: readonly string[];
  phase?: string;
  available?: string;
  binding?: StoreBinding;
}> &
  Readonly<Details>;
export type OperationalView = Readonly<{
  revision: number;
  worlds?: readonly Readonly<{ world: WorldId; revision?: number; tick?: number }>[];
  /** Read-authority identity. Never supplied by authored data. */
  lineage: object;
  members: readonly OperationalMember[];
}>;
export type OperationalResult = Readonly<{
  members: readonly OperationalMember[];
  issues: readonly SemanticIssue[];
  sources?: Readonly<{
    revision: number;
    worlds: readonly Readonly<{ world: WorldId; revision?: number; tick?: number }>[];
  }>;
}>;
/** The read facts an operational projection needs; the spatial query supplies the rest. */
export type OperationalRead = Readonly<{
  worlds: readonly Readonly<{
    document: Readonly<{ id: WorldId }>;
    revision?: number;
    tick?: number;
  }>[];
  mappings?: unknown;
  missingWorlds?: readonly WorldId[];
  operational?: OperationalView;
}>;
/** The spatial half, kept structural so this module does not depend on its compiler. */
export type CompiledSpatialQuery<View> = Readonly<{
  evaluate: (view: View) => Readonly<{
    members: readonly Readonly<{ kind: string; id: string; world: string }>[];
    issues: readonly SemanticIssue[];
  }>;
  bind: (view: View) => (next: View) => Readonly<{
    members: readonly Readonly<{ kind: string; id: string; world: string }>[];
    issues: readonly SemanticIssue[];
  }>;
}>;
export type CompiledOperationalQuery<View extends OperationalRead = OperationalRead> = Readonly<{
  scope: "operational";
  evaluate: (view: View) => OperationalResult;
  bind: (view: View) => (next: View) => OperationalResult;
}>;
const captures = new WeakMap<OperationalResult, OperationalRead>();
export function operationalResultMatches<View extends OperationalRead>(
  result: OperationalResult,
  view: View,
) {
  const source = captures.get(result);
  return (
    !!source &&
    source.operational === view.operational &&
    source.worlds.length === view.worlds.length &&
    source.worlds.every((world, index) => world === view.worlds[index]) &&
    JSON.stringify(source.mappings) === JSON.stringify(view.mappings) &&
    JSON.stringify(source.missingWorlds) === JSON.stringify(view.missingWorlds)
  );
}
export const operationalKey = ({ kind, id }: OperationalTarget) => JSON.stringify([kind, id]);

type Evaluation<View extends OperationalRead = OperationalRead> = Readonly<{
  view: View;
  members: readonly OperationalMember[];
  issues: SemanticIssue[];
  absent: ReadonlySet<string>;
}>;
type Plan<View extends OperationalRead> = (
  evaluation: Evaluation<View>,
) => readonly OperationalMember[];
type CompileSpatial<View> = (query: unknown) => CompiledSpatialQuery<View> | undefined;

export function compileOperationalQuery<View extends OperationalRead>(
  source: unknown,
  compileSpatial: CompileSpatial<View>,
): CompiledOperationalQuery<View> | undefined {
  const decoded = decode(source, { onExcessProperty: "error" });
  if (decoded._tag === "Failure") return;
  const exact = new Set<string>();
  let invalid = false;
  function compile(expression: Expression): Plan<View> {
    switch (expression.kind) {
      case "all":
        return ({ members }) => members;
      case "identity": {
        const key = operationalKey({ kind: expression.target, id: expression.id });
        exact.add(key);
        return ({ members, absent }) => {
          if (absent.has(key)) return [];
          return members.filter((member) => operationalKey(member) === key);
        };
      }
      case "target-kind":
        return ({ members }) => members.filter(({ kind }) => kind === expression.target);
      case "store":
        return ({ members }) => members.filter(({ stores }) => stores.includes(expression.id));
      case "resource":
        return ({ members }) =>
          members.filter(
            (member) => member.kind === "holding" && member.value.resource === expression.id,
          );
      case "phase":
        return ({ members }) => members.filter(({ phase }) => phase === expression.value);
      case "available": {
        const minimum = BigInt(expression.atLeast);
        return ({ members }) =>
          members.filter(
            ({ available }) => available !== undefined && BigInt(available) >= minimum,
          );
      }
      case "bound-to": {
        const query = compileSpatial(expression.query);
        if (!query) {
          invalid = true;
          return () => [];
        }
        return ({ view, members, issues }) => {
          const result = query.evaluate(view);
          issues.push(...result.issues);
          if (result.issues.length) return [];
          const locations = new Set(
            result.members.flatMap(({ kind, world, id }) => {
              if (kind === "node") return [JSON.stringify([world, id])];
              return [];
            }),
          );
          return members.filter(
            ({ binding }) =>
              !!binding && locations.has(JSON.stringify([binding.world, binding.node])),
          );
        };
      }
      case "union": {
        const parts = expression.terms.map(compile);
        return (evaluation) => parts.flatMap((part) => part(evaluation));
      }
      case "intersection": {
        const [first, ...others] = expression.terms.map(compile);
        return (evaluation) =>
          intersectMembers(
            first?.(evaluation) ?? [],
            others.map((part) => part(evaluation)),
            operationalKey,
          );
      }
      case "exclude": {
        const from = compile(expression.from);
        const without = compile(expression.without);
        return (evaluation) => {
          const count = evaluation.issues.length;
          const excluded = new Set(without(evaluation).map(operationalKey));
          if (evaluation.issues.length !== count) return [];
          return excludeMembers(from(evaluation), excluded, operationalKey);
        };
      }
    }
  }
  const plan = compile(decoded.success.where);
  if (invalid) return;
  const evaluate = (
    view: View,
    absent: ReadonlySet<string>,
    lineage?: object,
  ): OperationalResult => {
    const cut = view.operational;
    if (!cut || (lineage && lineage !== cut.lineage)) return { members: [], issues: [] };
    const issues: SemanticIssue[] = [];
    let members = distinctMembers(
      plan({ view, issues, absent, members: cut.members }),
      operationalKey,
    );
    if (decoded.success.order === "identity")
      members = [...members].sort((a, b) => {
        const left = operationalKey(a);
        const right = operationalKey(b);
        if (left < right) return -1;
        return Number(left > right);
      });
    const result = Object.freeze({
      members: Object.freeze(members),
      issues: Object.freeze(issues),
      sources: Object.freeze({
        revision: cut.revision,
        worlds: mergeWorldSources(cut, view),
      }),
    });
    captures.set(result, view);
    return result;
  };
  return Object.freeze({
    scope: "operational",
    evaluate: (view) => evaluate(view, new Set()),
    bind: (view) => {
      const keys = new Set(view.operational?.members.map(operationalKey));
      const absent = new Set([...exact].filter((key) => !keys.has(key)));
      return (next) => evaluate(next, absent, view.operational?.lineage);
    },
  });
}

function mergeWorldSources(cut: OperationalView, view: OperationalRead) {
  const sources = new Map((cut.worlds ?? []).map((source) => [source.world, source]));
  for (const { document, revision, tick } of view.worlds)
    sources.set(document.id, Object.freeze({ world: document.id, revision, tick }));
  return Object.freeze([...sources.values()]);
}
