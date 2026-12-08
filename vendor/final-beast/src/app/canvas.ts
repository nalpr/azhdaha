import { Effect, Queue, Schema, Stream } from "effect";
import { Mount } from "effect/ui";
import { Container, Graphics, Matrix, Text } from "pixi.js";
import "pixi.js/text";
import { constructionPoint, stageConstruction } from "../world-construction";
import { WorldDocumentSchema, type WorldDocument } from "../world-document";
import { pixiHost } from "../pixi-world";
import { lensAt, projectLens } from "../lens";
import { startLiveWorld } from "../world";
import { applyAffine } from "../spatial-affine";
import { NodeId, type NodeId as AuthoredNodeId } from "../contracts";
import { font, labelRgb, materialRgb, radius, type } from "../style/tokens";
import { WorldMessage } from "./messages";

import {
  LensSchema,
  PortableViewSchema,
  SessionBase,
  type Lens as CanvasLens,
} from "../foundation/schema";

const Args = Schema.Struct({
  document: WorldDocumentSchema,
  committed: WorldDocumentSchema,
  world: Schema.String,
  ...SessionBase,
  selected: Schema.NullOr(Schema.String),
  xray: Schema.Boolean,
  changed: Schema.Array(NodeId),
  interactive: Schema.Boolean,
  view: Schema.optionalKey(PortableViewSchema),
  restore: Schema.Struct({ lens: LensSchema, nonce: Schema.Int }),
});
type Args = typeof Args.Type;

const palette = {
  ink: materialRgb.canvas,
  panel: materialRgb.raised,
  panelTop: materialRgb.selected,
  line: materialRgb.line,
  text: materialRgb.body,
  muted: materialRgb.secondary,
  accent: labelRgb.attention,
  area: materialRgb.line,
  entrance: labelRgb.verified,
};

const point = (document: WorldDocument, id: AuthoredNodeId, at: { x: number; y: number }) => {
  const construction = stageConstruction(document);
  if (construction && !("reason" in construction)) return constructionPoint(construction, id, at);
  const node = document.nodes.find((candidate) => candidate.id === id);
  return node ? { x: node.pose.x + at.x, y: node.pose.y + at.y } : at;
};

/** Color is a label, never body copy: a 4px edge tab names provenance. */
const cardLabel = (kind: string) =>
  kind === "source"
    ? labelRgb.verified
    : kind === "interpretation"
      ? labelRgb.contribution
      : kind === "question"
        ? labelRgb.attention
        : undefined;

export const cardSize = (kind: string) => {
  if (kind === "title") return { width: 440, height: 130 };
  if (kind === "source") return { width: 380, height: 230 };
  if (kind === "interpretation") return { width: 320, height: 190 };
  if (kind === "question") return { width: 380, height: 170 };
  if (kind === "comparison") return { width: 300, height: 170 };
  if (kind === "token") return { width: 200, height: 92 };
  return { width: 168, height: 64 };
};

export const presentationText = (document: WorldDocument, id: string) => {
  for (const item of document.presentations?.items ?? [])
    if (
      item.target?.kind === "node" &&
      String(item.target.id) === id &&
      item.content.kind === "text"
    )
      return item.content.value;
  return undefined;
};

const cornersFor = (kind: string) => {
  const size = cardSize(kind);
  return [
    { x: 0, y: 0 },
    { x: size.width, y: 0 },
    { x: size.width, y: size.height },
    { x: 0, y: size.height },
  ];
};

