# Final Beast

A programmable spatial World foundation. Authored records, constraint solving and committed World authority are renderer-independent; PixiJS projects them; XState coordinates interaction lifecycles; Effect owns scoped dependencies, resources and the local service boundary; Effect UI hosts the spatially situated native controls.

The production surface is a personal World. The sole shipped example is the opening fifteen minutes of Naval Ravikant's [How to Get Rich](https://nav.al/rich), presented as one spatial reading and listening World. Transcript, original audio, waveform and notes are situated together.

## Stack

| Layer | Pin and role |
|---|---|
| Runtime | Bun 1.4.5, pinned in `mise.toml` and `packageManager` |
| Effects and service | `effect@4.2.0`: Schema, scoped runtimes, typed failures, HttpApi, typed client |
| UI | `effect/ui` and `effect/ui/html` from `effect@4.2.0`; native DOM controls over one Pixi canvas |
| Spatial rendering | `pixi.js@8.23.0`; the production World canvas is a scoped Effect UI mount |
| Naval media | `howler@2.2.4`; one scoped stream backed by ranged HTML5 audio and offline peak/RMS peaks |
| Interaction | `xstate@6.0.0-beta.8` and `@xstate/effect@1.0.0-beta.4` |
| Verification | `@xstate/test@2.0.0-beta.5` deterministic model paths; Effect TestClock, TestSchema and HttpApiTest under `bun test` |
| Physics | optional `@newkrok/nape-js@3.43.5`, never in the service or startup graph |
| Compiler and tools | `@effect/tsgo@0.74.4`, `tsrs@7.1.0-beta.tsrs8`, Oxlint and Oxfmt |

The service is one local Bun process. It serves the built browser and a shared HttpApi contract. The browser receives committed documents, keeps detached previews local and confirms only through the service. Filesystem access, save, authority and review tickets stay in the service.

## Run

```sh
mise install
bun install --frozen-lockfile
bun run build
FINAL_BEAST_WORLD=/path/to/world.json bun server/main.ts
```

`FINAL_BEAST_WORLD` defaults to `~/.local/state/final-beast/world.json`. The default is an empty personal World until the file is saved; a missing file is not written implicitly. The service listens on `127.0.0.1:4100` unless `FINAL_BEAST_HOST` or `FINAL_BEAST_PORT` is set. `bun run dev` starts the same service without a rebuild. `FINAL_BEAST_DIST` can point at an isolated build output for review without replacing the running service's `dist`.

Open the printed URL. The canvas is the World. Select an object for a contextual card; drag it to preview a move; review and confirm to commit; Save writes the portable file. `X-ray` reveals authored Areas, Entrances, node roles and the current Lens facts. An Entrance marker opens its destination World; the temporary return chip restores the previous Lens. There is no permanent side panel, page navigation or generic property inspector.

## The Naval Example

See the [review scenario and screenshot gallery](docs/naval/README.md) for the walkthrough and how to refresh the captures.

`examples/naval/seed.json` is the sole shipped example. It carries the complete 51-section hierarchy of *How to Get Rich* — 1,203 paragraphs in publication order — plus the original five claims, AI interpretations and relationships for a later annotation layer. Create a writable copy without replacing an existing save:

```sh
world="${XDG_STATE_HOME:-$HOME/.local/state}/final-beast/naval.world.json"
mkdir -p "$(dirname "$world")"
if [ ! -e "$world" ] && [ ! -L "$world" ]; then
  (set -C; cat examples/naval/seed.json > "$world")
fi
bun run build
FINAL_BEAST_WORLD="$world" \
FINAL_BEAST_NAVAL_TRANSCRIPT=/path/to/rich.txt \
FINAL_BEAST_NAVAL_HTML=/path/to/rich.html \
FINAL_BEAST_NAVAL_AUDIO=/path/to/Naval-Ep53.mp3 \
FINAL_BEAST_NAVAL_ANALYSIS_DIR=/path/to/audio-intel \
  bun server/main.ts
```

Open `/naval/`. Start from the fifteen-minute waveform or jump to the wealth passage. Text, waveform, and controls share the Lens scale. Wheel zooms; drag the exposed canvas to pan. With a Lens focused, `PageUp`/`PageDown` pan and `Home` returns to its opening. Zooming out replaces paragraphs with chapter landmarks.

Drag the waveform to inspect silently, or turn on **Audible scrub** to audition temporarily. **Play** starts at the selected time, **Resume** continues from the transport, and **Replay sentence** plays a reviewed interval once. Middle-button drag or `Space`+drag pans the Lens even over text or controls. Naval’s Auto policy allows only vertical panning at reading scale and free movement when zoomed out; each Lens can override it. Extracted Lenses keep independent cameras and return trails. Reader marks and reviewed personal highlights go through **Save World**.

Audio Intel produces temporal data offline. `FINAL_BEAST_NAVAL_ANALYSIS_DIR` is optional and points to `naval-rich-transcript.json` and `naval-rich-alignment.json`. The service validates those exports and the checked-in waveform, sentence candidates, and review records against their source revisions. Only reviewed intervals drive published-passage follow. See the [Naval review and coverage notes](docs/naval/README.md).

Regenerate the checked-in reading seed with `FINAL_BEAST_NAVAL_HTML=/path/to/rich.html bun examples/naval/build.ts`.

## Portable World

The file is a versioned envelope:

```json
{
  "version": 1,
  "worlds": [{ "version": 2, "id": "personal", "...": "unchanged World v2 documents" }]
}
```

