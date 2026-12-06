import { expect, test } from "bun:test";
import { Effect, Schema } from "effect";
import { openAutonomy } from "./autonomy";
import { Adaptation, AutonomyRejected, Horizon } from "./autonomy-contracts";
import { areaId, nodeId, worldId } from "./contracts";
import { compileColliders, CollisionRejected } from "./collision-geometry";
import { openNapeCollisionQueries } from "./collision-nape";
import { grant } from "./authoring-grant";
import { OperationRejected } from "./operation-contracts";
import { OperationWorkspace } from "./operations";
import { transformAt } from "./spatial-affine";
import { emptyWorld, WorldRejected } from "./world-document";

type Failure = AutonomyRejected | CollisionRejected | OperationRejected | WorldRejected;
function checked<A>(value: A): Exclude<A, Failure> {
  if (
    value instanceof AutonomyRejected ||
    value instanceof OperationRejected ||
    value instanceof WorldRejected ||
    value instanceof CollisionRejected
  )
    throw value;
  return value as Exclude<A, Failure>;
}
const world = worldId("autonomy-control");
const zero = { x: 0, y: 0 };
const node = (id: string, kind: string, x: number, y: number) => ({
  id: nodeId(id),
  kind,
  parent: null,
  pose: transformAt(x, y),
});
const body = node("driver", "cart", 0, 0);
const goal = (id: string, actions: readonly string[], spatial = false) => ({
  id,
  actions,
  derives: [],
  complete: [{ key: "done", value: true }],
  priority: 2,
  spatial,
});
const ref = (id: string) => ({ id, version: 1 });
const empty = { units: [], kinds: [] };
const entity = (id: string, goals: readonly ReturnType<typeof goal>[] = []) => ({
  id,
  goals,
  assignable: goals.map(({ id }) => id),
  capabilities: [],
  actions: [],
  sources: [],
  uncertainty: { minimum: 0.6, below: "defer" },
  strategy: "ranked",
});
const action = (id: string, admission = "automatic") => ({
  id,
  admission,
  definition: ref(id),
  input: {},
  requires: [{ key: "ready", value: true }],
  predicts: [{ key: "done", value: true }],
  cost: 1,
  ticks: 1,
  claims: [],
});
const operation = (id: string, extra: object = {}) => ({
  ...ref(id),
  input: {},
  output: {},
  selection: "declared-order",
  switches: [],
  alternatives: [
    {
      id: "main",
      cost: 0,
      stages: [
        {
          id: "stage",
          after: [],
          monitors: [],
          resources: [],
          worlds: [],
          children: [],
          result: {},
          ...extra,
        },
      ],
    },
  ],
});
const grantPort = (
  workspace: OperationWorkspace,
  principal: string,
  ids: readonly string[] = [],
  spatial = false,
  stores: readonly object[] = [],
) => {
  const readWorlds = [];
  if (spatial) readWorlds.push(world);
  return checked(
    workspace.issue({
      resources: { principal, stores },
      readWorlds,
      authoring: [grant(world, ["driver"])],
      definitions: ids.map(ref),
      effects: [],
      steps: 3,
      depth: 0,
    }),
  );
};
const options = { objectives: [], sharing: [], approvalTtl: 3 };

