import { setup, types, type SnapshotFrom } from "xstate";

/**
 * One fixed-step runtime lifecycle shared by generic simulations and physical
 * trials. Each session owns its own actor; this only declares the transitions.
 */
const machine = setup({
  schemas: {
    events: {
      START: types<Record<never, never>>(),
      PAUSE: types<Record<never, never>>(),
      RESUME: types<Record<never, never>>(),
      STALE: types<Record<never, never>>(),
      STOP: types<Record<never, never>>(),
    },
  },
}).createMachine({
  id: "runtime-phase",
  initial: "ready",
  states: {
    ready: {
      on: {
        START: { target: "running" },
        STALE: { target: "stale" },
        STOP: { target: "stopped" },
      },
    },
    running: {
      on: {
        PAUSE: { target: "paused" },
        STALE: { target: "stale" },
        STOP: { target: "stopped" },
      },
    },
    paused: {
      on: {
        RESUME: { target: "running" },
        STALE: { target: "stale" },
        STOP: { target: "stopped" },
      },
    },
    stale: { on: { STOP: { target: "stopped" } } },
    stopped: { type: "final" },
  },
});

export const runtimePhaseMachine = machine;
export type RuntimePhase = SnapshotFrom<typeof machine>["value"];
