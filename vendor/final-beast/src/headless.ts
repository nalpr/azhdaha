/**
 * Renderer-free capability surface. Browser adapters, scene graphs and
 * examples are deliberately absent; this entry must bundle in a headless
 * runtime without PixiJS or DOM modules.
 */
export * from "./contracts";
export * from "./json";
export * from "./world-document";
export * from "./construction-parameters";
export * from "./constraints";
export * from "./spatial-affine";
export * from "./path-geometry";
export * from "./path-run";
export * from "./reusable-construction";
export * from "./world-construction";
export * from "./world-execution";
export * from "./authoring";
export * from "./authoring-review";
export * from "./areas";
export * from "./presentation";
export * from "./connection";
export * from "./attachment";
export * from "./grid-occupancy";
export * from "./lens";
export * from "./world-document-controls";
export * from "./media";
export * from "./simulation";
export * from "./behavior";
export * from "./observation";
export * from "./semantic-focus";
export * from "./navigation-chart";
export * from "./semantic-query";
export * from "./selection";
export * from "./collective-transform";
export {
  openCollectiveTool,
  type CollectiveCapability,
  type CollectiveHandle,
} from "./spatial-tool";
export * from "./relationship-participants";
export * from "./dependency-evaluation";
export * from "./feedback";
export * from "./resources";
export * from "./operation-contracts";
export * from "./operations";
export {
  OperationalQuerySchema,
  operationalResultMatches,
  type OperationalMember,
  type OperationalResult,
} from "./operational-query";
export * from "./autonomy";
export * from "./autonomy-contracts";
export { autonomyStrategies, type StrategyBinding } from "./autonomy-planning";
export type { Belief, ObservationEvidence } from "./autonomy-perception";
