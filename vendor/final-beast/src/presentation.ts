import { Data, Effect, Schema } from "effect";
import { NodeId, WorldId } from "./contracts";
import {
  compileParameters,
  ParameterDefinition,
  ParameterOverrides,
  ParameterRejected,
} from "./construction-parameters";
import { projectLens, type Lens, type Viewport } from "./lens";
import { applyAffine, invertAffine, PointSchema, type Affine, type Point } from "./spatial-affine";
import { SemanticTargetSchema, semanticTargetKey, type SemanticTarget } from "./semantic-records";
import { compileSemanticQuery, SemanticQueryRejected, type SemanticView } from "./semantic-query";

const Key = Schema.NonEmptyString;
const NonNegative = Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0));
const Positive = Schema.Finite.check(Schema.isGreaterThan(0));
const Unit = Schema.Finite.check(Schema.isBetween({ minimum: 0, maximum: 1 }));

export const LensSchema = Schema.Struct({
  x: Schema.Finite,
  y: Schema.Finite,
  zoom: Positive,
});

export const TextStyleSchema = Schema.Struct({
  fontFamily: Schema.optionalKey(Schema.String),
  fontSize: Positive,
  fill: Schema.Finite,
  align: Schema.optionalKey(Schema.Literals(["left", "center", "right"])),
});
export type TextStyle = typeof TextStyleSchema.Type;

export const PresentationContentSchema = Schema.Union([
  Schema.Struct({
    kind: Schema.Literal("text"),
    value: Schema.String,
    style: Schema.optionalKey(TextStyleSchema),
  }),
  Schema.Struct({
    kind: Schema.Literal("shape"),
    shape: Schema.Literals(["rect", "circle", "diamond", "ring"]),
    fill: Schema.optionalKey(Schema.Finite),
    stroke: Schema.optionalKey(Schema.Finite),
    lineWidth: Schema.optionalKey(NonNegative),
  }),
  Schema.Struct({
    kind: Schema.Literal("image"),
    asset: Key,
    width: Schema.optionalKey(NonNegative),
    height: Schema.optionalKey(NonNegative),
  }),
  Schema.Struct({
    kind: Schema.Literal("lens"),
    world: WorldId,
    lens: LensSchema,
    authority: Schema.Literals(["observe", "interact"]),
  }),
]);
export type PresentationContent = typeof PresentationContentSchema.Type;

export const PresentationSizingSchema = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("fixed"), width: NonNegative, height: NonNegative }),
  Schema.Struct({ kind: Schema.Literal("content"), padding: Schema.optionalKey(NonNegative) }),
  Schema.Struct({
    kind: Schema.Literal("constrained"),
    minWidth: NonNegative,
    minHeight: NonNegative,
    maxWidth: Positive,
    maxHeight: Positive,
    padding: Schema.optionalKey(NonNegative),
  }),
]);
export type PresentationSizing = typeof PresentationSizingSchema.Type;

export const PresentationSpaceSchema = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("world") }),
  Schema.Struct({
    kind: Schema.Literal("object-local"),
    world: WorldId,
    node: NodeId,
    point: Schema.optionalKey(PointSchema),
  }),
  Schema.Struct({ kind: Schema.Literal("lens") }),
  Schema.Struct({
    kind: Schema.Literal("hybrid"),
    world: WorldId,
    node: NodeId,
    point: Schema.optionalKey(PointSchema),
    scale: Schema.Literals(["world", "screen"]),
  }),
]);
export type PresentationSpace = typeof PresentationSpaceSchema.Type;

export const PresentationRangeSchema = Schema.Struct({
  min: Schema.Finite,
  max: Schema.Finite,
});
export type PresentationRange = typeof PresentationRangeSchema.Type;

export const PresentationBindingSchema = Schema.Struct({
  target: Schema.Literals(["x", "y", "opacity", "scale", "textSize", "fill", "stroke"]),
  source: Schema.Union([
    Schema.Struct({ kind: Schema.Literal("constant"), value: Schema.Finite }),
    Schema.Struct({ kind: Schema.Literal("zoom") }),
    Schema.Struct({ kind: Schema.Literal("tick") }),
    Schema.Struct({ kind: Schema.Literal("time") }),
    Schema.Struct({ kind: Schema.Literal("state"), key: Key }),
    Schema.Struct({ kind: Schema.Literal("parameter"), key: Key }),
    Schema.Struct({ kind: Schema.Literal("area"), id: Key }),
  ]),
  map: Schema.Struct({
    from: PresentationRangeSchema,
    to: PresentationRangeSchema,
    clamp: Schema.Boolean,
  }),
  valid: Schema.optionalKey(PresentationRangeSchema),
  fallback: Schema.optionalKey(Schema.Finite),
});
export type PresentationBinding = typeof PresentationBindingSchema.Type;

const AppearanceValueSchema = Schema.Union([Schema.Finite, Schema.Struct({ parameter: Key })]);
export const AppearancePropertySchema = Schema.Struct({
  property: Schema.Literals([
    "fill",
    "stroke",
    "opacity",
    "scale",
    "textSize",
    "lineWidth",
    "tint",
  ]),
  value: AppearanceValueSchema,
  owner: Key,
  policy: Schema.Literals(["replace", "add", "multiply", "max", "reject"]),
});
export type AppearanceProperty = typeof AppearancePropertySchema.Type;
export const AppearanceLayerSchema = Schema.Struct({
  id: Key,
  properties: Schema.Array(AppearancePropertySchema),
});
export type AppearanceLayer = typeof AppearanceLayerSchema.Type;
export const AppearanceDefinitionSchema = Schema.Struct({
  id: Key,
  version: Schema.Int.check(Schema.isGreaterThan(0)),
  parameters: ParameterDefinition,
  layers: Schema.Array(AppearanceLayerSchema),
});
export type AppearanceDefinition = typeof AppearanceDefinitionSchema.Type;
export const AppearanceRefSchema = Schema.Struct({
  definition: Key,
  version: Schema.Int.check(Schema.isGreaterThan(0)),
  overrides: Schema.optionalKey(ParameterOverrides),
});
export type AppearanceRef = typeof AppearanceRefSchema.Type;

export const PresentationClipSchema = Schema.Struct({
  shape: Schema.Literals(["rect", "ellipse"]),
  width: Positive,
  height: Positive,
  offset: Schema.optionalKey(PointSchema),
});
export type PresentationClip = typeof PresentationClipSchema.Type;

export const PresentationLayerSchema = Schema.Struct({
  scope: Key,
  order: Schema.Int,
  occlusion: Schema.Literals(["none", "bounds"]),
});
export type PresentationLayer = typeof PresentationLayerSchema.Type;

