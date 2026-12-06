import { grant } from "./authoring";
import { expect, test } from "bun:test";
import { Deferred, Effect } from "effect";
import { TestClock } from "effect/testing";
import {
  SPAN_CLAMP,
  SPAN_ID,
  spanCommand,
  spanGrant,
  spanDocument,
  clampSpan,
  setSpanEnd,
} from "./span-fixture";
import { Authoring } from "./authoring";
import { WorldRejected } from "./world-document";
import { WorldExecution } from "./world-execution";
import {
  compileBehavior,
  makeBehaviorTimeline,
  startPlayback,
  type BehaviorDefinition,
} from "./behavior";

const score = {
  id: "test.phrase",
  version: 1,
  initial: "idle",
  requires: ["expression"],
  states: [
    { id: "idle", on: { PLAY: "running" } },
    { id: "paused", on: { PLAY: "running", STOP: "idle" } },
    {
      id: "running",
      on: { PAUSE: "paused", STOP: "idle" },
      phrase: {
        done: "idle",
        interval: 100,
        count: 3,
        while: "planted",
        cues: [
          { at: 20, action: "note" },
          { at: 20, action: "light" },
        ],
      },
    },
  ],
} as const satisfies BehaviorDefinition;

test("playbacks sharing a serial lane order equal-time cues by authored order and stable identity", async () => {
  const run = (renderEvery: number) =>
    Effect.gen(function* () {
      const observed: string[] = [];
      let planted = true;
      const timeline = yield* makeBehaviorTimeline();
      const compiled = compileBehavior(score);
      if (compiled._tag === "BehaviorRejected") throw compiled;
      const start = (id: string) =>
        startPlayback(timeline, compiled, {
          id,
          concurrency: { mode: "independent", lane: "shared" },
          services: ["expression"],
          conditions: { planted: () => planted },
          actions: {
            note: {
              service: "expression",
              run: ({ at }) =>
                Effect.sync(() => {
                  observed.push(`${at}:${id}:note`);
                }),
            },
            light: {
              service: "expression",
              run: ({ at }) =>
                Effect.sync(() => {
                  observed.push(`${at}:${id}:light`);
                }),
            },
          },
        });
      const b = yield* start("b");
      const a = yield* start("a");
      yield* b.sendAndAwait("PLAY");
      yield* a.sendAndAwait("PLAY");
      const until = (ms: number) =>
        Effect.gen(function* () {
          const stride = renderEvery || ms;
          for (let passed = 0; passed < ms; passed += stride) {
            yield* TestClock.adjust(Math.min(stride, ms - passed));
            if (renderEvery) {
              a.state();
              b.state();
            }
          }
        });
      yield* until(50);
      yield* a.sendAndAwait("PAUSE");
      yield* until(100);
      yield* a.sendAndAwait("PLAY");
      yield* until(100);
      yield* TestClock.withLive(b.waitForState("idle").pipe(Effect.timeout("1 second")));
      expect(observed).toContain("220:b:light");
      expect(b.state()).toBe("idle"); // Count limit.
      planted = false;
      yield* until(100);
      yield* TestClock.withLive(a.waitForState("idle").pipe(Effect.timeout("1 second")));
      expect(a.state()).toBe("idle"); // Condition cancels the last repeat.
      return observed;
    }).pipe(Effect.scoped, Effect.provide(TestClock.layer()), Effect.runPromise);

  const expected = [
    "20:a:note",
    "20:a:light",
    "20:b:note",
    "20:b:light",
    "120:b:note",
    "120:b:light",
    "220:a:note",
    "220:a:light",
    "220:b:note",
    "220:b:light",
  ];
  expect(await run(0)).toEqual(expected);
  expect(await run(50)).toEqual(expected);
  expect(await run(10)).toEqual(expected);
});

