# FRICTION: final-beast@a0b996f, as met while building Azhdaha

## Gohar's 11 gaps (filed against 75938e1): status at a0b996f
Fixed: **none**. Over the 34 commits since 75938e1 (170 files, +32k/−12k), the work went into presentation, connection, resources/operations, operational query, autonomy, lens gestures, runtime-phase, behavior lanes and the Naval example.
- `signal.ts` is unchanged, so a busy route still rejects instead of queueing.
- Physics still has no joint-cut command (you have to rely on breakUnderForce).
- `headless.ts` still doesn't re-export physics, signal or `chooseSnap`.
- There's still no `openPhysicalTrial` helper (we wrote `openTrial`).
- Semantic queries still have no path ordering.

## New friction
1. `headless.ts` also leaves out collision queries, lens, world-navigation, `CameraPort` and the Web Audio device. `src/engine.ts` has to reach into six modules directly.
2. A reusable edit inside `authoring.stageEdits` must **not** carry `grant`, but a direct `apply` needs it. The schema error doesn't say which.
3. `parameters`/`detach` on an instance need an **instance grant** (`grant(world, nodes, perms, [instanceId])`). A node grant alone is refused as authority, with no hint.
4. A sensor `begin` fires spuriously at tick 0 for a body that's a reusable member. We had to confirm "flew" by the body's y position.
5. `fracture` is polygon-only and runtime-only: fragments never reach the World document.
6. The `AudioPlanEntry` type demands presentation fields, so a plain note pulse needs a cast.
7. Areas can't follow nodes. The altar is a fixed region.
8. `WorldNavigation` entrances **require a text label** and paint it in a fixed monospace amber. The rim colours are fixed too. For a wordless game we pass a no-break space. Labels and rim style should be optional and themable.
9. `WorldNavigation.zoom` takes a sign-only `delta`. The camera move is the caller's job, so pinch-around-a-point has to be rebuilt from `unprojectLens`.
10. After entering, the same pinch keeps zooming the chamber. Nothing says "the gesture that entered is spent", so we ignore spread while inside.
11. Behavior playback runs on the wall clock, while physics runs fixed-step. Coupling them deterministically (cue → step) is left to the app.
12. A single cubic path couldn't route around three firewalls. Two quadratic segments joined at a fixed gap did. Path authoring gives no way to see how many control points a route needs.
