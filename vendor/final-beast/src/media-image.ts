import { Effect, type Scope } from "effect";
import type { Texture } from "pixi.js";
import { MediaUnavailable, type MediaPort } from "./media";
import { makeTextureAssets } from "./texture-assets";

/**
 * Pixi image adapter over the shared, scoped texture cache. One texture per
 * source is shared by every consumer and released when the Scope closes.
 */
export const pixiImage = (): Effect.Effect<MediaPort<Texture>, never, Scope.Scope> =>
  Effect.gen(function* () {
    const assets = yield* makeTextureAssets();
    return {
      can: (asset) => asset.kind === "image",
      load: (asset) =>
        assets
          .image(asset.source)
          .pipe(
            Effect.mapError(
              (cause) => new MediaUnavailable({ asset: asset.id, reason: "load", cause }),
            ),
          ),
    };
  });
