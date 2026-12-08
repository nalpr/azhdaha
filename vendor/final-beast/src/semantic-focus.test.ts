import { expect, test } from "bun:test";
import { nodeId, worldId } from "./contracts";
import { frameSemanticResult, SemanticFocusRejected } from "./semantic-focus";
import { identityAffine } from "./spatial-affine";
import { compileSemanticQuery, SemanticQueryRejected } from "./semantic-query";
import { emptyWorld } from "./world-document";

const world = worldId("w");
const anchor = nodeId("a");
const document = {
  ...emptyWorld("w"),
  nodes: [
    {
      id: anchor,
      kind: "box",
      parent: null,
      pose: {
        x: 0,
        y: 0,
        rotation: 0,
        scale: { x: 1, y: 1 },
        skew: { x: 0, y: 0 },
        pivot: { x: 0, y: 0 },
        origin: { x: 0, y: 0 },
      },
    },
  ],
};
const view = {
  worlds: [{ document, poses: [{ id: anchor, matrix: { ...identityAffine, tx: 10, ty: 20 } }] }],
  mappings: [],
};
const viewport = { width: 1000, height: 700 };
const lens = { x: 0, y: 0, zoom: 1 };
const range = { min: 0.1, max: 8 };

const compile = (where: unknown) => {
  const query = compileSemanticQuery(where);
  if (query instanceof SemanticQueryRejected) throw query;
  return query;
};

test("frames an authored member in its World", () => {
  const result = compile({ where: { kind: "target-kind", target: "node" } }).evaluate(view);
  const framed = frameSemanticResult(
    view,
    result,
    { space: { kind: "world", world } },
    viewport,
    lens,
    range,
  );
  expect(framed).not.toBeInstanceOf(SemanticFocusRejected);
  if (!(framed instanceof SemanticFocusRejected)) {
    expect(Number.isFinite(framed.x)).toBe(true);
    expect(Number.isFinite(framed.y)).toBe(true);
    expect(framed.zoom).toBeGreaterThanOrEqual(range.min);
    expect(framed.zoom).toBeLessThanOrEqual(range.max);
  }
});

test("a view that is not the evaluated one is stale", () => {
  const result = compile({ where: { kind: "target-kind", target: "node" } }).evaluate(view);
  const moved = { ...view, worlds: [{ ...view.worlds[0]! }] };
  expect(
    frameSemanticResult(moved, result, { space: { kind: "world", world } }, viewport, lens, range),
  ).toMatchObject({ reason: "stale" });
});

test("an empty result is refused", () => {
  const result = compile({ where: { kind: "target-kind", target: "area" } }).evaluate(view);
  expect(
    frameSemanticResult(view, result, { space: { kind: "world", world } }, viewport, lens, range),
  ).toMatchObject({ reason: "empty" });
});

test("a target outside the framed World is a scope refusal", () => {
  const result = compile({ where: { kind: "target-kind", target: "node" } }).evaluate(view);
  expect(
    frameSemanticResult(
      view,
      result,
      { space: { kind: "world", world: worldId("other") } },
      viewport,
      lens,
      range,
    ),
  ).toMatchObject({ reason: "scope" });
});
