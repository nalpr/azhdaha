/**
 * The one door into the real final-beast engine: vendored unmodified from nalpr/final-beast
 * (commit in ../vendor/FINAL_BEAST_COMMIT, every file checked by vendor/final-beast.sha256).
 * Nothing else in src/ imports the vendor tree; tools/catalog.ts maps every name below.
 * Most names come from the renderer-free surface (src/headless.ts). Physics, signals,
 * collision queries, Lens math, World navigation and the Web Audio device are documented
 * capabilities that headless.ts does not re-export (see FRICTION.md), so they come from
 * their own modules here.
 */
// ids
export { definitionId, definitionVersion, instanceId, nodeId, worldId, areaId } from "../vendor/final-beast/src/headless";
// World documents + headless execution + checkpoints
export { emptyWorld, readWorld, writeWorld, WorldRejected, type WorldDocument } from "../vendor/final-beast/src/headless";
export { WorldExecution, checkpoint } from "../vendor/final-beast/src/headless";
export { transformAt } from "../vendor/final-beast/src/headless";
export { constructionPoint, type ConstructionEdit } from "../vendor/final-beast/src/headless";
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
// fixed-step physical trials: motors, fluids, sensors, materials, joints, fracture (not in headless.ts)
export { compilePhysical, startPhysicalTrial, checkpointPhysical, type PhysicalDefinition, type PhysicalSample, type PhysicalCommand } from "../vendor/final-beast/src/physics";
// typed signals delivered on our clock (not in headless.ts)
export { compileSignals, openSignalNetwork, signalPoint, type SignalDelivery } from "../vendor/final-beast/src/signal";
// collision queries: rays against placed colliders (not in headless.ts)
export { compileColliders } from "../vendor/final-beast/src/collision-geometry";
export { openNapeCollisionQueries } from "../vendor/final-beast/src/collision-nape";
// Lens math (Fit / project / place) and World navigation with exact Return (Pixi-native)
export { fitLens, projectLens, unprojectLens, type Lens } from "../vendor/final-beast/src/lens";
export { WorldNavigation, ENTRY_COVERAGE, type WorldScene } from "../vendor/final-beast/src/world-navigation";
export type { CameraPort } from "../vendor/final-beast/src/world";
// Web Audio presentation device (note voices)
export { webAudioPresentationDevice } from "../vendor/final-beast/src/presentation-webaudio";
