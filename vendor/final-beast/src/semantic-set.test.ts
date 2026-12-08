import { expect, test } from "bun:test";
import { distinctMembers, excludeMembers, intersectMembers } from "./semantic-set";

const key = (value: { id: string }) => value.id;

test("distinctMembers keeps the first member per identity", () => {
  const first = { id: "a", note: 1 };
  const second = { id: "a", note: 2 };
  const third = { id: "b", note: 3 };
  expect(distinctMembers([first, second, third], key)).toEqual([first, third]);
});

test("intersectMembers keeps the first list's order and requires every other list", () => {
  const a = { id: "a" };
  const b = { id: "b" };
  const c = { id: "c" };
  expect(intersectMembers([a, b, c], [[b, c]], key)).toEqual([b, c]);
  expect(intersectMembers([a, b], [[b], [a]], key)).toEqual([]);
});

test("excludeMembers drops exactly the named identities", () => {
  const a = { id: "a" };
  const b = { id: "b" };
  expect(excludeMembers([a, b], new Set(["a"]), key)).toEqual([b]);
});
