import { Schema } from "effect";
import { HttpApi, HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";
import {
  BookmarkInput,
  CancelInput,
  ComposeInput,
  ConfirmInput,
  PreviewInput,
  ReviewViewSchema,
  SaveInput,
  SaveResult,
  SessionViewSchema,
  WorldRefused,
} from "./schema";

export const FoundationApi = HttpApi.make("final-beast-foundation").add(
  HttpApiGroup.make("world").add(
    HttpApiEndpoint.get("session", "/api/session", {
      success: SessionViewSchema,
    }),
    HttpApiEndpoint.post("preview", "/api/preview", {
      payload: PreviewInput,
      success: ReviewViewSchema,
      error: HttpApiSchema.status(409)(WorldRefused),
    }),
    HttpApiEndpoint.post("compose", "/api/compose", {
      payload: ComposeInput,
      success: ReviewViewSchema,
      error: HttpApiSchema.status(409)(WorldRefused),
    }),
    HttpApiEndpoint.post("bookmark", "/api/bookmark", {
      payload: BookmarkInput,
      success: SessionViewSchema,
      error: HttpApiSchema.status(409)(WorldRefused),
    }),
    HttpApiEndpoint.post("confirm", "/api/confirm", {
      payload: ConfirmInput,
      success: SessionViewSchema,
      error: HttpApiSchema.status(409)(WorldRefused),
    }),
    HttpApiEndpoint.post("cancel", "/api/cancel", {
      payload: CancelInput,
      success: Schema.Boolean,
    }),
    HttpApiEndpoint.post("save", "/api/save", {
      payload: SaveInput,
      success: SaveResult,
      error: HttpApiSchema.status(409)(WorldRefused),
    }),
    HttpApiEndpoint.get("health", "/api/health", {
      success: Schema.Struct({ ok: Schema.Boolean }),
    }),
  ),
);
