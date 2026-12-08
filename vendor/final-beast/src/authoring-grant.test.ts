import { expect, test } from "bun:test";
import { Schema } from "effect";
import { instanceId, nodeId, worldId } from "./contracts";
import { authorizeFootprint, fixedGrant, grant, GrantSchema } from "./authoring-grant";

const world = worldId("w");
const a = nodeId("a");
const b = nodeId("b");
const footprint = (over: Partial<Parameters<typeof authorizeFootprint>[2]> = {}) => ({
  direct: [a],
  changed: [b],
  world: [],
  instances: [],
  owned: [],
  ...over,
});

test("a fixed grant is copied and frozen", () => {
  const nodes = [a];
  const fixed = fixedGrant(grant("w", ["a"], ["selections"], [instanceId("i")]));
  nodes.push(b);
  expect(fixed.nodes).toEqual([a]);
  expect(Object.isFrozen(fixed)).toBe(true);
  expect(Object.isFrozen(fixed.nodes)).toBe(true);
});

test("the grant must exist and name the same World", () => {
  expect(authorizeFootprint(undefined, world, footprint())).toMatchObject({
    reason: "authority",
    denied: { kind: "world" },
  });
  expect(authorizeFootprint(grant("other", ["a"]), world, footprint())).toMatchObject({
    denied: { kind: "world" },
  });
});

test("a World permission must be granted", () => {
  expect(
    authorizeFootprint(grant("w", ["a"]), world, footprint({ world: ["selections"] })),
  ).toMatchObject({ denied: { kind: "permission", permission: "selections" } });
  expect(
    authorizeFootprint(
      grant("w", ["a", "b"], ["selections"]),
      world,
      footprint({ world: ["selections"] }),
    ),
  ).toBeUndefined();
});

test("direct and changed nodes need the grant; a changed node may be owned", () => {
  expect(authorizeFootprint(grant("w", ["a"]), world, footprint())).toMatchObject({
    denied: { kind: "node", id: b },
  });
  expect(authorizeFootprint(grant("w", ["a"]), world, footprint({ owned: [b] }))).toBeUndefined();
  expect(authorizeFootprint(grant("w", []), world, footprint({ changed: [] }))).toMatchObject({
    denied: { kind: "node", id: a },
  });
});

test("a reusable instance needs its own grant", () => {
  const i = instanceId("i");
  expect(
    authorizeFootprint(grant("w", ["a"]), world, footprint({ changed: [], instances: [i] })),
  ).toMatchObject({ denied: { kind: "instance", id: i } });
  expect(
    authorizeFootprint(
      grant("w", ["a"], [], [i]),
      world,
      footprint({ changed: [], instances: [i] }),
    ),
  ).toBeUndefined();
});

test("the grant schema rejects an unknown permission", () => {
  expect(() =>
    Schema.decodeUnknownSync(GrantSchema)({ world: "w", nodes: ["a"], permissions: ["nope"] }),
  ).toThrow();
});
