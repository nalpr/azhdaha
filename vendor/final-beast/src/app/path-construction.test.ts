import { expect, test } from "bun:test";
import { makePath, PathRejected, type PathSpec } from "../path-geometry";
import { hitPathTarget, pathLengthLabel, pathRepresentation } from "./path-construction";

const segment: PathSpec = {
  start: { x: -100, y: 0 },
  segments: [{ kind: "line", to: { x: 100, y: 0 } }],
};

function metric(spec: PathSpec = segment) {
  const geometry = makePath(spec);
  if (geometry instanceof PathRejected) throw geometry;
  const result = geometry.in({ kind: "local" });
  if (result instanceof PathRejected) throw result;
  return result;
}

test("detail bands choose explicit representations without inverse scaling", () => {
  const overview = pathRepresentation(0.49);
  const sections = pathRepresentation(0.5);
  const reading = pathRepresentation(0.9);

  expect(overview.detail).toBe("overview");
  expect(sections.detail).toBe("sections");
  expect(reading.detail).toBe("reading");
  expect(overview.endpointRadius).toBeGreaterThan(sections.endpointRadius);
  expect(sections.endpointRadius).toBeGreaterThan(reading.endpointRadius);
  expect(overview.strokeWidth).toBeGreaterThan(reading.strokeWidth);
  expect(overview.labelSize).toBeGreaterThan(reading.labelSize);
  expect(overview.caption).toBe(false);
  expect(reading.caption).toBe(true);
});

test("the label names a coarse length at overview and an exact length at reading", () => {
  expect(pathLengthLabel(379.47, pathRepresentation(0.4))).toBe("379 u");
  expect(pathLengthLabel(379.47, pathRepresentation(1))).toBe("379.5");
});

test("the visible representation owns endpoint and path hit priority", () => {
  const reading = pathRepresentation(1);
  const overview = pathRepresentation(0.4);

  expect(hitPathTarget(metric(), segment, { x: -100, y: 0 }, reading)).toBe("start");
  expect(hitPathTarget(metric(), segment, { x: 100, y: 0 }, reading)).toBe("end");
  expect(hitPathTarget(metric(), segment, { x: 0, y: 0 }, reading)).toBe("path");
  expect(hitPathTarget(metric(), segment, { x: -96, y: 0 }, reading)).toBe("start");
  expect(hitPathTarget(metric(), segment, { x: 0, y: 20 }, reading)).toBeUndefined();
  expect(hitPathTarget(metric(), segment, { x: 0, y: 10 }, overview)).toBe("path");
  expect(hitPathTarget(metric(), segment, { x: -82, y: 0 }, overview)).toBe("start");
});
