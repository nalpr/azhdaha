import { expect, test } from "bun:test";
import { grant } from "./authoring";
import { emptyWorld } from "./world-document";
import { OperationRejected, OperationWorkspace } from "./headless";
import {
  compileSemanticQuery,
  readSemanticView,
  SemanticQueryRejected,
  subscribeSemanticQuery,
} from "./semantic-query";
import { nodeId, worldId } from "./contracts";
import { transformAt } from "./spatial-affine";

const world = worldId("operation-room");
const node = nodeId("fixed");
const version1 = { id: "inspection", version: 1 };
const version2 = { id: "inspection", version: 2 };
const field = { value: { kind: "input", field: "label" } };
const stage = { after: [], monitors: [], resources: [], worlds: [], children: [], result: field };
function definition(ref: typeof version1, start: string, next: string) {
  return {
    ...ref,
    input: { label: "string" },
    output: { value: "string" },
    selection: "lowest-cost",
    switches: [],
    alternatives: [
      {
        id: "ordinary",
        cost: 0,
        stages: [
          { ...stage, id: start },
          {
            ...stage,
            id: next,
            result: {},
            after: [start],
            monitors: [
              {
                id: "ready",
                condition: { kind: "elapsed", atLeast: 2 },
                onLoss: { kind: "wait" },
                cadence: "entry",
              },
            ],
          },
        ],
      },
    ],
  };
}
const grantFor = {
  resources: { principal: "inspector", stores: [] },
  readWorlds: [world],
  authoring: [],
  definitions: [version1, version2],
  effects: [],
  steps: 2,
  depth: 0,
};
const request = { id: "work", definition: version1, input: { label: "inspected" } };
const ok = <T>(value: T | OperationRejected) => {
  if (value instanceof OperationRejected) throw value;
  return value;
};

function open() {
  return ok(
    OperationWorkspace.open({
      namespace: "operation-test",
      resources: { units: [], kinds: [] },
      worlds: [
        {
          ...emptyWorld(world),
          nodes: [{ id: node, parent: null, kind: "fixture", pose: transformAt(0, 0) }],
        },
      ],
      definitions: [
        definition(version1, "record", "check"),
        definition(version2, "record-v2", "check-v2"),
      ],
    }),
  );
}

test("planning is isolated, admission is exact, and migrations retain completed effect provenance", () => {
  const runtime = open();
  const port = ok(runtime.issue(grantFor));
  const before = runtime.checkpoint();
  expect(ok(port.plan(request, { until: 2, steps: 10, signals: [], outputs: {} }))).toMatchObject({
    kind: "bounded",
    earliest: 2,
    latest: 2,
    output: { value: "inspected" },
  });
  expect(runtime.checkpoint()).toBe(before);
  const old = ok(port.preflight(request));
  expect(port.admit({ ...old })).toMatchObject({ reason: "authority" });
  const trusted = runtime.structural([grant(world, [node])]);
  trusted.apply(
    [{ world, edits: [{ kind: "move", id: node, edit: { translate: { x: 1, y: 0 } } }] }],
    [runtime.worlds.read(world)!],
  );
  expect(port.admit(old)).toMatchObject({ reason: "stale" });
  ok(port.admit(ok(port.preflight(request))));
  expect(ok(port.advance("work")).results).toHaveLength(1);
  expect(ok(port.advance("work")).phase).toBe("blocked");
  expect(
    port.migrate({
      run: "work",
      to: version2,
      alternative: "ordinary",
      input: request.input,
      completed: { record: "check-v2" },
    }),
  ).toMatchObject({ reason: "migration" });
  expect(Number(ok(port.inspect("work")).definition.version)).toBe(1);
  const migrated = ok(
    port.migrate({
      run: "work",
      to: version2,
      alternative: "ordinary",
      input: request.input,
      completed: { record: "record-v2" },
    }),
  );
  expect(migrated.results[0]).toMatchObject({
    stage: "record-v2",
    origin: { stage: "record", definition: { version: 1 } },
  });
  ok(runtime.time(2));
  ok(port.advance("work"));
  expect(ok(port.advance("work"))).toMatchObject({
    phase: "completed",
    output: { value: "inspected" },
  });
});

