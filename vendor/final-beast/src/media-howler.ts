import { Effect, Queue, type Scope } from "effect";
import type { Howl as HowlInstance } from "howler";
import {
  MediaUnavailable,
  type AudioPort,
  type AudioTrack,
  type MediaAsset,
  type MediaEvent,
} from "./media";

/**
 * Howler adapter. `howler` is an optional peer loaded only when this adapter is
 * acquired, so the engine and the browser entry never pull it statically.
 * Howler is synchronous; only acquisition and teardown are Effects.
 * It owns one global AudioContext, which stays app-owned and is not closed here.
 */

const loadHowler = (): Effect.Effect<typeof import("howler"), MediaUnavailable> =>
  Effect.tryPromise({
    try: () => import("howler"),
    catch: (cause) => new MediaUnavailable({ asset: "howler", reason: "unsupported", cause }),
  });

const trackOf = (howl: HowlInstance, listeners: Set<(event: MediaEvent) => void>): AudioTrack => {
  let voice: number | undefined;
  let pending: number | undefined;
  return {
    play: (segment) => {
      voice = howl.play(segment ?? voice);
      if (pending !== undefined && voice !== undefined) {
        howl.seek(pending, voice);
        pending = undefined;
      }
    },
    pause: () => {
      if (voice !== undefined) howl.pause(voice);
    },
    seek: (seconds) => {
      if (!Number.isFinite(seconds)) return;
      if (voice === undefined) {
        pending = seconds;
        return;
      }
      howl.seek(seconds, voice);
    },
    position: () => {
      if (voice === undefined) return pending ?? 0;
      const at = howl.seek(voice) ?? 0;
      return Number.isFinite(at) ? Math.max(0, at) : 0;
    },
    playing: () => voice !== undefined && howl.playing(voice),
    onChange: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
};

export const howlerAudio = (): Effect.Effect<AudioPort, MediaUnavailable, Scope.Scope> =>
  Effect.gen(function* () {
    const howler = yield* loadHowler();

    const load = (asset: MediaAsset) =>
      Effect.acquireRelease(
        Effect.sync(() => {
          const listeners = new Set<(event: MediaEvent) => void>();
          const publish = (event: MediaEvent) => {
            for (const listener of listeners) listener(event);
          };
          // Lazy, like streaming media: acquisition creates the player, the
          // source loads on play, and failures arrive as events.
          const howl = new howler.Howl({
            src: [asset.source],
            html5: true,
            preload: false,
            onload: () => publish("loaded"),
            onplay: () => publish("play"),
            onend: () => publish("end"),
            onloaderror: () => publish("load-error"),
            onplayerror: () => publish("play-error"),
          });
          return { track: trackOf(howl, listeners), howl };
        }),
        ({ howl }) => Effect.sync(() => howl.unload()),
      ).pipe(Effect.map(({ track }) => track));

    return { can: (asset: MediaAsset) => asset.kind === "audio", load };
  });
