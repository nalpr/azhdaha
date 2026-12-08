import { Effect, Exit, Scope } from "effect";
import { checkpoint } from "../engine";
import { checkpointPhysical, compilePhysical, startPhysicalTrial, type PhysicalDefinition, type PhysicalSample } from "../engine-runtime";
import { must, type Table } from "./base";

/**
 * A fixed-step physical trial bound to the Table's committed snapshot. It lives in its own
 * Scope (closed by stop()). publish() checkpoints accepted dynamic poses back into the World.
 */
export function openTrial(table: Table, def: PhysicalDefinition, seed = 7) {
  const compiled = must(compilePhysical(def, table.read()), "compile physics");
  const port = checkpoint(table.execution, table.world);
  const scope = Effect.runSync(Scope.make());
  const trial = Effect.runSync(Scope.provide(scope)(startPhysicalTrial(compiled, { port }, { seed })));
  must(trial.start(), "start");
  let sample: PhysicalSample = trial.snapshot();
  const events: PhysicalSample["events"][number][] = [];
  return {
    trial,
    compiled,
    get sample() {
      return sample;
    },
    events,
    step(commands: Parameters<typeof trial.step>[0] = []) {
      sample = must(trial.step(commands), "step");
      events.push(...sample.events);
      return sample;
    },
    settled() {
      return sample.bodies.every((b) => b.sleeping || compiled.bodies.find((c) => c.id === b.id)?.type !== "dynamic" || Math.hypot(b.velocity.x, b.velocity.y) < 2);
    },
    publish(ids: readonly string[]) {
      return must(checkpointPhysical(port, trial, ids), "checkpoint");
    },
    stop() {
      trial.stop();
      Effect.runSync(Scope.close(scope, Exit.void));
    },
  };
}
export type Trial = ReturnType<typeof openTrial>;
