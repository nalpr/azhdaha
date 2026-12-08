import { Effect, Schema } from "effect";
import { parseJson } from "./json";
import { Authoring, type WorldAutomation } from "./authoring";
import type { Grant } from "./authoring-grant";
import type { WorldId } from "./contracts";
import { checkBlockingTranslation, type BlockingMotion } from "./motion-blocking";
import {
  AdmissionSchema,
  MigrationSchema,
  OperationalStateSchema,
  OperationGrantSchema,
  OperationRejected,
  StageValuesSchema,
  ReceiptSchema,
  SignalEvidenceSchema,
  compileOperations,
  matchesValues,
  operationKey,
  operationRejection,
  type AdmissionInput,
  type ExternalIntent,
  type OperationAlternative,
  type OperationBlocker,
  type OperationChild,
  type OperationGrant,
  type OperationLibrary,
  type OperationStage,
  type OperationalState,
  type Receipt,
  type Run,
} from "./operation-contracts";
import {
  bindValues,
  immutable,
  currentAlternative,
  hasDefinition,
  hasWorld,
  moveRun,
  nextStages,
  operationOutput,
  projectOperations,
  readiness,
} from "./operation-state";
import {
  ResourceCatalogSchema,
  ResourceLedgerSchema,
  ResourceRejected,
  emptyResourceLedger,
  stageResources,
  changedStores,
  validateResourceLedger,
  allows,
  expireReservations,
  StoreSchema,
  type ResourceCatalog,
  type Store,
} from "./resources";
import { captureSelection, type CapturedSelection } from "./selection";
import { readSemanticView, type SemanticReader, type SemanticView } from "./semantic-query";
import { WorldDocumentSchema, WorldRejected } from "./world-document";
import { WorldExecution, type WorldSnapshot } from "./world-execution";

const Id = Schema.NonEmptyString;
const OpenSchema = Schema.Struct({
  namespace: Id,
  worlds: Schema.Array(WorldDocumentSchema),
  definitions: Schema.Array(Schema.Unknown),
  resources: ResourceCatalogSchema,
  ledger: Schema.optionalKey(ResourceLedgerSchema),
});
const SavedSchema = OpenSchema.mapFields(({ ledger: _ledger, ...fields }) => ({
  ...fields,
  version: Schema.Literal(1),
  state: OperationalStateSchema,
}));
const Assumptions = Schema.Struct({
  until: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  steps: Schema.Int.check(Schema.isGreaterThan(0)),
  signals: Schema.Array(SignalEvidenceSchema),
  outputs: Schema.Record(Id, StageValuesSchema),
});
const decodeOptions = { onExcessProperty: "error" } as const;
function decode<S extends Schema.ConstraintDecoder<unknown, never>>(
  schema: S,
  input: unknown,
  subject: string,
): S["Type"] | OperationRejected {
  const result = Schema.decodeUnknownResult(schema)(input, decodeOptions);
  if (result._tag === "Success") return result.success;
  return operationRejection("schema", subject);
}

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => {
          if (a < b) return -1;
          return Number(a > b);
        })
        .map(([key, child]) => [key, canonical(child)]),
    );
  return value;
}
const authority = (grant: OperationGrant) => JSON.stringify(canonical(grant));

export type ExternalOperationBinding = Readonly<{
  dispatch: (intent: ExternalIntent) => Effect.Effect<Receipt, OperationRejected>;
  /** Includes durable intents without a confirmed result. */
  journal: (namespace: string) => Effect.Effect<readonly Receipt[], OperationRejected>;
}>;
type WorkspaceOptions = Readonly<{
  external?: Readonly<Record<string, ExternalOperationBinding>>;
  relationshipGrants?: readonly Grant[];
  blockingMotion?: Readonly<Record<string, BlockingMotion>>;
}>;
type PreparedStageWorlds = Exclude<ReturnType<WorldAutomation["prepare"]>, WorldRejected>;

type Sources = Readonly<{ state: OperationalState; worlds: readonly WorldSnapshot[] }>;
export type AdmissionReport = Readonly<{
  id: string;
  alternative?: string;
  tick: number;
  revision: number;
  worlds: readonly Readonly<{ world: WorldId; revision: number }>[];
  blockers: readonly OperationBlocker[];
}>;
type Admission = Readonly<{ input: AdmissionInput; run: Run; sources: Sources; issuer: object }>;
type Success = Run | OperationRejected;
type ChildPort = Readonly<{
  id: string;
  reader: SemanticReader;
  inspect: () => Success;
  advance: () => Success;
  dispatch: () => Effect.Effect<Receipt, OperationRejected>;
  child: (stage: string, key: string) => ChildPort | OperationRejected;
}>;
const blocked = (
  kind: OperationBlocker["kind"],
  subject: string,
  cause?: string,
): OperationBlocker => ({ kind, subject, ...(cause && { cause }) });
function readinessBlocker(status: "blocked" | "unknown", id: string) {
  if (status === "unknown") return blocked("unknown", id);
  return blocked("condition", id);
}
const worldError = (reason: WorldRejected) =>
  operationRejection("blocked", reason.world || "World edits", [
    blocked("world", reason.world || "World edits", reason.reason),
  ]);
const resourceError = (reason: ResourceRejected) =>
  operationRejection("blocked", reason.subject, [
    blocked("resource", reason.subject, reason.reason),
  ]);

export class OperationWorkspace {
  #state: OperationalState;
  #worlds: WorldExecution;
  #worldIds: readonly WorldId[];
  #catalog: ResourceCatalog;
  #library: OperationLibrary;
  #options: WorkspaceOptions;
  #namespace: string;
  #storeBindings = new Map<string, CapturedSelection>();
  #pending = new WeakMap<AdmissionReport, Admission>();
  #observers = new Set<{ active: boolean; notify: () => void }>();
  #externalBusy = new Set<string>();
  #externalReady: boolean;
  #quarantine = Object.freeze<readonly Receipt[]>([]);

