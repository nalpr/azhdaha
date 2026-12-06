import { Effect } from "effect";
import { Container, Graphics, Matrix, Sprite, Text, type Texture } from "pixi.js";
import type { WorldId } from "./contracts";
import {
  compilePresentation,
  decodePresentationRecords,
  presentationReferences,
  PresentationRejected,
  type PresentationContext,
  type PresentationFrame,
  type PresentedItem,
} from "./presentation";
import { resolveSemanticTarget } from "./semantic-query";
import type { WorldReader, WorldSnapshot } from "./world-execution";

export type PresentationPixiOptions = Readonly<{
  resolveImage?: (asset: string) => Texture | undefined;
  renderLens?: (item: PresentedItem) => Container | undefined;
}>;

export type PresentationPixiView = Readonly<{
  container: Container;
  update: (frame: PresentationFrame) => void;
  object: (id: string) => Container | undefined;
  destroy: () => void;
}>;

type Entry = {
  readonly root: Container;
  readonly layer: Container;
  readonly signature: string;
};

function makeContent(item: PresentedItem, options: PresentationPixiOptions): Container {
  if (item.content.kind === "text") {
    const text = new Text({
      text: item.content.value,
      anchor: 0.5,
      style: {
        fontFamily: item.content.style.fontFamily ?? "monospace",
        fontSize: item.content.style.fontSize * (item.appearance.values.textSize / 12),
        fill: item.appearance.values.fill,
        align: item.content.style.align ?? "center",
      },
    });
    return text;
  }
  if (item.content.kind === "shape") {
    const graphics = new Graphics();
    const { width, height } = item.box;
    const color = item.appearance.values.fill;
    const stroke = {
      color: item.appearance.values.stroke,
      width: item.appearance.values.lineWidth,
    };
    if (item.content.shape === "circle")
      graphics
        .circle(0, 0, Math.min(width, height) / 2)
        .fill(color)
        .stroke(stroke);
    else if (item.content.shape === "diamond")
      graphics
        .poly([0, -height / 2, width / 2, 0, 0, height / 2, -width / 2, 0])
        .fill(color)
        .stroke(stroke);
    else if (item.content.shape === "ring")
      graphics.circle(0, 0, Math.min(width, height) / 2).stroke({
        color: item.appearance.values.stroke,
        width: Math.max(2, item.appearance.values.lineWidth),
      });
    else
      graphics
        .rect(-width / 2, -height / 2, width, height)
        .fill(color)
        .stroke(stroke);
    return graphics;
  }
  if (item.content.kind === "image") {
    const texture = options.resolveImage?.(item.content.asset);
    if (texture) {
      const sprite = new Sprite({ texture, anchor: 0.5 });
      sprite.width = item.box.width;
      sprite.height = item.box.height;
      sprite.tint = item.appearance.values.tint;
      return sprite;
    }
    const placeholder = new Graphics()
      .rect(-item.box.width / 2, -item.box.height / 2, item.box.width, item.box.height)
      .fill({ color: 0x243b33, alpha: 0.8 })
      .stroke({ color: item.appearance.values.stroke, width: 1 });
    return placeholder;
  }
  return (
    options.renderLens?.(item) ??
    new Graphics()
      .rect(-item.box.width / 2, -item.box.height / 2, item.box.width, item.box.height)
      .fill({ color: 0x172a26, alpha: 0.9 })
      .stroke({ color: item.appearance.values.stroke, width: 1 })
  );
}

function applyClips(item: PresentedItem, content: Container): Container {
  let parent = content;
  for (const clip of item.clips) {
    const frame = new Container();
    const mask = new Graphics();
    if (clip.shape === "ellipse")
      mask
        .ellipse(clip.offset?.x ?? 0, clip.offset?.y ?? 0, clip.width / 2, clip.height / 2)
        .fill(0xffffff);
    else
      mask
        .rect(
          (clip.offset?.x ?? 0) - clip.width / 2,
          (clip.offset?.y ?? 0) - clip.height / 2,
          clip.width,
          clip.height,
        )
        .fill(0xffffff);
    frame.addChild(mask);
    frame.mask = mask;
    frame.addChild(parent);
    parent = frame;
  }
  return parent;
}

function signature(item: PresentedItem): string {
  return JSON.stringify([
    item.content,
    item.appearance.values,
    item.box.width,
    item.box.height,
    item.clips,
    item.visible,
  ]);
}

