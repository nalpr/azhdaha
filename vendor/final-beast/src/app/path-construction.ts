import { pathControlPoint, PathRejected } from "../path-geometry";
import type { PathMetric, PathSpec } from "../path-geometry";
import type { Point } from "../spatial-affine";
import { detailFor, type } from "../style/tokens";

export type PathTarget = "path" | "start" | "end";

export type PathRepresentation = Readonly<{
  detail: "overview" | "sections" | "reading";
  strokeWidth: number;
  endpointRadius: number;
  hitMargin: number;
  labelSize: number;
  labelOffset: number;
  caption: boolean;
  hintSize: number;
}>;

/**
 * One construction, two semantic representations. The switch is explicit at
 * the shared detail bands; nothing here inverse-scales the World.
 */
export function pathRepresentation(zoom: number): PathRepresentation {
  const band = detailFor(zoom);
  if (band === "overview")
    return {
      detail: band,
      strokeWidth: 6,
      endpointRadius: 18,
      hitMargin: 12,
      labelSize: type.title.size,
      labelOffset: 44,
      caption: false,
      hintSize: type.title.size,
    };
  if (band === "sections")
    return {
      detail: band,
      strokeWidth: 5,
      endpointRadius: 16,
      hitMargin: 9,
      labelSize: type.title.size,
      labelOffset: 40,
      caption: false,
      hintSize: type.title.size,
    };
  return {
    detail: band,
    strokeWidth: 2,
    endpointRadius: 8,
    hitMargin: 7,
    labelSize: type.body.size,
    labelOffset: 30,
    caption: true,
    hintSize: type.label.size,
  };
}

export function pathLengthLabel(length: number, representation: PathRepresentation) {
  return representation.caption ? length.toFixed(1) : `${Math.round(length)} u`;
}

/** The visible representation owns the hit region. No separate invisible target. */
export function hitPathTarget(
  metric: PathMetric,
  spec: PathSpec,
  point: Point,
  representation: PathRepresentation,
): PathTarget | undefined {
  const start = pathControlPoint(spec, { kind: "start" });
  const end = pathControlPoint(spec, { kind: "end" });
  const distance = (at: Point | undefined) =>
    at ? Math.hypot(at.x - point.x, at.y - point.y) : Infinity;
  const candidates = [
    { target: "start" as const, distance: distance(start) },
    { target: "end" as const, distance: distance(end) },
  ].sort((a, b) => a.distance - b.distance);
  const nearest = candidates[0];
  if (nearest && nearest.distance <= representation.endpointRadius) return nearest.target;
  const closest = metric.closest(point);
  if (closest instanceof PathRejected) return;
  const gap = Math.hypot(closest.position.x - point.x, closest.position.y - point.y);
  return gap <= representation.strokeWidth / 2 + representation.hitMargin ? "path" : undefined;
}