  private constructor(
    namespace: string,
    worlds: WorldExecution,
    worldIds: readonly WorldId[],
    catalog: ResourceCatalog,
    library: OperationLibrary,
    state: OperationalState,
    options: WorkspaceOptions,
    restore: boolean,
  ) {
    this.#worlds = worlds;
    this.#worldIds = worldIds;
    this.#catalog = immutable(catalog);
    this.#library = library;
    this.#state = immutable(state);
    this.#namespace = namespace;
    this.#options = {
      ...options,
      external: Object.freeze({ ...options.external }),
      blockingMotion: Object.freeze({ ...options.blockingMotion }),
    };
    this.#externalReady =
      Object.keys(options.external ?? {}).length === 0 && (!restore || !state.receipts.length);
    if (!restore) {
      for (const store of state.ledger.stores) this.#captureBinding(store);
    }
  }

  static open(input: unknown, options: WorkspaceOptions = {}) {
    const source = decode(OpenSchema, input, "workspace");
    if (source instanceof OperationRejected) return source;
    const state: OperationalState = {
      tick: 0,
      revision: 0,
      ledgerRevision: 0,
      storeRevisions: Object.fromEntries((source.ledger?.stores ?? []).map(({ id }) => [id, 0])),
      ledger: source.ledger ?? emptyResourceLedger,
      runs: [],
      signals: [],
      receipts: [],
    };
    return OperationWorkspace.#build(source, state, options, false);
  }

  static restore(input: unknown, options: WorkspaceOptions = {}) {
    let encoded = input;
    if (typeof input === "string") {
      const parsed = parseJson(input);
      if (parsed._tag === "Failure") return operationRejection("checkpoint", "invalid JSON");
      encoded = parsed.success;
    }
    const source = decode(SavedSchema, encoded, "workspace checkpoint");
    if (source instanceof OperationRejected) return source;
    return OperationWorkspace.#build(source, source.state, options, true);
  }

  static #build(
    source: typeof OpenSchema.Type,
    state: OperationalState,
    options: WorkspaceOptions,
    restore: boolean,
  ) {
    const library = compileOperations(source.definitions);
    if (library instanceof OperationRejected) return library;
    const ledgerIssue = validateResourceLedger(source.resources, state.ledger);
    if (ledgerIssue) return resourceError(ledgerIssue);
    const worlds = WorldExecution.open(source.worlds, {
      relationshipGrants: options.relationshipGrants,
    });
    if (worlds instanceof WorldRejected) return worldError(worlds);
    const runIds = new Set(state.runs.map(({ id }) => id));
    if (
      runIds.size !== state.runs.length ||
      new Set(state.signals.map(({ id }) => id)).size !== state.signals.length ||
      new Set(state.receipts.map(({ id }) => id)).size !== state.receipts.length ||
      state.signals.some(({ at }) => at > state.tick) ||
      state.ledgerRevision > state.revision ||
      Object.keys(state.storeRevisions).length !== state.ledger.stores.length ||
      state.ledger.stores.some(
        ({ id }) =>
          !Object.hasOwn(state.storeRevisions, id) ||
          state.storeRevisions[id]! > state.ledgerRevision,
      )
    )
      return operationRejection("checkpoint", "operation state identities");
    for (const store of state.ledger.stores) {
      if (store.scope.kind === "local" && !worlds.read(store.scope.world))
        return operationRejection("checkpoint", store.id);
      if (store.binding && !worlds.read(store.binding.world))
        return operationRejection("checkpoint", store.id);
    }
    for (const run of state.runs) {
      const definition = library.get(operationKey(run.definition));
      const alternative = currentAlternative(library, run);
      if (
        !definition ||
        !matchesValues(run.input, definition.input) ||
        !alternative ||
        run.startedAt > state.tick ||
        (run.phase === "completed" && !matchesValues(run.output, definition.output)) ||
        (run.phase === "external" && !run.intent) ||
        run.children.some(({ run: id }) => !runIds.has(id)) ||
        new Set(run.results.map(({ stage }) => stage)).size !== run.results.length ||
        run.results.some(
          ({ stage, revision, receipt }) =>
            revision > state.revision ||
            !alternative.stages.some(({ id }) => id === stage) ||
            (!!receipt &&
              !state.receipts.some(({ id, run: owner }) => id === receipt && owner === run.id)),
        )
      )
        return operationRejection("checkpoint", run.id);
    }
    return new OperationWorkspace(
      source.namespace,
      worlds,
      source.worlds.map(({ id }) => id),
      source.resources,
      library,
      state,
      options,
      restore,
    );
  }

  get worlds() {
    return this.#worlds.reader;
  }
  /** Composition-root-only World authority; operation handles are detached. */
  structural(grants: readonly Grant[]) {
    return new Authoring(this.#worlds).automationWorlds(grants);
  }

  #captureBinding(store: Store) {
    if (!store.binding) return;
    const { world, node } = store.binding;
    this.#storeBindings.set(
      store.id,
      captureSelection(readSemanticView(this.worlds, { worlds: [world] }), [
        { kind: "node", world, id: node },
      ]),
    );
  }

  #bound = (store: Store) => {
    if (!store.binding) return true;
    return (
      this.#storeBindings
        .get(store.id)
        ?.resolve(readSemanticView(this.worlds, { worlds: [store.binding.world] })).members
        .length === 1
    );
  };

  #observe = (notify: () => void) => {
    const entry = { active: true, notify };
    this.#observers.add(entry);
    return () => {
      entry.active = false;
      this.#observers.delete(entry);
    };
  };

  #install(next: OperationalState) {
    this.#state = next;
    if (!this.#observers.size) return;
    const enrolled = [...this.#observers];
    queueMicrotask(() => {
      for (const observer of enrolled) {
        if (!observer.active) continue;
        try {
          observer.notify();
        } catch {
          /* A reader defect cannot stop publication or another observer. */
        }
      }
    });
  }

  #next(changes: Partial<OperationalState>): OperationalState {
    if (changes.ledger && !changes.storeRevisions)
      changes = { ...changes, ...this.#ledgerChanges(changes.ledger) };
    return immutable({ ...this.#state, ...changes, revision: this.#state.revision + 1 });
  }

  #ledgerChanges(ledger: OperationalState["ledger"]) {
    const state = this.#state;
    const ledgerRevision = state.ledgerRevision + Number(ledger !== state.ledger);
    let storeRevisions = state.storeRevisions;
    if (ledger !== state.ledger) {
      storeRevisions = {
        ...storeRevisions,
        ...Object.fromEntries(
          changedStores(state.ledger, ledger).map((id) => [id, ledgerRevision]),
        ),
      };
    }
    return { ledger, ledgerRevision, storeRevisions };
  }
  #replace(run: Run, extra: Partial<OperationalState> = {}) {
    return this.#next({
      ...extra,
      runs: this.#state.runs.map((entry) => {
        if (run.id === entry.id) return run;
        return entry;
      }),
    });
  }

  #resources(grant: OperationGrant) {
    return {
      ...grant.resources,
      stores: grant.resources.stores.filter(({ id }) => {
        const store = this.#state.ledger.stores.find((store) => id === store.id);
        return (
          !!store &&
          !store.closed &&
          this.#bound(store) &&
          (!store.binding || hasWorld(grant, store.binding.world)) &&
          (store.scope.kind === "shared" || hasWorld(grant, store.scope.world))
        );
      }),
    };
  }

  #reader(grant: OperationGrant): SemanticReader {
    const lineage = Object.freeze({});
    let base: OperationalState | undefined;
    const fingerprint = authority(grant);
    let last = projectOperations(
      this.#state,
      grant,
      this.#library,
      lineage,
      this.#bound,
      fingerprint,
    );
    let bases: readonly (WorldSnapshot | undefined)[] = [];
    return Object.freeze({
      read: (world: WorldId) => {
        if (hasWorld(grant, world)) return this.#worlds.read(world);
      },
      observe: (world: WorldId, receive: () => void) => {
        if (hasWorld(grant, world)) return this.#worlds.observe(world, receive);
        return () => {};
      },
      operational: Object.freeze({
        read: () => {
          const snapshots = grant.readWorlds.map((world) => this.#worlds.read(world));
          if (base !== this.#state || snapshots.some((entry, index) => entry !== bases[index])) {
            base = this.#state;
            bases = snapshots;
            const cut = projectOperations(
              base,
              grant,
              this.#library,
              lineage,
              this.#bound,
              fingerprint,
            );
            const worlds = snapshots.flatMap((snapshot) => {
              if (!snapshot) return [];
              return [Object.freeze({ world: snapshot.document.id, revision: snapshot.revision })];
            });
            last = Object.freeze({ ...cut, worlds: Object.freeze(worlds) });
          }
          return last;
        },
        observe: (notify: () => void) => {
          const disposers = [
            this.#observe(notify),
            ...grant.readWorlds.map((world) => this.#worlds.observe(world, notify)),
          ];
          return () => {
            for (const dispose of disposers) dispose();
          };
        },
      }),
    });
  }

  #sources(grant: OperationGrant): Sources {
    return {
      state: this.#state,
      worlds: grant.readWorlds.flatMap((id) => {
        const world = this.#worlds.read(id);
        if (world) return [world];
        return [];
      }),
    };
  }

  #current(sources: Sources) {
    return (
      sources.state === this.#state &&
      sources.worlds.every((world) => this.#worlds.read(world.document.id) === world)
    );
  }

  #view(grant: OperationGrant, reader: SemanticReader): SemanticView {
    return readSemanticView(reader, { worlds: grant.readWorlds });
  }

  #run(grant: OperationGrant, id: string): Success {
    const run = this.#state.runs.find((entry) => entry.id === id);
    if (!run || run.authority !== authority(grant) || run.principal !== grant.resources.principal)
      return operationRejection("authority", id);
    return run;
  }

  #coverage(grant: OperationGrant, alternative: OperationAlternative): OperationBlocker[] {
    const blockers: OperationBlocker[] = [];
    for (const stage of alternative.stages) {
      for (const { world } of stage.worlds)
        if (!hasWorld(grant, world) || !grant.authoring.some((entry) => entry.world === world))
          blockers.push(blocked("authority", world));
      if (stage.external && !grant.effects.includes(stage.external.binding))
        blockers.push(blocked("authority", stage.external.binding));
    }
    return blockers;
  }

  #candidate(grant: OperationGrant, input: AdmissionInput, view: SemanticView) {
    const definition = this.#library.get(operationKey(input.definition));
    if (!definition || !hasDefinition(grant, input.definition))
      return operationRejection("authority", input.id);
    if (!matchesValues(input.input, definition.input)) return operationRejection("input", input.id);
    const alternatives = definition.alternatives.filter(
      ({ id }) => !input.alternative || id === input.alternative,
    );
    if (definition.selection === "lowest-cost")
      alternatives.sort((a, b) => {
        if (a.cost !== b.cost) return a.cost - b.cost;
        if (a.id < b.id) return -1;
        return Number(a.id > b.id);
      });
    let blockers: OperationBlocker[] = [];
    for (const alternative of alternatives) {
      const run: Run = {
        id: input.id,
        definition: input.definition,
        input: input.input,
        principal: grant.resources.principal,
        authority: authority(grant),
        alternative: alternative.id,
        phase: "running",
        startedAt: this.#state.tick,
        remaining: grant.steps,
        depth: grant.depth,
        results: [],
        blockers: [],
        children: [],
        output: {},
      };
      const missing = this.#coverage(grant, alternative);
      if (missing.length) {
        blockers.push(...missing);
        continue;
      }
      if (alternative.when) {
        const outcome = readiness(alternative.when, { state: this.#state, run, view, grant });
        if (outcome !== "ready") {
          blockers.push(readinessBlocker(outcome, alternative.id));
          continue;
        }
      }
      const firstStages = nextStages(alternative, run).filter(
        ({ monitors, children }) =>
          !children.length &&
          monitors.every(
            ({ condition }) =>
              readiness(condition, { state: this.#state, run, view, grant }) === "ready",
          ),
      );
      if (firstStages.length) {
        const causes = firstStages.map((stage) => this.#stageFeasibility(grant, stage));
        if (causes.every((cause) => cause !== undefined)) {
          for (const cause of causes)
            if (cause) blockers.push(...(cause.blockers ?? [blocked("authority", cause.subject)]));
          continue;
        }
      }
      return { run, blockers: [] };
    }
    if (!blockers.length)
      blockers = [blocked("condition", input.alternative ?? input.definition.id)];
    return { blockers };
  }

  #stageFeasibility(grant: OperationGrant, stage: OperationStage) {
    if (stage.resources.length) {
      const draft = stageResources(
        this.#catalog,
        this.#state.ledger,
        this.#resources(grant),
        stage.resources,
        this.#state.tick,
      );
      if (draft instanceof ResourceRejected) return resourceError(draft);
    }
    if (stage.worlds.length) {
      const { worlds } = this.#sources(grant);
      const candidate = this.structural(grant.authoring).prepare(stage.worlds, worlds);
      if (candidate instanceof WorldRejected) return worldError(candidate);
      candidate.discard();
      if (candidate.sources.some(({ world }) => !hasWorld(grant, world)))
        return operationRejection("authority", stage.id);
      const failure = this.#translation(stage, candidate, worlds);
      if (failure) return operationRejection("blocked", stage.id, [failure]);
    }
  }

  #translation(stage: OperationStage, candidate: PreparedStageWorlds, worlds: Sources["worlds"]) {
    if (!stage.translation) return;
    const change = stage.worlds[0];
    const move = change?.edits[0];
    if (move?.kind !== "move" || !change) return blocked("world", stage.id, "driver");
    const policy =
      Object.hasOwn(this.#options.blockingMotion ?? {}, change.world) &&
      this.#options.blockingMotion?.[change.world];
    if (
      !policy ||
      !policy.colliders.colliders.some(
        ({ space, participation }) =>
          space.kind === "node" && space.node === move.id && participation === "block",
      )
    )
      return blocked("binding", stage.id, "blocking motion");
    const base = worlds.find(({ document }) => document.id === change.world);
    const next = candidate.views.find(({ world }) => world === change.world)?.view;
    const start = base?.poses.find(({ id }) => id === move.id)?.matrix;
    const end = next?.poses.find(({ id }) => id === move.id)?.matrix;
    const { from, to } = stage.translation;
    if (
      !base ||
      !next ||
      !start ||
      !end ||
      Math.hypot(start.tx - from.x, start.ty - from.y) > 1e-7 ||
      Math.hypot(end.tx - to.x, end.ty - to.y) > 1e-7
    )
      return blocked("world", stage.id, "translation endpoints");
    const obstruction = checkBlockingTranslation(policy, base, next);
    if (!obstruction) return;
    if ("issue" in obstruction) return blocked("world", stage.id, obstruction.issue.kind);
    return blocked("world", stage.id, `collision: ${obstruction.hit.a} / ${obstruction.hit.b}`);
  }

  #preflight(grant: OperationGrant, reader: SemanticReader, issuer: object, request: unknown) {
    const input = decode(AdmissionSchema, request, "operation admission");
    if (input instanceof OperationRejected) return input;
    if (this.#state.runs.some(({ id }) => id === input.id))
      return operationRejection("identity", input.id);
    const sources = this.#sources(grant);
    if (sources.worlds.length !== new Set(grant.readWorlds).size)
      return operationRejection("authority", input.id);
    const candidate = this.#candidate(grant, input, this.#view(grant, reader));
    if (candidate instanceof OperationRejected) return candidate;
    const report: AdmissionReport = immutable({
      id: input.id,
      alternative: candidate.run?.alternative,
      tick: sources.state.tick,
      revision: sources.state.revision,
      worlds: sources.worlds.map(({ document, revision }) => ({ world: document.id, revision })),
      blockers: candidate.blockers,
    });
    if (candidate.run) this.#pending.set(report, { input, run: candidate.run, issuer, sources });
    return report;
  }

  #admit(issuer: object, report: AdmissionReport) {
    const ticket = this.#pending.get(report);
    if (!ticket || ticket.issuer !== issuer) return operationRejection("authority", "admission");
    this.#pending.delete(report);
    if (!this.#current(ticket.sources)) return operationRejection("stale", ticket.input.id);
    this.#install(this.#next({ runs: [...this.#state.runs, ticket.run] }));
    return this.#state.runs.at(-1)!;
  }

  #narrow(parent: Run, grant: OperationGrant, child: OperationChild): OperationGrant | undefined {
    if (!parent.depth || child.budget > parent.remaining || !hasDefinition(grant, child.definition))
      return;
    const definitions = grant.definitions.filter(
      (ref) =>
        operationKey(ref) === operationKey(child.definition) ||
        child.definitionScope.some((entry) => operationKey(entry) === operationKey(ref)),
    );
    return {
      resources: {
        ...grant.resources,
        stores: grant.resources.stores.filter(({ id }) => child.stores.includes(id)),
      },
      readWorlds: grant.readWorlds.filter((world) => child.worlds.includes(world)),
      authoring: grant.authoring.filter(({ world }) => child.worlds.includes(world)),
      definitions,
      effects: grant.effects.filter((id) => child.effects.includes(id)),
      steps: child.budget,
      depth: parent.depth - 1,
    };
  }

  #childGrant(run: Run, grant: OperationGrant, stage: OperationStage, child: OperationChild) {
    const stored = run.children.find((link) => link.stage === stage.id && link.key === child.id);
    if (!stored) return;
    return this.#narrow({ ...run, remaining: grant.steps }, grant, child);
  }

  #childPort(
    grant: OperationGrant,
    parent: string,
    stage: string,
    key: string,
  ): ChildPort | OperationRejected {
    const run = this.#run(grant, parent);
    if (run instanceof OperationRejected) return run;
    const declarer = currentAlternative(this.#library, run)?.stages.find(({ id }) => id === stage);
    const declaration = declarer?.children.find(({ id }) => id === key);
    const link = run.children.find((entry) => entry.stage === stage && entry.key === key);
    if (!declarer || !declaration || !link) return operationRejection("identity", key);
    const scope = this.#childGrant(run, grant, declarer, declaration);
    if (!scope) return operationRejection("authority", key);
    const reader = this.#reader(scope);
    return Object.freeze({
      id: link.run,
      reader,
      inspect: () => this.#run(scope, link.run),
      advance: () => this.#advance(scope, reader, link.run),
      dispatch: () => this.#dispatch(scope, link.run),
      child: (nextStage, child) => this.#childPort(scope, link.run, nextStage, child),
    });
  }

  #delegate(run: Run, stage: OperationStage, grant: OperationGrant, reader: SemanticReader) {
    const view = this.#view(grant, reader);
    const children: Run[] = [];
    let remaining = run.remaining;
    for (const child of stage.children) {
      if (run.children.some(({ stage: id, key }) => id === stage.id && key === child.id)) continue;
      const scope = this.#narrow({ ...run, remaining }, grant, child);
      const id = JSON.stringify([run.id, run.alternative, stage.id, child.id]);
      if (!scope) return operationRejection("authority", id);
      if (this.#state.runs.some((entry) => entry.id === id))
        return operationRejection("identity", id);
      const input = bindValues(child.input, { state: this.#state, run, grant, view });
      if (!input) return operationRejection("input", id);
      const plan = this.#candidate(
        scope,
        { id, input, definition: child.definition },
        this.#view(scope, this.#reader(scope)),
      );
      if (plan instanceof OperationRejected) return plan;
      if (!plan.run) return operationRejection("blocked", id, plan.blockers);
      remaining -= child.budget;
      children.push({ ...plan.run, parent: run.id });
    }
    if (!children.length) return;
    const keys = stage.children.filter(
      (child) => !run.children.some(({ stage: id, key }) => id === stage.id && key === child.id),
    );
    const updated: Run = {
      ...run,
      remaining,
      children: [
        ...run.children,
        ...children.map(({ id }, index) => ({ stage: stage.id, key: keys[index]!.id, run: id })),
      ],
    };
    const next = this.#replace(updated);
    this.#install(immutable({ ...next, runs: [...next.runs, ...children] }));
    return updated;
  }

  #childBlockers(run: Run, stage: OperationStage) {
    const blockers: OperationBlocker[] = [];
    const required = stage.children
      .filter(({ result }) => result === "required")
      .map(({ id }) => ({ stage: stage.id, child: id }));
    const operands = [
      ...Object.values(stage.result),
      ...Object.values(stage.external?.input ?? {}),
      ...stage.children.flatMap(({ input }) => Object.values(input)),
    ];
    for (const operand of operands)
      if (
        operand.kind === "child" &&
        !required.some((entry) => entry.stage === operand.stage && entry.child === operand.child)
      )
        required.push(operand);
    for (const child of required) {
      const link = run.children.find(
        (entry) => entry.stage === child.stage && entry.key === child.child,
      );
      const result = this.#state.runs.find(({ id }) => id === link?.run);
      if (result?.phase !== "completed") {
        blockers.push(blocked("child", child.child, result?.phase));
        continue;
      }
      const last = result.results.at(-1);
      if (
        last &&
        (last.stores.some(({ id, revision }) => this.#state.storeRevisions[id] !== revision) ||
          last.worlds.some(
            ({ world, revision }) => this.#worlds.read(world)?.revision !== revision,
          ))
      )
        blockers.push(blocked("child", child.child, "stale result"));
    }
    return blockers;
  }

  #cancelChildren(run: Run, entries: readonly Run[]): readonly Run[] {
    const alternative = currentAlternative(this.#library, run);
    const linked = new Set(
      run.children
        .filter(({ stage, key }) =>
          alternative?.stages
            .find(({ id }) => id === stage)
            ?.children.some(({ id, lifetime }) => id === key && lifetime === "with-parent"),
        )
        .map(({ run: child }) => child),
    );
    let next = entries;
    for (const child of entries) {
      if (!linked.has(child.id) || child.phase === "completed" || child.phase === "interrupted")
        continue;
      next = this.#cancelChildren(
        child,
        next.map((entry) => {
          if (entry.id === child.id)
            return moveRun(child, "INTERRUPT", [blocked("child", run.id, "parent interrupted")]);
          return entry;
        }),
      );
    }
    return next;
  }

  #interrupt(run: Run, blockers: readonly OperationBlocker[]) {
    const updated = moveRun(run, "INTERRUPT", blockers);
    const next = this.#replace(updated);
    this.#install(immutable({ ...next, runs: this.#cancelChildren(updated, next.runs) }));
    return updated;
  }

  #switch(run: Run, grant: OperationGrant, reader: SemanticReader, destination: string): Success {
    const definition = this.#library.get(operationKey(run.definition))!;
    const policy = definition.switches.find(
      ({ from, to }) => from === run.alternative && to === destination,
    );
    const alternative = definition.alternatives.find(({ id }) => id === destination);
    if (
      !policy ||
      !alternative ||
      run.intent ||
      run.phase === "completed" ||
      run.phase === "interrupted"
    )
      return operationRejection("lifecycle", run.id);
    if (
      run.children.some(({ run: id }) =>
        this.#state.runs.some(
          (child) =>
            child.id === id && child.phase !== "completed" && child.phase !== "interrupted",
        ),
      )
    )
      return operationRejection("lifecycle", run.id);
    const unavailable = this.#coverage(grant, alternative);
    if (unavailable.length) return operationRejection("authority", run.id, unavailable);
    const previous = currentAlternative(this.#library, run)!;
    const results = remapCompleted(run, previous, alternative, policy.completed);
    if (!results) return operationRejection("lifecycle", run.id);
    const updated = moveRun({ ...run, alternative: destination, results }, "RUN");
    if (
      alternative.when &&
      readiness(alternative.when, {
        state: this.#state,
        run: updated,
        view: this.#view(grant, reader),
        grant,
      }) !== "ready"
    )
      return operationRejection("blocked", destination);
    this.#install(this.#replace(updated));
    return updated;
  }

  #hold(run: Run, blockers: readonly OperationBlocker[]) {
    const updated = moveRun(run, "BLOCK", blockers);
    this.#install(this.#replace(updated));
    return updated;
  }

  #advance(grant: OperationGrant, reader: SemanticReader, id: string): Success {
    const current = this.#run(grant, id);
    if (current instanceof OperationRejected) return current;
    if (
      current.phase === "paused" ||
      current.phase === "interrupted" ||
      current.phase === "completed"
    )
      return operationRejection("lifecycle", id);
    const run = moveRun(current, "RUN");
    const definition = this.#library.get(operationKey(run.definition))!;
    const alternative = currentAlternative(this.#library, run)!;
    const sources = this.#sources(grant);
    const view = this.#view(grant, reader);
    const evaluation = { state: sources.state, run, view, grant };
    const stages = nextStages(alternative, run);
    if (!stages.length) {
      if (alternative.completion && readiness(alternative.completion, evaluation) !== "ready")
        return this.#hold(run, [blocked("condition", "completion")]);
      const output = operationOutput(run, definition);
      if (!output) return operationRejection("input", id);
      const done = moveRun({ ...run, output }, "COMPLETE");
      this.#install(this.#replace(done));
      return done;
    }
    if (!current.remaining) return this.#interrupt(current, [blocked("budget", id)]);
    const waiting: OperationBlocker[] = [];
    for (const stage of stages) {
      if (run.intent && run.intent.stage !== stage.id) continue;
      const failures = stage.monitors.flatMap((monitor) => {
        if (run.intent && monitor.cadence === "entry") return [];
        const status = readiness(monitor.condition, evaluation);
        if (status === "ready") return [];
        return [{ monitor, failure: readinessBlocker(status, monitor.id) }];
      });
      if (failures.length) {
        for (const { monitor, failure } of failures) {
          if (monitor.onLoss.kind === "abort") return this.#interrupt(run, [failure]);
          if (monitor.onLoss.kind === "pause") {
            const updated = moveRun(run, "PAUSE", [failure]);
            this.#install(this.#replace(updated));
            return updated;
          }
          if (monitor.onLoss.kind === "switch")
            return this.#switch(run, grant, reader, monitor.onLoss.alternative);
          waiting.push(failure);
        }
        continue;
      }
      const delegated = this.#delegate(run, stage, grant, reader);
      if (delegated) return delegated;
      const blockers = this.#childBlockers(run, stage);
      if (blockers.length) {
        waiting.push(...blockers);
        continue;
      }
      if (stage.external && !run.intent) {
        if (!grant.effects.includes(stage.external.binding))
          return operationRejection("authority", stage.external.binding);
        const values = bindValues(stage.external.input, evaluation);
        if (!values) return operationRejection("input", stage.id);
        const intent: ExternalIntent = {
          id: JSON.stringify([this.#namespace, id, run.alternative, stage.id, "effect"]),
          binding: stage.external.binding,
          run: id,
          stage: stage.id,
          input: values,
        };
        const updated = moveRun({ ...run, intent }, "EXTERNAL", [
          blocked("external", stage.external.binding),
        ]);
        this.#install(this.#replace(updated));
        return updated;
      }
      let receipt: Receipt | undefined;
      if (run.intent) {
        receipt = this.#state.receipts.find(({ id }) => id === run.intent?.id);
        if (receipt?.state !== "done" || !this.#externalReady) {
          const pending = moveRun(run, "EXTERNAL", [
            blocked("external", run.intent.binding, receipt?.state),
          ]);
          this.#install(this.#replace(pending));
          return pending;
        }
      }
      return this.#commitStage(grant, run, stage, sources, view, receipt);
    }
    return this.#hold(run, waiting);
  }

  #commitStage(
    grant: OperationGrant,
    run: Run,
    stage: OperationStage,
    sources: Sources,
    view: SemanticView,
    receipt?: Receipt,
  ): Success {
    const values = bindValues(stage.result, {
      state: sources.state,
      run,
      view,
      grant,
      receipt: receipt?.output,
    });
    if (!values) return operationRejection("input", stage.id);
    if (receipt && stage.external && !matchesValues(receipt.output, stage.external.result))
      return operationRejection("binding", stage.external.binding);
    let ledger = sources.state.ledger;
    if (stage.resources.length) {
      const staged = stageResources(
        this.#catalog,
        ledger,
        this.#resources(grant),
        stage.resources,
        sources.state.tick,
      );
      if (staged instanceof ResourceRejected)
        return this.#hold(run, [blocked("resource", staged.subject, staged.reason)]);
      ledger = staged;
    }
    const nextRevision = sources.state.revision + 1;
    const changes = this.#ledgerChanges(ledger);
    let prepared: PreparedStageWorlds | undefined;
    if (stage.worlds.length) {
      const candidate = this.structural(grant.authoring).prepare(stage.worlds, sources.worlds);
      if (candidate instanceof WorldRejected)
        return this.#hold(run, [blocked("world", candidate.world || stage.id, candidate.reason)]);
      if (candidate.sources.some(({ world }) => !hasWorld(grant, world))) {
        candidate.discard();
        return operationRejection("authority", stage.id);
      }
      const failure = this.#translation(stage, candidate, sources.worlds);
      if (failure) {
        candidate.discard();
        return this.#hold(run, [failure]);
      }
      prepared = candidate;
    }
    const worlds = sources.worlds.map(({ document, revision }) => ({
      world: document.id,
      revision: revision + Number(!!prepared?.worlds.includes(document.id)),
    }));
    const result = {
      stage: stage.id,
      tick: sources.state.tick,
      revision: nextRevision,
      ledgerRevision: changes.ledgerRevision,
      stores: grant.resources.stores.flatMap(({ id }) => {
        const revision = changes.storeRevisions[id];
        if (revision !== undefined) return [{ id, revision }];
        return [];
      }),
      worlds,
      values,
      origin: { definition: run.definition, alternative: run.alternative, stage: stage.id },
      ...(receipt && { receipt: receipt.id }),
    };
    const { intent: _intent, ...completed } = run;
    const updated: Run = {
      ...completed,
      remaining: run.remaining - 1,
      results: [...run.results, result],
    };
    const next = this.#replace(updated, changes);
    if (!this.#current(sources)) {
      prepared?.discard();
      return operationRejection("stale", stage.id);
    }
    // World publication contains no callbacks or yields. Both authorities have
    // finished preparation before either installs. Observers run afterward.
    if (prepared) {
      const published = prepared.publish();
      if (published instanceof WorldRejected) return worldError(published);
    }
    this.#install(next);
    return updated;
  }

  issue(input: unknown) {
    const decoded = decode(OperationGrantSchema, input, "operation authority");
    if (decoded instanceof OperationRejected) return decoded;
    const grant = immutable(decoded);
    const issuer = {};
    const reader = this.#reader(grant);
    return Object.freeze({
      reader,
      preflight: (request: unknown) => this.#preflight(grant, reader, issuer, request),
      admit: (report: AdmissionReport) => this.#admit(issuer, report),
      inspect: (id: string) => this.#run(grant, id),
      advance: (id: string) => this.#advance(grant, reader, id),
      resources: (commands: unknown) => {
        const ledger = stageResources(
          this.#catalog,
          this.#state.ledger,
          this.#resources(grant),
          commands,
          this.#state.tick,
        );
        if (ledger instanceof ResourceRejected) return resourceError(ledger);
        this.#install(this.#next({ ledger, ledgerRevision: this.#state.ledgerRevision + 1 }));
        return this.#state.revision;
      },
      interrupt: (id: string) => {
        const run = this.#run(grant, id);
        if (run instanceof OperationRejected) return run;
        return this.#interrupt(run, [blocked("condition", id, "interrupted")]);
      },
      resume: (id: string) => {
        const run = this.#run(grant, id);
        if (run instanceof OperationRejected) return run;
        if (run.phase !== "paused" && run.phase !== "blocked")
          return operationRejection("lifecycle", id);
        const next = moveRun(run, "RUN");
        this.#install(this.#replace(next));
        return next;
      },
      switch: (id: string, alternative: string) => {
        const run = this.#run(grant, id);
        if (run instanceof OperationRejected) return run;
        return this.#switch(run, grant, reader, alternative);
      },
      child: (parent: string, stage: string, key: string) =>
        this.#childPort(grant, parent, stage, key),
      rebind: (id: string) => {
        const store = this.#state.ledger.stores.find(({ id: key }) => key === id);
        if (
          !store?.binding ||
          !hasWorld(grant, store.binding.world) ||
          !allows(grant.resources, id, "manage")
        )
          return operationRejection("authority", id);
        this.#captureBinding(store);
        if (!this.#bound(store)) return operationRejection("binding", id);
        this.#install(this.#next({}));
      },
      migrate: (request: unknown) => this.#migrate(grant, reader, request),
      dispatch: (id: string) => this.#dispatch(grant, id),
      compensate: (id: string, receipt: string) => this.#compensate(grant, id, receipt),
      forecast: (id: string, assumptions: unknown) => this.#forecast(grant, id, assumptions),
      plan: (request: unknown, assumptions: unknown) => {
        const input = decode(AdmissionSchema, request, "hypothetical operation");
        if (input instanceof OperationRejected) return input;
        if (this.#state.runs.some(({ id }) => id === input.id))
          return operationRejection("identity", input.id);
        const candidate = this.#candidate(grant, input, this.#view(grant, reader));
        if (candidate instanceof OperationRejected) return candidate;
        if (!candidate.run) return operationRejection("blocked", input.id, candidate.blockers);
        return this.#evaluateForecast(grant, candidate.run, assumptions);
      },
    });
  }

  /** Store lifetime is owned by the composition root, independently of any World view. */
  openStore(input: unknown) {
    const store = decode(StoreSchema, input, "store");
    if (store instanceof OperationRejected) return store;
    if (store.closed || this.#state.ledger.stores.some(({ id }) => id === store.id))
      return operationRejection("identity", store.id);
    if (
      (store.scope.kind === "local" && !this.worlds.read(store.scope.world)) ||
      (store.binding && !this.worlds.read(store.binding.world))
    )
      return operationRejection("binding", store.id);
    this.#captureBinding(store);
    const ledger = { ...this.#state.ledger, stores: [...this.#state.ledger.stores, store] };
    this.#install(this.#next({ ledger, ledgerRevision: this.#state.ledgerRevision + 1 }));
  }

  closeStore(id: string) {
    const { ledger } = this.#state;
    const store = ledger.stores.find((entry) => entry.id === id);
    if (!store || store.closed) return operationRejection("identity", id);
    if (
      ledger.holdings.some(({ location }) => location.kind === "store" && location.store === id) ||
      ledger.shipments.some(
        ({ phase, origin, destination }) =>
          (phase === "moving" || phase === "held") && (origin === id || destination === id),
      ) ||
      ledger.reservations.some(
        ({ phase, request }) =>
          (phase === "allocated" || phase === "conditional") &&
          request.requirements.some(({ stores }) => stores.includes(id)),
      )
    )
      return operationRejection("lifecycle", id);
    const next = {
      ...ledger,
      stores: ledger.stores.map((entry) => {
        if (entry.id === id) return { ...entry, closed: true as const };
        return entry;
      }),
    };
    this.#storeBindings.delete(id);
    this.#install(this.#next({ ledger: next, ledgerRevision: this.#state.ledgerRevision + 1 }));
  }

  time(tick: number) {
    if (!Number.isSafeInteger(tick) || tick < this.#state.tick)
      return operationRejection("input", "clock");
    if (tick === this.#state.tick) return;
    const ledger = expireReservations(this.#state.ledger, tick);
    this.#install(
      this.#next({
        tick,
        ledger,
        ledgerRevision: this.#state.ledgerRevision + Number(ledger !== this.#state.ledger),
      }),
    );
  }
  signal(input: unknown) {
    const evidence = decode(SignalEvidenceSchema, input, "signal evidence");
    if (evidence instanceof OperationRejected) return evidence;
    if (evidence.at > this.#state.tick || this.#state.signals.some(({ id }) => evidence.id === id))
      return operationRejection("input", evidence.id);
    this.#install(this.#next({ signals: [...this.#state.signals, evidence] }));
  }

  #exportWorlds() {
    return this.#worldIds.map((id) => this.#worlds.read(id)!.document);
  }

  checkpoint() {
    return JSON.stringify(
      Schema.encodeSync(SavedSchema)({
        version: 1,
        namespace: this.#namespace,
        worlds: this.#exportWorlds(),
        resources: this.#catalog,
        definitions: [...this.#library.values()],
        state: this.#state,
      }),
    );
  }

  #migrate(grant: OperationGrant, reader: SemanticReader, input: unknown): Success {
    const migration = decode(MigrationSchema, input, "operation migration");
    if (migration instanceof OperationRejected) return migration;
    const run = this.#run(grant, migration.run);
    if (run instanceof OperationRejected) return run;
    if (
      run.intent ||
      run.children.length ||
      (run.phase !== "paused" && run.phase !== "blocked") ||
      run.definition.id !== migration.to.id ||
      run.definition.version === migration.to.version
    )
      return operationRejection("migration", run.id);
    const planned = this.#candidate(
      grant,
      {
        id: run.id,
        definition: migration.to,
        input: migration.input,
        alternative: migration.alternative,
      },
      this.#view(grant, reader),
    );
    if (planned instanceof OperationRejected || !planned.run)
      return operationRejection("migration", run.id);
    const alternative = currentAlternative(this.#library, planned.run)!;
    const previous = currentAlternative(this.#library, run)!;
    const results = remapCompleted(run, previous, alternative, migration.completed);
    if (!results || results.some((result) => result.receipt))
      return operationRejection("migration", run.id);
    const updated: Run = {
      ...run,
      results,
      input: migration.input,
      definition: migration.to,
      alternative: migration.alternative,
    };
    this.#install(this.#replace(updated));
    return updated;
  }

  #dispatch(grant: OperationGrant, id: string) {
    return Effect.suspend(() => {
      const run = this.#run(grant, id);
      if (run instanceof OperationRejected) return Effect.fail(run);
      if (!run.intent || run.phase !== "external")
        return Effect.fail(operationRejection("lifecycle", id));
      const stage = currentAlternative(this.#library, run)?.stages.find(
        ({ id }) => id === run.intent?.stage,
      );
      if (!stage) return Effect.fail(operationRejection("definition", run.intent.stage));
      const reader = this.#reader(grant);
      const evaluation = { state: this.#state, run, view: this.#view(grant, reader), grant };
      if (
        stage.monitors.some(({ condition }) => readiness(condition, evaluation) !== "ready") ||
        this.#childBlockers(run, stage).length
      )
        return Effect.fail(operationRejection("stale", id));
      const impossible = this.#stageFeasibility(grant, stage);
      if (impossible) return Effect.fail(impossible);
      return this.#invokeExternal(grant, run.intent);
    });
  }

  #invokeExternal(grant: OperationGrant, intent: ExternalIntent) {
    return Effect.suspend(() => {
      const binding = this.#options.external?.[intent.binding];
      if (
        !binding ||
        !grant.effects.includes(intent.binding) ||
        !this.#externalReady ||
        this.#quarantine.length ||
        this.#externalBusy.has(intent.id)
      )
        return Effect.fail(operationRejection("binding", intent.binding));
      const previous = this.#state.receipts.find(({ id }) => id === intent.id);
      if (previous?.state === "done" || previous?.state === "compensated")
        return Effect.succeed(previous);
      if (previous) return Effect.fail(operationRejection("binding", intent.id));
      this.#externalBusy.add(intent.id);
      const pending: Receipt = {
        id: intent.id,
        binding: intent.binding,
        run: intent.run,
        stage: intent.stage,
        state: "intent",
        output: {},
      };
      this.#install(this.#next({ receipts: [...this.#state.receipts, pending] }));
      const execute = Effect.gen({ self: this }, function* () {
        const result = yield* binding.dispatch(intent);
        const receipt = decode(ReceiptSchema, result, intent.id);
        if (
          receipt instanceof OperationRejected ||
          !sameReceipt(intent, receipt) ||
          (intent.compensates === undefined && receipt.state !== "done") ||
          (intent.compensates !== undefined && receipt.state !== "compensated")
        )
          return yield* operationRejection("binding", intent.id);
        this.#saveReceipt(receipt);
        return receipt;
      });
      return execute.pipe(
        Effect.ensuring(
          Effect.sync(() => {
            this.#externalBusy.delete(intent.id);
            if (
              this.#state.receipts.some(({ id, state }) => id === intent.id && state === "intent")
            ) {
              this.#saveReceipt({ ...pending, state: "unknown" });
              this.#externalReady = false;
            }
          }),
        ),
      );
    });
  }

  #saveReceipt(receipt: Receipt) {
    this.#install(
      this.#next({
        receipts: [...this.#state.receipts.filter(({ id }) => id !== receipt.id), receipt],
      }),
    );
  }

  #compensate(grant: OperationGrant, id: string, receiptId: string) {
    return Effect.suspend(() => {
      const run = this.#run(grant, id);
      if (run instanceof OperationRejected) return Effect.fail(run);
      const receipt = this.#state.receipts.find(
        (entry) => entry.id === receiptId && entry.run === id && entry.state === "done",
      );
      if (!receipt) return Effect.fail(operationRejection("identity", receiptId));
      const definition = this.#library.get(operationKey(run.definition));
      const stage = definition?.alternatives
        .flatMap(({ stages }) => stages)
        .find(({ id, external }) => id === receipt.stage && external?.binding === receipt.binding);
      const binding = stage?.external?.compensation;
      if (!binding) return Effect.fail(operationRejection("binding", receiptId));
      return this.#invokeExternal(grant, {
        id: JSON.stringify([this.#namespace, receipt.id, "compensation"]),
        binding,
        run: id,
        stage: receipt.stage,
        input: receipt.output,
        compensates: receipt.id,
      });
    });
  }

  reconcileExternal() {
    return Effect.gen({ self: this }, function* () {
      if (this.#externalBusy.size)
        return yield* operationRejection("lifecycle", "pending external work");
      const orphans: Receipt[] = [];
      const resolved: Receipt[] = [];
      this.#externalReady = false;
      for (const [binding, adapter] of Object.entries(this.#options.external ?? {})) {
        const entries = yield* adapter.journal(this.#namespace);
        for (const entry of entries) {
          const receipt = decode(ReceiptSchema, entry, binding);
          if (receipt instanceof OperationRejected || receipt.binding !== binding)
            return yield* operationRejection("binding", binding);
          const stored = this.#state.receipts.find(({ id }) => id === receipt.id);
          const intent = this.#state.runs.find(({ id }) => id === receipt.run)?.intent;
          if (
            (!stored || !sameReceipt(stored, receipt)) &&
            (!intent || !sameReceipt(intent, receipt))
          ) {
            orphans.push(receipt);
            continue;
          }
          if (
            receipt.state === "unknown" ||
            receipt.state === "intent" ||
            (stored &&
              (stored.state === "done" || stored.state === "compensated") &&
              (stored.state !== receipt.state ||
                JSON.stringify(canonical(stored.output)) !==
                  JSON.stringify(canonical(receipt.output))))
          )
            orphans.push(receipt);
          else resolved.push(receipt);
        }
      }
      const recovered = new Set(resolved.map(({ id }) => id));
      orphans.push(
        ...this.#state.receipts.filter(
          ({ id }) => !recovered.has(id) && !orphans.some((entry) => entry.id === id),
        ),
      );
      this.#quarantine = immutable(orphans);
      this.#externalReady = !orphans.length;
      this.#install(
        this.#next({
          receipts: [...this.#state.receipts.filter(({ id }) => !recovered.has(id)), ...resolved],
        }),
      );
      return this.#quarantine;
    });
  }

  #forecast(grant: OperationGrant, id: string, assumptions: unknown) {
    const run = this.#run(grant, id);
    if (run instanceof OperationRejected) return run;
    return this.#evaluateForecast(grant, run, assumptions);
  }

  #evaluateForecast(grant: OperationGrant, run: Run, assumptions: unknown) {
    const inputs = decode(Assumptions, assumptions, "forecast assumptions");
    if (inputs instanceof OperationRejected) return inputs;
    if (inputs.until < this.#state.tick) return operationRejection("input", "forecast clock");
    let source = this.#state;
    if (!source.runs.includes(run)) source = { ...source, runs: [...source.runs, run] };
    const clone = OperationWorkspace.#build(
      {
        namespace: this.#namespace,
        worlds: this.#exportWorlds(),
        resources: this.#catalog,
        definitions: [...this.#library.values()],
      },
      source,
      {
        relationshipGrants: this.#options.relationshipGrants,
        blockingMotion: this.#options.blockingMotion,
      },
      false,
    );
    if (clone instanceof OperationRejected) return clone;
    for (const store of source.ledger.stores) {
      if (!this.#bound(store)) clone.#storeBindings.delete(store.id);
    }
    const cut = this.#sources(grant);
    const evidence = {
      revision: source.revision,
      tick: source.tick,
      worlds: cut.worlds.map(({ document, revision }) => ({ world: document.id, revision })),
    };
    const reader = clone.#reader(grant);
    let last = run;
    let tick = source.tick;
    for (const signal of inputs.signals.filter(({ at }) => at === tick)) clone.signal(signal);
    for (let count = 0; count < inputs.steps; count++) {
      if (last.phase === "completed")
        return immutable({
          kind: "bounded" as const,
          earliest: tick,
          latest: tick,
          assumptions: inputs,
          evidence,
          output: last.output,
        });
      if (last.intent) {
        const output = inputs.outputs[last.intent.binding];
        if (!output) break;
        const { id, binding, run: owner, stage } = last.intent;
        clone.#saveReceipt({ id, binding, run: owner, stage, state: "done", output });
      }
      const next = clone.#advance(grant, reader, run.id);
      if (
        next instanceof OperationRejected ||
        next.phase === "interrupted" ||
        next.phase === "paused"
      )
        break;
      last = next;
      if (last.phase === "blocked") {
        if (tick >= inputs.until) break;
        tick++;
        clone.time(tick);
        for (const signal of inputs.signals.filter(({ at }) => at === tick)) clone.signal(signal);
      }
    }
    return immutable({
      kind: "unknown" as const,
      cause: last.blockers,
      assumptions: inputs,
      evidence,
    });
  }
}

