import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { SpatialPath } from "../construction-records";
import { LensFields, LensSchema, ReviewViewSchema, SessionBase } from "../foundation/schema";

export const worldMessageFields = {
  Changed: {},
  LensChanged: LensFields,
  DraftChanged: { visible: Schema.Boolean },
  Selected: { id: Schema.String, world: Schema.String },
  MoveRequested: {
    id: Schema.String,
    world: Schema.String,
    ...SessionBase,
    dx: Schema.Finite,
    dy: Schema.Finite,
  },
  PathRequested: {
    path: SpatialPath,
    world: Schema.String,
    ...SessionBase,
  },
  Previewed: { review: ReviewViewSchema },
  PreviewRefused: { reason: Schema.String },
  Confirmed: {},
  ConfirmRefused: { reason: Schema.String },
  ConfirmRequested: { review: Schema.String, ...SessionBase },
  CancelRequested: { review: Schema.String, session: Schema.String },
  Canceled: {},
  Saved: { name: Schema.String, sequence: Schema.Int },
  SaveRefused: { reason: Schema.String },
  Entered: { world: Schema.String, from: Schema.String, fromLens: LensSchema, lens: LensSchema },
  Returned: {},
  SaveRequested: SessionBase,
  ComposeStarted: {
    kind: Schema.Literals(["challenge", "alternative"]),
    target: Schema.String,
    relationship: Schema.optionalKey(Schema.String),
    world: Schema.String,
    session: Schema.String,
  },
  ComposeDraft: {
    field: Schema.Literals(["title", "body", "assumption", "resolution"]),
    value: Schema.String,
  },
  ComposeSubmitted: SessionBase,
  ComposeCancelled: {},
  BookmarkRequested: {
    statement: Schema.String,
    seconds: Schema.Finite,
    world: Schema.String,
    ...SessionBase,
  },
  Bookmarked: { seconds: Schema.Finite },
  BookmarkRefused: { reason: Schema.String },
  ReadStatement: { id: Schema.String, x: Schema.Finite, y: Schema.Finite, zoom: Schema.Finite },
  ShowArguments: { x: Schema.Finite, y: Schema.Finite, zoom: Schema.Finite },
  ReturnToArguments: {},
  ToggledXray: {},
  Cleared: {},
  Failed: { reason: Schema.String },
} as const;

export const WorldMessage = UiSchema.TaggedEnum(worldMessageFields);
