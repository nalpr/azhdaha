import { describe, expect, test } from "bun:test";
import { nodeId, worldId } from "./contracts";
import {
  ConnectionRejected,
  evaluateConnections,
  openConnectionDelivery,
  validateConnectionGraph,
  withConnection,
  withoutConnection,
  type CapabilityContract,
  type ConnectionGraph,
} from "./connection";
import { Authoring } from "./authoring";
import { grant } from "./authoring-grant";
import { emptyWorld, readWorld, WorldRejected } from "./world-document";
import { WorldExecution } from "./world-execution";
import { transformAt } from "./spatial-affine";

const contract: CapabilityContract = {
  id: "measured-envelope",
  version: 1,
  value: "number",
  unit: "millimetre",
};
const provide = {
  id: "fit.provide",
  node: nodeId("fit"),
  name: "Measured width",
  direction: "provide" as const,
  contract,
};
const accept = {
  id: "fold.accept",
  node: nodeId("fold"),
  name: "Sample width",
  direction: "accept" as const,
  contract,
};
const graph = (
  capabilities = [provide, accept],
  connections = [{ id: "fit-to-fold", from: provide.id, to: accept.id }],
): ConnectionGraph => ({ version: 1, capabilities, connections });
const reason = (result: unknown) =>
  result instanceof ConnectionRejected ? result.reason : "accepted";

