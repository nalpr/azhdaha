import { Schema } from "effect";
import {
  NodeId,
  OperationId,
  Revision,
  WorldId,
  WorldPermission,
  type InstanceId,
} from "./contracts";
import { AuthoringEditSchema, type Construction, type EditFootprint } from "./world-construction";
import type { WorldRejected } from "./world-document";

/**
 * Authoring vocabulary shared by the service and its review ticket.
 * Types and schemas only: no staging, no authority, no review lifecycle.
 */

export const AuthoringEditsSchema = Schema.Array(AuthoringEditSchema).check(Schema.isMinLength(1));
export const WorldChangeSchema = Schema.Struct({ world: WorldId, edits: AuthoringEditsSchema });
export const WorldChangesSchema = Schema.Array(WorldChangeSchema).check(Schema.isMinLength(1));
export type AuthoringWorldChange = typeof WorldChangeSchema.Type;

export class Invocation extends Schema.TaggedClass<Invocation, { readonly brand: unique symbol }>()(
  "FinalBeast/Authoring/Invocation",
  {
    definition: OperationId,
    version: Schema.Literal(1),
    world: WorldId,
    revision: Revision,
  },
) {}

export type StepEffect = Readonly<{
  intent: string;
  changed: readonly NodeId[];
  indirect: readonly NodeId[];
  world: readonly WorldPermission[];
  instances: readonly InstanceId[];
}>;

export type WorldReviewView = Readonly<{
  world: WorldId;
  revision: Revision;
  view: Construction;
  footprint: readonly EditFootprint[];
}>;

export const candidateBrand: unique symbol = Symbol("FinalBeast/Authoring/Candidate");
/** Inspectable proposal, not publication authority. */
export type Candidate = Readonly<{
  invocation: Invocation;
  preview: Construction;
  steps: readonly StepEffect[];
  worlds: readonly WorldReviewView[];
  readonly [candidateBrand]: "Candidate";
}>;

export type ViewProposal = Readonly<{
  view: Construction;
  worlds: readonly WorldReviewView[];
  publish: () => WorldRejected | undefined;
  discard: () => void;
}>;
