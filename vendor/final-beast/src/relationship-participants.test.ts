import { expect, test } from "bun:test";
import { Schema } from "effect";
import { nodeId, relationshipId, worldId } from "./contracts";
import type { SpatialAnchor } from "./construction-records";
import {
  bindParticipantAnchors,
  invalidateParticipantBinding,
  RelationshipParticipants,
} from "./relationship-participants";
import { SelectionId } from "./selection";
import { semanticDependencyKey, semanticTargetKey, type SemanticTarget } from "./semantic-query";

const world = worldId("w");
const select = (id: string) => Schema.decodeUnknownSync(SelectionId)(id);
const target = (id: string): SemanticTarget => ({ kind: "node", world, id: nodeId(id) });
const anchor = (node: string, scope = node): typeof SpatialAnchor.Type => ({
  node: nodeId(node),
  scope: nodeId(scope),
  point: { x: 0, y: 0 },
});
const participants = (
  over: Partial<ConstructorParameters<typeof RelationshipParticipants>[0]> = {},
) =>
  new RelationshipParticipants({
    relationship: relationshipId("r"),
    selection: { world, id: select("s") },
    bindings: [],
    ...over,
  });

test("a binding resolves anchors in target order and reports a missing target", () => {
  const binding = participants({
    bindings: [
      { target: target("a"), anchor: anchor("a") },
      { target: target("b"), anchor: anchor("b") },
    ],
  });
  expect(bindParticipantAnchors(binding, [target("b"), target("a")])).toEqual({
    anchors: [anchor("b"), anchor("a")],
  });
  expect(bindParticipantAnchors(binding, [target("c")])).toEqual({ missing: target("c") });

  const invalidated = participants({
    bindings: [{ target: target("a"), anchor: anchor("a"), invalidated: true }],
  });
  expect(bindParticipantAnchors(invalidated, [target("a")])).toEqual({ missing: target("a") });
});

test("a lost source, anchor node or scope invalidates exactly its binding", () => {
  const binding = participants({
    bindings: [{ target: target("a"), anchor: anchor("x", "y") }],
  });
  const lostSelection = new Set([
    semanticDependencyKey({ kind: "selection", world, id: select("s") }),
  ]);
  const afterSelection = invalidateParticipantBinding(binding, world, lostSelection);
  expect(afterSelection.selection.invalidated).toBe(true);
  expect(afterSelection.bindings[0]!.invalidated).toBeUndefined();

  for (const lost of [target("a"), target("x"), target("y")]) {
    const after = invalidateParticipantBinding(binding, world, new Set([semanticTargetKey(lost)]));
    expect(after.bindings[0]!.invalidated).toBe(true);
  }
  expect(invalidateParticipantBinding(binding, world, new Set())).toBe(binding);
});

test("a name binding is never invalidated by source identity loss", () => {
  const named = participants({
    selection: { world, id: select("s"), binding: "name" },
    bindings: [{ target: target("a"), anchor: anchor("x"), binding: "name" }],
  });
  const lost = new Set([
    semanticDependencyKey({ kind: "selection", world, id: select("s") }),
    semanticTargetKey(target("a")),
  ]);
  const after = invalidateParticipantBinding(named, world, lost);
  expect(after.selection.invalidated).toBeUndefined();
  expect(after.bindings[0]!.invalidated).toBeUndefined();
});
