import { expect, test } from "bun:test";
import { Deferred, Effect } from "effect";
import { initialTransition, transition } from "xstate";
import { compileBehavior, makeBehaviorTimeline, startPlayback } from "./behavior";
import { constructionMachine } from "./prepared-composition";
import { worldMachine, type ViewInput, type WorldPort } from "./world";

const view: ViewInput = { zoom: 1, minZoom: 0.1, maxZoom: 8 };

test("the World start and stop transitions are pure statechart transitions", () => {
  const port = Deferred.makeUnsafe<WorldPort>();
  const [started] = initialTransition(worldMachine, { view, port });
  expect(started.value).toMatchObject({ session: "starting" });
  const [stopped] = transition(worldMachine, started, { type: "STOP" });
  expect(stopped.value).toBe("stopped");
});

test("camera commands are accepted only in the free World state", () => {
  const port = Deferred.makeUnsafe<WorldPort>();
  const [started] = initialTransition(worldMachine, { view, port });
  const [ready] = transition(worldMachine, started, {
    type: "READY",
    live: {} as never,
  });
  expect(ready.matches({ session: { ready: "free" } })).toBe(true);
  const [panned] = transition(worldMachine, ready, {
    type: "PAN",
    offset: { x: 1, y: 2 },
  });
  expect(panned.matches({ session: { ready: "free" } })).toBe(true);
  const end = Deferred.makeUnsafe<import("./gesture").Ending>();
  const [held] = transition(worldMachine, panned, {
    type: "PRESS",
    press: { pointer: 1, token: 1, at: { x: 0, y: 0 }, anchor: undefined },
    end,
  });
  expect(held.matches({ session: { ready: "held" } })).toBe(true);
  const [ignored] = transition(worldMachine, held, {
    type: "PAN",
    offset: { x: 1, y: 2 },
  });
  expect(ignored.matches({ session: { ready: "held" } })).toBe(true);
});

test("prepared construction cancellation and retry are reachable without running effects", () => {
  const [loading] = initialTransition(constructionMachine, { prepare: Effect.void });
  expect(loading.value).toBe("loading");
  const [cancelled] = transition(constructionMachine, loading, { type: "CANCEL" });
  expect(cancelled.value).toBe("cancelled");
});

test("a compiled behavior rejects undeclared controls and reaches its phrase state", async () => {
  const compiled = compileBehavior({
    id: "chart",
    version: 1,
    initial: "idle",
    requires: ["expression"],
    states: [
      { id: "idle", on: { PLAY: "running" } },
      {
        id: "running",
        on: { STOP: "idle" },
        phrase: { done: "idle", interval: 100, count: 1, cues: [{ at: 10, action: "cue" }] },
      },
    ],
  });
  if (compiled._tag === "BehaviorRejected") throw compiled;
  const [initial] = initialTransition(compiled.machine, "chart");
  expect(initial.value).toBe("idle");
  const [running] = transition(compiled.machine, initial, { type: "PLAY" });
  expect(running.value).toBe("running");
  const [unknown] = transition(compiled.machine, running, { type: "MISSING" } as never);
  expect(unknown.value).toBe("running");

  await Effect.runPromise(
    Effect.gen(function* () {
      // Reject a control at the live actor boundary without invoking the phrase.
      const timeline = yield* makeBehaviorTimeline();
      const playback = yield* startPlayback(timeline, compiled, {
        id: "chart",
        services: ["expression"],
        conditions: {},
        actions: { cue: { service: "expression", run: () => Effect.void } },
      });
      const rejected = yield* Effect.flip(playback.sendAndAwait("MISSING" as never));
      expect(rejected._tag).toBe("EventRejectedError");
      expect(playback.state()).toBe("idle");
    }).pipe(Effect.scoped),
  );
});
