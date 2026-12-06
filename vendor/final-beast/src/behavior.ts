import {
  createEffectActor,
  createEffectLogic,
  sendAndAwait,
  setupEffect,
  waitFor,
} from "@xstate/effect";
import {
  Cause,
  Clock,
  Context,
  Data,
  Deferred,
  Effect,
  Exit,
  Fiber,
  Option,
  Queue,
  Schema,
} from "effect";
import { standardSchemaValidator } from "xstate/validation";
import type { WorldRejected } from "./world-document";

const Name = Schema.NonEmptyString;
const StateId = Schema.String.check(Schema.isPattern(/^[a-z][a-z0-9-]*$/));
const Service = Schema.Literals(["expression", "construction", "progress"]);
const Controls = Schema.Struct({
  PLAY: Schema.optionalKey(StateId),
  PAUSE: Schema.optionalKey(StateId),
  STOP: Schema.optionalKey(StateId),
  RESET: Schema.optionalKey(StateId),
});
const Millis = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 60_000 }));
const Phrase = Schema.Struct({
  done: StateId,
  interval: Millis,
  count: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 32 })),
  while: Schema.optionalKey(Name),
  cues: Schema.Array(
    Schema.Struct({ at: Millis, action: Name, when: Schema.optionalKey(Name) }),
  ).check(Schema.isMinLength(1), Schema.isMaxLength(16)),
});
export const BehaviorDefinitionSchema = Schema.Struct({
  id: Name,
  version: Schema.Literal(1),
  initial: StateId,
  requires: Schema.Array(Service),
  states: Schema.Array(
    Schema.Struct({ id: StateId, on: Controls, phrase: Schema.optionalKey(Phrase) }),
  ).check(Schema.isMinLength(1), Schema.isMaxLength(8)),
});
export type BehaviorDefinition = typeof BehaviorDefinitionSchema.Type;
type Control = keyof typeof Controls.Type;
type Service = typeof Service.Type;

export class BehaviorRejected extends Data.TaggedError("BehaviorRejected")<{
  readonly reason: "definition" | "reference" | "service" | "binding";
  readonly detail: string;
}> {}

export type Cue = Readonly<{ playback: string; at: number; cycle: number }>;
type CueError = BehaviorRejected | WorldRejected;
export type CueOutcome = Cue & { readonly action: string; readonly error?: CueError };
/**
 * Concurrency is a claim by the consumer that cues in different lanes do not
 * conflict. Omit it to join the one default serial lane.
 */
export type IndependentLane = Readonly<{ mode: "independent"; lane: string }>;
type Bindings = Readonly<{
  id: string;
  concurrency?: IndependentLane;
  services: readonly Service[];
  conditions: Readonly<Record<string, () => boolean>>;
  actions: Readonly<
    Record<string, { service: Service; run: (cue: Cue) => Effect.Effect<void, CueError> }>
  >;
  onOutcome?: (outcome: CueOutcome) => void;
}>;
type Step =
  | { at: number; kind: "condition"; name: string }
  | { at: number; kind: "cue"; action: string; when?: string; cycle: number }
  | { at: number; kind: "finish" };
type Action = Bindings["actions"][string];
/** Authored names are resolved once, before the actor starts. */
type PreparedStep =
  | { at: number; kind: "condition"; name: string; holds: () => boolean }
  | {
      at: number;
      kind: "cue";
      action: string;
      run: Action["run"];
      when?: () => boolean;
      cycle: number;
    }
  | { at: number; kind: "finish" };
type PreparedPlan = Readonly<{
  id: string;
  concurrency?: IndependentLane;
  steps: ReadonlyMap<string, readonly PreparedStep[]>;
  onOutcome?: Bindings["onOutcome"];
}>;
type Cursor = {
  generation: number;
  steps: readonly PreparedStep[];
  index: number;
  elapsed: number;
};
type Instance = { plan: PreparedPlan; cursor?: Cursor };
type Run = {
  instance: Instance;
  cursor: Cursor;
  began: number;
  done: Deferred.Deferred<void>;
  cancelled: Deferred.Deferred<void>;
  /** One cue may be in flight per playback; different playbacks are independent. */
  busy: boolean;
};

const reject = (reason: BehaviorRejected["reason"], detail: string) =>
  new BehaviorRejected({ reason, detail });