test("exact room, Area, group and object bindings keep independent goal lifetimes", () => {
  Effect.runSync(
    Effect.scoped(
      Effect.gen(function* () {
        const area = {
          id: areaId("inventory"),
          label: "Inventory",
          edge: "exclusive",
          intensity: 1,
          shape: { kind: "rect", x: 0, y: 0, width: 10, height: 10 },
        };
        const board = {
          ...emptyWorld(world),
          nodes: [body, node("rack", "group", 10, 0)],
          areas: [area],
        };
        const workspace = checked(
          OperationWorkspace.open({
            namespace: world,
            worlds: [board],
            resources: empty,
            definitions: [],
          }),
        );
        const definitions = [
          {
            ...entity("body", [goal("dock", [], true), goal("observe", [])]),
            binding: { kind: "object", world, node: body.id },
          },
          { ...entity("group"), binding: { kind: "group", world, node: nodeId("rack") } },
          { ...entity("area"), binding: { kind: "area", world, area: area.id } },
          { ...entity("room"), binding: { kind: "world", world } },
          entity("remote"),
        ];
        const autonomy = yield* openAutonomy(
          { ...options, entities: definitions },
          {
            operations: Object.fromEntries(
              definitions.map(({ id }) => [id, grantPort(workspace, id, [], true)]),
            ),
          },
        );
        for (const id of ["body", "group", "area", "room"])
          expect(checked(checked(autonomy.agent(id)).inspect()).binding).toBe("bound");
        expect(checked(checked(autonomy.agent("remote")).inspect()).binding).toBe("unbound");
        const agent = checked(autonomy.agent("body"));
        checked(agent.assign("dock"));
        checked(agent.assign("observe"));
        const edit = workspace.structural([grant(world, [body.id])]);
        checked(
          edit.apply(
            [{ world, edits: [{ kind: "delete", id: body.id }] }],
            [workspace.worlds.read(world)!],
          ),
        );
        checked(
          edit.apply(
            [{ world, edits: [{ kind: "place", node: body }] }],
            [workspace.worlds.read(world)!],
          ),
        );
        checked(autonomy.step(1));
        expect(checked(agent.inspect()).binding).toBe("invalid");
        expect(checked(agent.inspect()).goals).toHaveLength(2);
        expect(
          checked(agent.inspect())
            .decisions.filter((event) => event.kind === "status")
            .map(({ outcome }) => outcome),
        ).toEqual(["binding unavailable", "condition"]);
      }),
    ),
  );
});

test("incomplete and low-confidence observations cannot authorize action, including at the configured threshold", () => {
  Effect.runSync(
    Effect.scoped(
      Effect.gen(function* () {
        const workspace = checked(
          OperationWorkspace.open({
            namespace: "certainty",
            worlds: [emptyWorld(world)],
            resources: empty,
            definitions: [operation("dispatch")],
          }),
        );
        const definitions = ["gather", "defer", "assist", "threshold", "partial", "redacted"].map(
          (id) => {
            const uncertainty = { minimum: 0.6, below: "defer" };
            if (id === "gather" || id === "assist") uncertainty.below = id;
            let confidence = 0.59;
            if (id === "threshold") confidence = 0.6;
            const signal = {
              id: "report",
              kind: "signal",
              key: "ready",
              port: id,
              trust: 1,
              ttl: 3,
              confidence,
            };
            const query = {
              id: "coverage",
              kind: "spatial",
              key: "ready",
              trust: 1,
              ttl: 3,
              confidence: 1,
              scope: { worlds: [world] },
              query: { where: { kind: "all" } },
              test: { coverage: "partial", minimum: 1, matched: true, unmatched: false },
            };
            const sources = [signal as object];
            if (id === "partial" || id === "redacted") sources.splice(0, 1, query);
            return {
              ...entity(id, [goal("dispatch", ["dispatch"])]),
              actions: [action("dispatch")],
              uncertainty,
              sources,
            };
          },
        );
        const autonomy = yield* openAutonomy(
          { ...options, entities: definitions },
          {
            operations: Object.fromEntries(
              definitions.map(({ id }) => [
                id,
                grantPort(workspace, id, ["dispatch"], id === "partial"),
              ]),
            ),
          },
        );
        let sequence = 0;
        for (const { id } of definitions) {
          checked(checked(autonomy.agent(id)).assign("dispatch"));
          if (id !== "partial" && id !== "redacted")
            checked(
              autonomy.signal({
                port: id,
                value: true,
                at: 1,
                sequence: ++sequence,
                revision: 1,
              }),
            );
        }
        checked(
          autonomy.signal({
            port: "threshold",
            value: false,
            at: 2,
            sequence: ++sequence,
            revision: 1,
          }),
        );
        checked(autonomy.step(1));
        for (const name of ["gather", "defer", "assist"]) {
          const view = checked(checked(autonomy.agent(name)).inspect());
          expect(view.decisions.at(-1)).toMatchObject({
            kind: "status",
            outcome: name,
            blockers: ["ready"],
          });
          expect(view.goals[0]?.run).toBeUndefined();
        }
        expect(checked(checked(autonomy.agent("partial")).inspect()).beliefs[0]?.status).toBe(
          "unknown",
        );
        expect(checked(checked(autonomy.agent("redacted")).inspect()).beliefs[0]?.status).toBe(
          "invalid",
        );
        const view = checked(checked(autonomy.agent("threshold")).inspect());
        expect(view.goals[0]?.run).toBeString();
        expect(view.goals[0]?.phase).toBe("running");
        checked(autonomy.step(2));
        checked(autonomy.step(3));
        const actual = checked(checked(autonomy.agent("threshold")).inspect());
        expect(
          actual.decisions.some(
            (event) => event.kind === "verified" && event.outcome === "completed",
          ),
        ).toBe(true);
        expect(actual.goals[0]?.phase).not.toBe("completed");
      }),
    ),
  );
});

