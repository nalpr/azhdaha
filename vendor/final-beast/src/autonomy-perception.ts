import {
  type AutonomousEntity,
  type Fact,
  type PerceptionSource,
  rejectAutonomy,
  type SignalSample,
} from "./autonomy-contracts";
import { compareId } from "./autonomy-planning";
import { immutable } from "./operation-state";
import { captureSelection } from "./selection";
import {
  compileSemanticQuery,
  readSemanticView,
  SemanticQueryRejected,
  type SemanticReader,
} from "./semantic-query";

export type ObservationEvidence = Readonly<{
  id: string;
  key: string;
  value?: Fact["value"];
  agent: string;
  source: string;
  observedAt: number;
  expiresAt: number;
  trust: number;
  confidence: number;
  coverage: "complete" | "partial";
  origin: string;
  revision?: number;
  invalid?: string;
}>;
export type Belief = Readonly<{
  key: string;
  status: "known" | "unknown" | "expired" | "invalid" | "contested";
  value?: Fact["value"];
  confidence?: number;
  evidence: readonly ObservationEvidence[];
}>;
type Sampling = (tick: number, signals: ReadonlyMap<string, SignalSample>) => ObservationEvidence;

function sourceObservation(
  agent: string,
  source: PerceptionSource,
  tick: number,
  details: Pick<ObservationEvidence, "origin" | "coverage" | "value" | "invalid" | "revision">,
) {
  return immutable<ObservationEvidence>({
    id: JSON.stringify([agent, source.id, tick, details.origin]),
    key: source.key,
    agent,
    source: source.id,
    observedAt: tick,
    expiresAt: tick + source.ttl,
    confidence: source.confidence,
    trust: source.trust,
    ...details,
  });
}

function compileSource(
  agent: string,
  source: PerceptionSource,
  reader: SemanticReader,
): Sampling | undefined {
  if (source.kind === "signal")
    return (tick, signals) => {
      const delivery = signals.get(source.port);
      if (!delivery)
        return sourceObservation(agent, source, tick, {
          origin: source.port,
          coverage: "partial",
          invalid: "signal unavailable",
        });
      return sourceObservation(agent, source, delivery.at, {
        origin: JSON.stringify([source.port, delivery.revision, delivery.sequence]),
        coverage: "complete",
        value: delivery.value,
      });
    };
  const initial = readSemanticView(reader, source.scope);
  const compiled = (() => {
    if (source.kind === "spatial") return compileSemanticQuery(source.query);
    return compileSemanticQuery(source.query, "operational");
  })();
  if (compiled instanceof SemanticQueryRejected) return;
  // Operational identities are never reissued. A live read can observe a future
  // holding or reservation while the fixed reader still owns the same lineage.
  const operational = "scope" in compiled;
  const query = (() => {
    if (operational) return compiled.evaluate;
    return compiled.bind(initial);
  })();
  return (tick) => {
    const view = readSemanticView(reader, source.scope);
    const result = query(view);
    const revision = view.operational?.revision;
    let origin = JSON.stringify(result.members);
    if (!operational)
      origin = JSON.stringify([
        view.worlds.map((world) => ({
          id: world.document.id,
          ...("revision" in world && { revision: world.revision }),
          ...("tick" in world && { tick: world.tick }),
        })),
        result.members,
      ]);
    if (
      result.issues.length ||
      view.missingWorlds?.length ||
      (operational &&
        (!view.operational || view.operational.lineage !== initial.operational?.lineage))
    )
      return sourceObservation(agent, source, tick, {
        origin,
        revision,
        coverage: "partial",
        invalid: "query unavailable",
      });
    if (result.members.length >= source.test.minimum)
      return sourceObservation(agent, source, tick, {
        origin,
        revision,
        coverage: source.test.coverage,
        value: source.test.matched,
      });
    if (source.test.coverage === "complete")
      return sourceObservation(agent, source, tick, {
        origin,
        revision,
        coverage: "complete",
        value: source.test.unmatched,
      });
    return sourceObservation(agent, source, tick, { origin, revision, coverage: "partial" });
  };
}

