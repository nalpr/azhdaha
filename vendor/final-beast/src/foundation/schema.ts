import { Schema } from "effect";
import { NodeId, WorldId } from "../contracts";
import { AuthoringEditSchema } from "../world-construction";
import { WorldDocumentSchema } from "../world-document";
import { ExampleSchema, HighlightSelection, LegacyExampleSchema } from "./example";

export const PortableViewSchema = Schema.Struct({
  world: WorldId,
  x: Schema.Finite,
  y: Schema.Finite,
  zoom: Schema.Finite,
});
export type PortableView = typeof PortableViewSchema.Type;

/** A portable personal file. World v2 documents remain unchanged inside it. */
export const PortableWorldSchema = Schema.Struct({
  version: Schema.Literal(1),
  worlds: Schema.Array(WorldDocumentSchema),
  view: Schema.optionalKey(PortableViewSchema),
  example: Schema.optionalKey(ExampleSchema),
  /** Read-only compatibility for files written before the Example was named. */
  atlas: Schema.optionalKey(LegacyExampleSchema),
});
export type PortableWorld = typeof PortableWorldSchema.Type;

export const LensFields = {
  x: Schema.Finite,
  y: Schema.Finite,
  zoom: Schema.Finite,
  width: Schema.Finite,
  height: Schema.Finite,
};
export const LensSchema = Schema.Struct(LensFields);
export type Lens = typeof LensSchema.Type;

export const WorldViewSchema = Schema.Struct({
  id: WorldId,
  document: WorldDocumentSchema,
  revision: Schema.Int,
});
export type WorldView = typeof WorldViewSchema.Type;

export const SessionViewSchema = Schema.Struct({
  session: Schema.String,
  sequence: Schema.Int,
  worlds: Schema.Array(WorldViewSchema),
  saved: Schema.Boolean,
  name: Schema.String,
  view: Schema.optionalKey(PortableViewSchema),
  example: Schema.optionalKey(ExampleSchema),
});
export type SessionView = typeof SessionViewSchema.Type;

export const ReviewViewSchema = Schema.Struct({
  id: Schema.String,
  session: Schema.String,
  world: WorldId,
  base: Schema.Int,
  revision: Schema.Int,
  candidate: WorldDocumentSchema,
  changed: Schema.Array(NodeId),
  example: Schema.optionalKey(ExampleSchema),
  label: Schema.optionalKey(Schema.String),
});
export type ReviewView = typeof ReviewViewSchema.Type;

export const RefusalReason = Schema.Literals([
  "stale",
  "unknown",
  "review",
  "authority",
  "invalid",
  "document",
  "save",
  "destination-changed",
  "closed",
]);
export type RefusalReason = typeof RefusalReason.Type;

export class WorldRefused extends Schema.TaggedError<WorldRefused>()(
  "FinalBeast/Foundation/Refused",
  {
    reason: RefusalReason,
    detail: Schema.optional(Schema.String),
  },
) {}

export const SessionBase = {
  session: Schema.String,
  base: Schema.Int,
};

export const PreviewInput = Schema.Struct({
  ...SessionBase,
  issuer: Schema.NonEmptyString,
  world: WorldId,
  edit: Schema.optionalKey(AuthoringEditSchema),
  edits: Schema.optionalKey(Schema.Array(AuthoringEditSchema)),
  highlight: Schema.optionalKey(HighlightSelection),
});
export type PreviewInput = typeof PreviewInput.Type;

export const ComposeInput = Schema.Struct({
  ...SessionBase,
  issuer: Schema.NonEmptyString,
  world: WorldId,
  kind: Schema.Literals(["challenge", "alternative"]),
  target: Schema.String,
  /** The exact relationship being challenged, when composing from a link. */
  relationship: Schema.optionalKey(Schema.String),
  title: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(120)),
  body: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(1600)),
  assumption: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(400))),
  resolution: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(400))),
  author: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(80)),
});
export type ComposeInput = typeof ComposeInput.Type;

export const BookmarkInput = Schema.Struct({
  ...SessionBase,
  issuer: Schema.NonEmptyString,
  statement: Schema.optionalKey(Schema.String),
  section: Schema.optionalKey(Schema.String),
  seconds: Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0)),
  author: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(80)),
});
export type BookmarkInput = typeof BookmarkInput.Type;

export const ConfirmInput = Schema.Struct({
  ...SessionBase,
  issuer: Schema.NonEmptyString,
  review: Schema.String,
});
export type ConfirmInput = typeof ConfirmInput.Type;

export const CancelInput = Schema.Struct({
  session: Schema.String,
  issuer: Schema.NonEmptyString,
  review: Schema.String,
});
export type CancelInput = typeof CancelInput.Type;

export const SaveInput = Schema.Struct({
  ...SessionBase,
  mode: Schema.Literals(["save", "copy"]),
  path: Schema.optional(Schema.String),
});
export type SaveInput = typeof SaveInput.Type;

export const SaveResult = Schema.Struct({
  sequence: Schema.Int,
  name: Schema.String,
});
export type SaveResult = typeof SaveResult.Type;

export const SessionEventSchema = Schema.Struct({
  sequence: Schema.Int,
  world: WorldId,
  kind: Schema.Literals(["commit", "open", "save", "status"]),
});
export type SessionEvent = typeof SessionEventSchema.Type;