export const InteractionGeometrySchema = Schema.Union([
  Schema.Struct({
    kind: Schema.Literal("rect"),
    width: Positive,
    height: Positive,
    offset: Schema.optionalKey(PointSchema),
  }),
  Schema.Struct({
    kind: Schema.Literal("circle"),
    radius: Positive,
    offset: Schema.optionalKey(PointSchema),
  }),
]);
export type InteractionGeometry = typeof InteractionGeometrySchema.Type;
export const PresentationInteractionSchema = Schema.Struct({
  id: Key,
  action: Key,
  target: Schema.optionalKey(SemanticTargetSchema),
  priority: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  geometry: Schema.optionalKey(InteractionGeometrySchema),
});
export type PresentationInteraction = typeof PresentationInteractionSchema.Type;

export const PresentationVisibilitySchema = Schema.Struct({
  roles: Schema.optionalKey(Schema.Array(Schema.Literals(["foreground", "secondary"]))),
  minZoom: Schema.optionalKey(Schema.Finite),
  maxZoom: Schema.optionalKey(Schema.Finite),
  detail: Schema.optionalKey(Key),
});
export type PresentationVisibility = typeof PresentationVisibilitySchema.Type;

export const PresentationAccessibilitySchema = Schema.Struct({
  role: Key,
  label: Schema.String.check(Schema.isMinLength(1)),
  description: Schema.optionalKey(Schema.String),
  action: Schema.optionalKey(Key),
});
export type PresentationAccessibility = typeof PresentationAccessibilitySchema.Type;

export const RepresentationSchema = Schema.Struct({
  id: Key,
  min: Schema.Finite,
  max: Schema.Finite,
  hysteresis: Schema.optionalKey(NonNegative),
  content: Schema.optionalKey(PresentationContentSchema),
  sizing: Schema.optionalKey(PresentationSizingSchema),
  appearance: Schema.optionalKey(Schema.Array(AppearanceLayerSchema)),
  appearanceRef: Schema.optionalKey(AppearanceRefSchema),
  interaction: Schema.optionalKey(PresentationInteractionSchema),
  accessibility: Schema.optionalKey(PresentationAccessibilitySchema),
  purpose: Schema.optionalKey(Schema.Literals(["structure", "label", "decoration"])),
});
export type Representation = typeof RepresentationSchema.Type;

export const PresentationExtensionUseSchema = Schema.Struct({
  id: Key,
  version: Schema.Int.check(Schema.isGreaterThan(0)),
  required: Schema.Boolean,
});
export type PresentationExtensionUse = typeof PresentationExtensionUseSchema.Type;

export const PresentationAnimationSchema = Schema.Struct({
  id: Key,
  durationMs: Schema.Int.check(Schema.isGreaterThan(0)),
  loop: Schema.Boolean,
  syncGroup: Schema.optionalKey(Key),
  tracks: Schema.Array(
    Schema.Struct({
      property: Schema.Literals(["x", "y", "rotation", "scale", "opacity", "textSize"]),
      from: Schema.Finite,
      to: Schema.Finite,
      delayMs: Schema.optionalKey(NonNegative),
      easing: Schema.Literals(["linear", "smooth"]),
    }),
  ),
});
export type PresentationAnimation = typeof PresentationAnimationSchema.Type;

export const AudioSourceSchema = Schema.Struct({
  id: Key,
  frequency: Positive,
  gain: Unit,
  durationMs: Schema.Int.check(Schema.isGreaterThan(0)),
  attenuation: Schema.Literals(["none", "inverse", "linear"]),
  near: Positive,
  far: Positive,
  observation: Schema.Literals(["any", "foreground", "secondary"]),
  syncGroup: Schema.optionalKey(Key),
  loop: Schema.optionalKey(Schema.Boolean),
});
export type AudioSource = typeof AudioSourceSchema.Type;

export const PresentationLayoutSchema = Schema.Struct({
  kind: Schema.Literals(["row", "grid", "wrap", "stack"]),
  gap: NonNegative,
  columns: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThan(0))),
  maxWidth: Schema.optionalKey(Positive),
  align: Schema.optionalKey(Schema.Literals(["start", "center", "end"])),
});
export type PresentationLayout = typeof PresentationLayoutSchema.Type;

export const PresentationBudgetSchema = Schema.Struct({
  maxItems: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  maxTextGlyphs: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  maxAudioVoices: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  levels: Schema.Array(
    Schema.Struct({
      id: Key,
      drops: Schema.Array(Schema.Literals(["decoration", "label", "audio", "animation"])),
    }),
  ),
});
export type PresentationBudget = typeof PresentationBudgetSchema.Type;

export const PresentationAssetSchema = Schema.Struct({
  id: Key,
  url: Schema.String.check(Schema.isMinLength(1)),
  kind: Schema.Literals(["image", "audio"]),
  policy: Schema.Literals(["placeholder", "fallback", "fail"]),
});
export type PresentationAsset = typeof PresentationAssetSchema.Type;

export const PresentationSyncSchema = Schema.Struct({
  id: Key,
  offsetMs: Schema.Finite,
});
export type PresentationSync = typeof PresentationSyncSchema.Type;

const TransitionSchema = Schema.Struct({
  durationMs: Schema.Int.check(Schema.isGreaterThan(0)),
  easing: Schema.Literals(["linear", "smooth"]),
  interrupt: Schema.Literals(["retarget", "cancel"]),
});

export const PresentationTemplateSchema = Schema.Struct({
  target: Schema.optionalKey(SemanticTargetSchema),
  content: PresentationContentSchema,
  space: Schema.optionalKey(PresentationSpaceSchema),
  at: Schema.optionalKey(PointSchema),
  size: Schema.optionalKey(PointSchema),
  sizing: Schema.optionalKey(PresentationSizingSchema),
  appearance: Schema.optionalKey(Schema.Array(AppearanceLayerSchema)),
  appearanceRef: Schema.optionalKey(AppearanceRefSchema),
  representations: Schema.optionalKey(Schema.Array(RepresentationSchema)),
  transition: Schema.optionalKey(TransitionSchema),
  layer: Schema.optionalKey(PresentationLayerSchema),
  clip: Schema.optionalKey(PresentationClipSchema),
  clips: Schema.optionalKey(Schema.Array(PresentationClipSchema)),
  interaction: Schema.optionalKey(PresentationInteractionSchema),
  visibility: Schema.optionalKey(PresentationVisibilitySchema),
  accessibility: Schema.optionalKey(PresentationAccessibilitySchema),
  audio: Schema.optionalKey(AudioSourceSchema),
  animation: Schema.optionalKey(PresentationAnimationSchema),
  bindings: Schema.optionalKey(Schema.Array(PresentationBindingSchema)),
  purpose: Schema.optionalKey(Schema.Literals(["structure", "label", "decoration"])),
  extension: Schema.optionalKey(PresentationExtensionUseSchema),
});
export type PresentationTemplate = typeof PresentationTemplateSchema.Type;

export const PresentationItemSchema = Schema.Struct({
  id: Key,
  ...PresentationTemplateSchema.fields,
});
export type PresentationItem = typeof PresentationItemSchema.Type;