function bindingState(binding: AutonomousEntity["binding"], reader: SemanticReader) {
  if (!binding) return () => "unbound" as const;
  const scope = { worlds: [binding.world] };
  const cut = readSemanticView(reader, scope);
  const lineage = cut.worlds[0]?.lineage;
  if (!lineage) return () => "invalid" as const;
  if (binding.kind === "world")
    return () => {
      if (reader.read(binding.world)?.lineage === lineage) return "bound" as const;
      return "invalid" as const;
    };
  const target = (() => {
    if (binding.kind === "area")
      return { kind: "area" as const, id: binding.area, world: binding.world };
    return { kind: "node" as const, id: binding.node, world: binding.world };
  })();
  const node = cut.worlds[0]?.document.nodes.find(({ id }) => id === target.id);
  if (binding.kind === "group" && node?.kind !== "group") return () => "invalid" as const;
  if (binding.kind === "object" && node?.kind === "group") return () => "invalid" as const;
  const selection = captureSelection(cut, [target]);
  return () => {
    const current = readSemanticView(reader, scope);
    if (selection.resolve(current).members.length === 1) return "bound" as const;
    return "invalid" as const;
  };
}

export function openPerception(entity: AutonomousEntity, reader: SemanticReader) {
  const sources: Sampling[] = [];
  for (const source of entity.sources) {
    const compiled = compileSource(entity.id, source, reader);
    if (!compiled) return rejectAutonomy("schema", source.id);
    sources.push(compiled);
  }
  const memory = new Map<string, ObservationEvidence[]>();
  const binding = bindingState(entity.binding, reader);
  const retain = (observation: ObservationEvidence) => {
    const history = memory.get(observation.key) ?? [];
    if (history.some(({ id }) => id === observation.id)) return;
    history.push(observation);
    const localHistory = history.filter(
      ({ agent, source }) => agent === observation.agent && source === observation.source,
    );
    if (localHistory.length > 8) history.splice(history.indexOf(localHistory[0]!), 1);
    memory.set(observation.key, history);
  };
  const sample = (tick: number, signals: ReadonlyMap<string, SignalSample>) => {
    for (const source of sources) retain(source(tick, signals));
  };
  return {
    binding,
    sample,
    retain,
    beliefs: (tick: number) =>
      immutable([...memory].map(([key, evidence]) => reconcile(key, [...evidence], tick))),
    privateEvidence: (key: string) =>
      (memory.get(key) ?? []).filter(({ agent }) => agent === entity.id).at(-1),
  };
}
const rank = (a: ObservationEvidence, b: ObservationEvidence) =>
  b.trust - a.trust || b.observedAt - a.observedAt || b.confidence - a.confidence;

export function reconcile(
  key: string,
  evidence: readonly ObservationEvidence[],
  tick: number,
): Belief {
  const latest = new Map<string, ObservationEvidence>();
  for (const observation of evidence) {
    const id = JSON.stringify([observation.agent, observation.source]);
    const prior = latest.get(id);
    if (observation.observedAt <= tick && (!prior || prior.observedAt <= observation.observedAt))
      latest.set(id, observation);
  }
  const current = [...latest.values()];
  const fresh = current.filter(({ expiresAt }) => tick < expiresAt);
  const valid = fresh
    .filter(({ value, invalid }) => value !== undefined && !invalid)
    .sort((a, b) => rank(a, b) || compareId(a.id, b.id));
  const winner = valid[0];
  if (winner) {
    if (valid.some((other) => rank(winner, other) === 0 && other.value !== winner.value))
      return { key, status: "contested", evidence };
    return { key, status: "known", value: winner.value, confidence: winner.confidence, evidence };
  }
  let status: Belief["status"] = "unknown";
  if (current.length && !fresh.length) status = "expired";
  else if (fresh.some(({ invalid }) => invalid)) status = "invalid";
  return { key, status, evidence };
}
