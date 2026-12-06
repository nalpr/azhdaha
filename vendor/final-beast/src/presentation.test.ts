import { describe, expect, test } from "bun:test";
import { Effect } from "effect";
import { nodeId, worldId } from "./contracts";
import { transformAt } from "./spatial-affine";
import { Authoring } from "./authoring";
import { grant } from "./authoring-grant";
import { emptyWorld, readWorld, WorldRejected } from "./world-document";
import { WorldExecution } from "./world-execution";
import {
  accessibilityTree,
  animationValues,
  applyFidelity,
  assetRequests,
  compilePresentation,
  continueFocus,
  createExtensionRegistry,
  decodePresentationRecords,
  evaluateBinding,
  hitTest,
  layoutItems,
  measurementAdoption,
  namedAnchor,
  openPresentationState,
  PresentationRejected,
  presentationReferences,
  replaceItemText,
  resolveAppearance,
  retargetTransition,
  sampleTransition,
  selectRepresentation,
  spatialGain,
  startTransition,
  syncTime,
  validateExtensions,
  type PresentationItem,
  type PresentationRecords,
  type PresentationState,
} from "./presentation";
import { semanticTargetKey } from "./semantic-query";
import { webAudioPresentationDevice } from "./presentation-webaudio";

const target = (id: string) => ({ kind: "node" as const, world: worldId("atlas"), id: nodeId(id) });
const lens = { x: 0, y: 0, zoom: 1 };
const viewport = { width: 800, height: 600 };
const document = {
  ...emptyWorld("atlas"),
  nodes: [
    { id: nodeId("specimen"), kind: "specimen", parent: null, pose: transformAt(100, 40) },
    { id: nodeId("second"), kind: "specimen", parent: null, pose: transformAt(-100, 40) },
    { id: nodeId("marker"), kind: "marker", parent: null, pose: transformAt(0, 0) },
  ],
};
const view = {
  worlds: [
    {
      document,
      poses: [
        { id: nodeId("specimen"), matrix: { a: 1, b: 0, c: 0, d: 1, tx: 100, ty: 40 } },
        { id: nodeId("second"), matrix: { a: 1, b: 0, c: 0, d: 1, tx: -100, ty: 40 } },
        { id: nodeId("marker"), matrix: { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 } },
      ],
    },
  ],
};

const text = (id: string, value = id, extra: Partial<PresentationItem> = {}): PresentationItem => ({
  id,
  target: target(id === "caption" ? "specimen" : id),
  content: {
    kind: "text",
    value,
    style: { fontSize: 10, fill: 0xffffff },
  },
  sizing: { kind: "content", padding: 4 },
  at: { x: 0, y: 0 },
  ...extra,
});

const records = (
  items: readonly PresentationItem[],
  extra: Partial<PresentationRecords> = {},
): PresentationRecords => ({
  version: 1,
  items,
  repeats: [],
  appearances: [],
  assets: [],
  extensions: [],
  sync: [],
  ...extra,
});

const context = (overrides: Partial<Parameters<typeof compilePresentation>[1]> = {}) => ({
  lens,
  viewport,
  view,
  role: "foreground" as const,
  timeMs: 0,
  ...overrides,
});

