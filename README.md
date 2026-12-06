# ⬡ AZHDAHA — build, wake and tame a neon dragon

**Play:** https://nalpr.github.io/azhdaha/ · phone first (portrait), works on desktop · no words, no sign-in.

*Azhdaha* (اژدها) is Persian for dragon. Under a ruined cyber shrine lies the bones of one.
You **build** its spine, **bind** its stars, learn its **heartbeat**, free its **breath**,
open its **veins**, **hatch** its three eggs in their hidden chambers, and finally **unleash** it
into the sky. Seven levels, each one decided by a different part of the
[final-beast](https://github.com/nalpr/final-beast) engine. The engine is vendored unmodified at
`a0b996f` and checked by sha256.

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
| 7 | **UNLEASH** | Give the drake as many wings as eggs you hatched, break its chain-lock, then ROAR | A **reusable construction** where wings are a repeat count set by a reviewed `parameters` edit. The engine refuses to move a managed member (reason `reusable`), so you have to **detach** it first. The heart's timeline then drives impulses into a trial with **breakable distance joints**, and you need 3 breaks plus the sky sensor. |

Progress is itself a final-beast **World document**: one node per scale, persisted with `writeWorld`/`readWorld` and read back by a semantic query.

## USED (every one of these decides something in play)

Authoring.reviewed + grant (instance grants too) · WorldExecution / checkpoint · World documents (emptyWorld, readWorld, writeWorld, WorldRejected) · attachment relationships · Areas (area-target `within`) · semantic queries (within, connected, identity, target kind, axis order) · liveSelection · collective tool · reusable constructions (instantiate, repeat, parameters, detach, managed-member refusal) · paths (makePath, constructionPoint, reviewed path edits) · behavior timeline (compileBehavior, makeBehaviorTimeline, startPlayback, cue conditions, CueOutcome) · physics trials (motor, weld, distance joints with breakUnderForce, fluid, sensor, materials, fracture, impulses, checkpointPhysical) · signals (compileSignals, openSignalNetwork, signalPoint) · collision rays (compileColliders, openNapeCollisionQueries) · Lens math (fitLens, projectLens, unprojectLens) · WorldNavigation (ENTRY_COVERAGE, WorldScene, CameraPort) · webAudioPresentationDevice.

**Gohar left these unused, and here they decide play:** behavior timeline, collective tool, fluid/motor/fracture/sensors, collision rays, World navigation, Lens math, Web Audio device, Areas, reviewed path edits, reusable detach.

The full generated map is in [CATALOG.md](CATALOG.md) / [catalog/catalog.json](catalog/catalog.json), and as a page at [/map/](https://nalpr.github.io/azhdaha/map/). It covers 54 of 897 exports through the one door `src/engine.ts` (38 of 493 runtime values).

## AVAILABLE, NOT USED (room to grow)

autonomy (perception/planning/contracts) · operations / resources / operational-query · connection · presentation (expressive presentation, Pixi/DOM presenters) · runtime-phase · constraints / dependency-evaluation / translation equations · motion / motion-blocking · grid-occupancy · connected-surface · surface · repetition editing tools · attachment-tool and grab feedback · selection capture/resolve · semantic-focus / spatial-focus · simulation · texture assets · the Naval example.

## MISSING, SO WE MADE OUR OWN

* **Touch gestures and pinch.** `src/kit/stage.ts` does pointer-event routing, 44px+ hit targets, two-finger pinch and wheel.
* **Wordless coach.** `src/kit/coach.ts` has the ghost fingertip, feelings and celebrations.
* **Physical trial helper.** `src/models/base.ts` provides `openTrial` (scope, step, settled, checkpoint).
* **Timeline-locked physics.** In UNLEASH, simulation steps wait for behavior cues, so every device flies the same drake.
* **A cyber vector kit.** Glow, tube, glass hex and icons, drawn in Pixi with no images.
* **Approach meter.** A rim fills as a portal nears `ENTRY_COVERAGE`.
* **Burn/spent embers.** These handle embers bouncing forever on elastic walls.

Details are in [FRICTION.md](FRICTION.md).

## Develop

```
bun install
bun run verify     # typecheck + model tests + catalog fresh + build + vendor sha256
bun run dev        # http://localhost:3720
node tools/proof.mjs   # headless play of all 7 levels at 390×844, 360×640 (touch) and desktop
```