export const PresentationRepeatSchema = Schema.Struct({
  id: Key,
  query: Schema.Unknown,
  mapping: Schema.Literals(["target-key", "order"]),
  limit: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 512 })),
  layout: PresentationLayoutSchema,
  template: PresentationTemplateSchema,
});
export type PresentationRepeat = typeof PresentationRepeatSchema.Type;

export const PresentationRecordsSchema = Schema.Struct({
  version: Schema.Literal(1),
  items: Schema.Array(PresentationItemSchema),
  repeats: Schema.Array(PresentationRepeatSchema),
  appearances: Schema.Array(AppearanceDefinitionSchema),
  assets: Schema.Array(PresentationAssetSchema),
  extensions: Schema.Array(PresentationExtensionUseSchema),
  sync: Schema.Array(PresentationSyncSchema),
  budget: Schema.optionalKey(PresentationBudgetSchema),
});
export type PresentationRecords = typeof PresentationRecordsSchema.Type;

export class PresentationRejected extends Data.TaggedError("PresentationRejected")<{
  readonly reason:
    | "schema"
    | "identity"
    | "reference"
    | "binding"
    | "appearance"
    | "extension"
    | "budget";
  readonly detail?: string;
  readonly issues?: readonly string[];
}> {}

const decodeRecords = Schema.decodeUnknownResult(PresentationRecordsSchema, {
  onExcessProperty: "error",
});
export function decodePresentationRecords(
  value: unknown,
): PresentationRecords | PresentationRejected {
  const decoded = decodeRecords(value);
  return decoded._tag === "Success"
    ? decoded.success
    : new PresentationRejected({
        reason: "schema",
        issues: ["presentation records did not decode"],
      });
}

export type PresentationBox = Readonly<{ x: number; y: number; width: number; height: number }>;
export type ResolvedAppearance = Readonly<{
  values: Readonly<Record<AppearanceProperty["property"], number>>;
  provenance: readonly string[];
  issues: readonly string[];
}>;
export type ResolvedContent =
  | Readonly<{ kind: "text"; value: string; style: TextStyle }>
  | Readonly<{
      kind: "shape";
      shape: "rect" | "circle" | "diamond" | "ring";
      fill: number;
      stroke: number;
      lineWidth: number;
    }>
  | Readonly<{
      kind: "image";
      asset: string;
      width: number;
      height: number;
      state: "pending" | "ready" | "failed";
    }>
  | Readonly<{ kind: "lens"; world: WorldId; lens: Lens; authority: "observe" | "interact" }>;

export type PresentedItem = Readonly<{
  id: string;
  source: string;
  target?: SemanticTarget;
  representation?: string;
  content: ResolvedContent;
  box: PresentationBox;
  screen: PresentationBox;
  matrix: Affine;
  space: PresentationSpace;
  appearance: ResolvedAppearance;
  layer: PresentationLayer;
  clips: readonly PresentationClip[];
  interaction?: PresentationInteraction;
  visible: boolean;
  purpose: "structure" | "label" | "decoration";
  accessibility?: PresentationAccessibility;
  audio?: AudioPlanEntry;
  animation?: Readonly<Record<string, number>>;
  extension?: PresentationExtensionUse;
  transient?: boolean;
}>;
export type AudioPlanEntry = Readonly<{
  id: string;
  item: string;
  target?: SemanticTarget;
  position: Point;
  frequency: number;
  gain: number;
  durationMs: number;
  loop: boolean;
  syncGroup?: string;
  observation: AudioSource["observation"];
}>;
export type AccessibilityNode = Readonly<{
  id: string;
  item: string;
  target?: SemanticTarget;
  role: string;
  label: string;
  description?: string;
  action?: string;
  bounds: PresentationBox;
}>;
export type ResourceRequest = Readonly<{
  id: string;
  url: string;
  kind: "image" | "audio";
  policy: PresentationAsset["policy"];
  state: "pending" | "ready" | "failed";
}>;
export type BudgetReport = Readonly<{
  level: string;
  items: number;
  textGlyphs: number;
  audioVoices: number;
  dropped: readonly string[];
  over: boolean;
}>;
export type PresentationFrame = Readonly<{
  lens: Lens;
  viewport: Viewport;
  items: readonly PresentedItem[];
  audio: readonly AudioPlanEntry[];
  accessibility: readonly AccessibilityNode[];
  resources: readonly ResourceRequest[];
  budget: BudgetReport;
  issues: readonly string[];
  identity: readonly Readonly<{ item: string; target?: SemanticTarget }>[];
}>;

export type PresentationContext = Readonly<{
  lens: Lens;
  viewport: Viewport;
  view: SemanticView;
  role?: "foreground" | "secondary";
  detail?: string;
  previous?: Readonly<Record<string, string>>;
  timeMs?: number;
  state?: Readonly<Record<string, number>>;
  areas?: Readonly<Record<string, number>>;
  assets?: Readonly<Record<string, "pending" | "ready" | "failed">>;
  extensions?: ExtensionRegistry;
  measureText?: (text: string, style: TextStyle) => Readonly<{ width: number; height: number }>;
}>;

const DEFAULT_APPEARANCE: ResolvedAppearance["values"] = Object.freeze({
  fill: 0x9fb8ae,
  stroke: 0x566455,
  opacity: 1,
  scale: 1,
  textSize: 12,
  lineWidth: 1,
  tint: 0xffffff,
});

const defaultMeasure = (text: string, style: TextStyle) => {
  const lines = text.split("\n");
  const glyphs = Math.max(...lines.map((line) => line.length), 0);
  return {
    width: Math.max(1, glyphs * style.fontSize * 0.62),
    height: Math.max(1, lines.length * style.fontSize * 1.25),
  };
};

function appearanceValue(
  value: AppearanceProperty["value"],
  parameters: Readonly<Record<string, number>>,
): number | undefined {
  if (typeof value === "number") return value;
  return parameters[value.parameter];
}

