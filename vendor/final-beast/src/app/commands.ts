import { Effect, Schema } from "effect";
import { Command } from "effect/ui";
import { SpatialPath } from "../construction-records";
import { WorldId } from "../contracts";
import { WorldClient } from "./client";
import { WorldMessage } from "./messages";
import { ReadSession } from "./queries";
import {
  BookmarkInput,
  CancelInput,
  ComposeInput,
  ConfirmInput,
  PreviewInput,
  SessionBase,
} from "../foundation/schema";

export class PreviewMove extends Command.Service<PreviewMove>()("final-beast/PreviewMove", {
  args: PreviewInput.mapFields(({ issuer: _, ...fields }) => fields),
  success: WorldMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const client = yield* WorldClient;
      return (input) =>
        client.preview(input).pipe(
          Effect.match({
            onSuccess: (review) => WorldMessage.Previewed({ review }),
            onFailure: (error) =>
              WorldMessage.PreviewRefused({ reason: error.detail ?? error.reason }),
          }),
        );
    }),
  );
}

export class PreviewPath extends Command.Service<PreviewPath>()("final-beast/PreviewPath", {
  args: Schema.Struct({
    path: SpatialPath,
    world: WorldId,
    ...SessionBase,
  }),
  success: WorldMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const client = yield* WorldClient;
      return (input) =>
        client
          .preview({
            session: input.session,
            base: input.base,
            world: input.world,
            edit: { kind: "path", path: input.path },
          })
          .pipe(
            Effect.match({
              onSuccess: (review) => WorldMessage.Previewed({ review }),
              onFailure: (error) =>
                WorldMessage.PreviewRefused({ reason: error.detail ?? error.reason }),
            }),
          );
    }),
  );
}

export class Compose extends Command.Service<Compose>()("final-beast/Compose", {
  args: ComposeInput.mapFields(({ issuer: _, ...fields }) => fields),
  success: WorldMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const client = yield* WorldClient;
      return (input) =>
        client.compose(input).pipe(
          Effect.match({
            onSuccess: (review) => WorldMessage.Previewed({ review }),
            onFailure: (error) =>
              WorldMessage.PreviewRefused({ reason: error.detail ?? error.reason }),
          }),
        );
    }),
  );
}

export class Bookmark extends Command.Service<Bookmark>()("final-beast/Bookmark", {
  args: BookmarkInput.mapFields(({ issuer: _, ...fields }) => fields),
  success: WorldMessage,
  invalidates: () => [ReadSession],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const client = yield* WorldClient;
      return (input) =>
        client.bookmark(input).pipe(
          Effect.match({
            onSuccess: () => WorldMessage.Bookmarked({ seconds: input.seconds }),
            onFailure: (error) =>
              WorldMessage.BookmarkRefused({ reason: error.detail ?? error.reason }),
          }),
        );
    }),
  );
}

export class ConfirmMove extends Command.Service<ConfirmMove>()("final-beast/ConfirmMove", {
  args: ConfirmInput.mapFields(({ issuer: _, ...fields }) => fields),
  success: WorldMessage,
  invalidates: () => [ReadSession],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const client = yield* WorldClient;
      return (input) =>
        client.confirm(input).pipe(
          Effect.match({
            onSuccess: () => WorldMessage.Confirmed(),
            onFailure: (error) =>
              WorldMessage.ConfirmRefused({ reason: error.detail ?? error.reason }),
          }),
        );
    }),
  );
}

export class CancelMove extends Command.Service<CancelMove>()("final-beast/CancelMove", {
  args: CancelInput.mapFields(({ issuer: _, ...fields }) => fields),
  success: WorldMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const client = yield* WorldClient;
      return (input) =>
        client.cancel(input).pipe(
          Effect.match({
            onSuccess: () => WorldMessage.Canceled(),
            onFailure: (error) => WorldMessage.Failed({ reason: error.detail ?? error.reason }),
          }),
        );
    }),
  );
}

export class SaveWorld extends Command.Service<SaveWorld>()("final-beast/SaveWorld", {
  args: Schema.Struct(SessionBase),
  success: WorldMessage,
  invalidates: () => [ReadSession],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const client = yield* WorldClient;
      return (input) =>
        client.save({ ...input, mode: "save" }).pipe(
          Effect.match({
            onSuccess: (saved) => WorldMessage.Saved(saved),
            onFailure: (error) =>
              WorldMessage.SaveRefused({ reason: error.detail ?? error.reason }),
          }),
        );
    }),
  );
}

export class RefreshSession extends Command.Service<RefreshSession>()(
  "final-beast/RefreshSession",
  {
    args: {},
    invalidates: () => [ReadSession],
  },
) {
  static readonly layer = this.toLayer(() => Effect.void);
}
