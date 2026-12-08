import { expect, test } from "bun:test";
import { areaId } from "./contracts";
import { identityAffine } from "./spatial-affine";
import {
  geometryBounds,
  geometryContains,
  geometryDistance,
  geometryIntersects,
  validPolygon,
  type SemanticGeometry,
} from "./semantic-geometry";

const point = (x: number, y: number): SemanticGeometry => ({ kind: "point", point: { x, y } });
const polygon = (...points: [number, number][]): SemanticGeometry => ({
  kind: "polygon",
  points: points.map(([x, y]) => ({ x, y })),
});
const area = (shape: {
  kind: "rect";
  x: number;
  y: number;
  width: number;
  height: number;
}): SemanticGeometry => ({
  kind: "area",
  area: { id: areaId("a"), label: "a", shape, intensity: 1, edge: "inclusive" },
  matrix: identityAffine,
});

const square = polygon([0, 0], [10, 0], [10, 10], [0, 10]);

test("bounds are exact for a point and an area, and enclose a polygon", () => {
  expect(geometryBounds(point(3, 4))).toEqual({ min: { x: 3, y: 4 }, max: { x: 3, y: 4 } });
  expect(geometryBounds(square)).toEqual({ min: { x: 0, y: 0 }, max: { x: 10, y: 10 } });
  expect(geometryBounds(area({ kind: "rect", x: 5, y: 5, width: 4, height: 2 }))).toEqual({
    min: { x: 3, y: 4 },
    max: { x: 7, y: 6 },
  });
});

test("a polygon needs area, non-zero edges and no crossings", () => {
  expect(
    validPolygon([
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 0, y: 1 },
    ]),
  ).toBe(true);
  expect(
    validPolygon([
      { x: 0, y: 0 },
      { x: 1, y: 0 },
    ]),
  ).toBe(false);
  expect(
    validPolygon([
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 2, y: 0 },
    ]),
  ).toBe(false);
  expect(
    validPolygon([
      { x: 0, y: 0 },
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 0, y: 1 },
    ]),
  ).toBe(false);
});

test("distance is zero inside and exact outside", () => {
  expect(geometryDistance(point(0, 0), point(3, 4))).toBe(5);
  expect(geometryDistance(point(5, 5), square)).toBe(0);
  const far = polygon([12, 0], [22, 0], [22, 10], [12, 10]);
  expect(geometryDistance(square, far)).toBe(2);
});

test("intersection covers points, polygons and areas", () => {
  expect(geometryIntersects(point(5, 5), square)).toBe(true);
  expect(geometryIntersects(point(-1, 5), square)).toBe(false);
  expect(geometryIntersects(square, polygon([5, 5], [15, 5], [15, 15], [5, 15]))).toBe(true);
  expect(geometryIntersects(square, polygon([20, 20], [30, 20], [30, 30], [20, 30]))).toBe(false);
});

test("containment is exact for a point and conservative for a polygon", () => {
  expect(geometryContains(square, point(5, 5))).toBe(true);
  expect(geometryContains(square, point(15, 5))).toBe(false);
  const inner = polygon([2, 2], [8, 2], [8, 8], [2, 8]);
  expect(geometryContains(square, inner)).toBe(true);
  expect(geometryContains(inner, square)).toBe(false);
  expect(
    geometryContains(area({ kind: "rect", x: 5, y: 5, width: 10, height: 10 }), point(9, 9)),
  ).toBe(true);
});