const decode = Schema.decodeUnknownResult(BehaviorDefinitionSchema);
const controlNames = Object.keys(Controls.fields) as Control[];

class BehaviorTimeline extends Context.Service<
  BehaviorTimeline,
  {
    instances: Map<string, Instance>;
    run: (id: string, state: string, generation: number) => Effect.Effect<void>;
  }
>()("final-beast/BehaviorTimeline") {}

// One dispatcher owns admission order within this World. The queue wakes it
// when membership changes; wake-ups, unlike cues, may safely coalesce.
export const makeBehaviorTimeline = Effect.fn("BehaviorTimeline.open")(function* () {
  const clock = yield* Clock.Clock;
  const wake = yield* Queue.sliding<void>(1);
  const active = new Map<Instance, Run>();
  const lanes = new Map<string, Run>();
  const instances = new Map<string, Instance>();
  const SERIAL_LANE = "";
  const laneOf = (track: Run) => track.instance.plan.concurrency?.lane ?? SERIAL_LANE;
  const now = () => clock.currentTimeMillisUnsafe();
  const changed = () => Queue.offerUnsafe(wake, undefined);
  const finish = (track: Run) => {
    if (active.get(track.instance) !== track) return;
    active.delete(track.instance);
    track.instance.cursor = undefined;
    Deferred.doneUnsafe(track.done, Effect.void);
    changed();
  };
  // A consumer defect cannot stop the shared dispatcher. A thrown condition
  // is a defect distinct from a condition that legitimately returns false.
  const report = (message: string, cause: Cause.Cause<unknown>) =>
    Effect.logError(message, cause).pipe(Effect.ignoreCause);
  const holds = (check: () => boolean, name: string) =>
    Effect.try(() => Boolean(check())).pipe(
      Effect.map((value) => ({ value, failed: false })),
      Effect.catchCause((cause) =>
        report(`Behavior condition failed: ${name}`, cause).pipe(
          Effect.as({ value: false, failed: true }),
        ),
      ),
    );
  // Admission is deterministic. Cues share the default serial lane unless the
  // consumer explicitly claims that its lane is independent. A lane remains held
  // until interrupted work has finished its own finalizers, not merely until the
  // cancellation signal is delivered.
  const executeCue = (track: Run, step: Extract<PreparedStep, { kind: "cue" }>, cue: Cue) => {
    const lane = laneOf(track);
    const release = Effect.sync(() => {
      if (lanes.get(lane) === track) lanes.delete(lane);
      changed();
    });
    return Effect.gen(function* () {
      const fiber = yield* Effect.forkScoped(Effect.suspend(() => step.run(cue)));
      const exit = yield* Effect.raceFirst(
        Fiber.await(fiber),
        Deferred.await(track.cancelled).pipe(
          Effect.andThen(Fiber.interrupt(fiber)),
          Effect.andThen(Fiber.await(fiber)),
        ),
      );
      if (active.get(track.instance) !== track) return;
      const error = Exit.isFailure(exit)
        ? (Option.getOrUndefined(Cause.findErrorOption(exit.cause)) ??
          new BehaviorRejected({ reason: "binding", detail: "action defect" }))
        : undefined;
      yield* Effect.sync(() =>
        track.instance.plan.onOutcome?.({
          ...cue,
          action: step.action,
          ...(error === undefined ? {} : { error }),
        }),
      ).pipe(Effect.catchCause((cause) => report("Behavior outcome callback failed", cause)));
      track.busy = false;
      changed();
    }).pipe(Effect.ensuring(release));
  };
  const tick = Effect.gen(function* () {
    while (true) {
      let next: Run | undefined;
      let at = Infinity;
      for (const track of active.values()) {
        if (track.busy || lanes.has(laneOf(track))) continue;
        const due = track.began + track.cursor.steps[track.cursor.index]!.at;
        if (
          due < at ||
          (due === at && next !== undefined && track.instance.plan.id < next.instance.plan.id)
        ) {
          next = track;
          at = due;
        }
      }
      if (!next) {
        yield* Queue.take(wake);
        continue;
      }
      const wait = at - now();
      if (wait > 0) {
        yield* Effect.raceFirst(Effect.sleep(wait), Queue.take(wake));
        continue;
      }
      const track = next;
      const step = track.cursor.steps[track.cursor.index++]!;
      if (step.kind === "finish") {
        finish(track);
        continue;
      }
      if (step.kind === "condition") {
        const condition = yield* holds(step.holds, step.name);
        if (condition.failed || !condition.value) finish(track);
        continue;
      }
      const cue = { playback: track.instance.plan.id, at, cycle: step.cycle };
      if (step.when) {
        const condition = yield* holds(step.when, step.action);
        if (condition.failed) {
          finish(track);
          continue;
        }
        if (!condition.value) continue;
      }
      track.busy = true;
      lanes.set(laneOf(track), track);
      yield* Effect.forkScoped(executeCue(track, step, cue));
    }
  });
  const recovered = tick.pipe(
    Effect.catchCauseIf(
      (cause) => !Cause.hasInterrupts(cause),
      (cause) =>
        report("Behavior dispatcher recovered", cause).pipe(
          Effect.andThen(Effect.sleep("1 millis")),
        ),
    ),
  );
  yield* Effect.forkScoped(Effect.interruptible(Effect.forever(recovered)));
  const run: BehaviorTimeline["Service"]["run"] = (id, state, generation) =>
    Effect.suspend(() => {
      const instance = instances.get(id);
      if (!instance) return Effect.void;
      const steps = instance.plan.steps.get(state);
      if (!steps) return Effect.void;
      return Effect.acquireUseRelease(
        Effect.sync(() => {
          const old = active.get(instance);
          if (old) {
            old.cursor.elapsed = now() - old.began;
            Deferred.doneUnsafe(old.cancelled, Effect.void);
          }
          const previous = instance.cursor;
          const cursor =
            previous?.generation === generation && previous.steps === steps
              ? previous
              : { generation, steps, index: 0, elapsed: 0 };
          instance.cursor = cursor;
          const track = {
            instance,
            cursor,
            began: now() - cursor.elapsed,
            done: Deferred.makeUnsafe<void>(),
            cancelled: Deferred.makeUnsafe<void>(),
            busy: false,
          };
          active.set(instance, track);
          changed();
          return track;
        }),
        (track) => Deferred.await(track.done),
        (track) =>
          Effect.sync(() => {
            if (active.get(instance) !== track) return;
            track.cursor.elapsed = now() - track.began;
            active.delete(instance);
            Deferred.doneUnsafe(track.cancelled, Effect.void);
            changed();
          }),
      );
    });
  return BehaviorTimeline.of({ run, instances });
});