describe("authored capability connections", () => {
  test("a compatible directional graph validates", () => {
    expect(validateConnectionGraph(graph())).toEqual(graph());
  });

  test("direction, contract and identity failures are typed", () => {
    expect(
      reason(validateConnectionGraph(graph([{ ...provide, direction: "accept" }, accept]))),
    ).toBe("direction");
    expect(
      reason(
        validateConnectionGraph(
          graph([provide, { ...accept, contract: { ...contract, unit: "count" } }]),
        ),
      ),
    ).toBe("contract");
    expect(reason(validateConnectionGraph(graph([provide, provide, accept])))).toBe("identity");
    expect(
      reason(
        validateConnectionGraph(
          graph([provide, accept], [{ id: "x", from: "missing", to: accept.id }]),
        ),
      ),
    ).toBe("capability");
  });

  test("one writer per input and no cycles", () => {
    const second = {
      ...provide,
      id: "fit.second",
      name: "Second source",
    };
    expect(
      reason(
        validateConnectionGraph(
          graph(
            [provide, second, accept],
            [
              { id: "a", from: provide.id, to: accept.id },
              { id: "b", from: second.id, to: accept.id },
            ],
          ),
        ),
      ),
    ).toBe("writer");
    const output = {
      ...accept,
      id: "fold.provide",
      name: "Sheet requirement",
      direction: "provide" as const,
    };
    // A capability has one direction. A valid chain therefore moves
    // provide -> accept and cannot close into a feedback cycle.
    expect(
      reason(
        validateConnectionGraph(
          graph(
            [provide, accept, output],
            [
              { id: "a", from: provide.id, to: accept.id },
              { id: "b", from: output.id, to: provide.id },
            ],
          ),
        ),
      ),
    ).toBe("direction");
    expect(
      reason(
        validateConnectionGraph(
          graph(
            [provide, accept, output],
            [
              { id: "a", from: provide.id, to: accept.id },
              { id: "b", from: output.id, to: accept.id },
            ],
          ),
        ),
      ),
    ).toBe("writer");
  });

  test("live evaluation reports missing or ill-typed providers without inventing a value", () => {
    const evaluated = evaluateConnections(graph(), (capability) =>
      capability === provide.id ? { value: 114, revision: 3, source: "fit-bench" } : undefined,
    );
    expect(evaluated.values.get(accept.id)).toEqual({
      value: 114,
      revision: 3,
      source: "fit-bench",
    });
    const missing = evaluateConnections(graph(), () => undefined);
    expect(missing.values.size).toBe(0);
    expect(missing.issues).toEqual([`connection fit-to-fold: unavailable ${provide.id}`]);
    const wrong = evaluateConnections(graph(), () => ({
      value: "114",
      revision: 1,
      source: "fit-bench",
    }));
    expect(wrong.values.size).toBe(0);
    expect(wrong.issues).toEqual([`connection fit-to-fold: type ${provide.id}`]);
  });

  test("connections publish through the same reviewed authoring path", () => {
    const document = {
      ...emptyWorld("workshop"),
      nodes: [
        { id: nodeId("fit"), kind: "bench", parent: null, pose: transformAt(0, 0) },
        { id: nodeId("fold"), kind: "bench", parent: null, pose: transformAt(120, 0) },
      ],
    };
    const execution = WorldExecution.open([document]);
    if (execution instanceof WorldRejected) throw execution;
    const issuer = new Authoring(execution);
    const base = execution.read(worldId("workshop"))!;
    const denied = issuer.reviewed(grant("workshop", ["fit", "fold"]));
    expect(
      denied
        .review(base)
        .preview(() =>
          denied.authoring.stageEdits([{ kind: "put-connections", connections: graph() }], base),
        ),
    ).toBeInstanceOf(WorldRejected);
    const ports = issuer.reviewed(grant("workshop", ["fit", "fold"], ["connections"]));
    const review = ports.review(base);
    const ticket = review.preview(() =>
      ports.authoring.stageEdits([{ kind: "put-connections", connections: graph() }], base),
    );
    if (ticket instanceof WorldRejected) throw ticket;
    expect(review.confirm(ticket)).toBeUndefined();
    const committed = execution.read(worldId("workshop"))!;
    expect(committed.document.connections).toEqual(graph());
    const exported = execution.reader.export(worldId("workshop"));
    if (typeof exported !== "string") throw exported;
    const restored = readWorld(exported);
    if (restored instanceof WorldRejected) throw restored;
    expect(restored.connections).toEqual(graph());

    const moving = ports.review(committed);
    const pose = moving.preview(() =>
      ports.authoring.stageEdits(
        [{ kind: "move", id: nodeId("fit"), edit: { translate: { x: 5, y: 0 } } }],
        committed,
      ),
    );
    if (pose instanceof WorldRejected) throw pose;
    expect(moving.confirm(pose)).toBeUndefined();
    const moved = execution.read(worldId("workshop"))!;
    expect(moved.document.connections).toEqual(committed.document.connections);

    const stale = ports.review(moved);
    const disconnect = [{ kind: "put-connections" as const, connections: graph(undefined, []) }];
    const staleTicket = stale.preview(() => ports.authoring.stageEdits(disconnect, moved));
    if (staleTicket instanceof WorldRejected) throw staleTicket;
    const competing = ports.review(moved);
    const fresh = competing.preview(() => ports.authoring.stageEdits(disconnect, moved));
    if (fresh instanceof WorldRejected) throw fresh;
    expect(competing.confirm(fresh)).toBeUndefined();
    expect(stale.confirm(staleTicket)).toMatchObject({ reason: "stale" });
    expect(execution.read(worldId("workshop"))!.document.connections?.connections).toEqual([]);
  });

  test("a persisted graph is validated when its World opens", () => {
    const rejected = WorldExecution.open([
      {
        ...emptyWorld("workshop"),
        nodes: [{ id: nodeId("fit"), kind: "bench", parent: null, pose: transformAt(0, 0) }],
        connections: graph(),
      },
    ]);
    expect(rejected).toBeInstanceOf(WorldRejected);
    if (rejected instanceof WorldRejected) expect(rejected.reason).toBe("connection");
  });

  test("a capability must name an existing node in its World", () => {
    const execution = WorldExecution.open([
      {
        ...emptyWorld("workshop"),
        nodes: [{ id: nodeId("fit"), kind: "bench", parent: null, pose: transformAt(0, 0) }],
      },
    ]);
    if (execution instanceof WorldRejected) throw execution;
    const issuer = new Authoring(execution);
    const base = execution.read(worldId("workshop"))!;
    const ports = issuer.reviewed(grant("workshop", ["fit", "fold"], ["connections"]));
    const ticket = ports
      .review(base)
      .preview(() =>
        ports.authoring.stageEdits([{ kind: "put-connections", connections: graph() }], base),
      );
    expect(ticket).toBeInstanceOf(WorldRejected);
    if (ticket instanceof WorldRejected) expect(ticket.reason).toBe("connection");
    expect(execution.read(worldId("workshop"))?.document.connections).toBeUndefined();
  });

  test("a replacement keeps one writer and disconnection is explicit", () => {
    const second = { ...provide, id: "fit.second", name: "Second source" };
    const base = graph([provide, second, accept], []);
    const first = withConnection(base, {
      id: "first",
      from: provide.id,
      to: accept.id,
    });
    if (first instanceof ConnectionRejected) throw first;
    const replaced = withConnection(first, {
      id: "second",
      from: second.id,
      to: accept.id,
    });
    if (replaced instanceof ConnectionRejected) throw replaced;
    expect(replaced.connections).toEqual([{ id: "second", from: second.id, to: accept.id }]);
    const removed = withoutConnection(replaced, "second");
    if (removed instanceof ConnectionRejected) throw removed;
    expect(removed.connections).toEqual([]);
  });

  test("schema decoding rejects excess fields", () => {
    expect(reason(validateConnectionGraph({ ...graph(), extra: true }))).toBe("schema");
    expect(validateConnectionGraph({ ...graph(), version: 2 })).toBeInstanceOf(ConnectionRejected);
  });
});