export function resolveAppearance(
  layers: readonly AppearanceLayer[],
  reference: AppearanceRef | undefined,
  definitions: readonly AppearanceDefinition[],
): ResolvedAppearance {
  const values = { ...DEFAULT_APPEARANCE };
  const provenance: string[] = [];
  const issues: string[] = [];
  const owners: Partial<Record<AppearanceProperty["property"], string>> = {};
  const definitionsByKey = new Map(
    definitions.map((definition) => [`${definition.id}@${definition.version}`, definition]),
  );
  const apply = (layer: AppearanceLayer, parameters: Readonly<Record<string, number>>) => {
    for (const property of layer.properties) {
      const value = appearanceValue(property.value, parameters);
      if (value === undefined || !Number.isFinite(value)) {
        issues.push(`appearance ${layer.id}: ${property.property}`);
        continue;
      }
      const current = values[property.property];
      const priorOwner = owners[property.property];
      switch (property.policy) {
        case "replace":
          values[property.property] = value;
          break;
        case "add":
          values[property.property] = current + value;
          break;
        case "multiply":
          values[property.property] = current * value;
          break;
        case "max":
          values[property.property] = Math.max(current, value);
          break;
        case "reject":
          if (priorOwner && priorOwner !== property.owner) {
            issues.push(`appearance conflict: ${property.property}`);
            continue;
          }
          values[property.property] = value;
          break;
      }
      owners[property.property] = property.owner;
      provenance.push(property.owner);
    }
  };
  for (const layer of layers) apply(layer, {});
  if (reference) {
    const definition = definitionsByKey.get(`${reference.definition}@${reference.version}`);
    if (!definition)
      issues.push(`appearance definition: ${reference.definition}@${reference.version}`);
    else {
      const parameters = compileParameters(definition.parameters);
      if (parameters instanceof ParameterRejected)
        issues.push(`appearance parameters: ${reference.definition}`);
      else {
        const evaluated = parameters.evaluate(reference.overrides);
        if (evaluated instanceof ParameterRejected)
          issues.push(`appearance overrides: ${reference.definition}`);
        else for (const layer of definition.layers) apply(layer, evaluated);
      }
    }
  }
  return { values, provenance, issues };
}

function bindingSource(
  binding: PresentationBinding,
  context: PresentationContext,
): number | undefined {
  switch (binding.source.kind) {
    case "constant":
      return binding.source.value;
    case "zoom":
      return context.lens.zoom;
    case "tick":
      return context.timeMs;
    case "time":
      return context.timeMs;
    case "state":
      return context.state?.[binding.source.key];
    case "area":
      return context.areas?.[binding.source.id];
    case "parameter":
      return context.state?.[`parameter:${binding.source.key}`];
  }
}

export function evaluateBinding(
  binding: PresentationBinding,
  context: PresentationContext,
): Readonly<{ value: number }> | PresentationRejected {
  const source = bindingSource(binding, context);
  if (source === undefined || !Number.isFinite(source)) {
    if (binding.fallback !== undefined) return { value: binding.fallback };
    return new PresentationRejected({ reason: "binding", detail: binding.target });
  }
  if (binding.valid && (source < binding.valid.min || source > binding.valid.max)) {
    if (binding.fallback !== undefined) return { value: binding.fallback };
    return new PresentationRejected({ reason: "binding", detail: binding.target });
  }
  const span = binding.map.from.max - binding.map.from.min;
  const raw =
    span === 0
      ? binding.map.to.min
      : binding.map.to.min +
        ((source - binding.map.from.min) / span) * (binding.map.to.max - binding.map.to.min);
  const value = binding.map.clamp
    ? Math.min(
        Math.max(raw, Math.min(binding.map.to.min, binding.map.to.max)),
        Math.max(binding.map.to.min, binding.map.to.max),
      )
    : raw;
  return Number.isFinite(value)
    ? { value }
    : new PresentationRejected({ reason: "binding", detail: binding.target });
}

export function selectRepresentation(
  item: PresentationItem,
  zoom: number,
  previous?: string,
): Representation | undefined {
  const representations = [...(item.representations ?? [])].sort((a, b) => a.min - b.min);
  if (!representations.length) return undefined;
  const prior = previous && representations.find(({ id }) => id === previous);
  if (prior) {
    const hysteresis = prior.hysteresis ?? 0;
    if (zoom >= prior.min - hysteresis && zoom <= prior.max + hysteresis) return prior;
  }
  return (
    representations.find(({ min, max }) => zoom >= min && zoom < max) ??
    (zoom < representations[0]!.min ? representations[0] : representations.at(-1))
  );
}

export function measureContent(
  content: PresentationContent,
  style: TextStyle | undefined,
  context: PresentationContext,
): Readonly<{ width: number; height: number }> {
  if (content.kind === "text") {
    const resolved = style ?? { fontSize: 12, fill: 0xffffff };
    return (context.measureText ?? defaultMeasure)(content.value, resolved);
  }
  if (content.kind === "image") {
    return { width: content.width ?? 48, height: content.height ?? 48 };
  }
  if (content.kind === "lens") {
    return { width: 160, height: 110 };
  }
  return { width: 40, height: 40 };
}

export function measureItem(
  item: PresentationTemplate,
  context: PresentationContext,
): Readonly<{ width: number; height: number }> {
  const content = item.content;
  const style = content.kind === "text" ? content.style : undefined;
  const measured = measureContent(content, style, context);
  const sizing = item.sizing ?? { kind: "content" as const };
  const padding =
    sizing.kind === "fixed"
      ? 0
      : sizing.kind === "content"
        ? (sizing.padding ?? 6)
        : (sizing.padding ?? 0);
  if (sizing.kind === "fixed") return { width: sizing.width, height: sizing.height };
  if (sizing.kind === "content")
    return { width: measured.width + padding * 2, height: measured.height + padding * 2 };
  return {
    width: Math.min(sizing.maxWidth, Math.max(sizing.minWidth, measured.width + padding * 2)),
    height: Math.min(sizing.maxHeight, Math.max(sizing.minHeight, measured.height + padding * 2)),
  };
}

export type NamedAnchor =
  | "top-left"
  | "top"
  | "top-right"
  | "left"
  | "center"
  | "right"
  | "bottom-left"
  | "bottom"
  | "bottom-right";
export function namedAnchor(box: PresentationBox, name: NamedAnchor): Point {
  const x = name.endsWith("left")
    ? box.x
    : name.endsWith("right")
      ? box.x + box.width
      : box.x + box.width / 2;
  const y = name.startsWith("top")
    ? box.y
    : name.startsWith("bottom")
      ? box.y + box.height
      : box.y + box.height / 2;
  return { x, y };
}

/** The exact delta a structural adoption would stage; Authoring still owns publication. */
export function measurementAdoption(
  box: PresentationBox,
  anchor: NamedAnchor,
  target: Point,
): Point {
  const at = namedAnchor(box, anchor);
  return { x: target.x - at.x, y: target.y - at.y };
}

export function layoutItems<
  T extends Readonly<{ id: string; size: Readonly<{ width: number; height: number }> }>,