const PlaybackContext = Schema.Struct({ playback: Name, generation: Schema.Int });
type PlaybackContext = typeof PlaybackContext.Type;
const NoPayload = Schema.Struct({});
const perform = createEffectLogic(({ input }: { input: PlaybackContext & { state: string } }) =>
  BehaviorTimeline.use((timeline) => timeline.run(input.playback, input.state, input.generation)),
);
const setup = setupEffect({
  actors: { perform },
  validator: standardSchemaValidator(),
  schemas: {
    input: Name,
    context: PlaybackContext,
    events: {
      PLAY: NoPayload,
      PAUSE: NoPayload,
      STOP: NoPayload,
      RESET: NoPayload,
    } satisfies Record<Control, typeof NoPayload>,
  },
});
const transitions = (on: typeof Controls.Type) => {
  const result: Partial<
    Record<
      Control,
      (args: { context: PlaybackContext }) => {
        target: string;
        context?: { generation: number };
      }
    >
  > = {};
  for (const event of controlNames) {
    const target = on[event];
    if (!target) continue;
    result[event] = ({ context }) => ({
      target,
      ...(event === "STOP" || event === "RESET"
        ? { context: { generation: context.generation + 1 } }
        : {}),
      ...(event === "RESET" ? { reenter: true } : {}),
    });
  }
  return result;
};