test("a self-reset restarts the phrase and cancels its previous cue", async () => {
  const definition = compileBehavior({
    id: "test.reset",
    version: 1,
    initial: "running",
    requires: ["expression"],
    states: [
      {
        id: "running",
        on: { RESET: "running", STOP: "idle" },
        phrase: { done: "idle", interval: 100, count: 1, cues: [{ at: 20, action: "cue" }] },
      },
      { id: "idle", on: {} },
    ],
  });
  if (definition._tag === "BehaviorRejected") throw definition;
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const timeline = yield* makeBehaviorTimeline();
      const cues: number[] = [];
      const playback = yield* startPlayback(timeline, definition, {
        id: "reset",
        services: ["expression"],
        conditions: {},
        actions: {
          cue: {
            service: "expression",
            run: ({ at }) =>
              Effect.sync(() => {
                cues.push(at);
              }),
          },
        },
      });
      yield* playback.sendAndAwait("PLAY");
      yield* TestClock.adjust(10);
      yield* playback.sendAndAwait("RESET");
      yield* TestClock.adjust(15);
      const beforeRestartedCue = [...cues];
      yield* TestClock.adjust(10);
      return { beforeRestartedCue, afterRestartedCue: cues };
    }).pipe(Effect.scoped, Effect.provide(TestClock.layer())),
  );
  expect(result.beforeRestartedCue).toEqual([]);
  expect(result.afterRestartedCue).toEqual([30]);
});

test("explicitly independent lanes let a blocked cue yield", async () => {
  const definition = compileBehavior({
    id: "test.independent",
    version: 1,
    initial: "idle",
    requires: ["expression"],
    states: [
      { id: "idle", on: { PLAY: "running" } },
      {
        id: "running",
        on: { STOP: "idle" },
        phrase: { done: "idle", interval: 20, count: 1, cues: [{ at: 10, action: "cue" }] },
      },
    ],
  });
  if (definition._tag === "BehaviorRejected") throw definition;
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const entered = yield* Deferred.make<void>();
      const released = yield* Deferred.make<void>();
      const timeline = yield* makeBehaviorTimeline();
      const cues: string[] = [];
      const blocked = yield* startPlayback(timeline, definition, {
        id: "a",
        concurrency: { mode: "independent", lane: "a" },
        services: ["expression"],
        conditions: {},
        actions: {
          cue: {
            service: "expression",
            run: () =>
              Deferred.succeed(entered, undefined).pipe(
                Effect.andThen(Effect.never),
                Effect.onInterrupt(() => Deferred.succeed(released, undefined)),
                Effect.asVoid,
              ),
          },
        },
      });
      const independent = yield* startPlayback(timeline, definition, {
        id: "b",
        concurrency: { mode: "independent", lane: "b" },
        services: ["expression"],
        conditions: {},
        actions: {
          cue: {
            service: "expression",
            run: () =>
              Effect.sync(() => {
                cues.push("b");
              }),
          },
        },
      });
      yield* blocked.sendAndAwait("PLAY");
      yield* independent.sendAndAwait("PLAY");
      yield* TestClock.adjust(10);
      yield* Deferred.await(entered);
      yield* TestClock.withLive(independent.waitForState("idle").pipe(Effect.timeout("1 second")));
      expect(cues).toEqual(["b"]);
      expect(blocked.state()).toBe("running");
      yield* blocked.sendAndAwait("STOP");
      yield* TestClock.withLive(Deferred.await(released).pipe(Effect.timeout("1 second")));
      return { cues, blocked: blocked.state() };
    }).pipe(Effect.scoped, Effect.provide(TestClock.layer())),
  );
  expect(result).toEqual({ cues: ["b"], blocked: "idle" });
});

