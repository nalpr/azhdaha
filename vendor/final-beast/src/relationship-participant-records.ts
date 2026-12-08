import { Schema } from "effect";
import { NodeId, RelationshipId, Revision, WorldId } from "./contracts";
import { SpatialAnchor } from "./construction-records";
import {
  SelectionId,
  SemanticBindingSchema,
  SemanticMappingSchema,
  SemanticTargetSchema,
} from "./semantic-records";

/**
 * The authored participant record of one relationship. Schema only: binding,
 * invalidation and evaluation live in `relationship-participants`.
 */
/** The existing edge remains the last validated participants and parameters. */
export class RelationshipParticipants extends Schema.Class<
  RelationshipParticipants,
  { readonly brand: unique symbol }
>("FinalBeast/RelationshipParticipants")({
  relationship: RelationshipId,
  referenceEpoch: Schema.optionalKey(Revision),
  selection: Schema.Struct({
    world: WorldId,
    id: SelectionId,
    binding: Schema.optionalKey(SemanticBindingSchema),
    invalidated: Schema.optionalKey(Schema.Literal(true)),
  }),
  bindings: Schema.Array(
    Schema.Struct({
      target: SemanticTargetSchema,
      anchor: SpatialAnchor,
      binding: Schema.optionalKey(SemanticBindingSchema),
      invalidated: Schema.optionalKey(Schema.Literal(true)),
    }),
  ),
  mappings: Schema.optionalKey(Schema.Array(SemanticMappingSchema)),
  retain: Schema.optionalKey(Schema.Array(NodeId)),
}) {}
