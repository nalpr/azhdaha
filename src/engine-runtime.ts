/**
 * The second door: final-beast's optional `runtime` entry (fixed-step physics, typed signals,
 * collision queries). Only levels that need it import this file, so nape and the physics
 * runtime arrive in their own lazily loaded chunk, never in the startup graph.
 */
export { compilePhysical, startPhysicalTrial, checkpointPhysical, type PhysicalDefinition, type PhysicalSample, type PhysicalCommand } from "../vendor/final-beast/src/runtime";
export { compileSignals, openSignalNetwork, signalPoint, type SignalDelivery } from "../vendor/final-beast/src/runtime";
export { compileColliders } from "../vendor/final-beast/src/runtime";
export { openNapeCollisionQueries } from "../vendor/final-beast/src/runtime";
export { compileMotionSimulation, motionBinding, stageBlockingMove, MotionCollisionRejected, type MotionState, type BlockingMotion } from "../vendor/final-beast/src/runtime";
