# Composing with Final Beast

Use [`src/headless.ts`](../src/headless.ts) from a programmable consumer. The composition root opens authored World v2 documents and gives consumers a `WorldReader`, fixed-grant Authoring ports, or both. Use native Pixi geometry for the presentation. Keep authored intent, view state and the renderer in your consumer.

| Need | Compose these | Working proof |
| --- | --- | --- |
| Read objects, anchors, paths, Areas and relationships | `readSemanticView` and `compileSemanticQuery`. Declare the readable Worlds and any mappings to a common frame. Queries can combine identities, hierarchy, connectivity, capabilities and spatial predicates, then order results. | [Query contracts](../src/semantic-query.test.ts) |
| Keep an ordered cut-list, a live rule, or a saved selection | `captureSelection` fixes ordered exact references; `liveSelection` binds query references while membership changes. Named World selections persist a captured list or query. Specify `binding: "name"` only to follow reuse of a name. | [Selection contracts](../src/selection.test.ts) |
| Stage one or many changes | Use `Authoring.reviewed(grant)` for one World, `reviewedWorlds(grants)` for several. Stage ordinary edits or compile a role-bound operation. `preview` issues a review ticket; `confirm` publishes only that ticket while its bases and dependencies are valid. | [Review contracts](../src/collective-transform.test.ts), [Authored review](../src/publication-integrity.test.ts) |
| Discover and check a collective action | `captureSemanticCollective` takes the result and the **same** evaluated snapshots and mappings; `openCollectiveTool` exposes `discover`, `preflight`, `preview`, `confirm` and `cancel`. Translate, rotate and positive uniform scale use a common frame. The centroid uses normalized direct drivers; followers and references do not vote. | [Collective contracts](../src/collective-transform.test.ts), [Collective contracts](../src/collective-transform.test.ts) |
| Frame and inspect query results | `createObservation(initial, hitTargets, readView)` gives each Lens local state. `frameQuery(query, viewport, { space })` fits all members; add `member` to frame an index in declared order. `inspectQuery` captures exact ordered identities; `semanticSelection()` re-resolves them. | [Lens contracts](../src/observation.test.ts), [Collective contracts](../src/collective-transform.test.ts) |
| Keep a constraint bound to live membership | Bind a named selection to declared local anchor roles with `RelationshipParticipants`. The owner supplies a separate fixed relationship grant. A failed transition reports the attempted members and typed failure while keeping the last valid edge. | [Publication contracts](../src/semantic-publication.test.ts) |
| Compose reusable geometry | Use authored nodes, paths and edges in `ReusableDefinition`. Instantiate exact versions, then set/reset public parameters with `reusable` edits. Exposed placements and `reset-placement` use the same review model. | [Reusable contracts](../src/reusable-construction.test.ts) |
| Attach, align, distribute, snap or reshape a path | Use the `attach`, `arrange`, `revise-relationship`, `path` and `line-end` edit variants. `makePath` measures and samples in explicit spaces. Snap guides are temporary suggestions until a tool commits an edit. | [Construction commands](../src/world-construction.ts), [Path contracts](../src/paths.test.ts), [Path contracts](../src/paths.test.ts) |
| Enter and observe Worlds | Entrances name a destination and initial Lens. Navigation owns the visit stack and exact Lens return; previews and secondary Lenses have no edit or entry authority. | [Navigation](../src/world-navigation.ts), [Authored review](../src/publication-integrity.test.ts) |
| Compose timed or feedback behavior | `compileBehavior` and `startPlayback` run scoped cues. Authored action and condition names resolve once before activation. Playbacks share one serial lane by default; overlapping execution requires an explicit independent-lane claim, and a lane stays held until interrupted work finishes its finalizers. `compileDependencyEvaluation` declares read/write ordering and delayed reads; `openDiscreteFeedback`, `openTemporalFeedback` and `runConvergence` own acceptance policy. Stage a successful structural result through Authoring. | [Feedback authoring](../src/feedback-authoring.test.ts), [Behavior contracts](../src/behavior.test.ts) |
| Simulate motion and optional collision | `compileSimulation` and `startSimulationSession` separate fixed-step runtime from committed snapshots. A lineage-bound `checkpoint` publishes explicitly. Every runtime mutation, including a no-whole-step advance, admits the current base first. Motion goes through the constraint solver; `openNapeCollisionQueries()` supplies bounded translation blocking. | [Simulation contracts](../src/simulation.test.ts), [Motion adapter](../src/motion.ts), [Collision proof](../src/motion-blocking.proof.ts) |
| Run a physical trial | `compilePhysical` binds authored bodies to concrete nodes or exposed reusable anchors. `startPhysicalTrial` opens one private fixed-step `Space`; commands, typed events, fluids, joints and runtime fracture stay in that trial. Steps, advances and fracture all admit the current lineage revision before mutation. `physicalCheckpoint` prepares exact structural edits; only your `WorldCheckpoint` publishes them. | [Physics contracts](../src/physics.test.ts), [Physics contracts](../src/physics.test.ts) |
| Compose typed signals | `compileSignals` validates ports, paths, arrival anchors and explicit cycles. `openSignalNetwork` sends departure-time or live geometry, ingests physical events and query membership, and delivers on your tick. | [Signal contracts](../src/signal.test.ts), [Signal contracts](../src/signal.test.ts) |
| Compose resources and operations | Open an `OperationWorkspace`, issue a fixed scope, preflight and admit a versioned operation, then advance its declared stages. Read progress through the shared semantic query interface. | [Resource contracts](../src/resources.test.ts), [Headless routing](../test/sample-routing/sample-routing.test.ts) |
| Compose expressive presentation | `compilePresentation(records, context)` returns a renderer-free frame. Use `createPresentationPixiView`, `webAudioPresentationDevice` and `mountPresentationAccessibility` as adapters. Edit authored records through the `presentations` permission and `put-presentation`. | [Presentation contracts](../src/presentation.test.ts), [Presentation contracts](../src/presentation.test.ts) |
| Connect exposed capabilities | Declare directional capabilities on authored nodes, then author `put-connections` through the `connections` permission. `validateConnectionGraph` enforces contract equality, one writer per input and directional composition. `openConnectionDelivery` separates observation, attempt, receiver acceptance and effective input; `evaluateConnections` remains the one-pass value view. | [Connection contracts](../src/connection.test.ts), [Publication integrity](../src/publication-integrity.test.ts), [Delivery holdout](../test/delivery-holdout/consumer.test.ts), [Connection contracts](../src/connection.test.ts) |
| Mount native HTML beside a Lens | `mountSpatialHtml` reconciles stable hosts by semantic item identity, projects world anchors through the Lens and supports `world` or `screen` scaling. Native controls keep browser focus and drafts; the layer clips to the aperture. | [Spatial HTML adapter](../src/spatial-html.ts) |
| Detach or extract a reusable construction | `detach` ends the definition dependency while preserving member identities as ordinary reserved structure. `extract` captures the effective construction as a new definition; `link` re-keys the source without changing identities, `preserve` detaches it. | [Lifecycle contracts](../src/reusable-lifecycle.test.ts) |

