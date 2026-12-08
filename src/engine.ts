/**
 * The one door into the real final-beast engine: vendored unmodified from nalpr/final-beast
 * (commit in ../vendor/FINAL_BEAST_COMMIT, every file checked by vendor/final-beast.sha256).
 * Nothing else in src/ imports the vendor tree; tools/catalog.ts maps every name below.
 * Since final-beast 0.1.0 every name comes from one of its three public entries:
 * `headless` (World, authoring, queries, behavior), `runtime` (physics, signals, collision)
 * and — for Lens and World navigation only — their own modules, because the `browser`
 * entry also re-exports the Howler and Web Audio adapters and Azhdaha ships no audio.
 */
// ids
export { definitionId, definitionVersion, instanceId, nodeId, worldId, areaId } from "../vendor/final-beast/src/headless";
// World documents + headless execution + checkpoints
export { emptyWorld, readWorld, writeWorld, WorldRejected, type WorldDocument } from "../vendor/final-beast/src/headless";
export { WorldExecution, checkpoint } from "../vendor/final-beast/src/headless";
export { transformAt } from "../vendor/final-beast/src/headless";
export { constructionPoint, stageConstruction, type ConstructionEdit } from "../vendor/final-beast/src/headless";
// reviewed authoring (grant-bound preview → confirm)
export { Authoring, grant } from "../vendor/final-beast/src/headless";
// semantic queries + selections (wins are read from these)
export { readSemanticView, compileSemanticQuery, liveSelection } from "../vendor/final-beast/src/headless";
// collective move / rotate / scale (discover → preflight → preview → confirm)
export { openCollectiveTool } from "../vendor/final-beast/src/headless";
// reusable constructions: parameters, detach
export { type ReusableDefinition } from "../vendor/final-beast/src/headless";
// paths
export { makePath, type PathSpec } from "../vendor/final-beast/src/headless";
// behavior timelines (scoped cue playback with conditions)
export { compileBehavior, makeBehaviorTimeline, startPlayback, type CueOutcome } from "../vendor/final-beast/src/headless";
// Lens math (Fit / project / place) and World navigation with exact Return (Pixi-native)
export { fitLens, projectLens, unprojectLens, type Lens } from "../vendor/final-beast/src/lens";
export { WorldNavigation, ENTRY_COVERAGE, type WorldScene } from "../vendor/final-beast/src/world-navigation";
export type { CameraPort } from "../vendor/final-beast/src/world";
// Web Audio presentation device (note voices) — its own module, so the Howler adapter never enters the bundle
export { webAudioPresentationDevice } from "../vendor/final-beast/src/presentation-webaudio";
// grid occupancy (four-neighbour cells, owner per cell, connected components)
export { gridOccupancy, type Cell } from "../vendor/final-beast/src/headless";
// resource ledgers: catalog, stores, access rights, conserving transforms
export { stageResources, ResourceCatalogSchema, ResourceLedgerSchema, ResourceAccessSchema, ResourceRejected, availableQuanta, type ResourceLedger } from "../vendor/final-beast/src/headless";
// deterministic fixed-step simulation sessions, committed through a checkpoint
export { compileSimulation, startSimulationSession, SimulationRejected } from "../vendor/final-beast/src/headless";
