import { describe, expect, test } from "bun:test";
import { compilePresentation, PresentationRejected, type PresentationItem } from "./presentation";
import { createPresentationPixiView } from "./presentation-pixi";

const item = (scope: string): PresentationItem => ({
  id: "item",
  content: { kind: "shape", shape: "rect" },
  space: { kind: "world" },
  at: { x: 0, y: 0 },
  sizing: { kind: "fixed", width: 12, height: 8 },
  layer: { scope, order: 1, occlusion: "none" },
});
const records = (items: readonly PresentationItem[]) => ({
  version: 1 as const,
  items,
  repeats: [],
  appearances: [],
  assets: [],
  extensions: [],
  sync: [],
});
const context = {
  lens: { x: 0, y: 0, zoom: 1 },
  viewport: { width: 100, height: 100 },
  view: { worlds: [] },
};

describe("native Pixi presentation adapter", () => {
  test("equal-order layer scopes paint in current frame-item order", () => {
    const view = createPresentationPixiView();
    const entry = (id: string, scope: string): PresentationItem => ({
      ...item(scope),
      id,
    });
    const first = compilePresentation(records([entry("a", "x"), entry("b", "y")]), context);
    if (first instanceof PresentationRejected) throw first;
    view.update(first);
    expect(view.container.children.at(-1)?.label).toBe("Presentation layer y:1");
    const second = compilePresentation(records([entry("b", "y"), entry("a", "x")]), context);
    if (second instanceof PresentationRejected) throw second;
    view.update(second);
    expect(view.container.children.at(-1)?.label).toBe("Presentation layer x:1");
    view.destroy();
  });

  test("equal-order items repaint in frame-item order inside one layer", () => {
    const view = createPresentationPixiView();
    const entry = (id: string): PresentationItem => ({ ...item("base"), id });
    const first = compilePresentation(records([entry("a"), entry("b")]), context);
    if (first instanceof PresentationRejected) throw first;
    view.update(first);
    const layer = view.container.children[0];
    expect(layer?.children.map((child) => child.label)).toEqual(["a", "b"]);
    const second = compilePresentation(records([entry("b"), entry("a")]), context);
    if (second instanceof PresentationRejected) throw second;
    view.update(second);
    expect(layer?.children.map((child) => child.label)).toEqual(["b", "a"]);
    view.destroy();
  });

  test("reconciles identity, releases unused layers and applies the item matrix", () => {
    const view = createPresentationPixiView();
    const first = compilePresentation(records([item("base")]), context);
    if (first instanceof PresentationRejected) throw first;
    view.update(first);
    expect(view.container.children).toHaveLength(1);
    expect(view.object("item")?.position.x).toBe(50);
    const object = view.object("item");

    const compatible = compilePresentation(records([item("base")]), {
      ...context,
      lens: { x: 0, y: 0, zoom: 2 },
    });
    if (compatible instanceof PresentationRejected) throw compatible;
    expect(view.object("item")).toBe(object);
    expect(view.object("item")?.position.x).toBe(50);

    const moved = compilePresentation(records([item("overlay")]), context);
    if (moved instanceof PresentationRejected) throw moved;
    view.update(moved);
    expect(view.container.children).toHaveLength(1);
    expect(view.object("item")?.position.x).toBe(50);

    const empty = compilePresentation(records([]), context);
    if (empty instanceof PresentationRejected) throw empty;
    view.update(empty);
    expect(view.container.children).toHaveLength(0);
    expect(view.object("item")).toBeUndefined();
    view.destroy();
  });
});
