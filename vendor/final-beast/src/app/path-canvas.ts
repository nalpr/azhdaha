import { Effect, Exit, Queue, Schema, Stream } from "effect";
import { Mount } from "effect/ui";
import { Container, Graphics, Matrix, Text } from "pixi.js";
import "pixi.js/text";
import type { NodeId } from "../contracts";
import { pathControlPoint, movePathControl, PathRejected } from "../path-geometry";
import type { PathGeometry, PathSpec } from "../path-geometry";
import type { LivePath } from "../paths";
import { fitLens } from "../lens";
import { applyAffine } from "../spatial-affine";
import { detailFor, font, labelRgb, materialRgb, motion, space, type } from "../style/tokens";
import { stageConstruction } from "../world-construction";
import { WorldDocumentSchema, type WorldDocument } from "../world-document";
import type { WorldRejected } from "../world-document";
import { pixiHost } from "../pixi-world";
import { startLiveWorld } from "../world";
import { WorldMessage } from "./messages";
import {
  hitPathTarget,
  pathLengthLabel,
  pathRepresentation,
  type PathRepresentation,
  type PathTarget,
} from "./path-construction";
import { LensSchema, SessionBase } from "../foundation/schema";

const ReviewRef = Schema.Struct({
  id: Schema.String,
  session: Schema.String,
  base: Schema.Int,
});

const Args = Schema.Struct({
  document: WorldDocumentSchema,
  committed: WorldDocumentSchema,
  world: Schema.String,
  ...SessionBase,
  interactive: Schema.Boolean,
  review: Schema.NullOr(ReviewRef),
  status: Schema.NullOr(Schema.String),
  restore: Schema.Struct({ lens: LensSchema, nonce: Schema.Int }),
});
type Args = typeof Args.Type;

function frameIdOf(document: WorldDocument): NodeId | undefined {
  return document.nodes.find((node) => node.kind === "path-study")?.id;
}

function pathPoints(spec: PathSpec) {
  const points = [spec.start];
  for (const segment of spec.segments) {
    points.push(segment.to);
    if (segment.kind === "quadratic") points.push(segment.control);
    else if (segment.kind === "cubic") points.push(segment.first, segment.second);
  }
  return points;
}

function structuralMatrix(frame: Container, root: Container) {
  const matrix = new Matrix();
  for (let at: Container | null = frame; at && at !== root; at = at.parent) {
    at.updateLocalTransform();
    matrix.prepend(at.localTransform);
  }
  return matrix;
}

function pathOf(document: WorldDocument, frame: NodeId | undefined) {
  return frame ? document.paths.find((path) => path.frame === frame) : undefined;
}

function frameMatrix(document: WorldDocument, frame: NodeId) {
  const construction = stageConstruction(document);
  if (construction && !("reason" in construction)) {
    const pose = construction.poses.find((candidate) => candidate.id === frame);
    if (pose) {
      const { a, b, c, d, tx, ty } = pose.matrix;
      return new Matrix(a, b, c, d, tx, ty);
    }
  }
  const node = document.nodes.find((candidate) => candidate.id === frame);
  return node ? new Matrix(1, 0, 0, 1, node.pose.x, node.pose.y) : new Matrix();
}

function drawSpec(graphics: Graphics, spec: PathSpec) {
  graphics.moveTo(spec.start.x, spec.start.y);
  for (const segment of spec.segments) {
    if (segment.kind === "line") graphics.lineTo(segment.to.x, segment.to.y);
    else if (segment.kind === "quadratic")
      graphics.quadraticCurveTo(segment.control.x, segment.control.y, segment.to.x, segment.to.y);
    else
      graphics.bezierCurveTo(
        segment.first.x,
        segment.first.y,
        segment.second.x,
        segment.second.y,
        segment.to.x,
        segment.to.y,
      );
  }
  if (spec.closed) graphics.closePath();
}

type Handle = Readonly<{
  control: Container;
  mark: Graphics;
  ring: Graphics;
  unregister: () => void;
}>;

const targets: readonly PathTarget[] = ["path", "start", "end"];
const nextTarget = (target: PathTarget, backwards: boolean) => {
  const index = targets.indexOf(target);
  return targets[(index + (backwards ? targets.length - 1 : 1)) % targets.length]!;
};

