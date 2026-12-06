import { type Lens, projectLens, type Viewport } from "./lens";
import type { Point } from "./spatial-affine";

export type SpatialHtmlScale = "world" | "screen";

export type SpatialHtmlItem = Readonly<{
  id: string;
  /** Authored World position represented by the stable HTML host. */
  at: Point;
  /** World content scales with the Lens; screen content stays readable. */
  scale: SpatialHtmlScale;
  /** Create the native content once. The adapter owns mounting and removal. */
  create: () => HTMLElement;
  /** Optional compatible update. The element is not recreated. */
  update?: (element: HTMLElement, item: SpatialHtmlItem) => void;
}>;

export type SpatialHtmlFrame = Readonly<{
  lens: Lens;
  viewport: Viewport;
  items: readonly SpatialHtmlItem[];
}>;

export type SpatialHtmlView = Readonly<{
  /** Overlay element. Place it above the Pixi canvas in the same aperture. */
  element: HTMLElement;
  update: (frame: SpatialHtmlFrame) => void;
  host: (id: string) => HTMLElement | undefined;
  destroy: () => void;
}>;

type Entry = { host: HTMLElement; item: SpatialHtmlItem };

/**
 * A bounded native-HTML layer for one Lens. Hosts are reconciled by semantic
 * item identity, so focus and drafts survive compatible updates. The layer
 * clips to the aperture rectangle; it does not attempt to interleave native
 * elements between objects painted into a single canvas.
 */
export function mountSpatialHtml(parent: HTMLElement): SpatialHtmlView {
  const element = document.createElement("div");
  element.className = "spatial-html";
  element.dataset.spatialHtml = "layer";
  element.style.cssText = "position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:2";
  parent.append(element);
  const entries = new Map<string, Entry>();

  const update = ({ lens, viewport, items }: SpatialHtmlFrame) => {
    const live = new Set<string>();
    for (const item of items) {
      live.add(item.id);
      let entry = entries.get(item.id);
      if (!entry) {
        const host = item.create();
        host.dataset.spatialHtmlItem = item.id;
        host.style.position = "absolute";
        host.style.left = "0";
        host.style.top = "0";
        host.style.transformOrigin = "0 0";
        host.style.pointerEvents = "auto";
        element.append(host);
        entry = { host, item };
        entries.set(item.id, entry);
      }
      entry.item = item;
      item.update?.(entry.host, item);
      const at = projectLens(lens, viewport, item.at);
      const scale = item.scale === "world" ? lens.zoom : 1;
      entry.host.style.transform = `translate(${at.x}px, ${at.y}px) scale(${scale})`;
      entry.host.dataset.spatialScale = item.scale;
    }
    for (const [id, entry] of entries)
      if (!live.has(id)) {
        entry.host.remove();
        entries.delete(id);
      }
  };

  return {
    element,
    update,
    host: (id) => entries.get(id)?.host,
    destroy() {
      for (const entry of entries.values()) entry.host.remove();
      entries.clear();
      element.remove();
    },
  };
}