## Discover, preflight, then review

```ts
const result = resolveSelection(view, selection);
const capture = captureSemanticCollective(result, view, bases);
if (capture instanceof WorldRejected) return capture;

const tool = openCollectiveTool({ authoring: reviewedWorlds, capture });
if (tool instanceof WorldRejected) return tool;

const rotation = tool.discover().find(({ kind }) => kind === "rotate");
if (rotation?.availability === "unavailable") return rotation.cause;

const intent = { kind: "rotate", radians: Math.PI / 2 } as const;
const outcome = tool.preflight(intent);
if (outcome.kind === "blocked") return outcome.cause;
if (outcome.kind === "feasible") showImpacts(outcome.worlds);

// When the caller asks to start a review:
const ticket = tool.preview(intent);
if (ticket && !(ticket instanceof WorldRejected)) showReview(ticket);
// On explicit confirmation of this exact preview: tool.confirm(ticket).
```

- **Availability** checks the direct driver roles against a fixed grant; it does not predict followers. Generic multi-World clients can use `reviewedWorlds.checkAvailability(requirements)` and `reviewedWorlds.preflight(changes, bases)` for ordinary edits.
- **Feasibility** stages through the normal preparation path and discards its token. Its report has footprints and every read revision in `sources`, including implicit relationship reads. The collective tool revalidates the sources for the same intent at preview. Generic callers can pass `outcome.sources` to `review.preview(changes, outcome.sources)` to hold their preflight evidence to the same rule. Inspect `WorldRejected.denied`, `.blockers`, `.semanticIssues`, `.dependency` and `.participant` for typed causes. A feasible structural edit can still have a last-valid participant conflict in `world.view.participantStatus`.
- **Confirmation** grants no new rights. Include read-only guides as bases, not grants. If an operation would persist invalidation in another authored document, include both that World's expected base and the permission for the affected record type. Direct driver pins remain fixed in the combined relationship solve.
- **Framing** is read-only. Specify `{ kind: "world", world }` or `{ kind: "comparison" }`. A lone World without mappings supplies its own comparison frame; a multi-World comparison needs a mapping for every member World. Points keep the current zoom if their collective extent is zero; paths use conservative control hulls. Unresolved queries, missing mappings and targets without authored geometry refuse framing without moving the Lens. A framing command never enters a World.

