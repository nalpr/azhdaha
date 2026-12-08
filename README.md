# ⬡ AZHDAHA — build, wake and tame a neon dragon

**Play:** https://nalpr.github.io/azhdaha/ · phone first (portrait), works on desktop · no words, no sign-in.

*Azhdaha* (اژدها) is Persian for dragon. Under a ruined cyber shrine lies the bones of one.
You **build** its spine, **bind** its stars, learn its **heartbeat**, free its **breath**,
open its **veins**, **hatch** its three eggs in their hidden chambers, heap its **hoard**, **forge** its
scales, warm its **brood**, teach it to **hunt**, and finally **unleash** it into the sky. Eleven levels,
each one decided by a different part of the [final-beast](https://github.com/nalpr/final-beast) engine.
Win all eleven and the **prize** opens: the awakened dragon flies the shrine, shaped by your choices.
The engine is vendored unmodified at `3c6cea7` (0.1.0) and checked by sha256.

## How to play (without words)

* A **ghost fingertip** shows the gesture. It might be a drag, a tap, or two fingers pinching. Copy it.
* A **cyan hex** is something you can touch. The **big hex button** at the bottom is the level's verb: play, fire, spark or roar.
* When something goes wrong, the thing that suffered shows a sad glyph, and the ghost replays **the fix** on the right control.
* A win lights a **scale** in the top bar. Your scales are saved, so close the tab and they're still there.
* ↩ takes you home. ⟲ restarts the level.

## Levels

| # | Level | You… | The engine decides it with |
|---|---|---|---|
| 1 | **SPINE** | Drag five vertebrae onto the glowing socket, then carry the skull into the altar | An `attach` relationship snaps socket to socket. A `connected` semantic query counts the family, and an **Area** `within` query counts what is in the altar. |
| 2 | **BIND** | Turn ⟲⟳ and grow ± the seven stars, then drag them into the sigil | **Collective tool** (`openCollectiveTool`: discover → preflight → preview → confirm). The sigil frame isn't in the grant, so the tool reports it *unavailable*. A `within` query checks the binding. |
| 3 | **HEART** | Listen to the dragon's 4-beat call and light the same runes | **Behavior timeline**. `compileBehavior` + `startPlayback` with cue conditions; the cue outcomes the engine fires are what get judged. |
| 4 | **BREATH** | Aim the head (a servo **motor** joint) and fire embers past the **mist** into three seals | **Physics**: the motor, a **fluid** shape that drowns embers, elastic **material** walls for bank shots, **sensors** on the seals, and runtime `fracture`. |
| 5 | **VEIN** | Bend two handles so the vein dodges the firewalls, then spark it | A **reviewed path edit** (grant → preview → confirm). **Collision rays** (`compileColliders` + nape queries) find any burning firewall. A typed **signal** (`openSignalNetwork`, `signalPoint`) has to reach the gate. |
| 6 | **LAIR** | Spread two fingers on a chamber to *approach* and enter it. Tap the egg, then pinch out to come back. Do it three times. | **World navigation** (`WorldNavigation` with our camera port). Entrances open only at `ENTRY_COVERAGE`, a tap never navigates (it just focuses, via `fitLens`), and Return lands on the exact entry Lens, which is checked. Hatching commits a sigil into the lair World. |
| 7 | **HOARD** | Drag six relics into the dragon's hoard so they fill the 6×4 heap as one pile | **Grid occupancy** (`gridOccupancy`): every drop is judged against the occupancy map, cave walls included. An overlap is refused (`occupied`, with the cell), and the win is 24 filled cells in **one connected component**. |
| 8 | **FORGE** | Tap ore veins to load the crucible, then fire to forge a scale. Forge three. | **Resources** (`stageResources`): each strike is one `transform` that must **conserve** essence (3 in, 1 scale out). A short load is refused (`conservation`), and the shrine's bone vein is read-only (`access`). Stock is the ledger's `availableQuanta`. |
| 9 | **BROOD** | Place two heat runes in the 5×5 nest and breathe | A **compiled simulation** (`compileSimulation` + `startSimulationSession`): 48 fixed steps of heat diffusion, then one **commit** through the World checkpoint turns warm eggs into `warm-egg` nodes, and a semantic query counts them. A cold egg gets you a ghost showing a working pair. |
| 10 | **HUNT** | Flick the hatchling to glide through the cave and catch the ember moth | **Motion + motion blocking** (`compileMotionSimulation`, `stageBlockingMove`): each glide is a fixed-step motion session swept against the rock by the nape collision runtime. The aim line is the engine's own clipped preview. A blocked glide is **never committed**, so the drake snaps back, and the ghost flicks the next clean hop. |
| 11 | **UNLEASH** | Give the drake as many wings as eggs you hatched, break its chain-lock, then ROAR | A **reusable construction** where wings are a repeat count set by a reviewed `parameters` edit. The engine refuses to move a managed member (reason `reusable`), so you have to **detach** it first. The heart's timeline then drives impulses into a trial with **breakable distance joints**, and you need 3 breaks plus the sky sensor. |

### THE PRIZE (after level 11)
The awakened dragon flies the shrine. The flight line is an engine **path** (`makePath`, Catmull-Rom → cubic segments) through all eleven sigils, and the camera is the engine's **Lens** (`fitLens`, smoothed every frame) chasing the head. The dragon is built from the choices saved in the progress World: crest colour (first egg hatched in LAIR), scale ore (FORGE), chest runes (BROOD) and the first relic's gem (HOARD). It ends with a **dragon seal** card. Tap ⤓ to save it as a PNG. After that, a gold seal by the skull on the home screen is the **trophy hall**: tap it to fly again.

Progress is itself a final-beast **World document**: one node per scale, persisted with `writeWorld`/`readWorld` and read back by a semantic query.

## USED (every one of these decides something in play)

grid occupancy (gridOccupancy, Cell, components) · resources (stageResources, catalog/ledger/access schemas, ResourceRejected, availableQuanta) · simulation sessions (compileSimulation, startSimulationSession, SimulationRejected) · motion (compileMotionSimulation, motionBinding) and motion blocking (stageBlockingMove, MotionCollisionRejected) · Authoring.reviewed + grant (instance grants too) · WorldExecution / checkpoint · World documents (emptyWorld, readWorld, writeWorld, WorldRejected) · attachment relationships · Areas (area-target `within`) · semantic queries (within, connected, identity, target kind, axis order) · liveSelection · collective tool · reusable constructions (instantiate, repeat, parameters, detach, managed-member refusal) · paths (makePath, constructionPoint, reviewed path edits) · behavior timeline (compileBehavior, makeBehaviorTimeline, startPlayback, cue conditions, CueOutcome) · physics trials (motor, weld, distance joints with breakUnderForce, fluid, sensor, materials, fracture, impulses, checkpointPhysical) · signals (compileSignals, openSignalNetwork, signalPoint) · collision rays (compileColliders, openNapeCollisionQueries) · Lens math (fitLens, projectLens, unprojectLens) · WorldNavigation (ENTRY_COVERAGE, WorldScene, CameraPort) · webAudioPresentationDevice.

**Gohar left these unused, and here they decide play:** behavior timeline, collective tool, fluid/motor/fracture/sensors, collision rays, World navigation, Lens math, Web Audio device, Areas, reviewed path edits, reusable detach.

The full generated map is in [CATALOG.md](CATALOG.md) / [catalog/catalog.json](catalog/catalog.json), and as a page at [/map/](https://nalpr.github.io/azhdaha/map/). It covers 68 (+5 partly) of 928 exports through two doors: `src/engine.ts` (headless, at startup) and `src/engine-runtime.ts` (the `runtime` entry: physics, signals, collision and motion, loaded lazily with the levels that need them). That is 53 of 511 runtime values.

## AVAILABLE, NOT USED (room to grow)

autonomy (perception/planning/contracts) · operations / operational-query · connection · presentation (expressive presentation, Pixi/DOM presenters) · media contracts and the Howler/image/video adapters · runtime-phase · constraints / dependency-evaluation / translation equations · connected-surface · surface · repetition editing tools · attachment-tool and grab feedback · selection capture/resolve · semantic-focus / spatial-focus · gesture · service / Effect HttpServer · texture assets · the Naval example and its audio. That audio is deliberately not used: Azhdaha keeps its own sound.

## MISSING, SO WE MADE OUR OWN

* **Touch gestures and pinch.** `src/kit/stage.ts` does pointer-event routing, 44px+ hit targets, two-finger pinch and wheel.
* **Wordless coach.** `src/kit/coach.ts` has the ghost fingertip, feelings and celebrations.
* **Physical trial helper.** `src/models/base.ts` provides `openTrial` (scope, step, settled, checkpoint).
* **Timeline-locked physics.** In UNLEASH, simulation steps wait for behavior cues, so every device flies the same drake.
* **A cyber vector kit.** Glow, tube, glass hex and icons, drawn in Pixi with no images.
* **Approach meter.** A rim fills as a portal nears `ENTRY_COVERAGE`.
* **Phone audio unlock.** `src/kit/audio.ts` resumes the Web Audio device on pointerup/touchend/click/keydown and keeps retrying until it is running. It sets `navigator.audioSession` to playback and plays a silent `playsinline` clip so iOS plays with the ringer switch off, and it resumes on `visibilitychange`.
* **Prize director.** `src/prize.ts` handles the flight timeline, the Lens chase, the trait-built dragon and the seal export (`renderer.extract` → PNG download).
* **Burn/spent embers.** These handle embers bouncing forever on elastic walls.

Details are in [FRICTION.md](FRICTION.md).

## Performance (390×844 at dpr 3, CPU throttled 4×, `tools/perf.mjs`)

| | before (a0b996f build) | after |
|---|---|---|
| FPS while playing | 2.3–3.2 | 16–24 (LAIR 12, swiftshader software GL) |
| Long tasks | up to 2 per level, max 134 ms | 0 on all 11 levels |
| Time to interactive | 1.6–2.2 s | 0.70–1.47 s |
| JS at startup | 1.85 MB (502 KB gzip), one file | 813 KB (266 KB gzip). Levels and the physics runtime are lazy chunks. |

Causes fixed: eight stacked alpha circles per glow (now one cached radial texture) · a full-screen backdrop with ~280 scanlines redrawn as vectors (now painted once into a texture) · MSAA · tubes and the heart grid rebuilt every frame (now memoised by a key, and the heart's 16 cells are prebuilt) · a semantic query every frame in LAIR (cached per World revision) · a stencil mask (now a rect scissor) · one 1.85 MB bundle (now code-split).

## Develop

```
bun install
bun run verify     # typecheck + model tests + catalog fresh + build + vendor sha256
bun run dev        # http://localhost:3720
node tools/proof.mjs   # headless play of all 11 levels + the prize at 390×844, 360×640 (touch) and desktop
```
