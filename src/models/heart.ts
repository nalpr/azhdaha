import { Clock, Effect } from "effect";
import { compileBehavior, makeBehaviorTimeline, startPlayback, type CueOutcome } from "../engine";

/**
 * Level 3 · HEART. The dragon's heart answers only its own call: four beats, each one of four
 * runes (notes). The call is a BEHAVIOR TIMELINE: one phrase, sixteen authored cues (beat ×
 * rune), each guarded by a condition `b{beat}-r{rune}`. Your answer runs the SAME compiled
 * behavior with conditions bound to your grid, so the engine fires exactly the cues you lit.
 * Each fired cue pulses a voice on final-beast's Web Audio presentation device.
 * Win (engine fact): the cue outcomes of your playback, in order, equal the call's.
 */
export const BEATS = 4, RUNES = 4;
export const CALL = [2, 0, 3, 1] as const;
/** A devilish tetrachord (F · G♯ · C · D♯ an octave down), highest rune on top. */
export const FREQ = [174.61, 207.65, 261.63, 311.13];
export const STEP_MS = 360;
export const heartBehavior = {
  id: "azhdaha.heart",
  version: 1,
  initial: "idle",
  requires: ["expression"],
  states: [
    { id: "idle", on: { PLAY: "beating" } },
    {
      id: "beating",
      on: { STOP: "idle" },
      phrase: {
        done: "idle",
        interval: STEP_MS * BEATS + 200,
        count: 1,
        cues: Array.from({ length: BEATS }, (_, b) => Array.from({ length: RUNES }, (_, r) => ({ at: 1 + b * STEP_MS, action: `rune-${r}`, when: `b${b}-r${r}` }))).flat(),
      },
    },
  ],
} as const;
export const compiled = (() => {
  const c = compileBehavior(heartBehavior);
  if (c._tag !== "CompiledBehavior") throw c;
  return c;
})();
export type Beat = { beat: number; rune: number; at: number };

/**
 * Play a pattern through the engine's behavior timeline (live clock). `onCue` fires as each cue
 * runs (sound + light); resolves with the cue outcomes the engine reported, in order.
 */
export function play(id: string, pattern: readonly (number | undefined)[], onCue: (b: Beat) => void = () => {}) {
  const fired: Beat[] = [];
  const outcomes: CueOutcome[] = [];
  let start = 0;
  const conditions = Object.fromEntries(
    Array.from({ length: BEATS }, (_, b) => Array.from({ length: RUNES }, (_, r) => [`b${b}-r${r}`, () => pattern[b] === r] as const)).flat(),
  );
  const actions = Object.fromEntries(
    Array.from({ length: RUNES }, (_, r) => [
      `rune-${r}`,
      {
        service: "expression" as const,
        run: (cue: { at: number }) =>
          Effect.sync(() => {
            // the cue's own timeline instant says which beat it is
            const b = { beat: Math.round((cue.at - start - 1) / STEP_MS), rune: r, at: cue.at };
            fired.push(b);
            onCue(b);
          }),
      },
    ]),
  );
  const program = Effect.gen(function* () {
    const timeline = yield* makeBehaviorTimeline();
    const pb = yield* startPlayback(timeline, compiled, { id, services: ["expression"], conditions, actions, onOutcome: (o) => outcomes.push(o) });
    start = yield* Clock.currentTimeMillis;
    yield* pb.sendAndAwait("PLAY");
    yield* Effect.sleep(20);
    yield* pb.waitForState("idle");
  });
  return Effect.runPromise(Effect.scoped(program)).then(() => ({ fired, outcomes: outcomes.map((o) => ({ action: o.action, error: !!o.error })) }));
}
/** Engine fact compare: your fired cues vs the call's (actions in order + beat spacing). */
export function judge(call: { fired: Beat[] }, you: { outcomes: { action: string; error: boolean }[]; fired: Beat[] }) {
  const key = (f: Beat[]) => Array.from({ length: BEATS }, (_, b) => f.filter((x) => x.beat === b).map((x) => x.rune));
  const want = key(call.fired), got = key(you.fired);
  const wrong = want.findIndex((w, b) => JSON.stringify(w) !== JSON.stringify(got[b]));
  return { ok: wrong < 0 && you.outcomes.every((o) => !o.error), wrong, heard: got.map((g) => (g.length === 1 ? g[0] : g.length ? g : null)), want: want.map((w) => w[0]) };
}