>(entries: readonly T[], layout: PresentationLayout): ReadonlyMap<string, Point> {
  const positions = new Map<string, Point>();
  let x = 0;
  let y = 0;
  let rowHeight = 0;
  if (layout.kind === "stack") {
    for (const entry of entries) {
      positions.set(entry.id, { x, y });
      y += entry.size.height + layout.gap;
    }
    return positions;
  }
  if (layout.kind === "row" || layout.kind === "wrap") {
    for (const entry of entries) {
      if (
        layout.kind === "wrap" &&
        layout.maxWidth !== undefined &&
        x > 0 &&
        x + entry.size.width > layout.maxWidth
      ) {
        x = 0;
        y += rowHeight + layout.gap;
        rowHeight = 0;
      }
      positions.set(entry.id, { x, y });
      x += entry.size.width + layout.gap;
      rowHeight = Math.max(rowHeight, entry.size.height);
    }
    return positions;
  }
  const columns = layout.columns ?? Math.max(1, Math.ceil(Math.sqrt(entries.length || 1)));
  const cellWidth = Math.max(0, ...entries.map(({ size }) => size.width));
  const cellHeight = Math.max(0, ...entries.map(({ size }) => size.height));
  entries.forEach((entry, index) => {
    const column = index % columns;
    const row = Math.floor(index / columns);
    positions.set(entry.id, {
      x: column * (cellWidth + layout.gap),
      y: row * (cellHeight + layout.gap),
    });
  });
  return positions;
}

type ProjectedPlacement = Readonly<{
  /** World or Lens position used by audio and inspection. */
  point: Point;
  /** Projected screen position of the item center. */
  screen: Point;
  matrix: Affine;
}>;

/**
 * Resolve the placement of an item in screen space. Object-local and hybrid
 * placement carry the subject's full affine transform; the Lens contributes
 * its zoom except for hybrid screen-scaled content.
 */
function worldPoint(
  space: PresentationSpace,
  at: Point,
  context: PresentationContext,
): ProjectedPlacement | undefined {
  if (space.kind === "world") {
    const screen = projectLens(context.lens, context.viewport, at);
    return {
      point: at,
      screen,
      matrix: {
        a: context.lens.zoom,
        b: 0,
        c: 0,
        d: context.lens.zoom,
        tx: screen.x,
        ty: screen.y,
      },
    };
  }
  if (space.kind === "lens") {
    return {
      point: at,
      screen: at,
      matrix: { a: 1, b: 0, c: 0, d: 1, tx: at.x, ty: at.y },
    };
  }
  const world = context.view.worlds.find(({ document }) => document.id === space.world);
  const pose = world?.poses.find(({ id }) => id === space.node);
  if (!pose) return undefined;
  const anchored = applyAffine(pose.matrix, {
    x: (space.point?.x ?? 0) + at.x,
    y: (space.point?.y ?? 0) + at.y,
  });
  const screen = projectLens(context.lens, context.viewport, anchored);
  const scale = space.kind === "hybrid" && space.scale === "screen" ? 1 : context.lens.zoom;
  return {
    point: anchored,
    screen,
    matrix: {
      a: pose.matrix.a * scale,
      b: pose.matrix.b * scale,
      c: pose.matrix.c * scale,
      d: pose.matrix.d * scale,
      tx: screen.x,
      ty: screen.y,
    },
  };
}

function transformedBox(matrix: Affine, width: number, height: number): PresentationBox {
  const halfWidth = width / 2;
  const halfHeight = height / 2;
  const extentX = Math.abs(matrix.a) * halfWidth + Math.abs(matrix.c) * halfHeight;
  const extentY = Math.abs(matrix.b) * halfWidth + Math.abs(matrix.d) * halfHeight;
  return {
    x: matrix.tx - extentX,
    y: matrix.ty - extentY,
    width: extentX * 2,
    height: extentY * 2,
  };
}

function screenBox(point: Point, width: number, height: number): PresentationBox {
  return { x: point.x - width / 2, y: point.y - height / 2, width, height };
}

function pointInside(box: PresentationBox, point: Point) {
  return (
    point.x >= box.x &&
    point.x <= box.x + box.width &&
    point.y >= box.y &&
    point.y <= box.y + box.height
  );
}

export function clipContains(box: PresentationBox, clip: PresentationClip, point: Point) {
  const center = {
    x: box.x + box.width / 2 + (clip.offset?.x ?? 0),
    y: box.y + box.height / 2 + (clip.offset?.y ?? 0),
  };
  if (clip.shape === "ellipse") {
    const x = (point.x - center.x) / (clip.width / 2);
    const y = (point.y - center.y) / (clip.height / 2);
    return x * x + y * y <= 1;
  }
  return pointInside(screenBox(center, clip.width, clip.height), point);
}

/**
 * Hit resolution mirrors rendering: higher layer order, then later insertion.
 * Screen coordinates are inverted through the item matrix before bounds, clip
 * and interaction geometry are tested in the item's local space.
 */
export function hitTest(frame: PresentationFrame, point: Point) {
  const first = new Map<string, number>();
  frame.items.forEach((item, index) => {
    const key = `${item.layer.scope}:${item.layer.order}`;
    if (!first.has(key)) first.set(key, index);
  });
  const ordered = frame.items
    .map((item, index) => ({
      item,
      index,
      layer: first.get(`${item.layer.scope}:${item.layer.order}`) ?? index,
    }))
    .filter(({ item }) => item.visible)
    .sort(
      (a, b) => b.item.layer.order - a.item.layer.order || b.layer - a.layer || b.index - a.index,
    );
  for (const { item } of ordered) {
    if (!pointInside(item.screen, point)) continue;
    const inverse = invertAffine(item.matrix);
    if (!inverse) continue;
    const local = applyAffine(inverse, point);
    if (!pointInside(item.box, local)) continue;
    if (item.clips.some((clip) => !clipContains(item.box, clip, local))) continue;
    const geometry = item.interaction?.geometry;
    if (geometry) {
      const center = {
        x: item.box.x + item.box.width / 2 + (geometry.offset?.x ?? 0),
        y: item.box.y + item.box.height / 2 + (geometry.offset?.y ?? 0),
      };
      const inside =
        geometry.kind === "rect"
          ? pointInside(screenBox(center, geometry.width, geometry.height), local)
          : Math.hypot(local.x - center.x, local.y - center.y) <= geometry.radius;
      if (!inside) continue;
    }
    if (item.interaction) return { item, interaction: item.interaction, point };
    if (item.layer.occlusion === "bounds") return undefined;
  }
  return undefined;
}

export function accessibilityNodes(frame: PresentationFrame): readonly AccessibilityNode[] {
  return frame.items.flatMap((item) => {
    if (!item.visible || !item.accessibility) return [];
    const source = item.interaction?.target;
    // An accessibility action is only exposed when the same item has an
    // admitted interaction. Observation-only content cannot advertise a
    // mutation through its alternative input path.
    const action = item.interaction ? item.interaction.action : undefined;
    return [
      {
        id: `${item.id}:a11y`,
        item: item.id,
        ...(source && { target: source }),
        role: item.accessibility.role,
        label: item.accessibility.label,
        ...(item.accessibility.description && { description: item.accessibility.description }),
        ...(action && { action }),
        bounds: item.screen,
      },
    ];
  });
}

const EASE = (t: number, easing: "linear" | "smooth") =>
  easing === "smooth" ? t * t * (3 - 2 * t) : t;