test("strategy output and configured budgets are validated before any mutation", () => {
  const workspace = checked(
    OperationWorkspace.open({
      namespace: "strategy",
      worlds: [],
      resources: empty,
      definitions: [operation("mutate")],
    }),
  );
  const issued = grantPort(workspace, "desk", ["mutate"]);
  const definition = {
    ...entity("desk", [goal("own-objective", ["mutate"])]),
    actions: [action("mutate")],
    strategy: "invalid-strategy",
    horizon: { actions: 1, ticks: 1, expansions: 1, replans: 1 },
  };
  const broken = (path: string[], expansions: number) => ({
    id: "invalid-strategy",
    version: 1,
    decide: () => ({ path, expansions, outcome: "planned" as const, alternatives: [] }),
  });
  const base = workspace.checkpoint();
  const candidates = [
    broken(["mutate", "mutate"], 1),
    broken(["foreign"], 1),
    broken(["mutate"], 2),
  ];
  for (const strategy of candidates)
    Effect.runSync(
      Effect.scoped(
        Effect.gen(function* () {
          const autonomy = yield* openAutonomy(
            { ...options, entities: [definition] },
            {
              operations: { desk: issued },
              strategies: [strategy],
            },
          );
          const desk = checked(autonomy.agent("desk"));
          checked(desk.assign("own-objective"));
          checked(autonomy.step(1));
          expect(checked(desk.inspect()).decisions.at(-1)).toMatchObject({
            outcome: "strategy rejected",
          });
        }),
      ),
    );
  expect(workspace.checkpoint()).toBe(base);
  const cyclic = { ...definition, goals: [{ ...definition.goals[0], derives: ["own-objective"] }] };
  const invalid = Effect.runSync(
    Effect.scoped(
      Effect.result(
        openAutonomy(
          { ...options, entities: [cyclic] },
          { operations: { desk: issued }, strategies: candidates.slice(0, 1) },
        ),
      ),
    ),
  );
  expect(invalid._tag).toBe("Failure");
});

const board = {
  ...emptyWorld(world),
  nodes: [body, node("barrier", "obstacle", 2, 4), node("fixed", "obstacle", 0, 2)],
};
const collision = {
  colliders: checked(
    compileColliders({
      world,
      version: 1,
      colliders: board.nodes.map(({ id }) => ({
        id,
        space: { kind: "node", node: id },
        center: zero,
        shape: { kind: "circle", radius: 0.4 },
        participation: "block",
        category: 1,
        mask: 1,
      })),
    }),
  ),
  queries: openNapeCollisionQueries(),
};
const travel = (id: string, to: { x: number; y: number }, resources: readonly object[] = []) =>
  operation(id, {
    translation: { from: zero, to },
    worlds: [{ world, edits: [{ kind: "move", id: body.id, edit: { translate: to } }] }],
    resources,
  });

