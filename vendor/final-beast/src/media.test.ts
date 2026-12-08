import { expect, test } from "bun:test";
import { Effect, Exit, Schema } from "effect";
import { MediaAssetSchema, MediaUnavailable, makeMediaRegistry, type MediaAsset } from "./media";

const asset = (overrides: Partial<MediaAsset> = {}): MediaAsset => ({
  id: "voice",
  kind: "audio",
  source: "/voice.mp3",
  ...overrides,
});

test("the asset schema names the media kind and rejects an unknown one", () => {
  const decoded = Schema.decodeUnknownSync(MediaAssetSchema)({
    id: "clip",
    kind: "video",
    source: "/clip.mp4",
  });
  expect(decoded.kind).toBe("video");
  expect(() =>
    Schema.decodeUnknownSync(MediaAssetSchema)({ id: "x", kind: "smell", source: "/x" }),
  ).toThrow();
});

test("one registry shares a handle by identity and revision, and releases on scope close", async () => {
  let loads = 0;
  let releases = 0;
  const loaded = await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const registry = yield* makeMediaRegistry({
          can: () => true,
          load: () =>
            Effect.acquireRelease(
              Effect.sync(() => {
                loads += 1;
                return {};
              }),
              () =>
                Effect.sync(() => {
                  releases += 1;
                }),
            ),
        });
        yield* registry.get(asset());
        yield* registry.get(asset());
        yield* registry.get(asset({ revision: "2" }));
        expect(loads).toBe(2);
      }),
    ),
  );
  expect(loaded).toBeUndefined();
  expect(releases).toBe(2);
});

test("an unsupported asset is refused before any load", async () => {
  let loads = 0;
  const result = await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const registry = yield* makeMediaRegistry({
          can: (candidate) => candidate.kind === "audio",
          load: () => {
            loads += 1;
            return Effect.void;
          },
        });
        return yield* registry.get(asset({ kind: "image" })).pipe(Effect.exit);
      }),
    ),
  );
  expect(Exit.isFailure(result)).toBe(true);
  expect(loads).toBe(0);
  if (Exit.isFailure(result)) expect(result.cause.toString()).toContain("MediaUnavailable");
});