export type TransitionState = Readonly<{
  from: string;
  to: string;
  startedAt: number;
  durationMs: number;
  easing: "linear" | "smooth";
  fromAlpha: number;
  generation: number;
}>;
export function startTransition(
  from: string,
  to: string,
  now: number,
  durationMs: number,
  easing: "linear" | "smooth" = "smooth",
): TransitionState {
  return { from, to, startedAt: now, durationMs, easing, fromAlpha: 1, generation: 1 };
}
export function sampleTransition(state: TransitionState, now: number) {
  const raw =
    state.durationMs <= 0
      ? 1
      : Math.min(1, Math.max(0, (now - state.startedAt) / state.durationMs));
  const progress = EASE(raw, state.easing);
  return {
    progress,
    fromAlpha: state.fromAlpha * (1 - progress),
    toAlpha: state.fromAlpha * progress,
    done: raw >= 1,
  };
}
export function retargetTransition(
  state: TransitionState,
  to: string,
  now: number,
  durationMs: number,
): TransitionState {
  const sampled = sampleTransition(state, now);
  return {
    from: state.to,
    to,
    startedAt: now,
    durationMs,
    easing: state.easing,
    fromAlpha: sampled.fromAlpha + sampled.toAlpha,
    generation: state.generation + 1,
  };
}

export function continueFocus(
  previous: PresentationFrame,
  next: PresentationFrame,
  focus: Readonly<{ item: string; action?: string; target?: SemanticTarget }>,
):
  | Readonly<{ status: "preserved"; item: PresentedItem }>
  | Readonly<{ status: "cancelled"; reason: string }> {
  const prior = previous.items.find(({ id }) => id === focus.item);
  const item = next.items.find(({ id }) => id === focus.item);
  if (!prior || !item) return { status: "cancelled", reason: "missing" };
  if (!item.visible) return { status: "cancelled", reason: "hidden" };
  if (focus.action && item.interaction?.action !== focus.action)
    return { status: "cancelled", reason: "action" };
  if (
    focus.target &&
    (!item.interaction?.target ||
      semanticTargetKey(focus.target) !== semanticTargetKey(item.interaction.target))
  )
    return { status: "cancelled", reason: "target" };
  return { status: "preserved", item };
}

export function spatialGain(
  source: Point,
  listener: Point,
  attenuation: AudioSource["attenuation"],
  gain: number,
  near: number,
  far: number,
): number {
  const distance = Math.hypot(source.x - listener.x, source.y - listener.y);
  if (attenuation === "none") return Math.max(0, Math.min(1, gain));
  if (attenuation === "linear") {
    const fade = far <= near ? (distance <= near ? 1 : 0) : 1 - (distance - near) / (far - near);
    return Math.max(0, Math.min(1, gain * Math.max(0, Math.min(1, fade))));
  }
  return Math.max(0, Math.min(1, gain / (1 + (distance / Math.max(1, near)) ** 2)));
}

export function animationValues(
  animation: PresentationAnimation,
  timeMs: number,
): Readonly<Record<string, number>> {
  const local = animation.loop
    ? ((timeMs % animation.durationMs) + animation.durationMs) % animation.durationMs
    : Math.min(animation.durationMs, Math.max(0, timeMs));
  const values: Record<string, number> = {};
  for (const track of animation.tracks) {
    const delay = track.delayMs ?? 0;
    const raw = Math.min(
      1,
      Math.max(0, (local - delay) / Math.max(1, animation.durationMs - delay)),
    );
    const progress = EASE(raw, track.easing);
    values[track.property] = track.from + (track.to - track.from) * progress;
  }
  return values;
}

export function syncTime(
  records: PresentationRecords,
  group: string | undefined,
  timeMs: number,
): number {
  if (!group) return timeMs;
  const sync = records.sync.find(({ id }) => id === group);
  return timeMs + (sync?.offsetMs ?? 0);
}

export function createExtensionRegistry(
  entries: readonly Readonly<{ id: string; version: number; capabilities: readonly string[] }>[],
) {
  const known = new Map(entries.map((entry) => [`${entry.id}@${entry.version}`, entry]));
  return {
    supports: (use: PresentationExtensionUse) => known.has(`${use.id}@${use.version}`),
    capabilities: (use: PresentationExtensionUse) =>
      known.get(`${use.id}@${use.version}`)?.capabilities ?? [],
  };
}
export type ExtensionRegistry = ReturnType<typeof createExtensionRegistry>;

export function validateExtensions(
  uses: readonly PresentationExtensionUse[],
  registry: ExtensionRegistry,
): readonly string[] {
  return uses.flatMap((use) =>
    registry.supports(use) ? [] : [`extension ${use.id}@${use.version}`],
  );
}

export function replaceItemText(
  records: PresentationRecords,
  id: string,
  value: string,
): PresentationRecords | PresentationRejected {
  const item = records.items.find((entry) => entry.id === id);
  if (!item) return new PresentationRejected({ reason: "identity", detail: id });
  if (item.content.kind !== "text")
    return new PresentationRejected({ reason: "reference", detail: `${id}: not text` });
  return {
    ...records,
    items: records.items.map((entry) =>
      entry.id === id ? { ...entry, content: { ...entry.content, value } } : entry,
    ),
  };
}

export function assetRequests(
  records: PresentationRecords,
  states: PresentationContext["assets"] = {},
): readonly ResourceRequest[] {
  return records.assets.map((asset) => ({
    ...asset,
    state: states?.[asset.id] ?? "pending",
  }));
}

function effectiveTemplate(
  item: PresentationItem | PresentationTemplate,
  representation: Representation | undefined,
): PresentationTemplate {
  if (!representation) return item as PresentationTemplate;
  return {
    ...item,
    ...(representation.content && { content: representation.content }),
    ...(representation.sizing && { sizing: representation.sizing }),
    ...(representation.appearance && { appearance: representation.appearance }),
    ...(representation.appearanceRef && { appearanceRef: representation.appearanceRef }),
    ...(representation.interaction && { interaction: representation.interaction }),
    ...(representation.accessibility && { accessibility: representation.accessibility }),
    ...(representation.purpose && { purpose: representation.purpose }),
  } as PresentationTemplate;
}

function repeatItems(
  records: PresentationRecords,
  repeat: PresentationRepeat,
  context: PresentationContext,
): Readonly<{ items: PresentationItem[]; issues: string[] }> {
  const compiled = compileSemanticQuery(repeat.query);
  if (compiled instanceof SemanticQueryRejected)
    return { items: [], issues: [`repeat ${repeat.id}: query`] };
  const result = compiled.evaluate(context.view);
  const targets = result.members.slice(0, repeat.limit);
  const drafts = targets.map((target, index) => {
    const suffix = repeat.mapping === "target-key" ? semanticTargetKey(target) : String(index);
    const id = `${repeat.id}:${suffix}`;
    const template = { ...repeat.template, target };
    const measured = measureItem(template, context);
    return { id, target, template, size: measured };
  });
  const positions = layoutItems(
    drafts.map(({ id, size }) => ({ id, size })),
    repeat.layout,
  );
  return {
    items: drafts.map(({ id, template, size }) => ({
      ...template,
      id,
      at: {
        x: (repeat.template.at?.x ?? 0) + (positions.get(id)?.x ?? 0) + size.width / 2,
        y: (repeat.template.at?.y ?? 0) + (positions.get(id)?.y ?? 0) + size.height / 2,
      },
    })),
    issues: result.issues.map((issue) => `repeat ${repeat.id}: ${issue.kind}`),
  };
}

