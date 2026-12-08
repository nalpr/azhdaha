import { expect, test } from "bun:test";
import { createTestModel } from "@xstate/test/paths";
import { createNavigation } from "./navigation-chart";

type Visit = Readonly<{ id: string }>;
const visit = (id: string): Visit => ({ id });

test("the navigation chart owns nested visits, handoff phase and exact cancellation", () => {
  const chart = createNavigation<Visit>();
  const state = () => chart.getSnapshot();
  expect(state().context.visits).toEqual([]);
  expect(state().context.handoff).toBeUndefined();

  chart.send({ type: "BEGIN_ENTER", visit: visit("a") });
  expect(state().context.handoff).toEqual({ kind: "enter", visit: visit("a") });
  expect(state().context.visits).toEqual([]);
  chart.send({ type: "COMMIT" });
  expect(state().context.visits).toEqual([visit("a")]);
  expect(state().context.handoff).toBeUndefined();

  chart.send({ type: "BEGIN_ENTER", visit: visit("b") });
  chart.send({ type: "CANCEL" });
  expect(state().context.visits).toEqual([visit("a")]);
  expect(state().context.handoff).toBeUndefined();

  chart.send({ type: "BEGIN_RETURN", visit: visit("a") });
  expect(state().context.handoff).toEqual({ kind: "return", visit: visit("a") });
  chart.send({ type: "COMMIT" });
  expect(state().context.visits).toEqual([]);

  chart.send({ type: "BEGIN_RETURN", visit: visit("a") });
  expect(state().context.handoff).toBeUndefined();
});

test("a transition rejects a second begin and commits exactly one layer", () => {
  const chart = createNavigation<Visit>();
  chart.send({ type: "BEGIN_ENTER", visit: visit("a") });
  chart.send({ type: "BEGIN_ENTER", visit: visit("b") });
  expect(chart.getSnapshot().context.handoff).toEqual({ kind: "enter", visit: visit("a") });
  chart.send({ type: "COMMIT" });
  expect(chart.getSnapshot().context.visits).toEqual([visit("a")]);
  chart.send({ type: "COMMIT" });
  expect(chart.getSnapshot().context.visits).toEqual([visit("a")]);
});

test("generated navigation paths match the visit-stack model", async () => {
  type Visit = Readonly<{ id: string }>;
  type Observation = Readonly<{
    visits: readonly Visit[];
    handoff?: Readonly<{ kind: "enter" | "return"; visit: Visit }>;
  }>;
  type State = Observation & Readonly<{ steps: number }>;
  type Event =
    | Readonly<{ type: "BEGIN_ENTER" | "BEGIN_RETURN" }>
    | Readonly<{ type: "COMMIT" | "CANCEL" }>;
  const visit = { id: "v" };
  const model = createTestModel<State, Event, Observation>({
    initial: () => ({ visits: [], steps: 0 }),
    choices: ({ visits, handoff, steps }) =>
      steps >= 8
        ? []
        : handoff
          ? [{ type: "COMMIT" }, { type: "CANCEL" }]
          : [
              ...(visits.length < 2 ? [{ type: "BEGIN_ENTER" as const }] : []),
              ...(visits.length ? [{ type: "BEGIN_RETURN" as const }] : []),
            ],
    step: (state, event): State => {
      const steps = state.steps + 1;
      if (event.type === "BEGIN_ENTER")
        return state.handoff
          ? { ...state, steps }
          : { ...state, handoff: { kind: "enter", visit }, steps };
      if (event.type === "BEGIN_RETURN")
        return state.handoff || !state.visits.length
          ? { ...state, steps }
          : { ...state, handoff: { kind: "return", visit }, steps };
      if (event.type === "CANCEL") return { ...state, handoff: undefined, steps };
      if (!state.handoff) return { ...state, steps };
      return state.handoff.kind === "enter"
        ? { visits: [...state.visits, state.handoff.visit], steps }
        : { visits: state.visits.slice(0, -1), steps };
    },
    observe: ({ visits, handoff }): Observation => ({ visits, handoff }),
  });
  const { results } = await model.test({
    limit: 40,
    sut: () => {
      const chart = createNavigation<Visit>();
      return {
        send: (event: Event) => {
          if (event.type === "BEGIN_ENTER" || event.type === "BEGIN_RETURN")
            chart.send({ type: event.type, visit });
          else chart.send({ type: event.type });
        },
        read: (): Observation => {
          const { visits, handoff } = chart.getSnapshot().context;
          return { visits, handoff };
        },
      };
    },
  });
  expect(results.every(({ passed }) => passed)).toBe(true);
  expect(results.some(({ path }) => path.steps.length === 8)).toBe(true);
});