## Inspect a run

The composition root supplies World documents, resource and operation definitions, and any real Effect bindings. Issue a detached handle with `workspace.issue(scope)`. Call `handle.plan(request, assumptions)` for a hypothetical run, or admit the exact report returned by `handle.preflight(request)` before calling `advance`. A stale report needs fresh evaluation. A run can wait on typed signals or delegated results while other work advances.

```ts
const query = compileSemanticQuery({
  where: { kind: "intersection", terms: [
    { kind: "target-kind", target: "run" },
    { kind: "phase", value: "blocked" },
  ] },
}, "operational");
if (query instanceof SemanticQueryRejected) return query;
const result = query.evaluate(readSemanticView(handle.reader, { worlds }));
```

`subscribeSemanticQuery` reports changed run fields even when membership stays the same. The same query can inspect store capacity, unallocated quanta, reservations and transit. A `bound-to` predicate evaluates a spatial query on the authorized World snapshots. A stage can use operational queries for readiness and existing granted authoring for structural effects. Use explicit checkpoints for persistence and author separately authorized compensation for effects outside the workspace.

The retired examples remain historical evidence at their recorded commits. Reuse the engine methods and typed outcomes, not a retired consumer's Pixi hierarchy, UI state or fixture vocabulary. Cross-World constraints, general history/replay, authored fracture topology and nonuniform resize are outside this capability surface.

## Compose connections and native material

Capabilities are authored declarations on nodes, not callback registrations. A declaration names its direction and complete contract: identity, version, value type and unit. A connection names one provider and one input in the same World document. The `connections` World permission guards edits; reviewed staging checks capability nodes, exact contracts, direction and one writer per input.

```ts
const graph = {
  version: 1,
  capabilities: [
    { id: "fit.width", node: fit, name: "Measured width", direction: "provide",
      contract: { id: "measured-envelope", version: 1, value: "number", unit: "millimetre" } },
    { id: "fold.sample", node: fold, name: "Sample width", direction: "accept",
      contract: { id: "measured-envelope", version: 1, value: "number", unit: "millimetre" } },
  ],
  connections: [],
}
const next = withConnection(graph, { id: "fit-to-fold", from: "fit.width", to: "fold.sample" })
if (next instanceof ConnectionRejected) return next
```