describe("truthful delivery outcomes", () => {
  const value = (value: number, revision = 1, source = "fit-bench:a") => ({
    value,
    revision,
    source,
  });
  const open = () => {
    const runtime = openConnectionDelivery(graph());
    runtime.reconcile(graph());
    let provided: ReturnType<typeof value> | undefined;
    const received: number[] = [];
    const receive = (_input: unknown, attempt: { value: number | string | boolean }) => {
      received.push(attempt.value as number);
      return (attempt.value as number) <= 280
        ? { kind: "accepted" as const, effective: attempt as ReturnType<typeof value> }
        : { kind: "rejected" as const, detail: "range" };
    };
    const deliver = () => runtime.deliver(() => provided, receive);
    return {
      runtime,
      received,
      set: (next: ReturnType<typeof value> | undefined) => {
        provided = next;
      },
      deliver,
    };
  };

  test("a receiver rejection is not delivery and never becomes fresh acceptance", () => {
    const delivery = open();
    delivery.set(value(200));
    delivery.deliver();
    expect(delivery.runtime.status()[0]).toMatchObject({
      outcome: "accepted",
      stale: false,
      effective: { value: 200, revision: 1, source: "fit-bench:a" },
    });
    expect(delivery.runtime.accept("fold.accept", 200).ok).toBe(true);
    expect(
      delivery.runtime.accept("fold.accept", {
        value: 200,
        revision: 1,
        source: "fit-bench:a",
      }).ok,
    ).toBe(true);
    expect(delivery.runtime.accept("fold.accept", { value: 200, revision: 2 })).toEqual({
      ok: false,
      reason: "mismatch",
    });
    delivery.set(value(300));
    delivery.deliver();
    expect(delivery.runtime.status()[0]).toMatchObject({
      outcome: "rejected",
      detail: "range",
      stale: true,
    });
    expect(delivery.runtime.effective("fold.accept")).toMatchObject({ value: 200, revision: 1 });
    expect(delivery.runtime.accept("fold.accept", 200)).toEqual({ ok: false, reason: "stale" });
    expect(delivery.runtime.accept("fold.accept", 300)).toEqual({ ok: false, reason: "stale" });
    delivery.deliver();
    expect(delivery.received).toEqual([200, 300]);
  });

  test("unavailable retains the last accepted input only as stale, then recovers once", () => {
    const delivery = open();
    delivery.set(value(200));
    delivery.deliver();
    delivery.set(undefined);
    delivery.deliver();
    expect(delivery.runtime.status()[0]).toMatchObject({
      outcome: "unavailable",
      stale: true,
      effective: { value: 200 },
    });
    expect(delivery.runtime.accept("fold.accept", 200)).toEqual({ ok: false, reason: "stale" });
    delivery.deliver();
    expect(delivery.received).toEqual([200]);
    delivery.set(value(200));
    delivery.deliver();
    expect(delivery.runtime.status()[0]).toMatchObject({ outcome: "accepted", stale: false });
    expect(delivery.received).toEqual([200, 200]);
  });

  test("every unchanged observation is one attempt, not a repeated delivery", () => {
    const delivery = open();
    delivery.set(value(200));
    delivery.deliver();
    delivery.deliver();
    expect(delivery.received).toEqual([200]);
    delivery.set(value(201, 2));
    delivery.deliver();
    expect(delivery.received).toEqual([200, 201]);
    expect(delivery.runtime.effective("fold.accept")).toMatchObject({ value: 201, revision: 2 });
  });

  test("invalid payloads are rejected before the receiver", () => {
    const delivery = open();
    delivery.set({ value: Number.NaN, revision: 1, source: "fit" });
    delivery.deliver();
    expect(delivery.runtime.status()[0]).toMatchObject({
      outcome: "invalid",
      detail: "finite fit.provide",
    });
    expect(delivery.runtime.effective("fold.accept")).toBeUndefined();
    delivery.set({ value: 200, revision: -1, source: "fit" });
    delivery.deliver();
    expect(delivery.runtime.status()[0]).toMatchObject({
      outcome: "invalid",
      detail: "revision fit.provide",
    });
    delivery.set({ value: 200, revision: 1, source: "" });
    delivery.deliver();
    expect(delivery.runtime.status()[0]).toMatchObject({
      outcome: "invalid",
      detail: "source fit.provide",
    });
    delivery.set({ value: 200, revision: 1, source: "   " });
    delivery.deliver();
    expect(delivery.runtime.status()[0]).toMatchObject({
      outcome: "invalid",
      detail: "source fit.provide",
    });
    delivery.set({ value: "200" as never, revision: 1, source: "fit" });
    delivery.deliver();
    expect(delivery.runtime.status()[0]).toMatchObject({
      outcome: "invalid",
      detail: "type fit.provide",
    });
    expect(delivery.received).toEqual([]);
  });

  test("disconnection clears the input even after an unavailable observation", () => {
    const delivery = open();
    delivery.set(value(200));
    delivery.deliver();
    delivery.set(undefined);
    delivery.deliver();
    const report = delivery.runtime.reconcile(
      withoutConnection(graph(), "fit-to-fold") as ConnectionGraph,
    );
    expect(report.cleared).toEqual(["fold.accept"]);
    expect(report.disconnected).toEqual([
      { connection: "fit-to-fold", from: "fit.provide", to: "fold.accept" },
    ]);
    expect(delivery.runtime.effective("fold.accept")).toBeUndefined();
    expect(delivery.runtime.accept("fold.accept", 200)).toEqual({ ok: false, reason: "missing" });
  });

  test("replacement resets the old binding before the new one is delivered", () => {
    const second = { ...provide, id: "fit.second", name: "Second source" };
    const base = graph([provide, second, accept], []);
    const first = withConnection(base, { id: "first", from: provide.id, to: accept.id });
    if (first instanceof ConnectionRejected) throw first;
    const runtime = openConnectionDelivery(first);
    const received: (number | string | boolean)[] = [];
    runtime.deliver(
      () => value(200),
      (_input, attempt) => {
        received.push(attempt.value);
        return { kind: "accepted", effective: attempt };
      },
    );
    expect(runtime.effective("fold.accept")).toMatchObject({ value: 200 });
    const replacement = withConnection(base, { id: "second", from: second.id, to: accept.id });
    if (replacement instanceof ConnectionRejected) throw replacement;
    const report = runtime.reconcile(replacement);
    expect(report.cleared).toEqual(["fold.accept"]);
    expect(runtime.effective("fold.accept")).toBeUndefined();
    runtime.deliver(
      () => value(124, 1, "fit-bench:b"),
      (_input, attempt) => {
        received.push(attempt.value);
        return { kind: "rejected", detail: "range" };
      },
    );
    expect(runtime.effective("fold.accept")).toBeUndefined();
    expect(runtime.accept("fold.accept", 124)).toEqual({ ok: false, reason: "missing" });
  });

  test("reciprocal informational links remain valid", () => {
    const reciprocal = {
      version: 1 as const,
      capabilities: [
        { id: "a.out", node: nodeId("a"), name: "A out", direction: "provide" as const, contract },
        { id: "a.in", node: nodeId("a"), name: "A in", direction: "accept" as const, contract },
        { id: "b.out", node: nodeId("b"), name: "B out", direction: "provide" as const, contract },
        { id: "b.in", node: nodeId("b"), name: "B in", direction: "accept" as const, contract },
      ],
      connections: [
        { id: "a-b", from: "a.out", to: "b.in" },
        { id: "b-a", from: "b.out", to: "a.in" },
      ],
    };
    expect(validateConnectionGraph(reciprocal)).not.toBeInstanceOf(ConnectionRejected);
  });

  test("evaluateConnections validates finite values and provenance", () => {
    const evaluated = evaluateConnections(graph(), () => ({
      value: Number.NaN,
      revision: 1,
      source: "fit",
    }));
    expect(evaluated.values.size).toBe(0);
    expect(evaluated.issues).toEqual(["connection fit-to-fold: finite fit.provide"]);
    const revision = evaluateConnections(graph(), () => ({
      value: 100,
      revision: 0,
      source: "fit",
    }));
    expect(revision.issues).toEqual(["connection fit-to-fold: revision fit.provide"]);
    const source = evaluateConnections(graph(), () => ({ value: 100, revision: 1, source: "" }));
    expect(source.issues).toEqual(["connection fit-to-fold: source fit.provide"]);
  });
});
