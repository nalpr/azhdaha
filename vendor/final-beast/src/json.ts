import { Data, Result } from "effect";

export class JsonInvalid extends Data.TaggedError("JsonInvalid")<{
  readonly cause: unknown;
}> {}

/**
 * The one JSON parse boundary. Callers own the schema decode and the failure
 * they report; this only turns the exception into a typed value.
 */
export const parseJson = (text: string): Result.Result<unknown, JsonInvalid> => {
  try {
    return Result.succeed(JSON.parse(text));
  } catch (cause) {
    return Result.fail(new JsonInvalid({ cause }));
  }
};