test("the operational query shares spatial reads and an exact binding fails closed after retirement", () => {
  const runtime = open();
  ok(runtime.openStore({ id: "rack", scope: { kind: "local", world }, binding: { world, node } }));
  const withStore = {
    ...grantFor,
    resources: { ...grantFor.resources, stores: [{ id: "rack", actions: ["read", "manage"] }] },
  };
  const port = ok(runtime.issue(withStore));
  const query = compileSemanticQuery(
    {
      where: {
        kind: "bound-to",
        query: {
          where: { kind: "identity", reference: { target: { kind: "node", world, id: node } } },
        },
      },
    },
    "operational",
  );
  if (query instanceof SemanticQueryRejected) throw query;
  const scope = { worlds: [world] };
  expect(query.evaluate(readSemanticView(port.reader, scope)).members.map(({ id }) => id)).toEqual([
    "rack",
  ]);
  expect(
    query.evaluate(readSemanticView(ok(runtime.issue(grantFor)).reader, scope)).members,
  ).toEqual([]);
  const writer = runtime.structural([grant(world, [node])]);
  writer.apply([{ world, edits: [{ kind: "delete", id: node }] }], [runtime.worlds.read(world)!]);
  writer.apply(
    [
      {
        world,
        edits: [
          {
            kind: "place",
            node: { id: node, kind: "fixture", parent: null, pose: transformAt(0, 0) },
          },
        ],
      },
    ],
    [runtime.worlds.read(world)!],
  );
  expect(query.evaluate(readSemanticView(port.reader, scope)).members).toEqual([]);
  ok(port.rebind("rack"));
  expect(query.evaluate(readSemanticView(port.reader, scope)).members).toHaveLength(1);
  ok(runtime.closeStore("rack"));
  expect(runtime.openStore({ id: "rack", scope: { kind: "shared" } })).toMatchObject({
    reason: "identity",
  });
});

test("a blocked structural stage leaves stock untouched and observers see both successful writes", async () => {
  const scope = { worlds: [world] };
  const reference = { id: "install", version: 1 };
  const ownership = { owner: "inspector", custodian: "inspector", users: ["inspector"] };
  const raw = { ...ownership, id: "raw", resource: "stock", quanta: "4", properties: {} };
  const output = { ...raw, id: "installed" };
  const mount = nodeId("mount");
  const install = {
    ...stage,
    id: "install",
    after: ["prepare"],
    result: {},
    resources: [
      {
        kind: "transform",
        id: "install",
        conserve: ["mass"],
        losses: [],
        consume: [{ store: "stockroom", item: raw.id, quanta: "4" }],
        produce: [{ store: "stockroom", holding: output }],
      },
    ],
    worlds: [{ world, edits: [{ kind: "move", id: mount, edit: { translate: { x: 3, y: 0 } } }] }],
  };
  const one = { numerator: "1", denominator: "1" };
  const runtime = ok(
    OperationWorkspace.open({
      namespace: "atomic-stage",
      resources: {
        units: [{ id: "g", dimension: "mass", scale: one }],
        kinds: [
          {
            id: "stock",
            mode: "quantity",
            dimension: "mass",
            quantum: one,
            decimals: 0,
            properties: {},
          },
        ],
      },
      worlds: [emptyWorld(world)],
      ledger: {
        stores: [{ id: "stockroom", scope: { kind: "shared" } }],
        holdings: [{ ...raw, location: { kind: "store", store: "stockroom" } }],
        issued: [raw.id],
        reservations: [],
        shipments: [],
        events: [],
      },
      definitions: [
        {
          ...reference,
          input: { label: "string" },
          output: { value: "string" },
          selection: "lowest-cost",
          switches: [],
          alternatives: [
            { id: "ordinary", cost: 0, stages: [{ ...stage, id: "prepare" }, install] },
          ],
        },
      ],
    }),
  );
  const structural = grant(world, [mount]);
  const port = ok(
    runtime.issue({
      ...grantFor,
      definitions: [reference],
      authoring: [structural],
      resources: {
        principal: "inspector",
        stores: [{ id: "stockroom", actions: ["read", "use", "deposit"] }],
      },
    }),
  );
  const query = compileSemanticQuery(
    { where: { kind: "target-kind", target: "holding" } },
    "operational",
  );
  if (query instanceof SemanticQueryRejected) throw query;
  const holdings = () =>
    query.evaluate(readSemanticView(port.reader, scope)).members.map(({ id }) => id);
  const seen: number[] = [];
  const stop = subscribeSemanticQuery(port.reader, scope, query, (result) => {
    if (result.members.some(({ id }) => id === output.id)) {
      seen.push(runtime.worlds.read(world)!.document.nodes.find(({ id }) => id === mount)!.pose.x);
    }
  });
  try {
    ok(port.admit(ok(port.preflight({ ...request, definition: reference }))));
    expect(ok(port.advance(request.id)).results.map(({ stage }) => stage)).toEqual(["prepare"]);
    const before = runtime.worlds.read(world);
    expect(ok(port.advance(request.id)).blockers[0]?.kind).toBe("world");
    expect(runtime.worlds.read(world)).toBe(before!);
    expect(holdings()).toEqual([raw.id]);
    const placed = runtime.structural([structural]).apply(
      [
        {
          world,
          edits: [
            {
              kind: "place",
              node: { id: mount, kind: "fixture", parent: null, pose: transformAt(0, 0) },
            },
          ],
        },
      ],
      [before!],
    );
    if (placed instanceof Error) throw placed;
    expect(ok(port.advance(request.id)).results.map(({ stage }) => stage)).toEqual([
      "prepare",
      "install",
    ]);
    await new Promise<void>((done) => queueMicrotask(done));
    expect(holdings()).toEqual([output.id]);
    expect(seen).toEqual([3]);
  } finally {
    stop();
  }
});