describe("DEC-015 presentation contracts", () => {
  test(".01 semantic zoom keeps identity across scale-dependent representations", () => {
    const item = text("specimen:label", "SPECIMEN", {
      representations: [
        { id: "symbol", min: 0, max: 0.6, hysteresis: 0.05 },
        {
          id: "detail",
          min: 0.6,
          max: 5,
          hysteresis: 0.05,
          content: { kind: "text", value: "DETAIL" },
        },
      ],
    });
    expect(selectRepresentation(item, 0.2)?.id).toBe("symbol");
    expect(selectRepresentation(item, 0.62)?.id).toBe("detail");
    expect(selectRepresentation(item, 0.58, "detail")?.id).toBe("detail");
    expect(selectRepresentation(item, 0.5, "detail")?.id).toBe("symbol");
    const near = compilePresentation(records([item]), context({ lens: { ...lens, zoom: 0.2 } }));
    const far = compilePresentation(records([item]), context({ lens: { ...lens, zoom: 1 } }));
    expect(near instanceof PresentationRejected).toBe(false);
    expect(far instanceof PresentationRejected).toBe(false);
    if (near instanceof PresentationRejected || far instanceof PresentationRejected) return;
    expect(near.items[0]?.id).toBe(far.items[0]?.id);
    expect(near.items[0]?.representation).toBe("symbol");
    expect(far.items[0]?.representation).toBe("detail");
  });

  test(".02/.03 sizing, measurement, row and wrap layout do not touch the World", () => {
    const fixed = compilePresentation(
      records([text("fixed", "FIXED", { sizing: { kind: "fixed", width: 80, height: 20 } })]),
      context(),
    );
    if (fixed instanceof PresentationRejected) throw fixed;
    expect(fixed.items[0]?.box.width).toBe(80);
    expect(fixed.items[0]?.screen.width).toBe(80);
    const measured = compilePresentation(
      records([text("measured", "MEASURED", { sizing: { kind: "content", padding: 2 } })]),
      context({ measureText: () => ({ width: 32, height: 12 }) }),
    );
    if (measured instanceof PresentationRejected) throw measured;
    expect(measured.items[0]?.box.width).toBe(36);
    const constrained = compilePresentation(
      records([
        text("constrained", "LONG", {
          sizing: { kind: "constrained", minWidth: 20, minHeight: 10, maxWidth: 50, maxHeight: 30 },
        }),
      ]),
      context({ measureText: () => ({ width: 200, height: 100 }) }),
    );
    if (constrained instanceof PresentationRejected) throw constrained;
    expect(constrained.items[0]?.box.width).toBe(50);
    expect(constrained.items[0]?.box.height).toBe(30);
    expect(namedAnchor({ x: 10, y: 20, width: 100, height: 50 }, "bottom-right")).toEqual({
      x: 110,
      y: 70,
    });
    const row = layoutItems(
      [
        { id: "a", size: { width: 10, height: 5 } },
        { id: "b", size: { width: 20, height: 15 } },
      ],
      { kind: "row", gap: 2 },
    );
    expect(row.get("b")).toEqual({ x: 12, y: 0 });
    const wrap = layoutItems(
      [
        { id: "a", size: { width: 30, height: 10 } },
        { id: "b", size: { width: 30, height: 10 } },
      ],
      { kind: "wrap", gap: 2, maxWidth: 40 },
    );
    expect(wrap.get("b")).toEqual({ x: 0, y: 12 });
  });

  test(".05/.08/.10 appearance composition, bindings and reusable definitions", () => {
    const appearance = resolveAppearance(
      [
        {
          id: "base",
          properties: [{ property: "fill", value: 0x111111, owner: "base", policy: "replace" }],
        },
        {
          id: "dim",
          properties: [{ property: "opacity", value: 0.5, owner: "dim", policy: "multiply" }],
        },
        {
          id: "accent",
          properties: [{ property: "fill", value: 0x222222, owner: "accent", policy: "reject" }],
        },
      ],
      undefined,
      [],
    );
    expect(appearance.values.fill).toBe(0x111111);
    expect(appearance.issues).toContain("appearance conflict: fill");
    const definition = {
      id: "appearance.atlas",
      version: 1,
      parameters: {
        inputs: [
          {
            id: "tint",
            visibility: "public" as const,
            type: { kind: "number" as const, min: 0, max: 0xffffff },
            default: 0x123456,
          },
        ],
        rules: [],
      },
      layers: [
        {
          id: "tint",
          properties: [
            {
              property: "fill" as const,
              value: { parameter: "tint" },
              owner: "tint",
              policy: "replace" as const,
            },
          ],
        },
      ],
    };
    const parameterized = resolveAppearance(
      [],
      { definition: "appearance.atlas", version: 1, overrides: { tint: 0xabcdef } },
      [definition],
    );
    expect(parameterized.values.fill).toBe(0xabcdef);
    const binding = {
      target: "opacity" as const,
      source: { kind: "zoom" as const },
      map: { from: { min: 1, max: 2 }, to: { min: 0.2, max: 0.8 }, clamp: true },
    };
    expect(evaluateBinding(binding, context({ lens: { ...lens, zoom: 1.5 } }))).toEqual({
      value: 0.5,
    });
    expect(evaluateBinding(binding, context({ lens: { ...lens, zoom: 3 } }))).toEqual({
      value: 0.8,
    });
    const compiled = compilePresentation(
      records([
        text("bound", "BOUND", {
          appearance: [
            {
              id: "base",
              properties: [{ property: "fill", value: 0x111111, owner: "base", policy: "replace" }],
            },
          ],
          bindings: [binding],
        }),
      ]),
      context({ lens: { ...lens, zoom: 1.5 } }),
    );
    if (compiled instanceof PresentationRejected) throw compiled;
    expect(compiled.items[0]?.appearance.values.opacity).toBe(0.5);
  });

  test(".07/.12/.17 heterogeneous content and explicit coordinate spaces", () => {
    const items: PresentationItem[] = [
      text("world", "WORLD", { at: { x: 0, y: 0 }, space: { kind: "world" } }),
      text("local", "LOCAL", {
        at: { x: 0, y: 0 },
        space: { kind: "object-local", world: worldId("atlas"), node: nodeId("specimen") },
      }),
      text("lens", "LENS", { at: { x: 100, y: 100 }, space: { kind: "lens" } }),
      text("hybrid", "HYBRID", {
        at: { x: 0, y: 0 },
        space: {
          kind: "hybrid",
          world: worldId("atlas"),
          node: nodeId("specimen"),
          scale: "screen",
        },
      }),
      { id: "shape", content: { kind: "shape", shape: "circle" }, at: { x: 0, y: 0 } },
      {
        id: "image",
        content: { kind: "image", asset: "missing", width: 20, height: 20 },
        at: { x: 0, y: 0 },
      },
    ];
    const frame = compilePresentation(records(items), context());
    if (frame instanceof PresentationRejected) throw frame;
    const centerX = (id: string) => {
      const screen = frame.items.find((entry) => entry.id === id)?.screen;
      return screen ? screen.x + screen.width / 2 : undefined;
    };
    expect(centerX("world")).toBe(400);
    expect(centerX("local")).toBe(500);
    expect(centerX("lens")).toBe(100);
    expect(centerX("hybrid")).toBe(500);
    expect(frame.items.find(({ id }) => id === "shape")?.content.kind).toBe("shape");
    expect(frame.items.find(({ id }) => id === "image")?.content.kind).toBe("image");
  });

  test(".09/.15/.16 interaction mapping, layers, occlusion and clipping", () => {
    const frame = compilePresentation(
      records([
        text("bottom", "BOTTOM", {
          at: { x: 0, y: 0 },
          interaction: {
            id: "bottom-hit",
            action: "select",
            priority: 1,
            target: target("specimen"),
          },
          layer: { scope: "base", order: 1, occlusion: "none" },
        }),
        text("top", "TOP", {
          at: { x: 0, y: 0 },
          layer: { scope: "overlay", order: 2, occlusion: "bounds" },
        }),
        text("clipped", "CLIPPED", {
          at: { x: 200, y: 200 },
          clips: [{ shape: "ellipse", width: 20, height: 20 }],
          interaction: { id: "clipped-hit", action: "select", priority: 1 },
        }),
      ]),
      context(),
    );
    if (frame instanceof PresentationRejected) throw frame;
    expect(hitTest(frame, { x: 400, y: 300 })).toBeUndefined();
    expect(hitTest(frame, { x: 615, y: 500 })).toBeUndefined();
    const open = compilePresentation(
      records([
        text("only", "ONLY", {
          at: { x: 0, y: 0 },
          interaction: {
            id: "only-hit",
            action: "select",
            priority: 1,
            target: target("specimen"),
          },
        }),
      ]),
      context(),
    );
    if (open instanceof PresentationRejected) throw open;
    expect(hitTest(open, { x: 400, y: 300 })?.interaction.action).toBe("select");
  });

  test(".11 Lens-specific visibility leaves authored state alone", () => {
    const frame = compilePresentation(
      records([
        text("foreground", "FG", { visibility: { roles: ["foreground"] } }),
        text("secondary", "SECONDARY", { visibility: { roles: ["secondary"] } }),
        text("detail", "DETAIL", { visibility: { detail: "detail" } }),
      ]),
      context({ role: "secondary", detail: "detail" }),
    );
    if (frame instanceof PresentationRejected) throw frame;
    expect(frame.items.find(({ id }) => id === "foreground")?.visible).toBe(false);
    expect(frame.items.find(({ id }) => id === "secondary")?.visible).toBe(true);
    expect(frame.items.find(({ id }) => id === "detail")?.visible).toBe(true);
    expect(document.nodes.length).toBe(3);
  });

  test(".13 measurement exposes named alignment points", () => {
    const box = { x: 10, y: 20, width: 100, height: 50 };
    expect(namedAnchor(box, "center")).toEqual({ x: 60, y: 45 });
    expect(namedAnchor(box, "top-left")).toEqual({ x: 10, y: 20 });
    expect(namedAnchor(box, "bottom")).toEqual({ x: 60, y: 70 });
    expect(measurementAdoption(box, "center", { x: 200, y: 200 })).toEqual({ x: 140, y: 155 });
  });

  test(".19 spatial audio gain and observation policy", () => {
    expect(spatialGain({ x: 0, y: 0 }, { x: 10, y: 0 }, "inverse", 0.8, 10, 100)).toBeCloseTo(0.4);
    expect(spatialGain({ x: 0, y: 0 }, { x: 15, y: 0 }, "linear", 1, 10, 20)).toBeCloseTo(0.5);
    expect(spatialGain({ x: 0, y: 0 }, { x: 999, y: 0 }, "none", 1, 10, 20)).toBe(1);
    const frame = compilePresentation(
      records([
        text("audio", "AUDIO", {
          audio: {
            id: "audio-source",
            frequency: 440,
            gain: 0.8,
            durationMs: 100,
            attenuation: "inverse",
            near: 10,
            far: 100,
            observation: "foreground",
          },
        }),
      ]),
      context({ role: "secondary", lens: { x: 10, y: 0, zoom: 1 } }),
    );
    if (frame instanceof PresentationRejected) throw frame;
    expect(frame.audio).toHaveLength(0);
    const heard = compilePresentation(
      records([
        text("audio", "AUDIO", {
          audio: {
            id: "audio-source",
            frequency: 440,
            gain: 0.8,
            durationMs: 100,
            attenuation: "inverse",
            near: 10,
            far: 100,
            observation: "foreground",
          },
        }),
      ]),
      context({ role: "foreground", lens: { x: 10, y: 0, zoom: 1 } }),
    );
    if (heard instanceof PresentationRejected) throw heard;
    expect(heard.audio[0]?.frequency).toBe(440);
    expect(heard.audio[0]?.gain).toBeCloseTo(0.4);
  });

  test(".14/.20 animation, transition interruption and shared time", () => {
    const animation = {
      id: "pulse",
      durationMs: 100,
      loop: true,
      tracks: [{ property: "opacity" as const, from: 0, to: 1, easing: "linear" as const }],
    };
    expect(animationValues(animation, 50).opacity).toBeCloseTo(0.5);
    expect(animationValues(animation, 150).opacity).toBeCloseTo(0.5);
    expect(syncTime(records([]), "pulse", 50)).toBe(50);
    expect(syncTime(records([], { sync: [{ id: "pulse", offsetMs: 20 }] }), "pulse", 50)).toBe(70);
    const transition = startTransition("symbol", "detail", 0, 100);
    expect(sampleTransition(transition, 50).progress).toBeCloseTo(0.5);
    const retargeted = retargetTransition(transition, "annotation", 50, 100);
    expect(retargeted.generation).toBe(2);
    expect(retargeted.to).toBe("annotation");
  });

  test(".21 editing replaces authored text through the same presentation record", () => {
    const source = records([text("caption", "before")]);
    const next = replaceItemText(source, "caption", "after");
    if (next instanceof PresentationRejected) throw next;
    expect(next.items[0]?.content).toMatchObject({ kind: "text", value: "after" });
    expect(source.items[0]?.content).toMatchObject({ kind: "text", value: "before" });
  });

  test(".22 repeated presentations keep a stable target mapping", () => {
    const repeated = records([], {
      repeats: [
        {
          id: "specimens",
          query: { where: { kind: "target-kind", target: "node" } },
          mapping: "target-key",
          limit: 8,
          layout: { kind: "row", gap: 2 },
          template: {
            content: { kind: "text", value: "MARK", style: { fontSize: 10, fill: 0xffffff } },
            sizing: { kind: "fixed", width: 20, height: 20 },
          },
        },
      ],
    });
    const first = compilePresentation(repeated, context());
    if (first instanceof PresentationRejected) throw first;
    const reversed = {
      worlds: [
        { ...view.worlds[0]!, document: { ...document, nodes: [...document.nodes].reverse() } },
      ],
    };
    const second = compilePresentation(repeated, context({ view: reversed }));
    if (second instanceof PresentationRejected) throw second;
    const firstKeys = first.items.map(({ id }) => id).sort();
    const secondKeys = second.items.map(({ id }) => id).sort();
    expect(firstKeys).toEqual(secondKeys);
    expect(firstKeys.length).toBe(3);
    expect(firstKeys).toContain(`specimens:${semanticTargetKey(target("specimen"))}`);
  });

  test(".25 continuity preserves compatible focus and cancels incompatible interaction", () => {
    const before = compilePresentation(
      records([
        text("focus", "FOCUS", {
          interaction: { id: "focus", action: "select", priority: 1, target: target("specimen") },
        }),
      ]),
      context(),
    );
    const after = compilePresentation(
      records([
        text("focus", "FOCUS AGAIN", {
          interaction: { id: "focus", action: "select", priority: 1, target: target("specimen") },
        }),
      ]),
      context(),
    );
    if (before instanceof PresentationRejected || after instanceof PresentationRejected)
      throw before;
    expect(
      continueFocus(before, after, { item: "focus", action: "select", target: target("specimen") }),
    ).toMatchObject({ status: "preserved" });
    expect(continueFocus(before, after, { item: "focus", action: "edit" })).toMatchObject({
      status: "cancelled",
      reason: "action",
    });
  });

  test(".23 observation-only Lens rejects an interaction mapping", () => {
    const frame = compilePresentation(
      records([
        {
          id: "lens",
          content: {
            kind: "lens",
            world: worldId("atlas"),
            lens: { x: 0, y: 0, zoom: 1 },
            authority: "observe",
          },
          interaction: { id: "lens:edit", action: "edit", priority: 1, target: target("specimen") },
        },
      ]),
      context(),
    );
    if (frame instanceof PresentationRejected) throw frame;
    expect(frame.issues).toContain("lens interaction: lens");
    expect(frame.items[0]?.interaction).toBeUndefined();
  });

  test(".23/.26/.27 embedded Lens content, budgets and assets", () => {
    const frame = compilePresentation(
      records(
        [
          text("structure", "STRUCTURE", { purpose: "structure" }),
          text("label", "LABEL", { purpose: "label" }),
          text("decoration", "DECORATION", { purpose: "decoration" }),
          {
            id: "lens",
            content: {
              kind: "lens",
              world: worldId("atlas"),
              lens: { x: 0, y: 0, zoom: 2 },
              authority: "observe",
            },
          },
          { id: "image", content: { kind: "image", asset: "atlas.tile" } },
        ],
        {
          assets: [
            {
              id: "atlas.tile",
              url: "data:image/svg+xml,<svg/>",
              kind: "image",
              policy: "placeholder",
            },
          ],
          budget: {
            maxItems: 3,
            maxTextGlyphs: 100,
            maxAudioVoices: 1,
            levels: [
              { id: "full", drops: [] },
              { id: "reduced", drops: ["decoration", "label"] },
            ],
          },
        },
      ),
      context({ assets: { "atlas.tile": "failed" } }),
    );
    if (frame instanceof PresentationRejected) throw frame;
    expect(frame.budget.level).toBe("reduced");
    expect(frame.budget.over).toBe(false);
    expect(frame.items.find(({ id }) => id === "lens")?.content.kind).toBe("lens");
    expect(frame.items.find(({ id }) => id === "image")?.content).toMatchObject({
      kind: "image",
      state: "failed",
    });
    expect(frame.resources[0]?.state).toBe("failed");
    expect(assetRequests(records([])).length).toBe(0);
    const structural = applyFidelity(
      frame.items,
      {
        maxItems: 1,
        maxTextGlyphs: 100,
        maxAudioVoices: 1,
        levels: [{ id: "reduced", drops: ["decoration", "label"] }],
      },
      "reduced",
    );
    expect(structural.find(({ id }) => id === "label")?.visible).toBe(false);
    expect(frame.identity.length).toBe(5);
  });

  test(".28 accessibility semantics are renderer-independent and actionable", () => {
    const frame = compilePresentation(
      records([
        text("a11y", "OPEN", {
          interaction: { id: "open", action: "select", priority: 1, target: target("specimen") },
          accessibility: {
            role: "button",
            label: "Open specimen",
            description: "Select the specimen",
          },
        }),
      ]),
      context(),
    );
    if (frame instanceof PresentationRejected) throw frame;
    expect(accessibilityTree(frame)).toEqual([
      expect.objectContaining({
        id: "a11y:a11y",
        label: "Open specimen",
        role: "button",
        action: "select",
      }),
    ]);
  });

  test(".29 extensions reject unknown required capabilities", () => {
    const registry = createExtensionRegistry([
      { id: "atlas.badge", version: 1, capabilities: ["badge"] },
    ]);
    expect(
      validateExtensions([{ id: "atlas.badge", version: 1, required: true }], registry),
    ).toEqual([]);
    const issues = validateExtensions(
      [{ id: "atlas.unknown", version: 1, required: true }],
      registry,
    );
    expect(issues).toEqual(["extension atlas.unknown@1"]);
    const frame = compilePresentation(
      records([
        text("ext", "EXT", { extension: { id: "atlas.unknown", version: 1, required: true } }),
      ]),
      context({ extensions: registry }),
    );
    if (frame instanceof PresentationRejected) throw frame;
    expect(frame.issues).toContain("extension atlas.unknown@1");
  });

  test(".30 instance overrides are explicit and reset is separate", () => {
    const base = resolveAppearance(
      [],
      { definition: "appearance.atlas", version: 1, overrides: { tint: 0x111111 } },
      [
        {
          id: "appearance.atlas",
          version: 1,
          parameters: {
            inputs: [
              {
                id: "tint",
                visibility: "public",
                type: { kind: "number", min: 0, max: 0xffffff },
                default: 0x000000,
              },
            ],
            rules: [],
          },
          layers: [
            {
              id: "tint",
              properties: [
                {
                  property: "fill",
                  value: { parameter: "tint" },
                  owner: "tint",
                  policy: "replace",
                },
              ],
            },
          ],
        },
      ],
    );
    const inherited = resolveAppearance([], { definition: "appearance.atlas", version: 1 }, [
      {
        id: "appearance.atlas",
        version: 1,
        parameters: {
          inputs: [
            {
              id: "tint",
              visibility: "public",
              type: { kind: "number", min: 0, max: 0xffffff },
              default: 0x222222,
            },
          ],
          rules: [],
        },
        layers: [
          {
            id: "tint",
            properties: [
              { property: "fill", value: { parameter: "tint" }, owner: "tint", policy: "replace" },
            ],
          },
        ],
      },
    ]);
    expect(base.values.fill).toBe(0x111111);
    expect(inherited.values.fill).toBe(0x222222);
  });

  test(".18 presentation state closes with its owning scope", async () => {
    const seen = await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const state = yield* openPresentationState();
          state.set("local", "selection", 1);
          state.set("lens", "zoom", 2);
          state.set("shared", "caption", 3);
          return state.values();
        }),
      ),
    );
    expect(seen).toEqual({ "local:selection": 1, "lens:zoom": 2, "shared:caption": 3 });
    const after = await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const state = yield* openPresentationState();
          return state.values();
        }),
      ),
    );
    expect(after).toEqual({});
  });

  test("presentation records decode and reject excess fields", () => {
    expect(decodePresentationRecords(records([])) instanceof PresentationRejected).toBe(false);
    expect(
      decodePresentationRecords({ ...records([]), extra: true }) instanceof PresentationRejected,
    ).toBe(true);
  });

  test("content editing uses the granted World review transaction", async () => {
    const initial = {
      ...document,
      presentations: records([text("caption", "before")]),
    };
    const execution = WorldExecution.open([initial]);
    if (execution instanceof WorldRejected) throw execution;
    const issuer = new Authoring(execution);
    const base = execution.reader.read(worldId("atlas"))!;
    const ports = issuer.reviewed(grant("atlas", ["specimen"], ["presentations"]));
    const review = ports.review(base);
    const next = replaceItemText(initial.presentations!, "caption", "after");
    if (next instanceof PresentationRejected) throw next;
    const ticket = review.preview(() =>
      ports.authoring.stageEdits([{ kind: "put-presentation", presentations: next }], base),
    );
    if (ticket instanceof WorldRejected || !ticket) throw ticket ?? new Error("no ticket");
    expect(ticket.view.document.presentations?.items[0]?.content).toMatchObject({ value: "after" });
    const result = review.confirm(ticket);
    expect(result instanceof WorldRejected).toBe(false);
    expect(
      execution.reader.read(worldId("atlas"))?.document.presentations?.items[0]?.content,
    ).toMatchObject({
      value: "after",
    });
    const exported = execution.reader.export(worldId("atlas"));
    if (typeof exported !== "string") throw exported;
    const restored = readWorld(exported);
    if (restored instanceof WorldRejected) throw restored;
    expect(restored.presentations?.items[0]?.content).toMatchObject({ value: "after" });
  });

  test("target collection covers interaction and placement references", () => {
    const references = presentationReferences(
      records([
        text("item", "ITEM", {
          interaction: { id: "hit", action: "edit", priority: 1, target: target("second") },
          representations: [
            {
              id: "detail",
              min: 1,
              max: 2,
              interaction: {
                id: "detail-hit",
                action: "edit",
                priority: 1,
                target: target("marker"),
              },
            },
          ],
          space: { kind: "object-local", world: worldId("atlas"), node: nodeId("specimen") },
        }),
      ]),
    );
    expect(references.map((entry) => `${entry.kind}:${entry.id}`)).toEqual([
      "node:item",
      "node:second",
      "node:marker",
      "node:specimen",
    ]);
    expect(presentationReferences(records([text("plain", "PLAIN")]))).toEqual([target("plain")]);
  });

  test("presentation authoring rejects dangling and foreign references", () => {
    const base = {
      ...document,
      presentations: records([]),
    };
    const execution = WorldExecution.open([base]);
    if (execution instanceof WorldRejected) throw execution;
    const issuer = new Authoring(execution);
    const snapshot = execution.read(worldId("atlas"))!;
    const ports = issuer.reviewed(
      grant("atlas", ["specimen", "second", "marker", "missing"], ["presentations"]),
    );
    const rejected = (presentations: PresentationRecords) => {
      const review = ports.review(snapshot);
      const ticket = review.preview(() =>
        ports.authoring.stageEdits([{ kind: "put-presentation", presentations }], snapshot),
      );
      return ticket instanceof WorldRejected ? ticket.reason : "accepted";
    };
    const shape = { kind: "shape" as const, shape: "rect" as const };
    expect(
      rejected(
        records([
          {
            id: "missing-target",
            content: shape,
            target: { kind: "node", world: worldId("atlas"), id: nodeId("missing") },
          },
        ]),
      ),
    ).toBe("presentation");
    expect(
      rejected(
        records([
          {
            id: "missing-space",
            content: shape,
            space: { kind: "object-local", world: worldId("atlas"), node: nodeId("missing") },
          },
        ]),
      ),
    ).toBe("presentation");
    expect(
      rejected(
        records([
          {
            id: "foreign",
            content: shape,
            interaction: {
              id: "foreign-hit",
              action: "edit",
              priority: 1,
              target: { kind: "node", world: worldId("other"), id: nodeId("specimen") },
            },
          },
        ]),
      ),
    ).toBe("presentation");
    expect(
      rejected(
        records([
          {
            id: "missing-representation",
            content: shape,
            representations: [
              {
                id: "detail",
                min: 1,
                max: 2,
                interaction: {
                  id: "detail-hit",
                  action: "edit",
                  priority: 1,
                  target: target("missing"),
                },
              },
            ],
          },
        ]),
      ),
    ).toBe("presentation");
  });

  test("observation-only accessibility cannot advertise an action", () => {
    const frame = compilePresentation(
      records([
        text("observed", "OBSERVED", {
          accessibility: { role: "button", label: "Open source", action: "edit" },
        }),
      ]),
      context(),
    );
    if (frame instanceof PresentationRejected) throw frame;
    expect(frame.accessibility[0]?.action).toBeUndefined();
    expect(frame.accessibility[0]?.target).toBeUndefined();
  });

  test("continuity cancels focus on a hidden target", () => {
    const item = text("hidden", "HIDDEN", {
      target: target("specimen"),
      interaction: { id: "select", action: "select", priority: 1, target: target("specimen") },
    });
    const visible = compilePresentation(records([item]), context());
    if (visible instanceof PresentationRejected) throw visible;
    const hidden = compilePresentation(
      records([{ ...item, visibility: { roles: ["secondary"] } }]),
      context(),
    );
    if (hidden instanceof PresentationRejected) throw hidden;
    expect(
      continueFocus(visible, hidden, {
        item: "hidden",
        action: "select",
        target: target("specimen"),
      }),
    ).toEqual({ status: "cancelled", reason: "hidden" });
  });

  test("paint order and clipping use the same local mapping as rendering", () => {
    const bottom = text("bottom", "BOTTOM", {
      at: { x: 0, y: 0 },
      interaction: { id: "bottom-hit", action: "select", priority: 1, target: target("specimen") },
      layer: { scope: "base", order: 1, occlusion: "none" },
    });
    const top = text("top", "TOP", {
      at: { x: 0, y: 0 },
      interaction: { id: "top-hit", action: "select", priority: 1, target: target("marker") },
      layer: { scope: "base", order: 1, occlusion: "none" },
    });
    const ordered = compilePresentation(records([bottom, top]), context());
    if (ordered instanceof PresentationRejected) throw ordered;
    expect(hitTest(ordered, { x: 400, y: 300 })?.item.id).toBe("top");

    const clipped = compilePresentation(
      records([
        text("clipped", "CLIP", {
          at: { x: 0, y: 0 },
          sizing: { kind: "fixed", width: 20, height: 20 },
          clips: [{ shape: "rect", width: 20, height: 20 }],
          interaction: {
            id: "clipped-hit",
            action: "select",
            priority: 1,
            target: target("specimen"),
          },
        }),
      ]),
      context({ lens: { x: 0, y: 0, zoom: 2 } }),
    );
    if (clipped instanceof PresentationRejected) throw clipped;
    expect(hitTest(clipped, { x: 415, y: 300 })?.item.id).toBe("clipped");
    expect(hitTest(clipped, { x: 425, y: 300 })).toBeUndefined();
  });

  test("hit order follows paint order across equal-order layer scopes", () => {
    const item = (id: string, scope: string): PresentationItem =>
      text(id, id, {
        sizing: { kind: "fixed", width: 20, height: 20 },
        at: { x: 0, y: 0 },
        interaction: { id: `${id}-hit`, action: "select", priority: 1, target: target("specimen") },
        layer: { scope, order: 1, occlusion: "none" },
      });
    const first = compilePresentation(records([item("a", "x"), item("b", "y")]), context());
    if (first instanceof PresentationRejected) throw first;
    expect(hitTest(first, { x: 400, y: 300 })?.item.id).toBe("b");
    const second = compilePresentation(records([item("b", "y"), item("a", "x")]), context());
    if (second instanceof PresentationRejected) throw second;
    expect(hitTest(second, { x: 400, y: 300 })?.item.id).toBe("a");
  });

  test("object-local placement carries the full subject transform", () => {
    const rotated = {
      worlds: [
        {
          document,
          poses: [
            {
              id: nodeId("specimen"),
              matrix: { a: 0, b: 2, c: -2, d: 0, tx: 100, ty: 40 },
            },
          ],
        },
      ],
    };
    const frame = compilePresentation(
      records([
        text("local", "LOCAL", {
          at: { x: 10, y: 0 },
          space: { kind: "object-local", world: worldId("atlas"), node: nodeId("specimen") },
        }),
      ]),
      context({ view: rotated, lens: { x: 0, y: 0, zoom: 1 } }),
    );
    if (frame instanceof PresentationRejected) throw frame;
    const item = frame.items[0]!;
    expect(item.matrix).toEqual({
      a: 0,
      b: 2,
      c: -2,
      d: 0,
      tx: 500,
      ty: 360,
    });
    expect(item.screen.x + item.screen.width / 2).toBeCloseTo(500);
    expect(item.screen.y + item.screen.height / 2).toBeCloseTo(360);
  });

  test("closed presentation state rejects writes", async () => {
    let state: PresentationState | undefined;
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const opened = yield* openPresentationState();
          state = opened;
          expect(opened.set("shared", "muted", 1)).toBe(true);
        }),
      ),
    );
    const closed = state!;
    expect(closed.closed()).toBe(true);
    expect(closed.set("local", "late", 1)).toBe(false);
    expect(closed.get("local", "late")).toBeUndefined();
    expect(closed.values()).toEqual({});
  });

  test("audio budget counts and can drop voices", () => {
    const item = text("tone", "TONE", {
      audio: {
        id: "tone-source",
        frequency: 440,
        gain: 0.6,
        durationMs: 100,
        attenuation: "none",
        near: 1,
        far: 2,
        observation: "any",
      },
    });
    const budgeted = (
      levels: readonly (readonly ("decoration" | "label" | "audio" | "animation")[])[],
    ) =>
      compilePresentation(
        records([item], {
          budget: {
            maxItems: 1,
            maxTextGlyphs: 10,
            maxAudioVoices: 0,
            levels: levels.map((drops) => ({
              id: drops.length ? "low" : "full",
              drops,
            })),
          },
        }),
        context(),
      );
    const reduced = budgeted([[], ["audio"]]);
    if (reduced instanceof PresentationRejected) throw reduced;
    expect(reduced.budget.level).toBe("low");
    expect(reduced.budget.audioVoices).toBe(0);
    expect(reduced.budget.over).toBe(false);
    expect(reduced.audio).toHaveLength(0);
    const over = budgeted([[]]);
    if (over instanceof PresentationRejected) throw over;
    expect(over.budget.over).toBe(true);
    expect(over.audio).toHaveLength(0);
    expect(over.budget.audioVoices).toBe(0);

    const capped = compilePresentation(
      records(
        [
          item,
          { ...item, id: "tone-b", audio: { ...item.audio!, id: "tone-b" } },
          { ...item, id: "tone-c", audio: { ...item.audio!, id: "tone-c" } },
        ],
        {
          budget: {
            maxItems: 3,
            maxTextGlyphs: 30,
            maxAudioVoices: 2,
            levels: [{ id: "full", drops: [] }],
          },
        },
      ),
      context(),
    );
    if (capped instanceof PresentationRejected) throw capped;
    expect(capped.audio).toHaveLength(2);
    expect(capped.budget.audioVoices).toBe(2);
    expect(capped.budget.over).toBe(true);
  });

  test("a repeated pulse retires the loop that held the same voice id", async () => {
    const parameter = () => ({
      value: 0,
      setValueAtTime() {},
      linearRampToValueAtTime() {},
      exponentialRampToValueAtTime() {},
      setTargetAtTime() {},
    });
    const oscillators: {
      disconnected: boolean;
      stops: number;
      onended: (() => void) | undefined;
    }[] = [];
    class FakeContext {
      state = "running";
      currentTime = 1;
      destination = {};
      resume() {
        return Promise.resolve();
      }
      close() {
        this.state = "closed";
        return Promise.resolve();
      }
      createOscillator() {
        const voice: (typeof oscillators)[number] = {
          disconnected: false,
          stops: 0,
          onended: undefined,
        };
        oscillators.push(voice);
        return {
          frequency: parameter(),
          connect: (next: unknown) => next,
          start() {},
          stop() {
            voice.stops++;
          },
          disconnect() {
            voice.disconnected = true;
          },
          set onended(value: (() => void) | undefined) {
            voice.onended = value;
          },
        };
      }
      createGain() {
        return { gain: parameter(), connect: (next: unknown) => next, disconnect() {} };
      }
    }
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, "AudioContext");
    Object.defineProperty(globalThis, "AudioContext", {
      configurable: true,
      value: FakeContext,
    });
    try {
      const device = webAudioPresentationDevice(2);
      device.unlock();
      const plan = {
        id: "emitter:audio",
        item: "emitter",
        position: { x: 0, y: 0 },
        frequency: 440,
        gain: 0.5,
        durationMs: 100,
        loop: true,
        observation: "any" as const,
      };
      device.apply([plan]);
      device.pulse(plan);
      expect(oscillators).toHaveLength(2);
      expect(oscillators[0]?.stops).toBeGreaterThan(0);
      await Effect.runPromise(device.close);
      expect(oscillators[1]?.stops).toBeGreaterThan(0);
    } finally {
      if (descriptor) Object.defineProperty(globalThis, "AudioContext", descriptor);
      else Reflect.deleteProperty(globalThis, "AudioContext");
    }
  });

  test("persisted presentation targets are validated when the World opens", () => {
    const rejected = WorldExecution.open([
      {
        ...document,
        presentations: records([
          {
            id: "foreign",
            content: { kind: "shape", shape: "rect" },
            target: { kind: "node", world: worldId("other"), id: nodeId("ghost") },
          },
        ]),
      },
    ]);
    expect(rejected).toBeInstanceOf(WorldRejected);
    if (rejected instanceof WorldRejected) expect(rejected.reason).toBe("presentation");
    const valid = WorldExecution.open([
      { ...document, presentations: records([text("caption", "CAPTION")]) },
    ]);
    expect(valid).toBeInstanceOf(WorldExecution);
  });

  test("World v2 without presentation records still decodes", () => {
    const text = JSON.stringify(emptyWorld("legacy-atlas"));
    const restored = readWorld(text);
    expect(restored instanceof WorldRejected).toBe(false);
    if (restored instanceof WorldRejected) return;
    expect(restored.presentations).toBeUndefined();
  });
});