World v2 remains the authored structural contract. The envelope adds portability across multiple Worlds without changing existing documents. Save is atomic: a private temp file, `fsync`, validation and rename. The current session refuses to overwrite a destination changed outside it; Save a Copy is no-clobber. Review tickets, drafts, runtime handles and derived projections are never persisted. Reopen validates the whole envelope and starts a fresh authority.

The local service owns committed state; the browser owns previews, camera, focus, native selections and detached comparison work. One SSE signal invalidates the committed read; clients refetch through the typed HttpApi read rather than applying patches. Exact review tickets stay in the service and are consumed once.

## Architecture

| Area | Responsibility |
|---|---|
| **Contracts** | Effect Schema owns World v2, material and portable envelopes, authoring edits, grants and typed failures. |
| **Computation** | Renderer-free affine math, constraints, paths, reusable definitions, simulation and presentation compilation. |
| **Construction** | `world-construction.ts` stages edits into a detached construction and validates hierarchy, transforms, references and ownership. |
| **Authority** | `world-execution.ts` owns committed snapshots, revisions, allocation floors and publication. |
| **Foundation service** | `src/foundation/session.ts` owns the open file, aggregate session sequence, fixed-grant reviews, exact save and change events. `src/foundation/api.ts` is the shared HttpApi contract. |
| **Browser UI** | `src/foundation/app.ts` hosts the production Effect UI component. `src/foundation/canvas.ts` mounts Pixi and the existing World/XState host, reconciles authored panels, Areas and Entrances, and emits semantic selection and move intents. |
| **World host** | `src/world.ts` owns the interaction lease and XState lifecycle; `src/pixi-world.ts` owns Pixi, camera, pointer capture and scoped teardown. |
| **Presentation** | `presentation.ts`, `presentation-pixi.ts`, `spatial-html.ts` and their adapters remain available for richer native content. |
| **Optional runtime** | Simulation, motion, signals, operations and physics keep their existing contracts and scopes. |

## Verification

```sh
mise run verify            # typecheck, boundary gate, tests, lint, format, production build
mise run typecheck:tsrs    # TSRS lane
mise run verify:collision  # retained Nape query, blocking and observation proofs
bun run verify:boundaries  # headless, service and browser import gates with negative controls
```

`mise run verify` runs the renderer-free suite plus the service/session tests and production build. The moved independent consumers live under `test/delivery-holdout`, `test/sample-routing` and `test/archive-accession`; they use the maintained engine interfaces and no longer depend on the retired example catalog.

### Production browser acceptance

Start with a disposable fixture, build the production bundle, open the isolated Agent Browser session, then run the gate. The gate starts and stops its own service and owns the fixture:

```sh
bun test/foundation.fixture.ts /tmp/opencode/fb-accept/world.json
bun run build
CDP=$(agent-browser --session <session> get cdp-url) \
  bun test/foundation.browser.ts 'http://127.0.0.1:4100/' /tmp/opencode/fb-accept/world.json
```

The journey checks native selection and focus continuity across a Lens update, two consecutive detached drags reviewed and committed without reload, save written to disk, an authored rotated panel and ellipse Area, Entrance destination framing at the camera limit with exact Lens return, the terminal pointer-chord mask and a fresh wheel after it, a one-second held preview with zero pointer writes, X-ray Lens/committed/preview/draft facts, a stale visible preview refused after another client commits, fresh-process reopen with SSE reconnect, ten sequential mount/dispose cycles and an overlapping lifecycle transition. It also asserts there is no conventional editor shell (`aside`, `nav`, tablist or generic input surface) and writes the X-ray screenshots.

The Naval gate owns a disposable copy of the seed and verifies silent and audible scrubbing, reviewed sentence replay, composable Lenses, contextual return, shared spatial scaling, and fresh-process reopen with a reader mark and a personal highlight. Set the source paths before running it:

```sh
CDP=$(agent-browser --session <session> get cdp-url) \
FINAL_BEAST_NAVAL_TRANSCRIPT=/path/to/rich.txt \
FINAL_BEAST_NAVAL_HTML=/path/to/rich.html \
FINAL_BEAST_NAVAL_AUDIO=/path/to/Naval-Ep53.mp3 \
FINAL_BEAST_NAVAL_ANALYSIS_DIR=/path/to/audio-intel \
  bun examples/naval/browser.ts 'http://127.0.0.1:4100/'
```

## Limits

- World v2 is the only supported authored version. V1 is rejected, not migrated.
- The production slice moves authored objects and ships one reading example. The claim graph, AI annotation layer and authoring composers are deferred; their data is retained. General object creation, material acquisition, editing or deleting Example records, and a second example are not implemented.
- The example source routes require explicitly configured local files. The `saves` item identity is metadata, not a source resolver.
- Coverage is partial: the machine transcript stays visible in unresolved spans. Audio review used a model listening to the recording; human verification is outstanding.
- Naval has in-session Lens traversal history. There is no World-edit history, replay, rewind, branching, nonuniform resize, cross-World constraint solving or general path authoring.
- Rendering uses a Pixi canvas per Lens with native DOM overlays. HTML is not interleaved between painted objects.
- Physics remains optional and lazy. Fracture is runtime-only; simulation state is consumer-owned.
- Motion blocking is translation-only. No sliding, depenetration or cross-platform bit-exact physics is claimed.
- The final save identity check and the atomic rename are not one conditional filesystem operation. A local external writer that replaces the destination between them can still be overwritten. First saves and copies use no-clobber creation; the open-file workflow assumes one local writer.
- The retired examples remain historical evidence at their recorded commits. Their removal does not remove an engine capability or the moved independent controls.