function sameReceipt(
  expected: Pick<ExternalIntent, "id" | "binding" | "run" | "stage">,
  receipt: Receipt,
) {
  return (
    expected.id === receipt.id &&
    expected.binding === receipt.binding &&
    expected.run === receipt.run &&
    expected.stage === receipt.stage
  );
}

function remapCompleted(
  run: Run,
  previous: OperationAlternative,
  alternative: OperationAlternative,
  mapping: Readonly<Record<string, string>>,
) {
  const results: Run["results"][number][] = [];
  for (const record of run.results) {
    const stage = mapping[record.stage];
    if (!stage || results.some((result) => result.stage === stage)) return;
    const target = alternative.stages.find(({ id }) => id === stage);
    const source = previous.stages.find(({ id }) => id === record.stage);
    if (!source || !target || stageEffects(source) !== stageEffects(target)) return;
    if (
      target.after.some((id) => !results.some((result) => result.stage === id)) ||
      Object.keys(record.values).some((field) => !Object.hasOwn(target.result, field)) ||
      Object.keys(target.result).some((field) => !Object.hasOwn(record.values, field))
    )
      return;
    results.push({ ...record, stage });
  }
  return results;
}

function stageEffects({
  resources,
  worlds,
  children,
  external,
  result,
  translation,
}: OperationStage) {
  return JSON.stringify(canonical({ resources, worlds, children, external, result, translation }));
}
