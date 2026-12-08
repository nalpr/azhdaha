import { Effect, Layer, Queue, Schema, Stream } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, Subscription } from "effect/ui";
import { Html } from "effect/ui/html";
import { nodeId, worldId } from "../contracts";
import { applyAffine } from "../spatial-affine";
import { lensAt } from "../lens";
import { stageConstruction } from "../world-construction";
import { WorldCanvas, cardSize, lensProjection } from "./canvas";
import {
  CancelMove,
  ConfirmMove,
  PreviewMove,
  PreviewPath,
  RefreshSession,
  SaveWorld,
} from "./commands";
import { layer as worldClientLayer } from "./client";
import { WorldMessage } from "./messages";
import { PathCanvas } from "./path-canvas";
import { ReadSession } from "./queries";

import { LensSchema, ReviewViewSchema, type Lens as Camera } from "../foundation/schema";

const WorldModel = Schema.Struct({
  active: Schema.NullOr(Schema.String),
  selected: Schema.NullOr(Schema.String),
  xray: Schema.Boolean,
  lens: LensSchema,
  pending: Schema.Boolean,
  draft: Schema.Boolean,
  status: Schema.NullOr(Schema.String),
  review: Schema.NullOr(ReviewViewSchema),
  stack: Schema.Array(Schema.Struct({ world: Schema.String, lens: LensSchema })),
  restore: Schema.Struct({ lens: LensSchema, nonce: Schema.Int }),
});
type WorldModel = typeof WorldModel.Type;

const initialLens: Camera = { x: 0, y: 0, zoom: 1, width: 1, height: 1 };