test("checked movement revalidates the prepared solution and keeps resources atomic after admission", () => {
  const resources = {
    units: [{ id: "each", dimension: "count", scale: { numerator: "1", denominator: "1" } }],
    kinds: [
      {
        id: "passage",
        mode: "individual",
        dimension: "count",
        quantum: { numerator: "1", denominator: "1" },
        decimals: 0,
        properties: {},
      },
    ],
  };
  const book = {
    id: "booking",
    requirements: [{ resource: "passage", quanta: "1", stores: ["gate"] }],
    priority: 1,
    preemptible: false,
    recovery: "explicit",
    ordering: [],
  };
  const input = {
    namespace: "movement",
    worlds: [board],
    resources,
    definitions: [travel("cross", { x: 5, y: 0 }, [{ kind: "reserve", request: book }])],
    ledger: {
      stores: [{ id: "gate", scope: { kind: "shared" } }],
      holdings: [
        {
          id: "passage-token",
          resource: "passage",
          quanta: "1",
          owner: "driver",
          custodian: "driver",
          users: ["driver"],
          properties: {},
          location: { kind: "store", store: "gate" },
        },
      ],
      issued: ["passage-token"],
      reservations: [],
      shipments: [],
      events: [],
    },
  };
  const permission = [{ id: "gate", actions: ["read", "use", "allocate"] }];
  const unbound = checked(OperationWorkspace.open(input));
  const missing = grantPort(unbound, "driver", ["cross"], true, permission);
  expect(
    checked(missing.preflight({ id: "missing", definition: ref("cross"), input: {} })).blockers[0]
      ?.kind,
  ).toBe("binding");
  const workspace = checked(
    OperationWorkspace.open(input, { blockingMotion: { [world]: collision } }),
  );
  const driver = grantPort(workspace, "driver", ["cross"], true, permission);
  const staged = checked(driver.preflight({ id: "drive", definition: ref("cross"), input: {} }));
  checked(driver.admit(staged));
  const open = workspace.structural([grant(world, ["barrier"])]);
  const move = (offset: number) =>
    checked(
      open.apply(
        [
          {
            world,
            edits: [
              { kind: "move", id: nodeId("barrier"), edit: { translate: { x: 0, y: offset } } },
            ],
          },
        ],
        [workspace.worlds.read(world)!],
      ),
    );
  move(-4);
  const rejected = checked(driver.advance("drive"));
  expect(rejected).toMatchObject({ phase: "blocked", results: [] });
  expect(rejected.blockers[0]?.cause).toContain("collision:");
  expect(workspace.worlds.read(world)?.poses.find(({ id }) => id === body.id)?.matrix.tx).toBe(0);
  expect(driver.reader.operational?.read().members.some(({ id }) => id === "booking")).toBe(false);
  move(4);
  expect(checked(driver.advance("drive")).results).toHaveLength(1);
  expect(workspace.worlds.read(world)?.poses.find(({ id }) => id === body.id)?.matrix.tx).toBe(5);
  expect(driver.reader.operational?.read().members.find(({ id }) => id === "booking")?.phase).toBe(
    "allocated",
  );
});

test("route adaptation counts verified denials and honors a non-default cooldown", () => {
  Effect.runSync(
    Effect.scoped(
      Effect.gen(function* () {
        const workspace = checked(
          OperationWorkspace.open(
            {
              namespace: "adapt",
              worlds: [board],
              resources: empty,
              definitions: [travel("north", { x: 0, y: 5 })],
            },
            { blockingMotion: { [world]: collision } },
          ),
        );
        const route = {
          ...action("north"),
          spatial: true,
          requires: [{ key: "position", value: "start" }],
          predicts: [
            { key: "position", value: "north" },
            { key: "done", value: true },
          ],
          travel: { from: "start", to: "north", clearance: 12, capability: "cart", risk: 2 },
        };
        const autonomy = yield* openAutonomy(
          {
            ...options,
            entities: [
              {
                ...entity("driver", [goal("reach", ["north"], true)]),
                binding: { kind: "object", world, node: body.id },
                width: 8,
                capabilities: ["cart"],
                strategy: "lowest-cost",
                adaptation: { next: "low-risk", denials: 1, window: 2, cooldown: 3 },
                actions: [route],
                sources: [
                  {
                    id: "here",
                    key: "position",
                    port: "here",
                    kind: "signal",
                    ttl: 10,
                    trust: 1,
                    confidence: 1,
                  },
                ],
              },
            ],
          },
          { operations: { driver: grantPort(workspace, "driver", ["north"], true) } },
        );
        const driver = checked(autonomy.agent("driver"));
        checked(driver.assign("reach"));
        checked(autonomy.signal({ port: "here", value: "start", at: 1, revision: 1, sequence: 1 }));
        checked(autonomy.step(1));
        expect(
          checked(driver.inspect()).decisions.some(
            (event) => event.kind === "verified" && event.outcome === "denied",
          ),
        ).toBe(true);
        checked(autonomy.step(2));
        expect(checked(driver.inspect()).strategy).toBe("lowest-cost");
        checked(autonomy.step(3));
        expect(checked(driver.inspect()).strategy).toBe("low-risk");
        checked(autonomy.step(4));
        expect(
          checked(driver.inspect()).decisions.filter(
            (event) => event.kind === "status" && event.outcome.startsWith("adapted"),
          ),
        ).toHaveLength(1);
        expect(
          workspace.worlds.read(world)?.poses.find(({ id }) => id === body.id)?.matrix,
        ).toMatchObject({ tx: 0, ty: 0 });
      }),
    ),
  );
});

