import { Data, Effect, RcMap, Schema, type Scope } from "effect";

/**
 * Renderer-free media vocabulary. Assets are described here; playback and
 * decoding belong to optional adapters (`media-howler`, `media-image`,
 * `media-video`).
 */

export const MediaKindSchema = Schema.Literals(["audio", "image", "video"]);
export type MediaKind = typeof MediaKindSchema.Type;

export const MediaAssetSchema = Schema.Struct({
  id: Schema.NonEmptyString,
  kind: MediaKindSchema,
  source: Schema.NonEmptyString,
  revision: Schema.optionalKey(Schema.NonEmptyString),
  /** Seconds, for audio and video. */
  duration: Schema.optionalKey(Schema.Finite),
  width: Schema.optionalKey(Schema.Int),
  height: Schema.optionalKey(Schema.Int),
});
export type MediaAsset = typeof MediaAssetSchema.Type;

export class MediaUnavailable extends Data.TaggedError("MediaUnavailable")<{
  readonly asset: string;
  readonly reason: "load" | "decode" | "unsupported" | "budget";
  readonly cause?: unknown;
}> {}

/** One optional capability. The handle's lifetime is the surrounding Scope. */
export type MediaPort<Handle> = Readonly<{
  can: (asset: MediaAsset) => boolean;
  load: (asset: MediaAsset) => Effect.Effect<Handle, MediaUnavailable, Scope.Scope>;
}>;

export const MediaEventSchema = Schema.Literals([
  "loaded",
  "play",
  "end",
  "load-error",
  "play-error",
]);
export type MediaEvent = typeof MediaEventSchema.Type;

/**
 * One loaded voice. The consumer keeps its own playback policy; the adapter
 * owns the library's callbacks and position. Howler is synchronous, so only
 * acquisition and teardown are Effects (parts-research audio-002).
 */
export type AudioTrack = Readonly<{
  play: (segment?: string) => void;
  pause: () => void;
  seek: (seconds: number) => void;
  position: () => number;
  playing: () => boolean;
  onChange: (listener: (event: MediaEvent) => void) => () => void;
}>;
export type AudioPort = MediaPort<AudioTrack>;

export type VideoHandle<Element = unknown> = Readonly<{
  readonly element: Element;
  play: () => Effect.Effect<void, MediaUnavailable>;
  pause: () => Effect.Effect<void>;
  seek: (seconds: number) => Effect.Effect<void>;
  state: () => "idle" | "playing" | "paused";
}>;
export type VideoPort<Element = unknown> = MediaPort<VideoHandle<Element>>;

export type MediaRegistry<Handle> = Readonly<{
  get: (asset: MediaAsset) => Effect.Effect<Handle, MediaUnavailable, Scope.Scope>;
}>;

/**
 * Shares loaded handles by asset identity and revision. One registry per port,
 * inside a Scope: closing the Scope unloads everything it still holds.
 */
export const makeMediaRegistry = <Handle>(
  port: MediaPort<Handle>,
): Effect.Effect<MediaRegistry<Handle>, never, Scope.Scope> =>
  Effect.gen(function* () {
    const assets = new Map<string, MediaAsset>();
    const handles = yield* RcMap.make({
      lookup: (key: string) => {
        const asset = assets.get(key);
        if (!asset) return Effect.fail(new MediaUnavailable({ asset: key, reason: "unsupported" }));
        return port.load(asset);
      },
    });
    return {
      get: (asset) => {
        if (!port.can(asset))
          return Effect.fail(new MediaUnavailable({ asset: asset.id, reason: "unsupported" }));
        const key = `${asset.id}@${asset.revision ?? asset.source}`;
        assets.set(key, asset);
        return RcMap.get(handles, key);
      },
    };
  });