export function createPresentationPixiView(
  options: PresentationPixiOptions = {},
): PresentationPixiView {
  const container = new Container({ label: "Presentation" });
  container.sortableChildren = true;
  const layers = new Map<string, Container>();
  const entries = new Map<string, Entry>();
  const frame = (scope: string, order: number, first: number) => {
    const key = `${scope}:${order}`;
    const existing = layers.get(key);
    if (existing) return existing;
    const layer = new Container({ label: `Presentation layer ${key}` });
    layer.zIndex = order * 100_000 + first;
    layer.sortableChildren = true;
    container.addChild(layer);
    layers.set(key, layer);
    return layer;
  };

  function remove(id: string) {
    const entry = entries.get(id);
    if (!entry) return;
    entry.root.destroy({ children: true });
    entries.delete(id);
  }

  function update(next: PresentationFrame) {
    const live = new Set<string>();
    const first = new Map<string, number>();
    next.items.forEach((item, index) => {
      const key = `${item.layer.scope}:${item.layer.order}`;
      if (!first.has(key)) first.set(key, index);
    });
    for (const [index, item] of next.items.entries()) {
      live.add(item.id);
      const layer = frame(
        item.layer.scope,
        item.layer.order,
        first.get(`${item.layer.scope}:${item.layer.order}`) ?? index,
      );
      layer.zIndex =
        item.layer.order * 100_000 +
        (first.get(`${item.layer.scope}:${item.layer.order}`) ?? index);
      const previous = entries.get(item.id);
      const nextSignature = signature(item);
      const matrix = new Matrix(
        item.matrix.a,
        item.matrix.b,
        item.matrix.c,
        item.matrix.d,
        item.matrix.tx,
        item.matrix.ty,
      );
      if (previous && previous.signature === nextSignature && previous.layer === layer) {
        previous.root.setFromMatrix(matrix);
        previous.root.zIndex = index;
        previous.root.visible = item.visible;
        previous.root.alpha = item.appearance.values.opacity;
        continue;
      }
      remove(item.id);
      const root = new Container({ label: item.id, visible: item.visible, zIndex: index });
      root.setFromMatrix(matrix);
      root.alpha = item.appearance.values.opacity;
      const content = makeContent(item, options);
      root.addChild(applyClips(item, content));
      layer.addChild(root);
      entries.set(item.id, { root, layer, signature: nextSignature });
    }
    for (const id of [...entries.keys()]) if (!live.has(id)) remove(id);
    for (const [key, layer] of layers)
      if (!layer.children.length) {
        layer.destroy();
        layers.delete(key);
      }
    for (const layer of layers.values()) layer.sortChildren();
    container.sortChildren();
  }

  return {
    container,
    update,
    object: (id) => entries.get(id)?.root,
    destroy() {
      for (const id of [...entries.keys()]) remove(id);
      for (const layer of layers.values()) layer.destroy({ children: true });
      layers.clear();
      if (!container.destroyed) container.destroy({ children: true });
    },
  };
}

/** A fixed Lens projection of one committed World. The binding owns its view, never the World. */
export const bindWorldPresentation = Effect.fn("Presentation.bindWorld")(function* (
  source: WorldReader,
  world: WorldId,
  definition: unknown,
  projection: Omit<PresentationContext, "view">,
) {
  const decoded = decodePresentationRecords(definition);
  if (decoded instanceof PresentationRejected) return yield* decoded;
  const records = decoded;
  const references = presentationReferences(records);
  function project(snapshot: WorldSnapshot | undefined) {
    if (!snapshot || snapshot.document.id !== world)
      return new PresentationRejected({ reason: "reference", detail: world });
    const view = { worlds: [snapshot] };
    const missing = references.find((target) => !resolveSemanticTarget(view, target));
    if (missing) return new PresentationRejected({ reason: "reference", detail: missing.id });
    const frame = compilePresentation(records, { ...projection, view });
    if (frame instanceof PresentationRejected) return frame;
    return frame.issues.length
      ? new PresentationRejected({ reason: "binding", issues: frame.issues })
      : frame;
  }
  return yield* Effect.acquireRelease(
    Effect.suspend(() => {
      const initial = project(source.read(world));
      if (initial instanceof PresentationRejected) return Effect.fail(initial);
      const view = createPresentationPixiView();
      view.update(initial);
      let observation: PresentationFrame | PresentationRejected = initial;
      const unsubscribe = source.observe(world, (snapshot) => {
        observation = project(snapshot);
        view.container.visible = !(observation instanceof PresentationRejected);
        if (observation instanceof PresentationRejected) {
          return;
        }
        view.update(observation);
      });
      return Effect.succeed({
        container: view.container,
        object: view.object,
        read: () => observation,
        close: () => {
          unsubscribe();
          view.destroy();
        },
      });
    }),
    (binding) => Effect.sync(binding.close),
  ).pipe(Effect.map(({ container, object, read }) => ({ container, object, read })));
});