export const PathCanvas = Mount.makeStream(
  "PathCanvas",
  { args: Args },
  (node: HTMLElement, initial: Args, changes) =>
    Stream.callback<typeof WorldMessage.Type>((queue) =>
      Effect.gen(function* () {
        const { live } = yield* startLiveWorld({ zoom: 1.4, minZoom: 0.45, maxZoom: 6 });
        const stage = yield* live.space.mount(() => new Container());
        const frame = yield* live.space.mount(() => new Container(), stage);
        const initialFrame = frameIdOf(initial.document);
        const initialPath = pathOf(initial.document, initialFrame);
        if (!initialFrame || !initialPath)
          return yield* Effect.die(new Error("Path study needs one authored path."));

        frame.setFromMatrix(frameMatrix(initial.document, initialFrame));
        const path: LivePath = yield* live.space.path(frame, initialPath.spec).pipe(Effect.orDie);

        const strokeLayer = new Graphics();
        strokeLayer.eventMode = "none";
        const focusLayer = new Graphics();
        focusLayer.eventMode = "none";
        const label = new Text({
          text: "",
          style: {
            fontFamily: font.mono,
            fontSize: type.label.size,
            fill: materialRgb.body,
          },
        });
        label.anchor.set(0.5);
        label.eventMode = "none";
        const caption = new Text({
          text: "length",
          style: {
            fontFamily: font.mono,
            fontSize: type.caption.size,
            fill: materialRgb.secondary,
          },
        });
        caption.anchor.set(0.5);
        caption.eventMode = "none";
        const hint = new Text({
          text: "",
          style: {
            fontFamily: font.mono,
            fontSize: type.label.size,
            fill: labelRgb.attention,
          },
        });
        hint.anchor.set(0.5);
        hint.eventMode = "none";
        const statusText = new Text({
          text: "",
          style: {
            fontFamily: font.mono,
            fontSize: type.label.size,
            fill: labelRgb.attention,
            wordWrap: true,
            wordWrapWidth: 420,
            align: "center",
          },
        });
        statusText.anchor.set(0.5, 0);
        statusText.eventMode = "none";
        frame.addChild(strokeLayer, focusLayer, label, caption, hint, statusText);

        const send = (message: typeof WorldMessage.Type) => Queue.offerUnsafe(queue, message);
        const liveRegion = document.createElement("span");
        liveRegion.className = "visually-hidden";
        liveRegion.setAttribute("aria-live", "polite");
        node.append(liveRegion);
        let current = initial;
        let selected: PathTarget | undefined;
        let focus: PathTarget = "path";
        let hover: PathTarget | undefined;
        let dragging: PathTarget | undefined;
        let adjusting = false;
        let dirty = false;
        let lastGeometry: PathGeometry | undefined;
        let lastDetail: PathRepresentation["detail"] | undefined;
        let lastLength = 0;
        let lastBase = initial.base;
        let committedUntil = 0;
        let lastRestore = initial.restore.nonce;
        let lastLens = "";
        let framed = false;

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

        const announce = (message: string) => {
          liveRegion.textContent = message;
        };

        const localMetric = () => {
          const geometry = live.space.pathGeometry(path);
          if (!geometry) return;
          return geometry.in({ kind: "local" });
        };

        const structuralMetric = (geometry: PathGeometry) =>
          geometry.in({ kind: "world", transform: structuralMatrix(frame, live.space.root) });

        const applySpec = (spec: PathSpec) => {
          // SAFETY: editPaths is synchronous Pixi construction with no services; failures return through Exit.
          const result = Effect.runSync(
            Effect.exit(live.space.editPaths([{ kind: "geometry", path, spec }])),
          );
          return Exit.isSuccess(result);
        };

        const restoreCommitted = () => {
          const committed = pathOf(current.committed, initialFrame);
          if (committed) applySpec(committed.spec);
        };

        const requestPath = () => {
          if (!current.interactive) return;
          const authored = pathOf(current.document, initialFrame);
          const spec = live.space.pathGeometry(path)?.spec;
          if (!authored || !spec) return;
          send(
            WorldMessage.PathRequested({
              path: { ...authored, spec },
              world: current.world,
              session: current.session,
              base: current.base,
            }),
          );
        };

        const handles = new Map<"start" | "end", Handle>();
        const makeHandle = (control: Container, target: "start" | "end"): Handle => {
          const mark = new Graphics();
          mark.eventMode = "static";
          mark.cursor = "grab";
          const ring = new Graphics();
          ring.eventMode = "none";
          control.addChild(mark, ring);
          const unregister = live.space.bindProjectedGrab(mark, () => {
            const transaction = live.space.begin(control);
            if (!transaction || !("preview" in transaction)) {
              return {
                preview: () => undefined,
                release: () => undefined,
                restore: () => {},
              };
            }
            return {
              preview: (edit) => {
                if (!current.interactive || current.review) return;
                dragging = target;
                const failure = transaction.preview(edit);
                redraw();
                // SAFETY: preview returns the reflow error union; the World surface reports it as WorldRejected.
                return failure ? (failure as unknown as WorldRejected) : undefined;
              },
              release: (edit) => {
                const moved = Math.hypot(edit.translate?.x ?? 0, edit.translate?.y ?? 0);
                dragging = undefined;
                if (moved < 2) {
                  transaction.restore();
                  selected = target;
                  focus = target;
                  adjusting = false;
                  dirty = false;
                  announce(`${target} endpoint selected.`);
                  redraw();
                  return;
                }
                const failure = transaction.preview(edit);
                if (failure) {
                  redraw();
                  // SAFETY: preview returns the reflow error union; the World surface reports it as WorldRejected.
                  return failure as unknown as WorldRejected;
                }
                selected = target;
                focus = target;
                adjusting = false;
                dirty = false;
                requestPath();
                redraw();
                return;
              },
              restore: () => {
                dragging = undefined;
                transaction.restore();
                redraw();
              },
            };
          });
          return { control, mark, ring, unregister };
        };

        const startControl = yield* live.space
          .pathControl(path, { kind: "start" })
          .pipe(Effect.orDie);
        const endControl = yield* live.space.pathControl(path, { kind: "end" }).pipe(Effect.orDie);
        handles.set("start", makeHandle(startControl, "start"));
        handles.set("end", makeHandle(endControl, "end"));

        const drawHandle = (
          target: "start" | "end",
          representation: PathRepresentation,
          related: boolean,
          keyboard: boolean,
        ) => {
          const handle = handles.get(target);
          if (!handle) return;
          const preview = Boolean(current.review);
          const active = selected === target;
          const focused = focus === target && keyboard;
          const hovered = hover === target || dragging === target;
          const activeTone = preview ? labelRgb.attention : labelRgb.focus;
          handle.mark.clear();
          handle.mark
            .circle(0, 0, representation.endpointRadius)
            .fill({ color: active ? materialRgb.selected : materialRgb.canvas, alpha: 1 })
            .stroke({
              color: active
                ? activeTone
                : focused
                  ? labelRgb.focus
                  : hovered
                    ? materialRgb.heading
                    : materialRgb.body,
              width: active ? 2 : hovered ? 2 : 1,
            });
          if (active) handle.mark.circle(0, 0, 2.5).fill(activeTone);
          handle.ring.clear();
          if (related && !active) {
            handle.ring.circle(0, 0, representation.endpointRadius + 2).stroke({
              color: preview ? materialRgb.heading : labelRgb.focus,
              width: 1,
              alpha: preview ? 0.4 : 0.6,
            });
          }
          if (focused && !active) {
            handle.ring
              .circle(0, 0, representation.endpointRadius + 5)
              .stroke({ color: labelRgb.focus, width: 1, alpha: 0.9 });
          }
          if (active) {
            handle.ring
              .circle(0, 0, representation.endpointRadius + 3)
              .stroke({ color: activeTone, width: 2 });
          }
          if (dragging === target) {
            handle.ring
              .circle(0, 0, representation.endpointRadius + 7)
              .stroke({ color: labelRgb.attention, width: 1, alpha: 0.8 });
          }
        };

        const redraw = () => {
          const geometry = live.space.pathGeometry(path);
          if (!geometry) return;
          lastGeometry = geometry;
          const representation = pathRepresentation(live.camera.read().zoom);
          lastDetail = representation.detail;
          const structural = structuralMetric(geometry);
          const length = structural instanceof PathRejected ? 0 : structural.length;
          lastLength = length;
          const local = geometry.in({ kind: "local" });
          const preview = Boolean(current.review);
          const keyboard = document.activeElement === node;
          const pathSelected = selected === "path";
          const pathFocused = focus === "path" && keyboard;
          const pathHovered = hover === "path" || dragging === "path";

          strokeLayer.clear();
          drawSpec(strokeLayer, geometry.spec);
          strokeLayer.stroke({
            color: pathSelected || pathHovered || preview ? materialRgb.heading : materialRgb.body,
            width: representation.strokeWidth,
            alpha: 1,
            cap: "round",
            join: "round",
          });

          focusLayer.clear();
          if (local instanceof PathRejected) {
            label.visible = false;
            caption.visible = false;
          } else {
            const sample = local.sample({ kind: "proportion", value: 0.5 }, "clamp");
            if (sample instanceof PathRejected) {
              label.visible = false;
              caption.visible = false;
            } else {
              const normal = { x: -sample.tangent.y, y: sample.tangent.x };
              const at = {
                x: sample.position.x + normal.x * representation.labelOffset,
                y: sample.position.y + normal.y * representation.labelOffset,
              };
              label.visible = true;
              label.text = pathLengthLabel(length, representation);
              label.style.fontSize = representation.labelSize;
              label.style.fill = pathSelected || preview ? materialRgb.heading : materialRgb.body;
              label.position.set(at.x, at.y);
              caption.visible = representation.caption;
              caption.style.fontSize = type.caption.size;
              caption.position.set(at.x, at.y + representation.labelSize + 4);
              hint.visible = preview || (adjusting && dirty);
              hint.text = preview ? "Enter commit · Esc cancel" : "Enter preview · Esc restore";
              hint.style.fontSize = representation.hintSize;
              hint.position.set(
                at.x,
                at.y + representation.labelSize + (representation.caption ? 24 : 10),
              );
              const error =
                current.status &&
                /^(Refused|Not committed|Not saved)/.test(current.status) &&
                !preview
                  ? current.status
                  : undefined;
              statusText.visible = Boolean(error);
              statusText.text = error ?? "";
              statusText.style.fontSize = representation.hintSize;
              statusText.position.set(
                at.x,
                hint.y + (hint.visible ? representation.hintSize + 10 : 0),
              );

              const tabWidth = 4;
              const tabHeight = Math.max(18, label.height);
              const tabX = at.x - label.width / 2 - 12;
              const tabY = at.y - tabHeight / 2;
              if (preview) {
                focusLayer
                  .roundRect(tabX, tabY, tabWidth, tabHeight, 2)
                  .fill({ color: labelRgb.attention });
                focusLayer
                  .circle(sample.position.x, sample.position.y, representation.strokeWidth + 5)
                  .stroke({ color: labelRgb.attention, width: 1.5 });
              } else if (pathSelected) {
                focusLayer
                  .roundRect(tabX, tabY, tabWidth, tabHeight, 2)
                  .fill({ color: labelRgb.focus });
              } else if (pathFocused) {
                focusLayer
                  .circle(sample.position.x, sample.position.y, representation.strokeWidth + 5)
                  .stroke({ color: labelRgb.focus, width: 1 });
              }
              if (committedUntil && performance.now() < committedUntil) {
                focusLayer
                  .roundRect(tabX, tabY, tabWidth, tabHeight, 2)
                  .fill({ color: labelRgb.verified });
              }
            }
          }

          drawHandle("start", representation, pathSelected, keyboard);
          drawHandle("end", representation, pathSelected, keyboard);

          for (const { mark } of handles.values()) {
            mark.eventMode = current.interactive ? "static" : "none";
            mark.cursor = current.interactive ? "grab" : "default";
          }

          node.dataset.pathReady = framed ? "true" : "";
          node.dataset.pathSelected = selected ?? "";
          node.dataset.pathFocus = focus;
          node.dataset.pathHover = hover ?? "";
          node.dataset.pathDetail = representation.detail;
          node.dataset.pathLength = length.toFixed(1);
          node.dataset.pathPreview = preview ? "review" : dragging ? "draft" : "";
        };

        const render = (args: Args) => {
          current = args;
          const authored = pathOf(args.document, initialFrame);
          if (!authored) return;
          frame.setFromMatrix(frameMatrix(args.document, initialFrame));
          const geometry = live.space.pathGeometry(path);
          if (
            geometry &&
            !dragging &&
            JSON.stringify(geometry.spec) !== JSON.stringify(authored.spec)
          )
            applySpec(authored.spec);
          if (args.base > lastBase) {
            if (lastBase !== initial.base) committedUntil = performance.now() + motion.slow;
            lastBase = args.base;
          }
          if (args.review) {
            adjusting = false;
            dirty = false;
          }
          if (args.restore.nonce !== lastRestore) {
            lastRestore = args.restore.nonce;
            const { x, y, zoom } = args.restore.lens;
            live.camera.write({ x, y, zoom });
          }
          redraw();
        };

        const pointerMove = (event: PointerEvent) => {
          if (!current.interactive || current.review || dragging) return;
          const geometry = live.space.pathGeometry(path);
          if (!geometry) return;
          const metric = geometry.in({ kind: "local" });
          if (metric instanceof PathRejected) return;
          const rect = node.getBoundingClientRect();
          const at = { x: event.clientX - rect.left, y: event.clientY - rect.top };
          const next = hitPathTarget(
            metric,
            geometry.spec,
            frame.toLocal(at),
            pathRepresentation(live.camera.read().zoom),
          );
          if (next !== hover) {
            hover = next;
            redraw();
          }
        };
        const pointerLeave = () => {
          if (!hover) return;
          hover = undefined;
          redraw();
        };
        const focusNode = () => node.focus({ preventScroll: true });
        const key = (event: KeyboardEvent) => {
          if (event.defaultPrevented) return;
          const target = event.target;
          if (
            target instanceof Element &&
            target !== node &&
            target.closest("button, input, a, select, textarea")
          )
            return;
          if (event.key === "Tab") {
            event.preventDefault();
            focus = nextTarget(focus, event.shiftKey);
            announce(`Focus ${focus}.`);
            redraw();
            return;
          }
          if (current.review) {
            if (event.key === "Enter") {
              event.preventDefault();
              send(
                WorldMessage.ConfirmRequested({
                  review: current.review.id,
                  session: current.review.session,
                  base: current.review.base,
                }),
              );
            } else if (event.key === "Escape") {
              event.preventDefault();
              send(
                WorldMessage.CancelRequested({
                  review: current.review.id,
                  session: current.review.session,
                }),
              );
            }
            return;
          }
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            if (focus === "path") {
              selected = "path";
              adjusting = false;
              dirty = false;
              announce(`Path selected. Length ${lastLength.toFixed(1)}.`);
              redraw();
              return;
            }
            if (selected === focus && adjusting && dirty) {
              requestPath();
              adjusting = false;
              dirty = false;
              redraw();
              return;
            }
            selected = focus;
            adjusting = true;
            dirty = false;
            announce(`${focus} endpoint selected. Use arrows to reshape.`);
            redraw();
            return;
          }
          if (event.key === "Escape") {
            event.preventDefault();
            if (adjusting && dirty) {
              restoreCommitted();
              dirty = false;
              adjusting = false;
              announce("Reshape restored.");
              redraw();
            } else {
              selected = undefined;
              adjusting = false;
              dirty = false;
              announce("Selection cleared.");
              redraw();
            }
            return;
          }
          if (
            (event.key === "ArrowLeft" ||
              event.key === "ArrowRight" ||
              event.key === "ArrowUp" ||
              event.key === "ArrowDown") &&
            adjusting &&
            (selected === "start" || selected === "end") &&
            current.interactive
          ) {
            const geometry = live.space.pathGeometry(path);
            if (!geometry) return;
            const point = pathControlPoint(geometry.spec, { kind: selected });
            if (!point) return;
            const step = space[1];
            const delta = {
              x: event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0,
              y: event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0,
            };
            const next = movePathControl(
              geometry.spec,
              { kind: selected },
              {
                x: point.x + delta.x,
                y: point.y + delta.y,
              },
            );
            if (next instanceof PathRejected) return;
            if (!applySpec(next)) return;
            dirty = true;
            announce(`${selected} endpoint reshaped. Enter previews the change.`);
            event.preventDefault();
            redraw();
          }
        };

        node.tabIndex = 0;
        node.setAttribute("role", "application");
        node.setAttribute(
          "aria-label",
          "Path construction. Tab focuses the path or an endpoint. Enter selects. Arrow keys reshape a selected endpoint. Enter previews the change. Escape restores.",
        );
        node.addEventListener("pointermove", pointerMove, { capture: true });
        node.addEventListener("pointerleave", pointerLeave);
        node.addEventListener("pointerdown", focusNode, { capture: true });
        node.addEventListener("keydown", key);

        const stopLens = live.onZoom(report);
        const stopFrame = live.onFrame(() => {
          if (!framed) {
            const viewport = live.camera.viewport();
            const geometry = live.space.pathGeometry(path);
            if (viewport.width > 1 && viewport.height > 1 && geometry) {
              const matrix = structuralMatrix(frame, live.space.root);
              const points = pathPoints(geometry.spec).map((point) => applyAffine(matrix, point));
              const xs = points.map((point) => point.x);
              const ys = points.map((point) => point.y);
              const minX = Math.min(...xs);
              const maxX = Math.max(...xs);
              const minY = Math.min(...ys);
              const maxY = Math.max(...ys);
              const fit = fitLens(
                {
                  at: { x: (minX + maxX) / 2, y: (minY + maxY) / 2 },
                  width: Math.max(1, maxX - minX) + 240,
                  height: Math.max(1, maxY - minY) + 240,
                },
                viewport,
                live.camera.zoomRange,
              );
              framed = true;
              if (fit) live.camera.write(fit);
              report();
              redraw();
              return;
            }
          }
          report();
          const geometry = live.space.pathGeometry(path);
          if (geometry !== lastGeometry) redraw();
          else {
            const band = detailFor(live.camera.read().zoom);
            if (band !== lastDetail) redraw();
          }
          if (committedUntil && performance.now() > committedUntil) {
            committedUntil = 0;
            redraw();
          }
        });
        const stopTap = live.onTap((at) => {
          if (!current.interactive || current.review) return;
          const geometry = live.space.pathGeometry(path);
          if (!geometry) return;
          const metric = geometry.in({ kind: "local" });
          if (metric instanceof PathRejected) return;
          const hit = hitPathTarget(
            metric,
            geometry.spec,
            frame.toLocal(at),
            pathRepresentation(live.camera.read().zoom),
          );
          selected = hit;
          focus = hit ?? focus;
          adjusting = false;
          dirty = false;
          announce(
            hit === "path"
              ? `Path selected. Length ${lastLength.toFixed(1)}.`
              : hit
                ? `${hit} endpoint selected.`
                : "Selection cleared.",
          );
          redraw();
        });

        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            stopLens();
            stopFrame();
            stopTap();
            for (const { unregister } of handles.values()) unregister();
            node.removeEventListener("pointermove", pointerMove, { capture: true });
            node.removeEventListener("pointerleave", pointerLeave);
            node.removeEventListener("pointerdown", focusNode, { capture: true });
            node.removeEventListener("keydown", key);
            liveRegion.remove();
            node.removeAttribute("tabindex");
            node.removeAttribute("role");
            node.removeAttribute("aria-label");
            for (const key of [
              "pathReady",
              "pathSelected",
              "pathFocus",
              "pathHover",
              "pathDetail",
              "pathLength",
              "pathPreview",
            ])
              delete node.dataset[key];
          }),
        );
        yield* Effect.forkScoped(
          Stream.runForEach(changes, (args) => Effect.sync(() => render(args))),
        );
        render(initial);
        if (initial.restore.nonce === lastRestore) {
          const { x, y, zoom } = initial.restore.lens;
          if (initial.restore.nonce > 0) live.camera.write({ x, y, zoom });
        }
        report();
      }).pipe(Effect.provide(pixiHost(node)), Effect.orDie),
    ),
);
