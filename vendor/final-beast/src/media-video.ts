import { Effect, type Scope } from "effect";
import { MediaUnavailable, type MediaAsset, type MediaPort, type VideoHandle } from "./media";

/**
 * Native video adapter. The element is created and released with the Scope;
 * a caller that wants it on screen mounts `handle.element` itself.
 */
export const htmlVideo = (): Effect.Effect<
  MediaPort<VideoHandle<HTMLVideoElement>>,
  never,
  Scope.Scope
> =>
  Effect.sync(() => {
    const load = (asset: MediaAsset) =>
      Effect.acquireRelease(
        Effect.gen(function* () {
          const element = document.createElement("video");
          element.src = asset.source;
          element.preload = "metadata";
          element.playsInline = true;
          yield* Effect.tryPromise({
            try: () =>
              new Promise<void>((resolve, reject) => {
                element.addEventListener("loadedmetadata", () => resolve(), { once: true });
                element.addEventListener(
                  "error",
                  () => reject(new MediaUnavailable({ asset: asset.id, reason: "decode" })),
                  { once: true },
                );
              }),
            catch: (cause) =>
              cause instanceof MediaUnavailable
                ? cause
                : new MediaUnavailable({ asset: asset.id, reason: "decode", cause }),
          });
          return element;
        }),
        (element) =>
          Effect.sync(() => {
            element.pause();
            element.removeAttribute("src");
            element.load();
          }),
      ).pipe(
        Effect.map((element): VideoHandle<HTMLVideoElement> => ({
          element,
          play: () =>
            Effect.tryPromise({
              try: () => element.play(),
              catch: (cause) =>
                new MediaUnavailable({ asset: asset.id, reason: "unsupported", cause }),
            }),
          pause: () => Effect.sync(() => element.pause()),
          seek: (seconds) =>
            Effect.sync(() => {
              element.currentTime = seconds;
            }),
          state: () => (element.paused ? (element.currentTime > 0 ? "paused" : "idle") : "playing"),
        })),
      );
    return { can: (asset: MediaAsset) => asset.kind === "video", load };
  });