export const WorldCanvas = Mount.makeStream(
  "WorldCanvas",
  { args: Args },
  (node: HTMLElement, initial: Args, changes) =>
    Stream.callback<typeof WorldMessage.Type>((queue) =>
      Effect.gen(function* () {
        const { live } = yield* startLiveWorld({ zoom: 1, minZoom: 0.1, maxZoom: 8 });

        const stage = yield* live.space.mount(() => new Container());
        const areas = new Graphics();
        const relations = new Graphics();
        const entrances = new Graphics();
        const committed = new Graphics();
        const draft = new Graphics();
        const draftLabel = new Text({
          text: "Local draft",
          style: { fontFamily: "ui-monospace, monospace", fontSize: 12, fill: palette.accent },
        });
        const labels = new Container();
        areas.eventMode = "none";
        relations.eventMode = "none";
        entrances.eventMode = "static";
        entrances.cursor = "pointer";
        labels.eventMode = "none";
        committed.eventMode = "none";
        draft.eventMode = "none";
        draftLabel.eventMode = "none";
        draftLabel.visible = false;
        stage.addChild(areas, relations, entrances, committed, labels, draft, draftLabel);
        const panels = new Map<AuthoredNodeId, { panel: Container; unregister: () => void }>();
        let current = initial;
        let restoreNonce = -1;
        let lastLens = "";

        const send = (message: typeof WorldMessage.Type) => Queue.offerUnsafe(queue, message);
        const showDraft = (visible: boolean) => {
          if (draftLabel.visible !== visible) {
            draftLabel.visible = visible;
            send(WorldMessage.DraftChanged({ visible }));
          }
        };
        const clearDraft = () => {
          draft.clear();
          showDraft(false);
        };
        const report = () => {
          const lens = live.camera.read();
          const viewport = live.camera.viewport();
          const key = `${lens.x}:${lens.y}:${lens.zoom}:${viewport.width}:${viewport.height}`;
          if (key === lastLens) return;
          lastLens = key;
          send(
            WorldMessage.LensChanged({
              x: lens.x,
              y: lens.y,
              zoom: lens.zoom,
              width: viewport.width,
              height: viewport.height,
            }),
          );
        };

        const label = (
          text: string,
          fill = palette.text,
          options: { wrap?: number; size?: number } = {},
        ) =>
          new Text({
            text,
            style: {
              fontFamily: font.mono,
              fontSize: options.size ?? type.caption.size,
              fill,
              ...(options.wrap
                ? { wordWrap: true, wordWrapWidth: options.wrap, lineHeight: 14, breakWords: true }
                : {}),
            },
          });

        const clear = (container: Container) => {
          for (const child of [...container.children]) child.destroy({ children: true });
        };

        const drawAreas = (document: WorldDocument, xray: boolean) => {
          clear(areas);
          areas.clear();
          clear(labels);
          if (!xray) return;
          for (const area of document.areas) {
            const shape = area.shape;
            if (shape.kind === "ellipse")
              areas
                .ellipse(shape.x, shape.y, shape.rx, shape.ry)
                .fill({ color: palette.area, alpha: 0.12 })
                .stroke({ color: palette.area, width: 1.5, alpha: 0.75 });
            else
              areas
                .rect(
                  shape.x - shape.width / 2,
                  shape.y - shape.height / 2,
                  shape.width,
                  shape.height,
                )
                .fill({ color: palette.area, alpha: 0.12 })
                .stroke({ color: palette.area, width: 1.5, alpha: 0.75 });
            const width = shape.kind === "rect" ? shape.width : shape.rx * 2;
            const text = label(
              `${area.label} · ${shape.kind} · ${area.intensity} · ${document.areaPolicy}`,
              palette.muted,
              { wrap: Math.max(80, width - 16), size: type.caption.size },
            );
            text.position.set(
              shape.kind === "rect" ? shape.x - shape.width / 2 + 8 : shape.x - shape.rx + 8,
              shape.kind === "rect" ? shape.y - shape.height / 2 + 8 : shape.y - shape.ry + 8,
            );
            labels.addChild(text);
          }
        };

        const drawRelations = (document: WorldDocument, xray: boolean) => {
          clear(relations);
          relations.clear();
          if (!xray) return;
          for (const edge of document.edges) {
            if (edge.kind === "distribution") {
              const points = edge.anchors.map(
                (anchor) => point(document, anchor.node, anchor.point) ?? anchor.point,
              );
              for (let index = 1; index < points.length; index++) {
                const a = points[index - 1]!;
                const b = points[index]!;
                relations
                  .moveTo(a.x, a.y)
                  .lineTo(b.x, b.y)
                  .stroke({ color: palette.line, width: 1 });
              }
              const first = points[0];
              if (first) {
                const text = label(`distribution · ${edge.anchors.length}`, palette.muted);
                text.position.set(first.x + 6, first.y + 6);
                labels.addChild(text);
              }
              continue;
            }
            const a = point(document, edge.a.node, edge.a.point) ?? edge.a.point;
            const b = point(document, edge.b.node, edge.b.point) ?? edge.b.point;
            relations.moveTo(a.x, a.y).lineTo(b.x, b.y).stroke({ color: palette.line, width: 1 });
            const text = label(edge.kind, palette.muted);
            text.position.set((a.x + b.x) / 2 + 6, (a.y + b.y) / 2 + 6);
            labels.addChild(text);
          }
        };

        const drawEntrances = (document: WorldDocument, xray: boolean) => {
          clear(entrances);
          entrances.clear();
          for (const entrance of document.entrances) {
            const at = point(document, entrance.object, entrance.point) ?? entrance.point;
            entrances
              .circle(at.x, at.y, entrance.apertureRadius)
              .fill({ color: palette.entrance, alpha: xray ? 0.2 : 0.12 })
              .stroke({ color: palette.entrance, width: 2, alpha: xray ? 1 : 0.8 });
            const text = label(`→ ${entrance.destination}`, palette.entrance);
            text.position.set(at.x + entrance.apertureRadius + 8, at.y - 8);
            labels.addChild(text);
          }
        };

        const drawPanels = (args: Args) => {
          const construction = stageConstruction(args.document);
          if (!construction || "reason" in construction) return;
          const liveIds = new Set(args.document.nodes.map((entry) => entry.id));
          for (const [id, { panel, unregister }] of panels)
            if (!liveIds.has(id)) {
              unregister();
              panel.destroy({ children: true });
              panels.delete(id);
            }
          for (const entry of args.document.nodes) {
            let panel = panels.get(entry.id)?.panel;
            if (!panel) {
              panel = new Container();
              const size = cardSize(entry.kind);
              const face = new Graphics();
              face.eventMode = "static";
              face.cursor = "grab";
              const title = new Text({
                text: "",
                style: {
                  fontFamily: font.mono,
                  fontSize: type.label.size,
                  fill: palette.text,
                  wordWrap: true,
                  wordWrapWidth: size.width - 32,
                  lineHeight: type.label.line,
                },
              });
              title.eventMode = "none";
              title.position.set(16, 12);
              const body = new Text({
                text: "",
                style: {
                  fontFamily: font.mono,
                  fontSize: type.body.size - 4,
                  fill: palette.muted,
                  wordWrap: true,
                  wordWrapWidth: size.width - 32,
                  lineHeight: 18,
                },
              });
              body.eventMode = "none";
              const bodyY = size.height <= 64 ? 34 : entry.kind === "token" ? 38 : 54;
              body.position.set(16, bodyY);
              const clip = new Graphics()
                .rect(
                  16,
                  bodyY,
                  size.width - 32,
                  size.height <= 64 ? 26 : Math.max(8, size.height - bodyY - 24),
                )
                .fill(0xffffff);
              clip.eventMode = "none";
              body.mask = clip;
              const footer = new Text({
                text: "",
                style: {
                  fontFamily: font.mono,
                  fontSize: type.caption.size,
                  fill: palette.muted,
                },
              });
              footer.eventMode = "none";
              footer.position.set(16, size.height - 22);
              const edge = new Graphics();
              edge.eventMode = "none";
              panel.addChild(face, title, body, footer, edge, clip);
              const view = panel;
              const unregister = live.space.bindProjectedGrab(face, () => {
                const { world, session, base } = current;
                const x = view.x;
                const y = view.y;
                const sameWorld = () => current.session === session && current.world === world;
                const unchanged = () => sameWorld() && current.base === base;
                const restore = () => {
                  clearDraft();
                  if (unchanged()) view.position.set(x, y);
                };
                return {
                  preview(edit) {
                    if (!unchanged()) return;
                    const dx = edit.translate?.x ?? 0;
                    const dy = edit.translate?.y ?? 0;
                    if (!current.xray) {
                      clearDraft();
                      view.position.set(x + dx, y + dy);
                      return;
                    }
                    view.position.set(x, y);
                    if (Math.hypot(dx, dy) < 2) {
                      clearDraft();
                      return;
                    }
                    view.updateLocalTransform();
                    const corners = cornersFor(entry.kind).map((corner) => {
                      const point = view.localTransform.apply(corner);
                      return { x: point.x + dx, y: point.y + dy };
                    });
                    draft
                      .clear()
                      .poly(corners)
                      .fill({ color: palette.accent, alpha: 0.12 })
                      .stroke({ color: palette.accent, width: 2 });
                    draftLabel.position.set(x + dx, y + dy - 18);
                    showDraft(true);
                    return undefined;
                  },
                  release(edit) {
                    restore();
                    if (!sameWorld() || !current.interactive) return;
                    const dx = edit.translate?.x ?? 0;
                    const dy = edit.translate?.y ?? 0;
                    if (Math.hypot(dx, dy) < 2)
                      send(WorldMessage.Selected({ id: entry.id, world }));
                    else
                      send(
                        WorldMessage.MoveRequested({ id: entry.id, world, session, base, dx, dy }),
                      );
                  },
                  restore,
                };
              });
              panels.set(entry.id, { panel, unregister });
              stage.addChild(panel);
            }
            const pose = construction.poses.find((candidate) => candidate.id === entry.id);
            if (pose) {
              const { a, b, c, d, tx, ty } = pose.matrix;
              panel.setFromMatrix(new Matrix(a, b, c, d, tx, ty));
            }
            const face = panel.children[0] as Graphics;
            const size = cardSize(entry.kind);
            const selected = entry.id === args.selected;
            const preview = args.xray && args.changed.includes(entry.id);
            face.eventMode = args.interactive ? "static" : "none";
            face
              .clear()
              .roundRect(0, 0, size.width, size.height, radius.card)
              .fill({ color: selected ? palette.panelTop : palette.panel, alpha: 0.96 })
              .stroke({
                color: selected ? labelRgb.focus : preview ? labelRgb.attention : palette.line,
                width: selected || preview ? 2 : 1,
              });
            const edge = panel.children[4] as Graphics;
            const tone = cardLabel(entry.kind);
            edge.clear();
            if (tone !== undefined)
              edge
                .roundRect(0, radius.card, 4, size.height - radius.card * 2, 2)
                .fill({ color: tone, alpha: selected ? 1 : 0.85 });
            const raw = presentationText(args.document, entry.id);
            const [first, ...rest] = raw?.split("\n") ?? [];
            const title = panel.children[1] as Text;
            title.text =
              raw !== undefined
                ? first?.trim() || String(entry.id)
                : entry.kind === "group"
                  ? `group · ${entry.id}`
                  : String(entry.id);
            const body = panel.children[2] as Text;
            body.text =
              raw !== undefined
                ? rest.join("\n").trim()
                : args.xray
                  ? `${entry.kind} · ${entry.parent ?? "root"}`
                  : "";
            const footer = panel.children[3] as Text;
            footer.text =
              entry.kind === "source"
                ? "Source · Naval"
                : entry.kind === "interpretation"
                  ? "Interpretation"
                  : entry.kind === "question"
                    ? "Question"
                    : entry.kind === "comparison"
                      ? "Comparison"
                      : entry.kind === "token"
                        ? "Test token"
                        : entry.kind;
            footer.visible = size.height > 64;
          }
        };

        const render = (args: Args) => {
          if (
            args.session !== current.session ||
            args.world !== current.world ||
            args.base !== current.base ||
            !args.xray
          ) {
            clearDraft();
          }
          current = args;
          drawAreas(args.document, args.xray);
          drawRelations(args.document, args.xray);
          drawEntrances(args.document, args.xray);
          drawPanels(args);
          committed.clear();
          if (args.xray && args.changed.length > 0) {
            const construction = stageConstruction(args.committed);
            if (!("reason" in construction)) {
              for (const { id, matrix } of construction.poses) {
                if (!args.changed.includes(id)) continue;
                const kind = args.committed.nodes.find((node) => node.id === id)?.kind ?? "panel";
                const corners = cornersFor(kind).map((corner) => applyAffine(matrix, corner));
                committed.poly(corners).stroke({ color: palette.entrance, width: 2 });
                const fact = label("Committed", palette.entrance);
                fact.position.set(matrix.tx, matrix.ty - 18);
                labels.addChild(fact);
              }
            }
          }
          // Keep X-ray labels and entrance apertures above authored panels.
          stage.addChild(areas, relations, entrances, committed, labels, draft, draftLabel);
          if (args.restore.nonce !== restoreNonce) {
            restoreNonce = args.restore.nonce;
            live.camera.write(args.restore.lens);
            report();
          }
        };

        const hitEntrance = (at: { x: number; y: number }) => {
          let nearest: WorldDocument["entrances"][number] | undefined;
          let distance = Infinity;
          for (const entrance of current.document.entrances) {
            const world =
              point(current.document, entrance.object, entrance.point) ?? entrance.point;
            const candidate = Math.hypot(world.x - at.x, world.y - at.y);
            if (candidate <= entrance.apertureRadius && candidate < distance) {
              nearest = entrance;
              distance = candidate;
            }
          }
          return nearest;
        };

        const stopLens = live.onZoom(report);
        const stopFrame = live.onFrame(report);
        const stopTap = live.onTap((at) => {
          const local = stage.toLocal(at);
          const entrance = current.interactive ? hitEntrance(local) : undefined;
          if (entrance) {
            const viewport = live.camera.viewport();
            const before = live.camera.read();
            const anchor =
              point(current.document, entrance.object, entrance.point) ?? entrance.point;
            const screen = projectLens(before, viewport, anchor);
            const { min, max } = live.camera.zoomRange;
            const zoom = Math.max(min, Math.min(max, entrance.zoom));
            const destination = {
              ...lensAt(entrance.focus, screen, viewport, zoom),
              width: viewport.width,
              height: viewport.height,
            };
            send(
              WorldMessage.Entered({
                world: entrance.destination,
                from: current.world,
                fromLens: { ...before, ...viewport },
                lens: destination,
              }),
            );
            return;
          }
          send(WorldMessage.Cleared());
        });

        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            stopLens();
            stopFrame();
            stopTap();
            for (const { unregister } of panels.values()) unregister();
          }),
        );
        yield* Effect.forkScoped(
          Stream.runForEach(changes, (args) => Effect.sync(() => render(args))),
        );
        render(initial);
        if (initial.view && initial.view.world === initial.world)
          live.camera.write({
            x: initial.view.x,
            y: initial.view.y,
            zoom: initial.view.zoom,
          });
        report();
      }).pipe(Effect.provide(pixiHost(node)), Effect.orDie),
    ),
);

export const lensProjection = (lens: CanvasLens, at: { x: number; y: number }) =>
  projectLens(
    { x: lens.x, y: lens.y, zoom: lens.zoom },
    { width: lens.width, height: lens.height },
    at,
  );
