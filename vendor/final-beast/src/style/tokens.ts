/**
 * The visual vocabulary. One declaration for material, label, type, space,
 * geometry and motion; CSS reads custom properties emitted from here and Pixi
 * reads the numeric values. Nothing else declares a color.
 *
 * Gray is the material. Color is a label: a small mark that names state, always
 * paired with a shape or a position. See STYLE.md in the owner's reference.
 */

const hex = (value: string) => Number.parseInt(value.slice(1), 16);

/** Warm graphite. Lightness does the depth work: raised is lighter than canvas. */
export const material = {
  canvas: "#201E1C",
  sunken: "#171614",
  raised: "#262522",
  selected: "#2D2B29",
  line: "#3D3C39",
  lineStrong: "#585754",
  icon: "#8D8C89",
  caption: "#AFAEAC",
  secondary: "#C5C4C2",
  body: "#DBDAD9",
  heading: "#EDEDEC",
  ink: "#FAFAF9",
} as const;

export type MaterialRole = keyof typeof material;

/** Identifier colors. Every one is used as a dot, tab or underline, never a fill. */
export const label = {
  focus: "#E31F26",
  verified: "#00978D",
  attention: "#FCB315",
  contribution: "#A36AA5",
} as const;

export type LabelRole = keyof typeof label;

export const materialRgb = Object.fromEntries(
  Object.entries(material).map(([role, value]) => [role, hex(value)]),
) as Record<MaterialRole, number>;

export const labelRgb = Object.fromEntries(
  Object.entries(label).map(([role, value]) => [role, hex(value)]),
) as Record<LabelRole, number>;

/** One family. Roles differ by size, weight, tracking and measure. */
export const font = {
  mono: 'ui-monospace, "SFMono-Regular", Menlo, Consolas, "Liberation Mono", monospace',
} as const;

export const type = {
  display: { size: 40, line: 44, weight: 600, tracking: "-0.02em" },
  title: { size: 26, line: 32, weight: 600, tracking: "-0.01em" },
  reading: { size: 18, line: 30, weight: 400, tracking: "0", measure: "62ch" },
  body: { size: 16, line: 26, weight: 400, tracking: "0" },
  label: { size: 13, line: 18, weight: 500, tracking: "0" },
  caption: { size: 11, line: 16, weight: 600, tracking: "0.08em" },
} as const;

export type TypeRole = keyof typeof type;

/** 4px base. */
export const space = {
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  10: 40,
  12: 48,
  16: 64,
  24: 96,
} as const;

/** The one translucent highlight over a surface. */
export const sheen = "rgb(255 255 255 / 3%)";

export const radius = { chip: 5, control: 8, card: 12, sheet: 16, pill: 999 } as const;
export const stroke = { hairline: 1, strong: 2, focus: 2, marker: 4, dot: 6 } as const;

/** A press target is at least 44 CSS px even when the mark is smaller. */
export const target = 44;

/** Motion explains cause and effect; it never decorates idle time. */
export const motion = {
  instant: 80,
  quick: 160,
  base: 240,
  slow: 400,
  scene: 560,
  ease: {
    out: "cubic-bezier(0.2, 0.8, 0.2, 1)",
    in: "cubic-bezier(0.4, 0, 1, 1)",
    inOut: "cubic-bezier(0.65, 0, 0.35, 1)",
  },
} as const;

/**
 * Semantic detail follows Lens zoom. One declaration for the bands; no consumer
 * compares raw zoom thresholds.
 */
export const detail = {
  /** Below: section numbers and titles only. */
  sections: 0.5,
  /** At or above: full reading text. */
  reading: 0.9,
} as const;

export type Detail = "overview" | "sections" | "reading";

export const detailFor = (zoom: number): Detail =>
  zoom >= detail.reading ? "reading" : zoom >= detail.sections ? "sections" : "overview";

/** Depth is lightness plus one layered shadow, not a border everywhere. */
export const elevation = {
  card: "0 1px 0 rgb(0 0 0 / 24%), 0 4px 2px rgb(0 0 0 / 16%)",
  popover: "0 2px 0 rgb(0 0 0 / 24%), 0 10px 6px rgb(0 0 0 / 20%), 0 18px 12px rgb(0 0 0 / 10%)",
} as const;

const kebab = (value: string) => value.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);

/** CSS custom properties, emitted once at the entry point. */
export function cssProperties(): Readonly<Record<string, string>> {
  const properties: Record<string, string> = {};
  for (const [role, value] of Object.entries(material)) properties[`--${kebab(role)}`] = value;
  for (const [role, value] of Object.entries(label)) properties[`--label-${kebab(role)}`] = value;
  for (const [role, value] of Object.entries(type))
    properties[`--type-${role}`] = `${value.weight} ${value.size}px/${value.line}px ${font.mono}`;
  for (const [step, value] of Object.entries(space)) properties[`--space-${step}`] = `${value}px`;
  for (const [role, value] of Object.entries(radius)) properties[`--radius-${role}`] = `${value}px`;
  for (const [role, value] of Object.entries(stroke)) properties[`--stroke-${role}`] = `${value}px`;
  for (const [role, value] of Object.entries(motion))
    if (typeof value === "number") properties[`--dur-${role}`] = `${value}ms`;
  for (const [role, value] of Object.entries(motion.ease))
    properties[`--ease-${kebab(role)}`] = value;
  properties["--elevation-card"] = elevation.card;
  properties["--elevation-popover"] = elevation.popover;
  properties["--font-mono"] = font.mono;
  properties["--detail-sections"] = String(detail.sections);
  properties["--detail-reading"] = String(detail.reading);
  properties["--target"] = `${target}px`;
  properties["--sheen"] = sheen;
  return properties;
}

/** The entry point applies the vocabulary before the first mount. */
export function applyTokens(root: HTMLElement = document.documentElement): void {
  for (const [property, value] of Object.entries(cssProperties()))
    root.style.setProperty(property, value);
}
