# FRICTION: final-beast@3c6cea7 (0.1.0), as met while building Azhdaha

## Upgrade a0b996f → 3c6cea7 (33 commits): which gaps closed
- **Fixed:** "`headless.ts` omits physics/signal/collision". The new `runtime` entry exports collision, motion, physics and signal, so `src/engine-runtime.ts` now imports one entry instead of four modules.
- **Partly:** lens, world-navigation and `CameraPort` now have a public entry (`browser`), but see 1 below.
- **Unchanged:** a busy signal route still rejects (no queue) · there's no joint-cut command · there's no `openPhysicalTrial` helper · semantic queries have no path ordering · a sensor `begin` fires at tick 0 for reusable members · `fracture` is polygon-only and runtime-only · `WorldNavigation` entrances still require a text label with a fixed style · zoom takes a sign-only delta · behavior playback is on the wall clock while physics is fixed-step · the reusable `grant` / instance-grant errors still give no hint · Areas can't follow nodes · `AudioPlanEntry` still needs a cast for a plain pulse.

## New friction (round 2)
1. **The `browser` entry has no audio-free door.** It re-exports `media-howler` (which needs `howler`, an optional peer) and the Web Audio adapters next to lens and world-navigation. Importing lens from it breaks the typecheck without howler and drags audio code into the bundle, so we import `lens`, `world-navigation`, `world` and `presentation-webaudio` modules directly.
2. **Motion blocking rejects the step after a clip.** Once a glide is clipped against a wall, the next step (same velocity, pushing into the wall) is rejected as `endpoint-penetration` instead of clipping to zero. HUNT stops the glide at the first obstruction and steps one at a time (`session.step()`), because `advance()` would hit the rejection mid-batch.
3. **Simulation commit needs a hand-built binding.** A plain `compileSimulation` session has no default way to publish state into a World. You have to write `prepare: (s) => checkpoint(...).replace(doc)` yourself (motion has `motionBinding`, generic simulations don't).
4. **The resources `transform` semantics are terse.** `conserve` is checked per item across consume/produce, `losses` must be listed even when empty, and the rejection only says `conservation` with a subject, not what was short.
5. **`gridOccupancy` has no notion of fixed cells.** Walls have to be modelled as occupants, which also makes them count as a component.
6. **Effect scopes leak into app code.** Simulation and motion sessions are scoped Effects, and a game loop needs `Scope.make` / `Scope.provide` / `Scope.close` boilerplate per session.
7. **Generated docs are good but not linked from the entry points.** `docs/generated/api.json` lists entries, but nothing says which entry is startup-safe and which pulls nape or howler.
