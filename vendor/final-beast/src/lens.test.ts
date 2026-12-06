import { expect, test } from "bun:test";
import { Schema } from "effect";
import { LensPanPolicy, panDirection, panLens } from "./lens";

test("pan axes change at declared zoom boundaries and an override wins", () => {
  const policy = Schema.decodeUnknownSync(LensPanPolicy)({
    direction: "free",
    transitions: [
      { atZoom: 1, direction: "vertical" },
      { atZoom: 2, direction: "horizontal" },
    ],
  });
  expect(panDirection(undefined, 1)).toBe("free");
  expect(panDirection(policy, 0.99)).toBe("free");
  expect(panDirection(policy, 1)).toBe("vertical");
  expect(panDirection(policy, 2)).toBe("horizontal");
  expect(panDirection(policy, 2, "free")).toBe("free");
  expect(
    Schema.is(LensPanPolicy)({ ...policy, transitions: [...policy.transitions!].reverse() }),
  ).toBe(false);
});

test("panning projects viewport movement on the selected camera axes", () => {
  const lens = { x: 5, y: -3, zoom: 2 };
  const delta = { x: 24, y: -8 };
  expect(panLens(lens, delta, "horizontal")).toEqual({ ...lens, x: 17 });
  expect(panLens(lens, delta, "vertical")).toEqual({ ...lens, y: -7 });
  expect(panLens(lens, delta, "free")).toEqual({ ...lens, x: 17, y: -7 });
});
