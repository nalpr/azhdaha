import { nodeId, worldId, revision } from "./contracts";
import { grant } from "./authoring";
import { expect, test } from "bun:test";
import { Effect, Exit, Scope, ScopedRef } from "effect";
import { hitAttachmentAnchor, openAttachmentTool, type AttachmentTargets } from "./attachment-tool";
import { Authoring } from "./authoring";
import { createObservationSessions } from "./observation-session";
import { bindWorldPresentation } from "./presentation-pixi";
import { transformAt, zero } from "./spatial-affine";
import { constructionPoint, type ConstructionEdit } from "./world-construction";
import { emptyWorld, WorldRejected } from "./world-document";
import { WorldExecution } from "./world-execution";

const id = "nested-fixture";
const node = (id: string, x: number, y: number, parent: string | null = null) => ({
  id,
  parent,
  kind: "part",
  pose: transformAt(x, y),
});
const targets = [
  {
    kind: "anchor",
    id: "eye",
    anchor: { node: nodeId("eye"), scope: nodeId("beam"), point: { x: 2, y: 7 } },
    worldRadius: 4,
  },
  {
    kind: "anchor",
    id: "latch",
    anchor: { node: nodeId("latch"), scope: nodeId("latch"), point: { x: -3, y: 3 } },
    worldRadius: 4,
  },
] as const satisfies AttachmentTargets;
const pair = { moving: "eye", reference: "latch" };

function ok<T>(value: T): Exclude<T, Error | undefined>;
function ok(value: unknown) {
  if (value instanceof Error || value === undefined) throw value ?? Error("missing value");
  return value;
}
function fixture(id = "nested-fixture") {
  const execution = ok(
    WorldExecution.open([
      {
        ...emptyWorld(id),
        nodes: [node("beam", -30, 11), node("eye", 10, 17, "beam"), node("latch", 49, 5)],
      },
    ]),
  );
  const operations = new Authoring(execution);
  const read = () => ok(execution.read(worldId(id)));
  const base = read();
  const sessions = createObservationSessions(worldId(id));
  const permitted = grant(id, ["eye", "beam", "latch"]);
  const input = {
    base,
    read,
    ...operations.reviewed(permitted),
    targets,
    authorize: () => sessions.authorize(sessions.home.foreground, "interact"),
  };
  return { execution, operations, read, base, sessions, grant: permitted, input };
}

test("resolve declared offsets, preview a nested attachment and confirm the exact candidate", async () => {
  const { execution, read, base, input } = fixture();
  const revisions: number[] = [];
  const unsubscribe = execution.observe(worldId(id), ({ revision }) => revisions.push(revision));
  await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const tool = yield* openAttachmentTool(input);
        expect(tool.hit({ x: -18, y: 35 })).toMatchObject({
          kind: "anchor",
          target: { id: "eye" },
        });
        expect(tool.hit({ x: -20, y: 28 })).toEqual({ kind: "none" });
        expect(
          hitAttachmentAnchor([tool.targets[0]!, { ...tool.targets[0]!, id: "near" }], {
            x: -18,
            y: 35,
          }),
        ).toEqual({ kind: "ambiguous", ids: ["eye", "near"] });
        const ticket = ok(tool.preview(pair));
        expect(read()).toBe(base);
        expect(ticket.view.document.edges).toHaveLength(1);
        expect(constructionPoint(ticket.view, nodeId("eye"), targets[0].anchor.point)).toEqual({
          x: 46,
          y: 8,
        });
        expect(constructionPoint(ticket.view, nodeId("latch"), zero)).toEqual(
          constructionPoint(base, nodeId("latch"), zero),
        );
        expect(tool.confirm(ticket)).toBeUndefined();
        expect(read().document).toBe(ticket.view.document);
        expect(tool.confirm(ticket)).toMatchObject({ reason: "proposal" });
      }),
    ),
  );
  expect(revisions).toEqual([1]);
  unsubscribe();
});