test("playbacks without an independence claim share the serial lane", async () => {
  const definition = compileBehavior({
    id: "test.default-serial",
    version: 1,
    initial: "idle",
    requires: ["expression"],
    states: [
      { id: "idle", on: { PLAY: "running" } },
      {
        id: "running",
        on: { STOP: "idle" },
        phrase: { done: "idle", interval: 20, count: 1, cues: [{ at: 10, action: "cue" }] },
      },
    ],
  });
  if (definition._tag === "BehaviorRejected") throw definition;
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const entered = yield* Deferred.make<void>();
      const released = yield* Deferred.make<void>();
      const timeline = yield* makeBehaviorTimeline();
      const cues: string[] = [];
      const blocked = yield* startPlayback(timeline, definition, {
        id: "a",
        services: ["expression"],
        conditions: {},
        actions: {
          cue: {
            service: "expression",
            run: () =>
              Deferred.succeed(entered, undefined).pipe(
                Effect.andThen(Effect.never),
                Effect.onInterrupt(() => Deferred.succeed(released, undefined)),
                Effect.asVoid,
              ),
          },
        },
      });
      const waiting = yield* startPlayback(timeline, definition, {
        id: "b",
        services: ["expression"],
        conditions: {},
        actions: {
          cue: {
            service: "expression",
            run: () =>
              Effect.sync(() => {
                cues.push("b");
              }),
          },
        },
      });
      yield* blocked.sendAndAwait("PLAY");
      yield* waiting.sendAndAwait("PLAY");
      yield* TestClock.adjust(10);
      yield* Deferred.await(entered);
      expect(cues).toEqual([]);
      yield* blocked.sendAndAwait("STOP");
      yield* TestClock.withLive(Deferred.await(released).pipe(Effect.timeout("1 second")));
      yield* TestClock.withLive(waiting.waitForState("idle").pipe(Effect.timeout("1 second")));
      return cues;
    }).pipe(Effect.scoped, Effect.provide(TestClock.layer())),
  );
  expect(result).toEqual(["b"]);
});

test("cancellation keeps a lane until interrupted work finishes", async () => {
  const definition = compileBehavior({
    id: "test.cancellation-barrier",
    version: 1,
    initial: "idle",
    requires: ["expression"],
    states: [
      { id: "idle", on: { PLAY: "running" } },
      {
        id: "running",
        on: { STOP: "idle" },
        phrase: { done: "idle", interval: 20, count: 1, cues: [{ at: 10, action: "cue" }] },
      },
    ],
  });
  if (definition._tag === "BehaviorRejected") throw definition;
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const entered = yield* Deferred.make<void>();
      const cleanupStarted = yield* Deferred.make<void>();
      const timeline = yield* makeBehaviorTimeline();
      const cues: string[] = [];
      const blocked = yield* startPlayback(timeline, definition, {
        id: "a",
        concurrency: { mode: "independent", lane: "shared" },
        services: ["expression"],
        conditions: {},
        actions: {
          cue: {
            service: "expression",
            run: () =>
              Deferred.succeed(entered, undefined).pipe(
                Effect.andThen(Effect.never),
                Effect.onInterrupt(() =>
                  Deferred.succeed(cleanupStarted, undefined).pipe(
                    Effect.andThen(Effect.sleep("50 millis")),
                  ),
                ),
                Effect.asVoid,
              ),
          },
        },
      });
      const waiting = yield* startPlayback(timeline, definition, {
        id: "b",
        concurrency: { mode: "independent", lane: "shared" },
        services: ["expression"],
        conditions: {},
        actions: {
          cue: {
            service: "expression",
            run: () =>
              Effect.sync(() => {
                cues.push("b");
              }),
          },
        },
      });
      yield* blocked.sendAndAwait("PLAY");
      yield* waiting.sendAndAwait("PLAY");
      yield* TestClock.adjust(10);
      yield* Deferred.await(entered);
      yield* blocked.sendAndAwait("STOP");
      yield* Deferred.await(cleanupStarted);
      yield* TestClock.adjust(1);
      expect(cues).toEqual([]);
      yield* TestClock.adjust(50);
      yield* TestClock.withLive(waiting.waitForState("idle").pipe(Effect.timeout("1 second")));
      return cues;
    }).pipe(Effect.scoped, Effect.provide(TestClock.layer())),
  );
  expect(result).toEqual(["b"]);
});

