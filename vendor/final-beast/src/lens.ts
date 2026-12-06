import { Schema } from "effect";
import type { PointData } from "pixi.js";

/** A camera view over one World: the World point at screen centre, plus scale. */
export type Lens = Readonly<{ x: number; y: number; zoom: number }>;
export type Viewport = Readonly<{ width: number; height: number }>;
export type FocusBounds = Readonly<{ at: PointData; width: number; height: number }>;
export type ZoomRange = Readonly<{ min: number; max: number }>;

export const PanDirection = Schema.Literals(["free", "horizontal", "vertical"]);
export type PanDirection = typeof PanDirection.Type;

export const LensPanPolicy = Schema.Struct({
  direction: PanDirection,
  transitions: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({
        atZoom: Schema.Finite.check(Schema.isGreaterThan(0)),
        direction: PanDirection,
      }),
    ),
  ),
}).check(
  Schema.makeFilter(
    ({ transitions }) =>
      !transitions?.some(
        (step, index) => index > 0 && step.atZoom <= transitions[index - 1]!.atZoom,
      ) || "Pan transitions must be in strictly increasing zoom order.",
  ),
);
export type LensPanPolicy = typeof LensPanPolicy.Type;

/** Transitions are inclusive. An override applies until explicitly cleared. */
export function panDirection(
  policy: LensPanPolicy | undefined,
  zoom: number,
  override?: PanDirection,
): PanDirection {
  return (
    override ??
    policy?.transitions?.findLast((step) => zoom >= step.atZoom)?.direction ??
    policy?.direction ??
    "free"
  );
}

export function panLens(lens: Lens, offset: Readonly<PointData>, direction: PanDirection): Lens {
  return {
    ...lens,
    x: lens.x + (direction === "vertical" ? 0 : offset.x / lens.zoom),
    y: lens.y + (direction === "horizontal" ? 0 : offset.y / lens.zoom),
  };
}

/** Line-like bounds use their nonzero extent. An explicitly supplied zoom can frame a point. */
export function fitLens(
  bounds: FocusBounds,
  viewport: Viewport,
  { min, max }: ZoomRange,
  pointZoom?: number,
): Lens | undefined {
  const { at, width, height } = bounds;
  if (
    ![at.x, at.y, width, height, viewport.width, viewport.height, min, max].every(
      Number.isFinite,
    ) ||
    width < 0 ||
    height < 0 ||
    viewport.width <= 0 ||
    viewport.height <= 0 ||
    min <= 0 ||
    max < min
  )
    return;
  let zoom = Infinity;
  if (width > 0) zoom = Math.min(zoom, (viewport.width / width) * 0.8);
  if (height > 0) zoom = Math.min(zoom, (viewport.height / height) * 0.8);
  if (!width && !height && pointZoom !== undefined) zoom = pointZoom;
  if (!Number.isFinite(zoom) || zoom <= 0) return;
  return { ...at, zoom: Math.max(min, Math.min(max, zoom)) };
}

export function projectLens(lens: Lens, viewport: Viewport, point: Readonly<PointData>): PointData {
  return {
    x: (point.x - lens.x) * lens.zoom + viewport.width / 2,
    y: (point.y - lens.y) * lens.zoom + viewport.height / 2,
  };
}

export function unprojectLens(
  lens: Lens,
  viewport: Viewport,
  point: Readonly<PointData>,
): PointData {
  return {
    x: (point.x - viewport.width / 2) / lens.zoom + lens.x,
    y: (point.y - viewport.height / 2) / lens.zoom + lens.y,
  };
}

/**
 * Place a World focus at a chosen screen point. The Lens remains the entrance's
 * authored focus and zoom; only its camera pivot carries the handoff anchor.
 */
export function lensAt(
  focus: Readonly<PointData>,
  screen: Readonly<PointData>,
  viewport: Viewport,
  zoom: number,
): Lens {
  return {
    x: focus.x - (screen.x - viewport.width / 2) / zoom,
    y: focus.y - (screen.y - viewport.height / 2) / zoom,
    zoom,
  };
}
