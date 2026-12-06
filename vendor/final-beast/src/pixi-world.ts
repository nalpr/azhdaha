import { Deferred, Effect, Layer, Scope, Stream } from "effect";
import "pixi.js/text";
import {
  Application,
  Container,
  Graphics,
  UPDATE_PRIORITY,
  type PointData,
  type Ticker,
} from "pixi.js";
import { type ActiveLease, GestureRejected, type Ending, type Mode, type Press } from "./gesture";
import { grabFeedback } from "./grab-feedback";
import { labelRgb, materialRgb } from "./style/tokens";
import { panDirection, panLens, type Lens, type PanDirection } from "./lens";
import { SpatialWorld } from "./spatial-world";
import {
  requestEdit,
  WorldHost,
  WorldUnavailable,
  type LiveWorld,
  type ViewInput,
  type WorldPort,
} from "./world";

type Point = Readonly<PointData>;
type PointerSample = {
  readonly press: Press;
  readonly button: number;
  readonly panOnly: boolean;
  at: Point;
  dragged: boolean;
  status: "down" | "released" | "cancelled";
};
const TAP_SLOP = 4; // CSS pixels in the host viewport.
const inputRoots = new WeakMap<HTMLElement, object>();
const isSpace = (event: KeyboardEvent) => event.code === "Space" || event.key === " ";
function moveSample(sample: PointerSample, at: Point): void {
  sample.at = at;
  sample.dragged ||= Math.hypot(at.x - sample.press.at.x, at.y - sample.press.at.y) > TAP_SLOP;
}

function acquireRenderer(mount: HTMLElement, backgroundAlpha: number) {
  return Effect.gen(function* () {
    const app = new Application();
    const canvas = document.createElement("canvas");
    // Register before init. A rejected init can leave a stage but no app.renderer.
    yield* Effect.addFinalizer(() =>
      Effect.sync(() => {
        canvas.remove();
        if (app.renderer) app.destroy({ removeView: true }, { children: true });
        else app.stage.destroy({ children: true });
      }),
    );
    yield* Effect.tryPromise({
      try: () =>
        app.init({
          canvas,
          autoStart: false,
          sharedTicker: false,
          autoDensity: true,
          antialias: true,
          width: Math.max(1, mount.clientWidth),
          height: Math.max(1, mount.clientHeight),
          resolution: window.devicePixelRatio,
          background: materialRgb.canvas,
          backgroundAlpha,
          eventFeatures: { globalMove: true },
        }),
      catch: (cause) => new WorldUnavailable({ reason: "start", cause }),
    }).pipe(Effect.uninterruptible);
    return app;
  });
}

