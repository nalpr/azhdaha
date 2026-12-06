import { describe, expect, test } from "bun:test";
import { Authoring } from "./authoring";
import { grant } from "./authoring-grant";
import type { ConnectionGraph } from "./connection";
import { nodeId, relationshipId, worldId } from "./contracts";
import type { PresentationRecords } from "./presentation";
import type { SemanticTarget } from "./semantic-query";
import { transformAt } from "./spatial-affine";
import { emptyWorld, readWorld, WorldRejected } from "./world-document";
import { WorldExecution } from "./world-execution";
import type { AuthoringEdit } from "./world-construction";

const world = worldId("integrity");
const fit = nodeId("fit");
const fold = nodeId("fold");
const contract = {
  id: "measured-envelope",
  version: 1,
  value: "number" as const,
  unit: "millimetre" as const,
};
const graph: ConnectionGraph = {
  version: 1,
  capabilities: [
    { id: "fit.width", node: fit, name: "Width", direction: "provide", contract },
    { id: "fold.input", node: fold, name: "Input", direction: "accept", contract },
  ],
  connections: [{ id: "link", from: "fit.width", to: "fold.input" }],
};
const records = (target: SemanticTarget): PresentationRecords => ({
  version: 1,
  items: [
    {
      id: "label",
      target,
      content: { kind: "text", value: "Label", style: { fontSize: 10, fill: 0xffffff } },
      sizing: { kind: "content", padding: 4 },
      at: { x: 0, y: 0 },
    },
  ],
  repeats: [],
  appearances: [],
  assets: [],
  extensions: [],
  sync: [],
});
const nodeTarget = (id: typeof fit): SemanticTarget => ({ kind: "node", world, id });
const rig = nodeId("rig");
const rigged = () => ({
  ...emptyWorld("integrity"),
  nodes: [
    { id: rig, kind: "group", parent: null, pose: transformAt(0, 0) },
    { id: fit, kind: "bench", parent: rig, pose: transformAt(0, 0) },
    { id: fold, kind: "bench", parent: rig, pose: transformAt(120, 0) },
  ],
});
const document = (extra: Record<string, unknown> = {}) => ({
  ...emptyWorld("integrity"),
  nodes: [
    { id: fit, kind: "bench", parent: null, pose: transformAt(0, 0) },
    { id: fold, kind: "bench", parent: null, pose: transformAt(200, 0) },
  ],
  ...extra,
});

function open(source: unknown) {
  const execution = WorldExecution.open([source as never]);
  if (execution instanceof WorldRejected) throw execution;
  return execution;
}

function reviewed(
  execution: WorldExecution,
  edits: readonly AuthoringEdit[],
  grantNodes: readonly string[],
  permissions: ("connections" | "presentations" | "selections")[] = [],
) {
  const ports = new Authoring(execution).reviewed(grant(world, grantNodes as never, permissions));
  const base = execution.read(world)!;
  const review = ports.review(base);
  const ticket = review.preview(() => ports.authoring.stageEdits(edits, base));
  if (!ticket || ticket instanceof WorldRejected) return ticket ?? new Error("no ticket");
  return review.confirm(ticket);
}

function reopen(execution: WorldExecution) {
  const exported = execution.reader.export(world);
  if (typeof exported !== "string") throw exported;
  const parsed = readWorld(exported);
  if (parsed instanceof WorldRejected) throw parsed;
  const reopened = WorldExecution.open([parsed]);
  if (reopened instanceof WorldRejected) throw reopened;
  return reopened;
}