test("a live projection of a reviewed attachment can replace or lose its provider independently", async () => {
  const a = fixture();
  const b = fixture("second-fixture");
  const records = (world: ReturnType<typeof worldId>) => ({
    version: 1,
    items: [
      {
        id: "eye",
        content: { kind: "shape", shape: "circle" },
        space: {
          kind: "object-local",
          world,
          node: targets[0].anchor.node,
          point: targets[0].anchor.point,
        },
        size: { x: 8, y: 8 },
      },
    ],
    repeats: [],
    appearances: [],
    assets: [],
    extensions: [],
    sync: [],
  });
  const lens = { lens: { x: 0, y: 0, zoom: 1 }, viewport: { width: 100, height: 100 } };
  type Projection = Effect.Success<ReturnType<typeof bindWorldPresentation>>;
  const published = Effect.promise(() => new Promise<void>((resolve) => queueMicrotask(resolve)));
  await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const slot = yield* ScopedRef.make<Projection | undefined>(() => undefined);
        const connect = (
          provider: ReturnType<typeof fixture>,
          definition = records(provider.base.document.id),
        ) =>
          ScopedRef.set(
            slot,
            bindWorldPresentation(
              provider.execution.reader,
              provider.base.document.id,
              definition,
              lens,
            ),
          );
        const position = (projection: Projection) => ({
          x: projection.object("eye")!.x,
          y: projection.object("eye")!.y,
        });
        yield* connect(a);
        const first = ScopedRef.getUnsafe(slot)!;
        expect(position(first)).toEqual({ x: 32, y: 85 });
        expect(a.read()).toBe(a.base);

        const tool = yield* openAttachmentTool(a.input);
        const ticket = ok(tool.preview(pair));
        expect(position(first)).toEqual({ x: 32, y: 85 });
        expect(tool.confirm(ticket)).toBeUndefined();
        yield* published;
        expect(position(first)).toEqual({ x: 96, y: 58 });
        const lastFirstFrame = first.read();

        expect(yield* Effect.flip(connect(b, records(a.base.document.id)))).toMatchObject({
          reason: "reference",
        });
        expect(ScopedRef.getUnsafe(slot)).toBe(first);
        expect(first.container.destroyed).toBe(false);
        expect(b.read()).toBe(b.base);
        yield* connect(b);
        const second = ScopedRef.getUnsafe(slot)!;
        expect(first.container.destroyed).toBe(true);
        expect(position(second)).toEqual({ x: 32, y: 85 });

        const move = (provider: ReturnType<typeof fixture>, x: number) => {
          const world = provider.base.document.id;
          ok(
            provider.execution.commit(
              ok(
                provider.execution.prepare([
                  {
                    world,
                    edits: [
                      { kind: "move", id: nodeId("latch"), edit: { translate: { x, y: 0 } } },
                    ],
                  },
                ]),
              ),
            ),
          );
        };
        move(a, 5);
        yield* published;
        expect(first.read()).toBe(lastFirstFrame);
        expect(position(second)).toEqual({ x: 32, y: 85 });

        const previewScope = yield* Scope.fork(yield* Effect.scope);
        const preview = yield* Scope.provide(openAttachmentTool(b.input), previewScope);
        const abandoned = ok(preview.preview(pair));
        yield* Scope.close(previewScope, Exit.void);
        expect(preview.confirm(abandoned)).toMatchObject({ reason: "proposal" });
        expect(b.read()).toBe(b.base);
        expect(position(second)).toEqual({ x: 32, y: 85 });
        const replacement = yield* openAttachmentTool(b.input);
        expect(replacement.confirm(ok(replacement.preview(pair)))).toBeUndefined();
        yield* published;
        expect(position(second)).toEqual({ x: 96, y: 58 });
        move(b, 7);
        yield* published;
        expect(position(second)).toEqual({ x: 103, y: 58 });

        const lastSecondFrame = second.read();
        yield* ScopedRef.set(slot, Effect.undefined);
        expect(second.container.destroyed).toBe(true);
        move(b, 3);
        yield* published;
        expect(second.read()).toBe(lastSecondFrame);
        yield* connect(b);
        expect(position(ScopedRef.getUnsafe(slot)!)).toEqual({ x: 106, y: 58 });
        expect(b.read().revision).toBe(revision(3));
      }),
    ),
  );
});

