import { expect, test } from "bun:test";
import { worldId } from "./contracts";
import { createObservationSessions, ObservationRejected } from "./observation-session";

const home = worldId("home");
const other = worldId("other");
const lens = { x: 0, y: 0, zoom: 1 };
const source = { read: () => undefined, targets: () => [] };

test("the foreground may interact; a secondary is read-only", () => {
  const sessions = createObservationSessions(home);
  const foreground = sessions.observations.foreground();
  expect(sessions.authorize(foreground, "interact")).toBeUndefined();

  const secondary = sessions.observations.secondary("aside", lens);
  expect(secondary).toBeDefined();
  expect(sessions.observations.secondary("aside", lens)).toBe(secondary);
  expect(sessions.authorize(secondary!, "interact")).toBeInstanceOf(ObservationRejected);
  expect(sessions.authorize(secondary!, "interact")).toMatchObject({ reason: "read-only" });
});

test("an access not issued by this session is foreign", () => {
  const sessions = createObservationSessions(home);
  const forged = { world: home, role: "foreground", readWorld: () => undefined } as const;
  expect(sessions.authorize(forged as never, "interact")).toMatchObject({ reason: "foreign" });
});

test("suspending makes the active foreground inactive and mutes new secondaries", () => {
  const sessions = createObservationSessions(home);
  const foreground = sessions.observations.foreground();
  sessions.suspend();
  expect(sessions.authorize(foreground, "interact")).toMatchObject({ reason: "inactive" });
  expect(sessions.observations.secondary("aside", lens)).toBeUndefined();
  sessions.resume(sessions.home);
  expect(sessions.authorize(foreground, "interact")).toBeUndefined();
});

test("one binding per World, released exactly", () => {
  const sessions = createObservationSessions(home);
  const release = sessions.observations.bind(home, source);
  expect(() => sessions.observations.bind(home, source)).toThrow();
  release();
  expect(() => sessions.observations.bind(home, source)).not.toThrow();
});

test("a preserved adapter captures on suspend and restores on resume", () => {
  const sessions = createObservationSessions(home);
  const events: string[] = [];
  sessions.observations.preserve(home, {
    capture: () => "state",
    restore: (state) => events.push(`restore:${state}`),
    leave: () => events.push("leave"),
  });
  // The initial resume restores before anything was captured, then the
  // suspend/resume pair carries the captured state.
  sessions.suspend();
  sessions.resume(sessions.home);
  expect(events).toEqual(["restore:undefined", "leave", "restore:state"]);
});
