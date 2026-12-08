import { expect, test } from "bun:test";
import { parseJson } from "./json";

test("valid JSON becomes a value", () => {
  const parsed = parseJson('{"a":[1,2]}');
  expect(parsed._tag).toBe("Success");
  if (parsed._tag === "Success") expect(parsed.success).toEqual({ a: [1, 2] });
});

test("invalid JSON is a typed failure carrying its cause", () => {
  const parsed = parseJson("{");
  expect(parsed._tag).toBe("Failure");
  if (parsed._tag === "Failure") {
    expect(parsed.failure._tag).toBe("JsonInvalid");
    expect(parsed.failure.cause).toBeInstanceOf(SyntaxError);
  }
});