describe("publication integrity", () => {
  test("deleting a connection-bearing leaf is refused and the document stays reopenable", () => {
    const execution = open(document({ connections: graph }));
    const before = execution.read(world);
    const result = reviewed(
      execution,
      [{ kind: "delete", id: fold }],
      [fit, fold],
      ["connections"],
    );
    expect(result).toBeInstanceOf(WorldRejected);
    if (result instanceof WorldRejected) {
      expect(result.reason).toBe("dependency");
      expect(result.blockers).toContainEqual({ kind: "connection", id: "fold.input" });
    }
    expect(execution.read(world)).toBe(before);
    expect(reopen(execution).read(world)?.document.nodes).toHaveLength(2);
  });

  test("an authorized co-edit resolves a connection before deleting its endpoint", () => {
    const execution = open(document({ connections: graph }));
    const result = reviewed(
      execution,
      [
        {
          kind: "put-connections",
          connections: { ...graph, capabilities: [graph.capabilities[0]!], connections: [] },
        },
        { kind: "delete", id: fold },
      ],
      [fit, fold],
      ["connections"],
    );
    expect(result).toBeUndefined();
    const reopened = reopen(execution);
    expect(reopened.read(world)?.document.nodes.map(({ id }) => id)).toEqual([fit]);
    expect(reopened.read(world)?.document.connections?.connections).toEqual([]);
  });

  test("deleting a presentation target is refused and the document stays reopenable", () => {
    const execution = open(document({ presentations: records(nodeTarget(fold)) }));
    const result = reviewed(
      execution,
      [{ kind: "delete", id: fold }],
      [fit, fold],
      ["presentations"],
    );
    expect(result).toBeInstanceOf(WorldRejected);
    if (result instanceof WorldRejected)
      expect(result.blockers).toContainEqual({ kind: "presentation", id: fold });
    expect(reopen(execution).read(world)?.document.nodes).toHaveLength(2);
  });

  test("an authorized co-edit removes a presentation target before deletion", () => {
    const execution = open(document({ presentations: records(nodeTarget(fold)) }));
    const result = reviewed(
      execution,
      [
        { kind: "put-presentation", presentations: records(nodeTarget(fit)) },
        { kind: "delete", id: fold },
      ],
      [fit, fold],
      ["presentations"],
    );
    expect(result).toBeUndefined();
    const reopened = reopen(execution);
    expect(reopened.read(world)?.document.nodes.map(({ id }) => id)).toEqual([fit]);
    expect(reopened.read(world)?.document.presentations?.items[0]?.target).toEqual(nodeTarget(fit));
  });

  test("aggregate connection removal accounts for every previous endpoint", () => {
    const execution = open(document({ connections: graph }));
    const denied = reviewed(execution, [{ kind: "delete-connections" }], [], ["connections"]);
    expect(denied).toBeInstanceOf(WorldRejected);
    if (denied instanceof WorldRejected) {
      expect(denied.reason).toBe("authority");
      expect(denied.denied).toEqual({ kind: "node", id: fit });
    }
    const allowed = reviewed(
      execution,
      [{ kind: "delete-connections" }],
      [fit, fold],
      ["connections"],
    );
    expect(allowed).toBeUndefined();
    const reopened = reopen(execution);
    expect(reopened.read(world)?.document.connections).toBeUndefined();
  });

  test("replacing a graph accounts for a capability record it removes", () => {
    const execution = open(document({ connections: graph }));
    const replacement: ConnectionGraph = {
      version: 1,
      capabilities: [graph.capabilities[1]!],
      connections: [],
    };
    const denied = reviewed(
      execution,
      [{ kind: "put-connections", connections: replacement }],
      [fold],
      ["connections"],
    );
    expect(denied).toBeInstanceOf(WorldRejected);
    if (denied instanceof WorldRejected) expect(denied.denied).toEqual({ kind: "node", id: fit });
    const allowed = reviewed(
      execution,
      [{ kind: "put-connections", connections: replacement }],
      [fit, fold],
      ["connections"],
    );
    expect(allowed).toBeUndefined();
    expect(reopen(execution).read(world)?.document.connections).toEqual(replacement);
  });

  test("presentation replacement and removal account for previous targets", () => {
    const execution = open(document({ presentations: records(nodeTarget(fold)) }));
    const deniedReplacement = reviewed(
      execution,
      [{ kind: "put-presentation", presentations: records(nodeTarget(fit)) }],
      [fit],
      ["presentations"],
    );
    expect(deniedReplacement).toBeInstanceOf(WorldRejected);
    if (deniedReplacement instanceof WorldRejected)
      expect(deniedReplacement.denied).toEqual({ kind: "node", id: fold });
    const deniedRemoval = reviewed(
      execution,
      [{ kind: "delete-presentation" }],
      [],
      ["presentations"],
    );
    expect(deniedRemoval).toBeInstanceOf(WorldRejected);
    const allowed = reviewed(
      execution,
      [{ kind: "put-presentation", presentations: records(nodeTarget(fit)) }],
      [fit, fold],
      ["presentations"],
    );
    expect(allowed).toBeUndefined();
    expect(reopen(execution).read(world)?.document.presentations?.items[0]?.target).toEqual(
      nodeTarget(fit),
    );
    const removed = reviewed(
      execution,
      [{ kind: "delete-presentation" }],
      [fit],
      ["presentations"],
    );
    expect(removed).toBeUndefined();
    expect(reopen(execution).read(world)?.document.presentations).toBeUndefined();
  });

  test("presentation aggregate edits require the nodes behind anchor and relationship targets", () => {
    const relationship = relationshipId("seat");
    const anchor = { id: "tip", node: fold, scope: fold, point: { x: 0, y: 0 } };
    const linked = open({
      ...rigged(),
      anchors: [anchor],
      edges: [
        {
          id: relationship,
          kind: "attachment",
          a: { node: fold, scope: rig, point: { x: 0, y: 0 } },
          b: { node: fit, scope: rig, point: { x: 120, y: 0 } },
        },
      ],
      presentations: records({ kind: "relationship", world, id: relationship }),
    });
    const relationshipDenied = reviewed(
      linked,
      [{ kind: "delete-presentation" }],
      [fit],
      ["presentations"],
    );
    expect(relationshipDenied).toBeInstanceOf(WorldRejected);
    if (relationshipDenied instanceof WorldRejected)
      expect(relationshipDenied.denied).toMatchObject({ kind: "node" });

    const anchored = open({
      ...document(),
      anchors: [anchor],
      presentations: records({ kind: "anchor", world, id: anchor.id }),
    });
    const anchorDenied = reviewed(
      anchored,
      [{ kind: "delete-presentation" }],
      [fit],
      ["presentations"],
    );
    expect(anchorDenied).toBeInstanceOf(WorldRejected);
    if (anchorDenied instanceof WorldRejected)
      expect(anchorDenied.denied).toEqual({ kind: "node", id: fold });
  });

  test("presentation authorization includes a relationship's local axis frame", () => {
    const frame = nodeId("frame");
    const a = nodeId("a");
    const b = nodeId("b");
    const relationship = relationshipId("line");
    const execution = open({
      ...emptyWorld("integrity"),
      nodes: [
        { id: frame, kind: "part", parent: null, pose: transformAt(0, 0) },
        { id: a, kind: "part", parent: null, pose: transformAt(0, 0) },
        { id: b, kind: "part", parent: null, pose: transformAt(0, 0) },
      ],
      edges: [
        {
          id: relationship,
          kind: "alignment",
          a: { node: a, scope: a, point: { x: 0, y: 0 } },
          b: { node: b, scope: b, point: { x: 0, y: 0 } },
          axis: { kind: "local", frame, coordinate: "x" },
        },
      ],
      presentations: records({ kind: "relationship", world, id: relationship }),
    });
    const denied = reviewed(
      execution,
      [{ kind: "delete-presentation" }],
      [a, b],
      ["presentations"],
    );
    expect(denied).toBeInstanceOf(WorldRejected);
    if (denied instanceof WorldRejected) expect(denied.denied).toEqual({ kind: "node", id: frame });
  });

  test("a relationship targeted by a presentation cannot be unlinked", () => {
    const relationship = relationshipId("seat");
    const execution = open({
      ...rigged(),
      edges: [
        {
          id: relationship,
          kind: "attachment",
          a: { node: fold, scope: rig, point: { x: 0, y: 0 } },
          b: { node: fit, scope: rig, point: { x: 120, y: 0 } },
        },
      ],
      presentations: records({ kind: "relationship", world, id: relationship }),
    });
    const blocked = reviewed(execution, [{ kind: "unlink", id: relationship }], [fit, fold, rig]);
    expect(blocked).toBeInstanceOf(WorldRejected);
    if (blocked instanceof WorldRejected)
      expect(blocked.blockers).toContainEqual({ kind: "presentation", id: relationship });
    const resolved = reviewed(
      execution,
      [
        { kind: "put-presentation", presentations: records(nodeTarget(fit)) },
        { kind: "unlink", id: relationship },
      ],
      [fit, fold, rig],
      ["presentations"],
    );
    expect(resolved).toBeUndefined();
    const reopened = reopen(execution);
    expect(reopened.read(world)?.document.edges).toEqual([]);
  });

  test("an anchor targeted by a presentation cannot be deleted", () => {
    const anchor = { id: "tip", node: fold, scope: fold, point: { x: 0, y: 0 } };
    const execution = open(
      document({
        anchors: [anchor],
        presentations: records({ kind: "anchor", world, id: anchor.id }),
      }),
    );
    const blocked = reviewed(
      execution,
      [{ kind: "delete-anchor", id: "tip" }],
      [fold],
      ["selections"],
    );
    expect(blocked).toBeInstanceOf(WorldRejected);
    if (blocked instanceof WorldRejected)
      expect(blocked.blockers).toContainEqual({ kind: "presentation", id: "tip" });
    const resolved = reviewed(
      execution,
      [
        { kind: "put-presentation", presentations: records(nodeTarget(fit)) },
        { kind: "delete-anchor", id: "tip" },
      ],
      [fit, fold],
      ["presentations", "selections"],
    );
    expect(resolved).toBeUndefined();
    const reopened = reopen(execution);
    expect(reopened.read(world)?.document.anchors).toBeUndefined();
  });
});