test("authored planning and adaptation policies accept defaults and configurable limits", () => {
  expect(Schema.decodeUnknownSync(Horizon)({})).toEqual({
    actions: 4,
    ticks: 8,
    expansions: 64,
    replans: 1,
  });
  expect(Schema.decodeUnknownSync(Horizon)({ ticks: 13, expansions: 90 })).toEqual({
    actions: 4,
    ticks: 13,
    expansions: 90,
    replans: 1,
  });
  expect(Schema.decodeUnknownSync(Adaptation)({ next: "low-risk" })).toEqual({
    next: "low-risk",
    denials: 2,
    window: 4,
    cooldown: 4,
  });
});

test("replanning keeps a waiting multi-stage operation and does not replay its completed prefix", () => {
  Effect.runSync(
    Effect.scoped(
      Effect.gen(function* () {
        const first = operation("staged").alternatives[0]!.stages[0]!;
        const scenario = {
          ...operation("staged"),
          alternatives: [
            {
              id: "main",
              cost: 0,
              stages: [
                first,
                {
                  ...first,
                  id: "wait-for-reading",
                  after: [first.id],
                  monitors: [
                    {
                      id: "settle",
                      cadence: "pending",
                      condition: { kind: "elapsed", atLeast: 2 },
                      onLoss: { kind: "wait" },
                    },
                  ],
                },
              ],
            },
          ],
        };
        const workspace = checked(
          OperationWorkspace.open({
            namespace: "completed-prefix",
            worlds: [],
            resources: empty,
            definitions: [scenario],
          }),
        );
        const port = grantPort(workspace, "observer", ["staged"]);
        const autonomy = yield* openAutonomy(
          {
            ...options,
            entities: [
              {
                ...entity("observer", [goal("after-reading", ["staged"])]),
                actions: [action("staged")],
                sources: [
                  {
                    id: "sensor",
                    kind: "signal",
                    port: "ready",
                    key: "ready",
                    ttl: 12,
                    confidence: 1,
                    trust: 1,
                  },
                ],
              },
            ],
          },
          { operations: { observer: port } },
        );
        const observer = checked(autonomy.agent("observer"));
        checked(observer.assign("after-reading"));
        checked(autonomy.signal({ port: "ready", value: true, at: 1, sequence: 1, revision: 1 }));
        for (let tick = 1; tick <= 6; tick++) {
          checked(workspace.time(tick));
          checked(autonomy.step(tick));
        }
        const events = checked(observer.inspect()).decisions;
        expect(
          events.some((entry) => entry.kind === "status" && entry.outcome === "operation waiting"),
        ).toBe(true);
        const runs = port.reader.operational
          ?.read()
          .members.filter((member) => member.kind === "run");
        expect(runs).toHaveLength(1);
        expect(runs?.[0]).toMatchObject({
          phase: "completed",
          value: { completed: ["stage", "wait-for-reading"] },
        });
      }),
    ),
  );
});