export function compileBehavior(input: unknown) {
  const decoded = decode(input, { onExcessProperty: "error" });
  if (decoded._tag === "Failure") return reject("definition", "Invalid behavior definition.");
  const { id, states, initial, requires } = decoded.success;
  const ids = new Set(states.map((state) => state.id));
  if (ids.size !== states.length || !ids.has(initial))
    return reject("reference", "Duplicate state or missing initial state.");
  const actions = new Set<string>();
  const conditions = new Set<string>();
  const scores = new Map<string, readonly Step[]>();
  for (const { id: state, on, phrase } of states) {
    for (const target of Object.values(on))
      if (!ids.has(target)) return reject("reference", target);
    if (!phrase) continue;
    if (!ids.has(phrase.done) || states.find(({ id }) => id === phrase.done)?.phrase)
      return reject("reference", phrase.done);
    const ordered = phrase.cues.toSorted((a, b) => a.at - b.at);
    if (ordered.at(-1)!.at >= phrase.interval) return reject("definition", "Cue outside phrase.");
    const steps: Step[] = [];
    if (phrase.while) conditions.add(phrase.while);
    for (const { action, when } of ordered) {
      actions.add(action);
      if (when) conditions.add(when);
    }
    for (let cycle = 0; cycle < phrase.count; cycle++) {
      const at = cycle * phrase.interval;
      if (phrase.while) steps.push({ at: at + 1, kind: "condition", name: phrase.while });
      for (const cue of ordered) steps.push({ ...cue, at: at + cue.at, kind: "cue", cycle });
    }
    steps.push({ at: steps.at(-1)!.at, kind: "finish" });
    scores.set(state, steps);
  }
  const machine = setup.createMachine({
    id,
    context: ({ input }) => ({ playback: input, generation: 0 }),
    initial,
    states: Object.fromEntries(
      states.map(({ id: state, on, phrase }) => [
        state,
        {
          on: transitions(on),
          ...(phrase
            ? {
                invoke: {
                  src: "perform" as const,
                  input: ({ context }: { context: PlaybackContext }) => ({
                    ...context,
                    state,
                  }),
                  onDone: { target: phrase.done },
                },
              }
            : {}),
        },
      ]),
    ),
  });
  return { _tag: "CompiledBehavior" as const, machine, requires, actions, conditions, scores };
}

export const startPlayback = Effect.fn("Behavior.start")(function* (
  timeline: BehaviorTimeline["Service"],
  compiled: Extract<ReturnType<typeof compileBehavior>, { _tag: "CompiledBehavior" }>,
  bindings: Bindings,
) {
  if (!bindings.id || timeline.instances.has(bindings.id))
    return yield* reject("binding", bindings.id);
  if (bindings.concurrency && !bindings.concurrency.lane)
    return yield* reject("binding", "independence lane");
  for (const service of compiled.requires)
    if (!bindings.services.includes(service)) return yield* reject("service", service);
  for (const condition of compiled.conditions)
    if (!Object.hasOwn(bindings.conditions, condition)) return yield* reject("binding", condition);
  for (const action of compiled.actions) {
    if (!Object.hasOwn(bindings.actions, action)) return yield* reject("binding", action);
    if (!compiled.requires.includes(bindings.actions[action]!.service))
      return yield* reject("service", action);
  }
  const plan: PreparedPlan = {
    id: bindings.id,
    concurrency: bindings.concurrency,
    steps: new Map(
      [...compiled.scores].map(([state, steps]) => [
        state,
        steps.map((step): PreparedStep => {
          if (step.kind === "condition") return { ...step, holds: bindings.conditions[step.name]! };
          if (step.kind === "cue") {
            const { when, ...cue } = step;
            return {
              ...cue,
              run: bindings.actions[step.action]!.run,
              ...(when === undefined ? {} : { when: bindings.conditions[when]! }),
            };
          }
          return step;
        }),
      ]),
    ),
    onOutcome: bindings.onOutcome,
  };
  yield* Effect.acquireRelease(
    Effect.sync(() => timeline.instances.set(bindings.id, { plan })),
    () =>
      Effect.sync(() => {
        timeline.instances.delete(bindings.id);
      }),
  );
  const actor = yield* createEffectActor(compiled.machine, { input: bindings.id }).pipe(
    Effect.provideService(BehaviorTimeline, timeline),
  );
  return {
    send: (type: Control) => actor.send({ type }),
    sendAndAwait: (type: Control) => sendAndAwait(actor, { type }).pipe(Effect.asVoid),
    waitForState: (state: string) =>
      waitFor(actor, (snapshot) => snapshot.value === state).pipe(Effect.asVoid),
    state: () => actor.getSnapshot().value,
  };
});