test("invalid, superseded, stale, cancelled, unauthorized and scope-closed reviews never publish", async () => {
  await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const { execution, read, base, input, sessions } = fixture();
        const denied = yield* Effect.result(
          openAttachmentTool({
            ...input,
            authorize: () =>
              sessions.authorize(
                sessions.observations.secondary("inspect", { x: 0, y: 0, zoom: 1 })!,
                "interact",
              ),
          }),
        );
        expect(denied).toMatchObject({
          _tag: "Failure",
          failure: { reason: "authority", detail: "read-only" },
        });
        const separatelyDenied = yield* openAttachmentTool({
          ...input,
          ...new Authoring(execution).reviewed(grant(id, ["eye", "latch"])),
        });
        expect(separatelyDenied.preview(pair)).toMatchObject({
          reason: "authority",
          detail: "beam",
        });
        const tool = yield* openAttachmentTool(input);
        expect(tool.preview({ ...pair, reference: "missing" })).toMatchObject({
          reason: "identity",
          detail: "missing",
        });
        const earlier = ok(tool.preview(pair));
        ok(tool.preview(pair));
        expect(tool.confirm(earlier)).toMatchObject({ reason: "proposal" });
        const cancelled = yield* openAttachmentTool(input);
        const cancelledTicket = ok(cancelled.preview(pair));
        cancelled.cancel();
        expect(cancelled.confirm(cancelledTicket)).toMatchObject({ reason: "proposal" });
        const scope = yield* Scope.fork(yield* Effect.scope);
        const soonClosed = yield* Scope.provide(openAttachmentTool(input), scope);
        const closedTicket = ok(soonClosed.preview(pair));
        yield* Scope.close(scope, Exit.void);
        expect(soonClosed.confirm(closedTicket)).toMatchObject({ reason: "proposal" });
        const losingVisit = yield* openAttachmentTool(input);
        const visitTicket = ok(losingVisit.preview(pair));
        sessions.suspend();
        expect(losingVisit.confirm(visitTicket)).toMatchObject({
          reason: "authority",
          detail: "inactive",
        });
        sessions.resume(sessions.home);
        expect(read()).toBe(base);
        const fresh = yield* openAttachmentTool(input);
        const stale = ok(fresh.preview(pair));
        const change: ConstructionEdit = {
          kind: "move",
          id: nodeId("beam"),
          edit: { translate: { x: 1, y: 0 } },
        };
        ok(execution.commit(ok(execution.prepare([{ world: worldId(id), edits: [change] }]))));
        expect(fresh.confirm(stale)).toMatchObject({ reason: "stale" });
        expect(read().document.edges).toEqual([]);
        expect(read().revision).toBe(revision(1));
      }),
    ),
  );
});

test("structural scope includes stationary participants on unlink, and never accepts malformed edits", () => {
  const { operations, base, grant: permitted, read } = fixture();
  expect(
    operations.stageStructural({ world: id, edits: [{ kind: "typo" }] }, permitted, base),
  ).toMatchObject({ reason: "operation" });
  const staged = ok(
    operations.stageStructural(
      {
        world: id,
        edits: [
          {
            kind: "attach",
            a: targets[0].anchor,
            b: targets[1].anchor,
          },
        ],
      },
      permitted,
      base,
    ),
  );
  const linked = ok(operations.commit(staged));
  const unlink = { world: id, edits: [{ kind: "unlink", id: linked.document.edges[0]!.id }] };
  expect(operations.stageStructural(unlink, grant(id, ["beam", "eye"]), linked)).toMatchObject({
    reason: "authority",
    detail: "latch",
  });
  const removed = ok(operations.commit(ok(operations.stageStructural(unlink, permitted, linked))));
  expect(removed.poses).toEqual(linked.poses);
  expect(removed.document.edges).toEqual([]);
  expect(read()).toBe(removed);
  expect(operations.stageStructural(unlink, permitted, linked)).toBeInstanceOf(WorldRejected);
});