`openConnectionDelivery(graph)` owns the runtime facts for one committed graph. `reconcile` clears removed or replaced inputs before their receivers are asked again; `deliver` observes each provider once and offers a valid new value to the receiver. The receiver reports `accepted` with the input it now uses, or `rejected` with a reason. The status records the observation, the attempt, the outcome and the last effective input's source and revision, and marks that effective input stale after a rejection, unavailability, invalidity or replacement. `accept(input, value | { value, revision?, source? })` succeeds only for the current binding and the latest accepted value, and can pin the expected provenance, so a domain action cannot consume a stale input. `evaluateConnections` remains a compatible one-pass view for callers that do not need delivery state; it validates the value type, finite numbers, revision and source. No connection converts units, mutates a receiver or invents a value. A provider owns the value; a receiver owns how to interpret it. Ordinary domain actions such as reserving stock remain operations, not connections.

`mountSpatialHtml(parent)` creates a clipped native layer for one aperture. Items are reconciled by stable ID and projected through the same Lens as Pixi content. The current supported composition is one Pixi canvas below one HTML band; a canvas cannot interleave HTML between its own painted objects, and browser focus or top-layer elements do not follow a Pixi mask. Native controls keep their own keyboard behavior; the consumer routes admitted semantic actions through the same authoring service.


## Compose expressive presentation

Use `compilePresentation(records, context)` with a committed World read, the current `Lens`, viewport, role and time. The result is a renderer-free `PresentationFrame`. `createPresentationPixiView` reconciles it into native Pixi; `webAudioPresentationDevice` consumes its audio plan; `mountPresentationAccessibility` projects its semantic tree. The contracts remain engine capabilities; the retired examples were disposable consumers.

Presentation records are optional authored World v2 data. `put-presentation` is an ordinary `Authoring` edit guarded by the `presentations` permission and the nodes it targets. Persisted targets are revalidated when a World opens. A caption edit is previewed and confirmed through the same review ticket as structure. Presentation-only layout never changes the committed document.

```ts
const records = snapshot.document.presentations
const frame = compilePresentation(records, {
  lens: live.camera.read(),
  viewport: live.camera.viewport(),
  view: { worlds: [snapshot] },
  role: "foreground",
  timeMs,
})
if (frame instanceof PresentationRejected) return frame
liveView.update(frame)
```

Semantic zoom selects representations by explicit ranges and hysteresis; the item ID and semantic target stay stable. Appearance layers declare an owner and a `replace`, `add`, `multiply`, `max` or `reject` policy. Bindings map an explicit source and range to a value with validity and fallback. Repeated presentations keep a stable target-key mapping and use their own layout. Embedded Lens content defaults to `observe`; an interaction mapping on an observing Lens is rejected. Budgets drop declared detail, cap delivered audio voices at the authored maximum, preserve semantic identity and report over-budget plans. Assets are requested through the frame and resolved by the adapter's scoped texture cache.

## Compose autonomous work

Use `openAutonomy(definition, { operations })` inside an Effect scope. The composition root supplies one fixed operation port per entity and feeds typed signal samples and the same monotonic tick used by its operation workspace. Spatial and operational perception sources read through those ports. Use `agent(id)` for that entity's goal assignments, scoped evidence sharing, commitment commands, and inspection. The host can keep the separate `approver` port outside the entity's capabilities.

An action pins an operation version and declares its observed prerequisites, predicted effects, cost, duration, conflict claims, and admission policy. Strategy bindings consume an immutable snapshot of those inputs and return bounded intentions. The session validates strategy output and delegates every publication to operation preflight and execution. Search and adaptation limits are authored per entity. A goal tests current observations for completion. Predictions are inspectable independently of verified run results and keep their original assumptions.

Coordinators and workers retain their individual grants. Commitment withdrawal ends dependent goal execution and notifies the contract's participants and named dependents. Any applicable compensation is another authorized operation and retains the preceding published effects. An objective remains unavailable for reassignment until the conflicting commitment has released its claims.

For authored waypoint movements, provide per-World blocking motion bindings to `OperationWorkspace` and declare the exact translation endpoints on the stage. Movement validates the actual solved candidate and can hold a stage before it publishes either World or resource effects. The Glasshouse Supply Yard exercises that composition. The Archive Accession Queue uses the same autonomy and operation ports with no spatial binding.