export function compilePresentation(
  records: PresentationRecords,
  context: PresentationContext,
): PresentationFrame | PresentationRejected {
  const issues: string[] = [];
  const items: PresentedItem[] = [];
  const definitions = records.appearances;
  const identity: { item: string; target?: SemanticTarget }[] = [];
  const expanded = [...records.items];
  for (const repeat of records.repeats) {
    const result = repeatItems(records, repeat, context);
    expanded.push(...result.items);
    issues.push(...result.issues);
  }
  const duplicate = new Set<string>();
  for (const item of expanded) {
    if (duplicate.has(item.id))
      return new PresentationRejected({ reason: "identity", detail: item.id });
    duplicate.add(item.id);
  }
  const uses = [
    ...records.extensions,
    ...expanded.flatMap(({ extension }) => (extension ? [extension] : [])),
  ];
  const extensionIssues = validateExtensions(
    uses.filter(({ required }) => required),
    context.extensions ?? createExtensionRegistry([]),
  );
  if (extensionIssues.length) issues.push(...extensionIssues);

  for (const item of expanded) {
    const representation = selectRepresentation(
      item,
      context.lens.zoom,
      context.previous?.[item.id],
    );
    const effective = effectiveTemplate(item, representation);
    const appearance = resolveAppearance(
      effective.appearance ?? [],
      effective.appearanceRef,
      definitions,
    );
    issues.push(...appearance.issues);
    const values = { ...appearance.values };
    let at = effective.at ?? { x: 0, y: 0 };
    for (const binding of effective.bindings ?? []) {
      const evaluated = evaluateBinding(binding, context);
      if (evaluated instanceof PresentationRejected) {
        issues.push(`binding ${item.id}: ${binding.target}`);
        continue;
      }
      if (binding.target === "x") at = { ...at, x: evaluated.value };
      else if (binding.target === "y") at = { ...at, y: evaluated.value };
      else if (binding.target === "textSize" || binding.target === "scale")
        values[binding.target] = evaluated.value;
      else values[binding.target] = evaluated.value;
    }
    const animation = effective.animation
      ? animationValues(
          effective.animation,
          syncTime(records, effective.animation.syncGroup, context.timeMs ?? 0),
        )
      : undefined;
    if (animation) {
      if (animation.opacity !== undefined) values.opacity *= animation.opacity;
      if (animation.scale !== undefined) values.scale *= animation.scale;
      if (animation.textSize !== undefined) values.textSize = animation.textSize;
      at = {
        x: at.x + (animation.x ?? 0),
        y: at.y + (animation.y ?? 0),
      };
    }
    const size = measureItem(effective, context);
    const width = (effective.size?.x ?? size.width) * values.scale;
    const height = (effective.size?.y ?? size.height) * values.scale;
    const space = effective.space ?? { kind: "world" as const };
    const projected = worldPoint(space, at, context);
    if (!projected) {
      issues.push(`space ${item.id}`);
      continue;
    }
    const screen = transformedBox(projected.matrix, width, height);
    const visible =
      (!effective.visibility?.roles ||
        (context.role !== undefined && effective.visibility.roles.includes(context.role))) &&
      (effective.visibility?.minZoom === undefined ||
        context.lens.zoom >= effective.visibility.minZoom) &&
      (effective.visibility?.maxZoom === undefined ||
        context.lens.zoom <= effective.visibility.maxZoom) &&
      (effective.visibility?.detail === undefined ||
        effective.visibility.detail === context.detail);
    const resolvedContent = (() => {
      const content = effective.content;
      if (content.kind === "text")
        return {
          kind: "text" as const,
          value: content.value,
          style: content.style ?? { fontSize: 12, fill: 0xffffff },
        };
      if (content.kind === "shape")
        return {
          kind: "shape" as const,
          shape: content.shape,
          fill: values.fill,
          stroke: values.stroke,
          lineWidth: values.lineWidth,
        };
      if (content.kind === "image") {
        const asset = records.assets.find(({ id }) => id === content.asset);
        const state = context.assets?.[content.asset] ?? (asset ? "pending" : "failed");
        return {
          kind: "image" as const,
          asset: content.asset,
          width,
          height,
          state,
        };
      }
      return {
        kind: "lens" as const,
        world: content.world,
        lens: content.lens,
        authority: content.authority,
      };
    })();
    const clips = [...(effective.clip ? [effective.clip] : []), ...(effective.clips ?? [])];
    const layer = effective.layer ?? { scope: "default", order: 0, occlusion: "none" as const };
    const purpose = effective.purpose ?? "structure";
    const lensObserve =
      effective.content.kind === "lens" && effective.content.authority === "observe";
    if (lensObserve && effective.interaction) issues.push(`lens interaction: ${item.id}`);
    const interaction = lensObserve ? undefined : effective.interaction;
    const audio =
      effective.audio &&
      (effective.audio.observation === "any" || effective.audio.observation === context.role)
        ? {
            id: `${item.id}:audio`,
            item: item.id,
            ...(effective.target && { target: effective.target }),
            position: projected.point,
            frequency: effective.audio.frequency,
            gain: spatialGain(
              projected.point,
              context.lens,
              effective.audio.attenuation,
              effective.audio.gain,
              effective.audio.near,
              effective.audio.far,
            ),
            durationMs: effective.audio.durationMs,
            loop: effective.audio.loop ?? false,
            ...(effective.audio.syncGroup && { syncGroup: effective.audio.syncGroup }),
            observation: effective.audio.observation,
          }
        : undefined;
    const presented: PresentedItem = {
      id: item.id,
      source: item.id,
      ...(effective.target && { target: effective.target }),
      ...(representation && { representation: representation.id }),
      content: resolvedContent,
      box: { x: -width / 2, y: -height / 2, width, height },
      screen,
      matrix: projected.matrix,
      space,
      appearance: { values, provenance: appearance.provenance, issues: appearance.issues },
      layer,
      clips,
      ...(interaction && { interaction }),
      visible,
      purpose,
      ...(effective.accessibility && { accessibility: effective.accessibility }),
      ...(audio && { audio }),
      ...(animation && { animation }),
      ...(effective.extension && { extension: effective.extension }),
    };
    items.push(presented);
    identity.push({ item: item.id, ...(effective.target && { target: effective.target }) });
  }

  const budget = records.budget
    ? budgetReport(items, records.budget, context)
    : {
        level: "full",
        items: items.filter(({ visible }) => visible).length,
        textGlyphs: items.reduce(
          (count, item) => count + (item.content.kind === "text" ? item.content.value.length : 0),
          0,
        ),
        audioVoices: items.filter(({ audio }) => audio).length,
        dropped: [],
        over: false,
      };
  const visibleItems = records.budget ? applyFidelity(items, records.budget, budget.level) : items;
  const plannedAudio = budget.dropped.includes("audio")
    ? []
    : visibleItems.flatMap(({ audio: entry }) => (entry ? [entry] : []));
  const audio = records.budget
    ? plannedAudio.slice(0, records.budget.maxAudioVoices)
    : plannedAudio;
  const deliveredBudget =
    audio.length === budget.audioVoices ? budget : { ...budget, audioVoices: audio.length };
  const accessibility = accessibilityNodes({ items: visibleItems } as PresentationFrame);
  return {
    lens: context.lens,
    viewport: context.viewport,
    items: visibleItems,
    audio,
    accessibility,
    resources: assetRequests(records, context.assets),
    budget: deliveredBudget,
    issues,
    identity,
  };
}