function session(
  mount: HTMLElement,
  input: HTMLElement,
  view: ViewInput,
  world: WorldPort,
  backgroundAlpha: number,
) {
  return Stream.unwrap(
    Effect.gen(function* () {
      const app = yield* acquireRenderer(mount, backgroundAlpha);
      const owner = yield* Effect.scope;
      const visuals = yield* Scope.fork(owner);
      const camera = new Container();
      const root = new Container();
      camera.scale.set(view.zoom);
      camera.addChild(root);
      app.stage.addChild(camera);
      app.stage.eventMode = "static";
      app.stage.hitArea = app.screen;
      const space = new SpatialWorld(root, visuals);
      const latest = new Map<number, PointerSample>();
      const samples = new WeakMap<Press, PointerSample>();
      const zoomListeners = new Set<Parameters<LiveWorld["onZoom"]>[0]>();
      const panListeners = new Set<() => void>();
      const tapListeners = new Set<(at: Point) => void>();
      let suspended = false;
      let token = 0;
      let cancelledThrough = 0;
      let accepting = true;
      let grabPointer: number | undefined;
      let panOverride: PanDirection | undefined;
      let spaceHeld = false;
      let spaceClaimed = false;
      let suppressClick: number | undefined;
      const inputOwner = {};
      const direction = () => panDirection(view.pan, camera.scale.x, panOverride);
      const rejection = new Graphics({ eventMode: "none", visible: false });
      rejection.circle(0, 0, 9).stroke({ color: labelRgb.attention, width: 2 });
      app.stage.addChild(rejection);

      const begin = (mode: Mode, press: Press) =>
        Effect.gen(function* () {
          const sample = samples.get(press);
          if (
            !accepting ||
            !sample ||
            sample.status === "cancelled" ||
            press.token <= cancelledThrough
          ) {
            return yield* new GestureRejected({ reason: "pointer" });
          }
          const transaction =
            press.anchor === undefined ? undefined : space.beginGrab(press.anchor);
          if (mode === "grab" && (!transaction || !("preview" in transaction))) {
            return yield* new GestureRejected({ reason: "target" });
          }
          if (mode === "grab") grabPointer = press.pointer;
          else for (const listener of panListeners) listener();
          const initialLens = readCamera();
          const start = root.toLocal(press.at);
          // A held drag keeps its starting axes. A new drag sees the current policy.
          const axes = direction();
          let committed = false;
          let consumed: Point | undefined;
          const driver = (at: Point) => {
            const point = root.toLocal(at);
            return { translate: { x: point.x - start.x, y: point.y - start.y } };
          };

          const preview = (at: Point) => {
            if (!transaction || !("preview" in transaction)) {
              camera.pivot.copyFrom(
                panLens(initialLens, { x: press.at.x - at.x, y: press.at.y - at.y }, axes),
              );
              return true;
            }
            const failed = transaction.preview(driver(at));
            rejection.position.copyFrom(at);
            rejection.visible = Boolean(failed);
            return !failed;
          };
          const update = () => {
            if (sample.status === "down" && sample.at !== consumed) {
              consumed = sample.at;
              preview(sample.at);
            }
          };

          yield* Effect.addFinalizer(() =>
            Effect.sync(() => {
              rejection.visible = false;
              if (grabPointer === press.pointer) grabPointer = undefined;
              if (!committed) {
                if (transaction && "restore" in transaction) transaction.restore();
                else camera.pivot.copyFrom(initialLens);
              }
            }),
          );
          // A quick press/release can both reach the host before the admitted
          // gesture opens. Only a still-down pointer needs to capture.
          if (sample.status === "down") {
            yield* Effect.acquireRelease(
              Effect.try({
                try: () => app.canvas.setPointerCapture(press.pointer),
                catch: () => new GestureRejected({ reason: "pointer" }),
              }),
              () =>
                Effect.sync(() => {
                  if (app.canvas.hasPointerCapture(press.pointer))
                    app.canvas.releasePointerCapture(press.pointer);
                }),
            );
          }
          yield* Effect.acquireRelease(
            Effect.sync(() => app.ticker.add(update, undefined, UPDATE_PRIORITY.HIGH)),
            () => Effect.sync(() => app.ticker.remove(update)),
          );
          return {
            finish: (end: Ending) =>
              Effect.suspend(() => {
                if (end.type === "CANCEL" || press.token <= cancelledThrough) return Effect.void;
                if (transaction && "release" in transaction) {
                  committed = !transaction.release(driver(end.at));
                  return committed ? Effect.void : new GestureRejected({ reason: "conflict" });
                }
                committed = preview(end.at);
                if (!committed) return new GestureRejected({ reason: "conflict" });
                if (mode === "pan" && end.tapCandidate && accepting) {
                  for (const listener of tapListeners) listener(end.at);
                }
                return Effect.void;
              }),
          } satisfies ActiveLease;
        });

      const feedback = grabFeedback(yield* Scope.fork(owner), app.stage, app.ticker, () =>
        grabPointer === undefined ? undefined : latest.get(grabPointer)?.at,
      );
      yield* feedback.replace();

      function resize() {
        app.renderer.resize(
          Math.max(1, mount.clientWidth),
          Math.max(1, mount.clientHeight),
          window.devicePixelRatio,
        );
        app.stage.hitArea = app.screen;
        camera.position.set(app.screen.width / 2, app.screen.height / 2);
      }

      const owns = (event: Event) => {
        for (const target of event.composedPath()) {
          if (target instanceof HTMLElement) {
            const nearest = inputRoots.get(target);
            if (nearest) return nearest === inputOwner;
          }
        }
        return false;
      };
      const point = (event: MouseEvent): Point => {
        const at = { x: 0, y: 0 };
        app.renderer.events.mapPositionToPoint(at, event.clientX, event.clientY);
        return at;
      };
      const hit = (at: Point) => {
        const boundary = app.renderer.events.rootBoundary;
        boundary.rootTarget = app.stage;
        return space.hit(boundary.hitTest(at.x, at.y));
      };
      const press = (event: PointerEvent) => {
        if (suppressClick === event.pointerId) suppressClick = undefined;
        if (!owns(event)) return;
        const panOnly = event.button === 1 || (event.button === 0 && spaceHeld);
        if (!panOnly && (event.button !== 0 || event.target !== app.canvas)) return;
        if (panOnly) {
          // Claim before native HTML controls or Pixi can start a second gesture.
          suppressClick = event.pointerId;
          spaceClaimed ||= event.button === 0;
          event.preventDefault();
          event.stopPropagation();
        }
        if (suspended || latest.size > 0) return;
        rejection.visible = false;
        const at = point(event);
        const anchor = panOnly ? undefined : hit(at);
        const request = { token: ++token, pointer: event.pointerId, at, anchor };
        const sample: PointerSample = {
          press: request,
          button: event.button,
          panOnly,
          at,
          dragged: false,
          status: "down",
        };
        latest.set(event.pointerId, sample);
        samples.set(request, sample);
        world.send({
          type: "PRESS",
          press: request,
          end: Deferred.makeUnsafe<Ending>(),
        });
      };
      const move = (event: PointerEvent) => {
        const sample = latest.get(event.pointerId);
        if (!sample) return;
        if (sample.panOnly) event.stopPropagation();
        if (!sample.dragged && tapListeners.size) {
          for (const prior of event.getCoalescedEvents?.() ?? []) {
            moveSample(sample, point(prior));
            if (sample.dragged) break;
          }
        }
        moveSample(sample, point(event));
      };
      const release = (event: PointerEvent) => {
        const sample = latest.get(event.pointerId);
        if (!sample) return;
        if (sample.panOnly) event.stopPropagation();
        if (event.button !== sample.button) {
          // A chord can end with a different button than the one that acquired the drag.
          if (event.buttons === 0) cancelPointer(event);
          return;
        }
        latest.delete(event.pointerId);
        const at = point(event);
        moveSample(sample, at);
        sample.status = "released";
        world.send({
          type: "RELEASE",
          pointer: event.pointerId,
          token: sample.press.token,
          at,
          tapCandidate: !sample.panOnly && !sample.dragged,
        });
      };
      const cancelPointer = (event: PointerEvent) => {
        const sample = latest.get(event.pointerId);
        if (!sample) return;
        sample.status = "cancelled";
        latest.delete(event.pointerId);
        world.send({ type: "CANCEL", pointer: event.pointerId });
      };
      const cancel = () => {
        cancelledThrough = token;
        for (const sample of latest.values()) sample.status = "cancelled";
        latest.clear();
        world.send({ type: "CANCEL" });
      };
      const key = (event: KeyboardEvent) => {
        if (isSpace(event)) {
          spaceHeld = !event.ctrlKey && !event.metaKey && !event.altKey;
          if (spaceClaimed) event.preventDefault();
        }
        if (event.key === "Escape") cancel();
        if (latest.size && event.key.toLowerCase() === "f" && !event.repeat)
          world.send({ type: "REPLACE_FEEDBACK" });
      };
      const keyUp = (event: KeyboardEvent) => {
        if (!isSpace(event)) return;
        spaceHeld = false;
        if (spaceClaimed) event.preventDefault();
        spaceClaimed = false;
      };
      const blur = () => {
        spaceHeld = false;
        spaceClaimed = false;
        cancel();
      };
      const click = (event: MouseEvent) => {
        if (
          !owns(event) ||
          suppressClick === undefined ||
          event.detail === 0 ||
          (event instanceof PointerEvent && event.pointerId !== suppressClick)
        )
          return;
        suppressClick = undefined;
        event.preventDefault();
        event.stopPropagation();
      };
      const wheel = (event: WheelEvent) => {
        if (suspended || !owns(event)) return;
        if (event.target instanceof HTMLSelectElement) return;
        event.preventDefault();
        const at = point(event);
        rejection.visible = false;
        if (event.shiftKey || event.altKey) {
          if (event.target !== app.canvas) return;
          const delta = event.deltaY || event.deltaX;
          if (delta === 0) return;
          const id = hit(at);
          if (id === undefined) return;
          const direction = -Math.sign(delta);
          const edit = event.shiftKey
            ? { turn: (direction * Math.PI) / 12 }
            : { scale: 1.2 ** direction };
          requestEdit(
            world,
            (current) => current.editGrab(id, edit),
            () => {
              rejection.position.copyFrom(at);
              rejection.visible = true;
            },
          );
          return;
        }
        if (event.deltaY === 0) return;
        const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? app.screen.height : 1;
        world.send({ type: "WHEEL", at, delta: event.deltaY * unit });
      };

      const readCamera = (): Lens => ({
        x: camera.pivot.x,
        y: camera.pivot.y,
        zoom: camera.scale.x,
      });
      const writeCamera = (lens: Lens) => {
        camera.scale.set(Math.min(view.maxZoom, Math.max(view.minZoom, lens.zoom)));
        camera.pivot.set(lens.x, lens.y);
      };

      const live: LiveWorld = {
        space,
        begin,
        camera: {
          read: readCamera,
          write: writeCamera,
          viewport: () => ({ width: app.screen.width, height: app.screen.height }),
          zoomRange: { min: view.minZoom, max: view.maxZoom },
        },
        onZoom: (listener) => {
          zoomListeners.add(listener);
          return () => zoomListeners.delete(listener);
        },
        panning: {
          move(offset) {
            if (
              suspended ||
              latest.size ||
              !Number.isFinite(offset.x) ||
              !Number.isFinite(offset.y)
            )
              return;
            const current = readCamera();
            const next = panLens(current, offset, direction());
            if (next.x === current.x && next.y === current.y) return;
            for (const listener of panListeners) listener();
            camera.pivot.copyFrom(next);
          },
          direction,
          override: (next) => {
            panOverride = next;
          },
          onStart: (listener) => {
            panListeners.add(listener);
            return () => panListeners.delete(listener);
          },
        },
        onTap: (listener) => {
          tapListeners.add(listener);
          return () => tapListeners.delete(listener);
        },
        onFrame: (listener) => {
          const tick = (ticker: Ticker) => listener(ticker.deltaMS);
          app.ticker.add(tick);
          return () => app.ticker.remove(tick);
        },
        addOverlay: (view) => {
          app.stage.addChild(view);
          return () => view.removeFromParent();
        },
        suspendInput: () => {
          suspended = true;
          // A native press may already be queued behind the wheel event.
          // Invalidate its sample before it can open or release on either side.
          cancel();
          return () => {
            suspended = false;
          };
        },
        replaceFeedback: Effect.suspend(() =>
          accepting ? feedback.replace().pipe(Effect.asVoid) : Effect.void,
        ),
        zoom: (at, delta) => {
          if (suspended || latest.size || !Number.isFinite(delta)) return;
          const before = readCamera();
          const fixed = root.toLocal(at);
          const next = Math.min(
            view.maxZoom,
            Math.max(view.minZoom, camera.scale.x * Math.exp(-delta / 600)),
          );
          camera.scale.set(next);
          camera.pivot.set(fixed.x - (at.x - camera.x) / next, fixed.y - (at.y - camera.y) / next);
          for (const listener of zoomListeners) listener(at, delta, before);
        },
      };

      // Readiness includes a successful first paint and an attached canvas.
      resize();
      mount.append(app.canvas);
      yield* Effect.try({
        try: () => app.render(),
        catch: (cause) => new WorldUnavailable({ reason: "start", cause }),
      });
      app.start();
      const observer = new ResizeObserver(resize);
      observer.observe(mount);
      inputRoots.set(input, inputOwner);
      input.addEventListener("pointerdown", press, true);
      input.addEventListener("click", click, true);
      input.addEventListener("auxclick", click, true);
      input.addEventListener("wheel", wheel, { capture: true, passive: false });
      window.addEventListener("pointermove", move, true);
      window.addEventListener("pointerup", release, true);
      window.addEventListener("pointercancel", cancelPointer, true);
      app.canvas.addEventListener("lostpointercapture", cancelPointer);
      window.addEventListener("blur", blur);
      window.addEventListener("keydown", key, true);
      window.addEventListener("keyup", keyUp, true);
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => {
          accepting = false;
          latest.clear();
          zoomListeners.clear();
          panListeners.clear();
          tapListeners.clear();
          app.stop();
          observer.disconnect();
          if (inputRoots.get(input) === inputOwner) inputRoots.delete(input);
          input.removeEventListener("pointerdown", press, true);
          input.removeEventListener("click", click, true);
          input.removeEventListener("auxclick", click, true);
          input.removeEventListener("wheel", wheel, true);
          window.removeEventListener("pointermove", move, true);
          window.removeEventListener("pointerup", release, true);
          window.removeEventListener("pointercancel", cancelPointer, true);
          app.canvas.removeEventListener("lostpointercapture", cancelPointer);
          window.removeEventListener("blur", blur);
          window.removeEventListener("keydown", key, true);
          window.removeEventListener("keyup", keyUp, true);
        }),
      );
      return Stream.concat(Stream.make(live), Stream.never);
    }),
  );
}

export const pixiHost = (mount: HTMLElement, { backgroundAlpha = 1, input = mount } = {}) =>
  Layer.succeed(WorldHost, {
    session: (view, world) => session(mount, input, view, world, backgroundAlpha),
  });
