import { Context, Effect, Layer } from "effect";
import { FetchHttpClient } from "effect/http";
import { HttpApiClient } from "effect/http-api";
import { FoundationApi } from "../foundation/api";
import {
  WorldRefused,
  type BookmarkInput,
  type CancelInput,
  type ComposeInput,
  type ConfirmInput,
  type PreviewInput,
  type ReviewView,
  type SaveInput,
  type SaveResult,
  type SessionView,
} from "../foundation/schema";

const failure = (error: unknown) =>
  error instanceof WorldRefused
    ? error
    : new WorldRefused({
        reason: "invalid",
        detail: error instanceof Error ? error.message : String(error),
      });

export interface WorldClientShape {
  readonly read: Effect.Effect<SessionView, WorldRefused>;
  readonly preview: (
    input: Omit<PreviewInput, "issuer">,
  ) => Effect.Effect<ReviewView, WorldRefused>;
  readonly compose: (
    input: Omit<ComposeInput, "issuer">,
  ) => Effect.Effect<ReviewView, WorldRefused>;
  readonly bookmark: (
    input: Omit<BookmarkInput, "issuer">,
  ) => Effect.Effect<SessionView, WorldRefused>;
  readonly confirm: (
    input: Omit<ConfirmInput, "issuer">,
  ) => Effect.Effect<SessionView, WorldRefused>;
  readonly cancel: (input: Omit<CancelInput, "issuer">) => Effect.Effect<boolean, WorldRefused>;
  readonly save: (input: SaveInput) => Effect.Effect<SaveResult, WorldRefused>;
}

export class WorldClient extends Context.Service<WorldClient, WorldClientShape>()(
  "final-beast/WorldClient",
) {}

export const makeLayer = (baseUrl: string) =>
  Layer.effect(
    WorldClient,
    Effect.gen(function* () {
      const client = yield* HttpApiClient.make(FoundationApi, { baseUrl });
      const issuer = crypto.randomUUID();
      return WorldClient.of({
        read: client.world.session().pipe(Effect.mapError(failure)),
        preview: (input) =>
          client.world.preview({ payload: { ...input, issuer } }).pipe(Effect.mapError(failure)),
        compose: (input) =>
          client.world.compose({ payload: { ...input, issuer } }).pipe(Effect.mapError(failure)),
        bookmark: (input) =>
          client.world.bookmark({ payload: { ...input, issuer } }).pipe(Effect.mapError(failure)),
        confirm: (input) =>
          client.world.confirm({ payload: { ...input, issuer } }).pipe(Effect.mapError(failure)),
        cancel: (input) =>
          client.world.cancel({ payload: { ...input, issuer } }).pipe(Effect.mapError(failure)),
        save: (input) => client.world.save({ payload: input }).pipe(Effect.mapError(failure)),
      });
    }),
  ).pipe(Layer.provide(FetchHttpClient.layer));

export const layer = makeLayer(globalThis.location?.origin ?? "http://127.0.0.1:4100");