export function budgetReport(
  items: readonly PresentedItem[],
  budget: PresentationBudget,
  _context?: PresentationContext,
): BudgetReport {
  const visible = items.filter(({ visible }) => visible);
  const textGlyphs = visible.reduce(
    (count, item) => count + (item.content.kind === "text" ? item.content.value.length : 0),
    0,
  );
  const audioVoices = visible.filter(({ audio }) => audio).length;
  let chosen = budget.levels[0]?.id ?? "full";
  let dropped: readonly string[] = [];
  for (const level of budget.levels) {
    chosen = level.id;
    dropped = level.drops;
    const itemCount = visible.filter((item) => itemVisibleAt(item, level.drops)).length;
    const levelAudio = dropped.includes("audio") ? 0 : audioVoices;
    if (
      itemCount <= budget.maxItems &&
      textGlyphs <= budget.maxTextGlyphs &&
      levelAudio <= budget.maxAudioVoices
    )
      return {
        level: chosen,
        items: itemCount,
        textGlyphs,
        audioVoices: levelAudio,
        dropped,
        over: false,
      };
  }
  const levelAudio = dropped.includes("audio") ? 0 : audioVoices;
  return {
    level: chosen,
    items: visible.filter((item) => itemVisibleAt(item, dropped)).length,
    textGlyphs,
    audioVoices: levelAudio,
    dropped,
    over:
      visible.filter((item) => itemVisibleAt(item, dropped)).length > budget.maxItems ||
      textGlyphs > budget.maxTextGlyphs ||
      levelAudio > budget.maxAudioVoices,
  };
}

function itemVisibleAt(item: PresentedItem, drops: readonly string[]) {
  if (drops.includes("decoration") && item.purpose === "decoration") return false;
  if (drops.includes("label") && item.purpose === "label") return false;
  return true;
}

export function applyFidelity(
  items: readonly PresentedItem[],
  budget: PresentationBudget,
  level: string,
): readonly PresentedItem[] {
  const selected = budget.levels.find((entry) => entry.id === level);
  if (!selected) return items;
  return items.map((item) => ({
    ...item,
    visible: item.visible && itemVisibleAt(item, selected.drops),
  }));
}

export function accessibilityTree(frame: PresentationFrame): readonly AccessibilityNode[] {
  return frame.accessibility;
}

/**
 * Every admitted semantic reference in presentation records. Collection covers
 * template targets, interaction targets and their representation overrides,
 * object-local placement nodes and repeated templates. Lens content references
 * a World/Lens pair rather than an authored target; it is not a mutation target.
 */
export function presentationReferences(records: PresentationRecords): readonly SemanticTarget[] {
  const targets = new Map<string, SemanticTarget>();
  const add = (target: SemanticTarget | undefined) => {
    if (target) targets.set(semanticTargetKey(target), target);
  };
  const visit = (template: PresentationTemplate) => {
    add(template.target);
    add(template.interaction?.target);
    for (const representation of template.representations ?? [])
      add(representation.interaction?.target);
    if (template.space?.kind === "object-local" || template.space?.kind === "hybrid")
      add({ kind: "node", world: template.space.world, id: template.space.node });
  };
  for (const item of records.items) visit(item);
  for (const repeat of records.repeats) visit(repeat.template);
  return [...targets.values()];
}

export function presentationTargets(records: PresentationRecords): readonly NodeId[] {
  const nodes = new Set<string>();
  for (const target of presentationReferences(records))
    if (target.kind === "node") nodes.add(target.id);
  return [...nodes] as NodeId[];
}

export function findPresentationItem(
  records: PresentationRecords,
  id: string,
): PresentationItem | undefined {
  return records.items.find((item) => item.id === id);
}

export function syncGroupTime(
  records: PresentationRecords,
  group: string | undefined,
  timeMs: number,
): number {
  return syncTime(records, group, timeMs);
}

export type OpenPresentationState = Readonly<{
  get: (scope: "local" | "lens" | "shared", key: string) => number | undefined;
  /** A closed owner rejects writes; it does not reopen or retain new values. */
  set: (scope: "local" | "lens" | "shared", key: string, value: number) => boolean;
  values: () => Readonly<Record<string, number>>;
  closed: () => boolean;
}>;

/** Scoped local, Lens and shared state. The nearest owning scope closes the state. */
export const openPresentationState = Effect.fn("PresentationState.open")(function* () {
  const local = new Map<string, number>();
  const lens = new Map<string, number>();
  const shared = new Map<string, number>();
  let closed = false;
  yield* Effect.addFinalizer(() =>
    Effect.sync(() => {
      closed = true;
      local.clear();
      lens.clear();
      shared.clear();
    }),
  );
  const of = (scope: "local" | "lens" | "shared"): Map<string, number> =>
    scope === "local" ? local : scope === "lens" ? lens : shared;
  return {
    get: (scope: "local" | "lens" | "shared", key: string) => of(scope).get(key),
    set: (scope: "local" | "lens" | "shared", key: string, value: number) => {
      if (closed) return false;
      of(scope).set(key, value);
      return true;
    },
    values: () => {
      if (closed) return {};
      const result: Record<string, number> = {};
      for (const scope of ["local", "lens", "shared"] as const)
        for (const [key, value] of of(scope)) result[`${scope}:${key}`] = value;
      return result;
    },
    closed: () => closed,
  };
});
export type PresentationState = Effect.Success<ReturnType<typeof openPresentationState>>;

export function parameterRejection(error: ParameterRejected): PresentationRejected {
  return new PresentationRejected({
    reason: "appearance",
    detail: error.reason,
    issues: error.ids,
  });
}
