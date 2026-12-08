import { Effect } from "effect";
import { Query } from "effect/ui";
import { WorldClient } from "./client";
import { SessionViewSchema, WorldRefused } from "../foundation/schema";

export class ReadSession extends Query.Service<ReadSession>()("final-beast/ReadSession", {
  args: {},
  success: SessionViewSchema,
  error: WorldRefused,
  staleTime: "2 seconds",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const client = yield* WorldClient;
      return () => client.read;
    }),
  );
}