const App = Html.component({
  name: "PersonalWorld",
  model: WorldModel,
  message: WorldMessage,
  queries: { session: { query: ReadSession, args: () => ({}) } },
})
  .make({
    init: () => ({
      active: null,
      selected: null,
      xray: false,
      lens: initialLens,
      pending: false,
      draft: false,
      status: null,
      review: null,
      stack: [],
      restore: { lens: initialLens, nonce: 0 },
    }),
    update: {
      Changed: ($) => $.set($.model).run(RefreshSession.make({})),
      LensChanged: ($, { x, y, zoom, width, height }) =>
        $.evolve({ lens: { x, y, zoom, width, height } }),
      DraftChanged: ($, { visible }) => $.evolve({ draft: visible }),
      Selected: ($, { id, world }) =>
        $.evolve({
          active: $.model.active ?? world,
          selected: id,
          status: `Selected ${id}`,
        }),
      MoveRequested: ($, { id, world, session, base, dx, dy }) => {
        if ($.model.pending) return $.model;
        return $.evolve({
          active: $.model.active ?? world,
          selected: id,
          pending: true,
          status: "Previewing…",
        }).run(
          PreviewMove.make({
            session,
            base,
            world: worldId(world),
            edits: [
              {
                kind: "move",
                id: nodeId(id),
                edit: { translate: { x: dx, y: dy } },
              },
            ],
          }),
        );
      },
      PathRequested: ($, { path, world, session, base }) => {
        if ($.model.pending) return $.model;
        return $.evolve({
          active: $.model.active ?? world,
          selected: null,
          pending: true,
          status: "Previewing…",
        }).run(
          PreviewPath.make({
            session,
            base,
            world: worldId(world),
            path,
          }),
        );
      },
      Previewed: ($, { review }) =>
        $.evolve({
          review,
          pending: false,
          status: "A reviewed change is ready.",
        }),
      PreviewRefused: ($, { reason }) =>
        $.evolve({
          review: null,
          pending: false,
          status: `Refused: ${reason}`,
        }),
      Confirmed: ($) => $.evolve({ review: null, pending: false, status: "Committed." }),
      ConfirmRefused: ($, { reason }) =>
        $.evolve({
          review: null,
          pending: false,
          status: `Not committed: ${reason}`,
        }),
      ConfirmRequested: ($, { review, session, base }) =>
        $.model.pending
          ? $.model
          : $.evolve({ pending: true, status: "Committing…" }).run(
              ConfirmMove.make({ review, session, base }),
            ),
      CancelRequested: ($, { review, session }) =>
        $.model.pending
          ? $.model
          : $.evolve({ pending: true, status: "Cancelling…" }).run(
              CancelMove.make({ review, session }),
            ),
      Canceled: ($) => $.evolve({ review: null, pending: false, status: "Preview cancelled." }),
      Saved: ($, { name, sequence }) =>
        $.evolve({ pending: false, status: `Saved ${name} at sequence ${sequence}.` }),
      SaveRefused: ($, { reason }) => $.evolve({ pending: false, status: `Not saved: ${reason}` }),
      Entered: ($, { world, from, fromLens, lens: destination }) =>
        $.evolve({
          active: world,
          selected: null,
          review: null,
          stack: [...$.model.stack, { world: from, lens: fromLens }],
          lens: destination,
          restore: { lens: destination, nonce: $.model.restore.nonce + 1 },
          status: `Entered ${world}.`,
        }),
      Returned: ($) => {
        const stack = [...$.model.stack];
        const previous = stack.pop();
        if (!previous) return $.model;
        return $.evolve({
          active: previous.world,
          selected: null,
          review: null,
          stack,
          lens: previous.lens,
          restore: { lens: previous.lens, nonce: $.model.restore.nonce + 1 },
          status: `Returned to ${previous.world}.`,
        });
      },
      SaveRequested: ($, { session, base }) =>
        $.model.pending
          ? $.model
          : $.evolve({ pending: true, status: "Saving…" }).run(SaveWorld.make({ session, base })),
      ToggledXray: ($) => $.evolve({ xray: !$.model.xray }),
      // The shared message vocabulary carries the Naval reading events. This
      // surface starts no such interaction and ignores them.
      ComposeStarted: ($) => $.model,
      ComposeDraft: ($) => $.model,
      ComposeSubmitted: ($) => $.model,
      ComposeCancelled: ($) => $.model,
      BookmarkRequested: ($) => $.model,
      Bookmarked: ($) => $.model,
      BookmarkRefused: ($) => $.model,
      ReadStatement: ($) => $.model,
      ShowArguments: ($) => $.model,
      ReturnToArguments: ($) => $.model,
      Cleared: ($) => $.evolve({ selected: null }),
      Failed: ($, { reason }) => $.evolve({ pending: false, status: reason }),
    },
    subscriptions: () => [
      Subscription.make("world-events", [], () =>
        Stream.callback<typeof WorldMessage.Type>((queue) =>
          Effect.acquireRelease(
            Effect.sync(() => {
              const source = new EventSource("/api/events");
              const changed = () => Queue.offerUnsafe(queue, WorldMessage.Changed());
              source.addEventListener("open", changed);
              source.addEventListener("commit", changed);
              source.addEventListener("save", changed);
              source.addEventListener("status", changed);
              return source;
            }),
            (source) => Effect.sync(() => source.close()),
          ),
        ),
      ),
    ],
    view: (h, model) =>
      AsyncResult.match(h.queries.session, {
        onInitial: () =>
          h.main
            .class("world world-loading")
            .children(h.p.class("world-message").children("Opening the World…")),
        onFailure: () =>
          h.main
            .class("world world-loading")
            .children(h.p.class("world-message").children("The World service is unavailable.")),
        onSuccess: ({ value: session }) => {
          const activeId = model.active ?? session.worlds[0]?.id ?? "";
          const active = session.worlds.find((world) => world.id === activeId) ?? session.worlds[0];
          if (!active)
            return h.main
              .class("world world-loading")
              .children(h.p.class("world-message").children("This file contains no World."));
          const review =
            model.review?.session === session.session && model.review.world === active.id
              ? model.review
              : null;
          const document = review?.candidate ?? active.document;
          const interactive = !model.pending && !review;
          const pathStudy =
            document.nodes.some((node) => node.kind === "path-study") && document.paths.length > 0;
          if (pathStudy)
            return h.main
              .class("world path-study")
              .attr("data-path-study", "")
              .attr("data-world", active.id)
              .attr("data-sequence", String(session.sequence))
              .attr("data-lens", JSON.stringify(model.lens))
              .attr("data-xray", "false")
              .attr("data-selected", "")
              .attr("data-review", review ? "preview" : "")
              .children(
                h.div.class("canvas-host").onMount(
                  PathCanvas({
                    document,
                    committed: active.document,
                    world: active.id,
                    session: session.session,
                    base: session.sequence,
                    interactive,
                    review: review
                      ? { id: review.id, session: review.session, base: review.base }
                      : null,
                    status: model.status,
                    restore: model.restore,
                  }),
                ),
                h.p
                  .class("visually-hidden")
                  .attrs({ "aria-live": "polite" })
                  .children(model.status ?? ""),
              );
          const construction = stageConstruction(document);
          const selected = model.selected
            ? document.nodes.find((node) => node.id === model.selected)
            : undefined;
          const pose =
            selected && construction && !("reason" in construction)
              ? construction.poses.find((candidate) => candidate.id === selected.id)
              : undefined;
          const card = (() => {
            if (!pose || !selected) return undefined;
            const size = cardSize(selected.kind);
            const corners = [
              { x: 0, y: 0 },
              { x: size.width, y: 0 },
              { x: size.width, y: size.height },
              { x: 0, y: size.height },
            ].map((corner) => lensProjection(model.lens, applyAffine(pose.matrix, corner)));
            const left = Math.min(...corners.map((corner) => corner.x));
            const top = Math.min(...corners.map((corner) => corner.y));
            const bottom = Math.max(...corners.map((corner) => corner.y));
            const width = 280;
            const height = 140;
            const above = top - 12 - height;
            const below = bottom + 12;
            return {
              left: Math.max(12, Math.min(left, model.lens.width - width - 12)),
              top:
                above >= 64
                  ? above
                  : Math.max(64, Math.min(below, model.lens.height - height - 12)),
            };
          })();
          return h.main
            .class("world")
            .attr("data-world", active.id)
            .attr("data-sequence", String(session.sequence))
            .attr("data-lens", JSON.stringify(model.lens))
            .attr("data-xray", String(model.xray))
            .attr("data-selected", model.selected ?? "")
            .attr("data-review", review ? "preview" : "")
            .children(
              h.div.class("canvas-host").onMount(
                WorldCanvas({
                  document,
                  committed: active.document,
                  world: active.id,
                  session: session.session,
                  base: session.sequence,
                  selected: model.selected,
                  xray: model.xray,
                  changed: review?.changed ?? [],
                  interactive,
                  view: session.view?.world === active.id ? session.view : undefined,
                  restore: model.restore,
                }),
              ),
              h.div.class("world-tools").children(
                h.span.class("world-name").children(session.name),
                h.span
                  .class("world-state")
                  .attrs({ "data-saved": String(session.saved) })
                  .children(session.saved ? "Saved" : "Unsaved"),
                h.button
                  .attr("type", "button")
                  .attr("data-action", "xray")
                  .class(model.xray ? "tool on" : "tool")
                  .on("click", WorldMessage.ToggledXray())
                  .children("X-ray"),
                h.button
                  .attr("type", "button")
                  .attr("data-action", "save")
                  .class("tool")
                  .disabled(!interactive)
                  .on(
                    "click",
                    WorldMessage.SaveRequested({
                      session: session.session,
                      base: session.sequence,
                    }),
                  )
                  .children("Save"),
              ),
              model.xray &&
                h.section
                  .class("world-xray")
                  .attrs({ "aria-label": "X-ray facts" })
                  .children(
                    h.div
                      .attrs({ "data-xray-lens": "" })
                      .children(
                        `Lens ${model.lens.x.toFixed(2)}, ${model.lens.y.toFixed(2)} · ${model.lens.zoom.toFixed(2)}×`,
                      ),
                    h.div
                      .attrs({ "data-xray-committed": String(session.sequence) })
                      .children(
                        `Committed ${active.id} r${active.revision} · sequence ${session.sequence}`,
                      ),
                    model.draft &&
                      h.div.attrs({ "data-xray-draft": "" }).children("Local draft · not reviewed"),
                    review &&
                      h.div
                        .attrs({ "data-xray-preview": String(review.base) })
                        .children(
                          `Preview from r${review.revision} · sequence ${review.base}${review.base !== session.sequence ? " (stale)" : ""}`,
                        ),
                  ),
              model.stack.length > 0 &&
                h.button
                  .attr("type", "button")
                  .attr("data-action", "return")
                  .class("return-chip")
                  .disabled(!interactive)
                  .on("click", WorldMessage.Returned())
                  .children(`← ${model.stack.at(-1)?.world ?? "back"}`),
              card &&
                !review &&
                h.section
                  .class("context-card")
                  .attrs({
                    "data-selected": selected?.id ?? "",
                    "aria-label": "Selected object",
                  })
                  .style({
                    left: `${Math.round(card.left)}px`,
                    top: `${Math.round(card.top)}px`,
                  })
                  .children(
                    h.strong(selected?.id ?? ""),
                    h.span.class("muted").children(` · ${selected?.kind ?? ""}`),
                    /^(Refused|Not committed|Not saved)/.test(model.status ?? "")
                      ? h.p.class("muted").children(model.status ?? "")
                      : null,
                    h.div.class("context-actions").children(
                      h.button
                        .attr("type", "button")
                        .attr("data-action", "inspect")
                        .on("click", WorldMessage.ToggledXray())
                        .children(model.xray ? "Hide facts" : "Inspect"),
                      h.button
                        .attr("type", "button")
                        .attr("data-action", "clear")
                        .on("click", WorldMessage.Cleared())
                        .children("Dismiss"),
                    ),
                  ),
              review &&
                h.section
                  .class("review-card")
                  .attrs({ "aria-label": "Review the changed World" })
                  .children(
                    h.strong("Review this change"),
                    h.p
                      .class("muted")
                      .children(
                        review.base === session.sequence
                          ? "Preview only. Confirm to commit this exact change."
                          : "The committed World has changed. This preview is stale.",
                      ),
                    h.div.class("context-actions").children(
                      h.button
                        .attr("type", "button")
                        .attr("data-action", "confirm")
                        .disabled(model.pending)
                        .on("click", () =>
                          WorldMessage.ConfirmRequested({
                            review: review.id,
                            session: review.session,
                            base: review.base,
                          }),
                        )
                        .children("Confirm"),
                      h.button
                        .attr("type", "button")
                        .attr("data-action", "cancel-preview")
                        .disabled(model.pending)
                        .on(
                          "click",
                          WorldMessage.CancelRequested({
                            review: review.id,
                            session: review.session,
                          }),
                        )
                        .children("Cancel"),
                    ),
                  ),
              model.status &&
                h.p.class("world-status").attrs({ "aria-live": "polite" }).children(model.status),
              document.nodes.length === 0 &&
                h.p
                  .class("world-message")
                  .children(
                    "This World has no authored objects yet. Open a personal World file to begin.",
                  ),
            );
        },
      }),
  })
  .pipe(
    Component.provide(
      Layer.mergeAll(
        ReadSession.layer,
        PreviewMove.layer,
        PreviewPath.layer,
        ConfirmMove.layer,
        CancelMove.layer,
        SaveWorld.layer,
        RefreshSession.layer,
      ).pipe(Layer.provide(worldClientLayer)),
    ),
  );

export { App };
