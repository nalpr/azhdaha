import { Schema } from "effect";
import { AreaId, NodeId, RelationshipId, WorldId } from "./contracts";
import { AffineSchema, PointSchema } from "./spatial-affine";

/**
 * Semantic vocabulary shared by the authored document and the query engine.
 * Schemas and types only: no evaluation, no World access.
 */

const Key = Schema.NonEmptyString;

export const AuthoredAnchorSchema = Schema.Struct({
  id: Key,
  node: NodeId,
  scope: NodeId,
  point: PointSchema,
});
export const SemanticAnchorSchema = AuthoredAnchorSchema;
export type SemanticAnchor = typeof SemanticAnchorSchema.Type;

export const SelectionId = Key.pipe(Schema.brand("SelectionId"));
export type SelectionId = typeof SelectionId.Type;

export const SemanticBindingSchema = Schema.Literals(["exact", "name"]);
export type SemanticBinding = typeof SemanticBindingSchema.Type;

export const SemanticMappingSchema = Schema.Struct({ world: WorldId, matrix: AffineSchema });
export type SemanticMapping = typeof SemanticMappingSchema.Type;

export const NodeTargetSchema = Schema.Struct({
  kind: Schema.Literal("node"),
  world: WorldId,
  id: NodeId,
});
export const SelectionTargetSchema = Schema.Struct({
  kind: Schema.Literal("selection"),
  world: WorldId,
  id: SelectionId,
});

export const SemanticTargetSchema = Schema.Union([
  NodeTargetSchema,
  Schema.Struct({ kind: Schema.Literal("relationship"), world: WorldId, id: RelationshipId }),
  Schema.Struct({ kind: Schema.Literal("anchor"), world: WorldId, id: Key }),
  Schema.Struct({ kind: Schema.Literal("path"), world: WorldId, id: NodeId }),
  Schema.Struct({ kind: Schema.Literal("area"), world: WorldId, id: AreaId }),
]);
export type SemanticTarget = typeof SemanticTargetSchema.Type;
export type SemanticDependency = SemanticTarget | typeof SelectionTargetSchema.Type;
export type SemanticTargetKind = SemanticTarget["kind"];
export const semanticDependencyKey = ({ kind, world, id }: SemanticDependency) =>
  JSON.stringify([world, kind, id]);
export const semanticTargetKey = semanticDependencyKey;

export const SpatialOperationSchema = Schema.Literals([
  "near",
  "within",
  "intersects",
  "distance",
  "axis",
]);
export type SpatialOperation = typeof SpatialOperationSchema.Type;

export const SemanticIssueSchema = Schema.Union([
  Schema.Struct({
    kind: Schema.Literal("invalidated"),
    dependency: Schema.Union([SemanticTargetSchema, SelectionTargetSchema]),
  }),
  Schema.Struct({ kind: Schema.Literal("selection-cycle"), dependency: SelectionTargetSchema }),
  Schema.Struct({
    kind: Schema.Literals(["unsupported-geometry", "indeterminate-geometry"]),
    operation: SpatialOperationSchema,
    target: Schema.optionalKey(SemanticTargetSchema),
    operand: Schema.optionalKey(Schema.Literals(["point", "area", "path", "polygon"])),
  }),
  Schema.Struct({
    kind: Schema.Literals(["unmapped", "missing-world", "invalid-mapping", "duplicate-world"]),
    world: WorldId,
  }),
]);
export type SemanticIssue = typeof SemanticIssueSchema.Type;