test("dangling transitions and missing services cannot activate a behavior", async () => {
  expect(compileBehavior({ ...score, initial: "absent" })).toMatchObject({
    reason: "reference",
  });
  const compiled = compileBehavior(score);
  if (compiled._tag === "BehaviorRejected") throw compiled;
  await Effect.runPromise(
    Effect.gen(function* () {
      const timeline = yield* makeBehaviorTimeline();
      const result = yield* Effect.flip(
        startPlayback(timeline, compiled, {
          id: "absent-output",
          services: [],
          conditions: {},
          actions: {},
        }),
      );
      expect(result).toMatchObject({ reason: "service", detail: "expression" });
      expect(timeline.instances.size).toBe(0);
      const invalidLane = yield* Effect.flip(
        startPlayback(timeline, compiled, {
          id: "invalid-lane",
          concurrency: { mode: "independent", lane: "" },
          services: ["expression"],
          conditions: { planted: () => true },
          actions: {
            note: { service: "expression", run: () => Effect.void },
            light: { service: "expression", run: () => Effect.void },
          },
        }),
      );
      expect(invalidLane).toMatchObject({ reason: "binding", detail: "independence lane" });
      expect(timeline.instances.size).toBe(0);
      const accepted = yield* startPlayback(timeline, compiled, {
        id: "accepted",
        services: ["expression"],
        conditions: { planted: () => true },
        actions: {
          note: { service: "expression", run: () => Effect.void },
          light: { service: "expression", run: () => Effect.void },
        },
      });
      expect(accepted.state()).toBe("idle");
      expect(timeline.instances.size).toBe(1);
    }).pipe(Effect.scoped),
  );
});

test("a condition defect retires its playback while action and outcome defects stay isolated", async () => {
  const definition = compileBehavior({
    id: "test.isolation",
    version: 1,
    initial: "idle",
    requires: ["expression"],
    states: [
      { id: "idle", on: { PLAY: "playing" } },
      {
        id: "playing",
        on: {},
        phrase: {
          done: "idle",
          interval: 120,
          count: 1,
          while: "ready",
          cues: [
            { at: 20, action: "cue", when: "ready" },
            { at: 60, action: "cue", when: "ready" },
          ],
        },
      },
    ],
  });
  if (definition._tag === "BehaviorRejected") throw definition;
  for (const defect of ["condition", "action", "outcome"] as const) {
    const result = await Effect.runPromise(
      Effect.gen(function* () {
        const timeline = yield* makeBehaviorTimeline();
        const brokenCues: number[] = [];
        const peer: number[] = [];
        const outcomes: string[] = [];
        const broken = yield* startPlayback(timeline, definition, {
          id: "broken",
          services: ["expression"],
          conditions: {
            ready: () => {
              if (defect === "condition") throw new Error("condition defect");
              return true;
            },
          },
          actions: {
            cue: {
              service: "expression",
              run: () => {
                brokenCues.push(brokenCues.length);
                if (defect === "action" && brokenCues.length === 1)
                  throw new Error("action defect");
                return Effect.void;
              },
            },
          },
          onOutcome: () => {
            if (defect === "outcome") throw new Error("outcome defect");
          },
        });
        const passing = yield* startPlayback(timeline, definition, {
          id: "passing",
          services: ["expression"],
          conditions: { ready: () => true },
          actions: {
            cue: {
              service: "expression",
              run: () =>
                Effect.sync(() => {
                  peer.push(peer.length);
                }),
            },
          },
          onOutcome: ({ playback }) => outcomes.push(playback),
        });
        yield* broken.sendAndAwait("PLAY");
        yield* passing.sendAndAwait("PLAY");
        yield* TestClock.adjust(130);
        yield* TestClock.withLive(
          broken
            .waitForState("idle")
            .pipe(Effect.andThen(passing.waitForState("idle")), Effect.timeout("1 second")),
        );
        return {
          brokenCues: brokenCues.length,
          peer: peer.length,
          outcomes,
          broken: broken.state(),
          passing: passing.state(),
        };
      }).pipe(Effect.scoped, Effect.provide(TestClock.layer())),
    );
    const expected = { condition: 0, action: 2, outcome: 2 }[defect];
    expect(result.brokenCues).toBe(expected);
    expect(result.peer).toBe(2);
    expect(result.broken).toBe("idle");
    expect(result.passing).toBe("idle");
    expect(result.outcomes).toEqual(
      defect === "outcome" ? ["passing", "passing"] : ["passing", "passing"],
    );
  }
});

test("a timed structural cue still rejects an infeasible hard attachment without success output", async () => {
  const source = spanDocument();
  const execution = WorldExecution.open([source]);
  if (execution instanceof WorldRejected) throw execution;
  const edits = clampSpan(execution.read(source.id)!);
  if (edits instanceof WorldRejected) throw edits;
  const token = execution.prepare([{ world: source.id, edits }]);
  if (token instanceof WorldRejected) throw token;
  const before = execution.commit(token);
  if (before instanceof WorldRejected) throw before;
  const operations = new Authoring(execution);
  const sheet = compileBehavior({
    id: "test.constrained-cue",
    version: 1,
    initial: "idle",
    requires: ["construction"],
    states: [
      { id: "idle", on: { PLAY: "running" } },
      {
        id: "running",
        on: {},
        phrase: { done: "idle", interval: 100, count: 1, cues: [{ at: 30, action: "extend" }] },
      },
    ],
  } satisfies BehaviorDefinition);
  if (sheet._tag === "BehaviorRejected") throw sheet;
  await Effect.runPromise(
    Effect.gen(function* () {
      let succeeded = false;
      let rejection: WorldRejected | undefined;
      const timeline = yield* makeBehaviorTimeline();
      const playback = yield* startPlayback(timeline, sheet, {
        id: "bridge",
        services: ["construction"],
        conditions: {},
        actions: {
          extend: {
            service: "construction",
            run: () =>
              operations
                .perform(
                  setSpanEnd,
                  spanCommand(),
                  grant(SPAN_ID, [...spanGrant().nodes, SPAN_CLAMP]),
                )
                .pipe(
                  Effect.tap(() =>
                    Effect.sync(() => {
                      succeeded = true;
                    }),
                  ),
                  Effect.tapError((error) =>
                    Effect.sync(() => {
                      rejection = error;
                    }),
                  ),
                  Effect.asVoid,
                ),
          },
        },
      });
      yield* playback.sendAndAwait("PLAY");
      yield* TestClock.adjust(100);
      yield* TestClock.withLive(playback.waitForState("idle").pipe(Effect.timeout("1 second")));
      expect(rejection).toMatchObject({ reason: "relationship" });
      expect(succeeded).toBe(false);
      expect(execution.read(source.id)).toBe(before[0]);
    }).pipe(Effect.scoped, Effect.provide(TestClock.layer())),
  );
});

test("a thrown cue condition retires playback instead of silently skipping the cue", async () => {
  const definition = compileBehavior({
    id: "test.cue-condition",
    version: 1,
    initial: "idle",
    requires: ["expression"],
    states: [
      { id: "idle", on: { PLAY: "playing" } },
      {
        id: "playing",
        on: {},
        phrase: {
          done: "idle",
          interval: 120,
          count: 1,
          cues: [
            { at: 20, action: "cue", when: "throwing" },
            { at: 60, action: "cue" },
          ],
        },
      },
    ],
  });
  if (definition._tag === "BehaviorRejected") throw definition;
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const timeline = yield* makeBehaviorTimeline();
      const cues: number[] = [];
      const playback = yield* startPlayback(timeline, definition, {
        id: "cue-condition",
        services: ["expression"],
        conditions: {
          throwing: () => {
            throw new Error("cue condition defect");
          },
        },
        actions: {
          cue: {
            service: "expression",
            run: () =>
              Effect.sync(() => {
                cues.push(cues.length);
              }),
          },
        },
      });
      yield* playback.sendAndAwait("PLAY");
      yield* TestClock.adjust(130);
      yield* TestClock.withLive(playback.waitForState("idle").pipe(Effect.timeout("1 second")));
      return { cues: cues.length, state: playback.state() };
    }).pipe(Effect.scoped, Effect.provide(TestClock.layer())),
  );
  expect(result).toEqual({ cues: 0, state: "idle" });
});
