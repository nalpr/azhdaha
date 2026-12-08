import { createHash, randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { link, open, realpath, rename, unlink } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { Schema } from "effect";
import { Authoring } from "../authoring";
import { grant } from "../authoring-grant";
import type { ReviewedConstruction } from "../authoring-review";
import { worldId, type NodeId, type WorldId, type WorldPermission } from "../contracts";
import { localAffine, transformAt } from "../spatial-affine";
import {
  emptyWorld,
  encodeWorld,
  writeWorld,
  WorldRejected,
  type WorldDocument,
} from "../world-document";
import { parseJson } from "../json";
import { WorldExecution } from "../world-execution";
import {
  exampleProblem,
  legacyExampleWorld,
  matchesSelection,
  type Example,
  type ExampleStatement,
} from "./example";
import {
  PortableWorldSchema,
  type BookmarkInput,
  type CancelInput,
  type ComposeInput,
  type ConfirmInput,
  type PreviewInput,
  type PortableView,
  type ReviewView,
  type SaveInput,
  type SaveResult,
  type SessionEvent,
  type SessionView,
  WorldRefused,
} from "./schema";

const permissions: readonly WorldPermission[] = [
  "area-policy",
  "connections",
  "entrances",
  "path-run-library",
  "presentations",
  "reusable-library",
  "selections",
  "relationship-participants",
];

type ReviewPort = ReturnType<Authoring["reviewed"]>["review"];
type Ticket = Readonly<{
  base: number;
  issuer: string;
  review: ReturnType<ReviewPort>;
  ticket: ReviewedConstruction;
  example?: Example;
  label?: string;
}>;

const refusal = (reason: WorldRefused["reason"], detail?: string) =>
  new WorldRefused(detail === undefined ? { reason } : { reason, detail });

const digest = (value: string | Uint8Array) => createHash("sha256").update(value).digest("hex");
const fileError = (error: unknown) => (error as NodeJS.ErrnoException).code;
const detail = (error: unknown) => (error instanceof Error ? error.message : String(error));
const utf8 = new TextDecoder("utf-8", { fatal: true });

type FileIdentity = Readonly<{ device: bigint; inode: bigint; digest: string }>;

async function readSource(path: string) {
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = await file.stat({ bigint: true });
    if (!stat.isFile()) throw new Error("The World source must be a regular file."); // BOUNDARY: the caller converts this to WorldRefused.
    const bytes = await file.readFile();
    return {
      text: utf8.decode(bytes),
      identity: { device: stat.dev, inode: stat.ino, digest: digest(bytes) },
    };
  } finally {
    await file.close();
  }
}

/**
 * One process-local owner of the committed personal World file. Structural
 * admission stays in WorldExecution; this class adds session sequencing,
 * retained review tickets, exact save and a small change channel.
 */
export class FoundationSession {
  readonly id = randomUUID();
  readonly #path: string;
  readonly #execution: WorldExecution;
  readonly #worldIds: readonly WorldId[];
  readonly #reviews = new Map<string, Ticket>();
  readonly #listeners = new Set<(event: SessionEvent) => void>();
  #sequence = 0;
  #savedSequence: number | undefined;
  #fileIdentity: FileIdentity | undefined;
  #saving: Promise<SaveResult | WorldRefused> | undefined;
  #view: PortableView | undefined;
  #example: Example | undefined;
  #closed = false;

  private constructor(
    path: string,
    worlds: readonly WorldDocument[],
    identity: FileIdentity | undefined,
    view: PortableView | undefined,
    example: Example | undefined,
  ) {
    this.#path = path;
    this.#fileIdentity = identity;
    this.#savedSequence = identity ? 0 : undefined;
    this.#view = view;
    this.#example = example;
    const execution = WorldExecution.open(worlds);
    if (execution instanceof WorldRejected)
      throw refusal("document", `${execution.world}: ${execution.detail ?? execution.reason}`);
    this.#execution = execution;
    this.#worldIds = worlds.map((world) => world.id);
    if (example) {
      const problem = exampleProblem(
        example,
        worlds.map((document) => ({ id: document.id, document })),
      );
      if (problem) throw refusal("document", problem);
    }
  }

  static async open(path: string): Promise<FoundationSession> {
    const absolute = resolve(path);
    let sourcePath = absolute;
    try {
      sourcePath = join(await realpath(dirname(absolute)), basename(absolute));
      const { text, identity } = await readSource(sourcePath);
      const parsed = parseJson(text);
      if (parsed._tag === "Failure")
        throw refusal("document", "The file is not a portable Final Beast World.");
      const result = Schema.decodeUnknownResult(PortableWorldSchema)(parsed.success);
      if (result._tag === "Failure")
        throw refusal("document", "The file is not a portable Final Beast World.");
      const decoded = result.success;
      if (decoded.example && decoded.atlas)
        throw refusal("document", "The file declares both example and legacy atlas data.");
      let example = decoded.example;
      if (!example && decoded.atlas) {
        const world = legacyExampleWorld(decoded.atlas, decoded.worlds);
        if (!world)
          throw refusal("document", "The legacy example cannot be bound to exactly one World.");
        example = { ...decoded.atlas, world };
      }
      return new FoundationSession(sourcePath, decoded.worlds, identity, decoded.view, example);
    } catch (error) {
      if (error instanceof WorldRefused) throw error;
      if (fileError(error) === "ENOENT")
        return new FoundationSession(
          sourcePath,
          [emptyWorld("personal")],
          undefined,
          undefined,
          undefined,
        );
      throw refusal("document", detail(error));
    }
  }

  get path() {
    return this.#path;
  }

  read(): SessionView {
    const worlds = this.#worldIds.map((id) => {
      const snapshot = this.#execution.reader.read(id);
      if (!snapshot) throw refusal("unknown", id);
      return { id, document: snapshot.document, revision: snapshot.revision };
    });
    return {
      session: this.id,
      sequence: this.#sequence,
      worlds,
      saved: this.#sequence === this.#savedSequence,
      name: basename(this.#path),
      ...(this.#view ? { view: this.#view } : {}),
      ...(this.#example ? { example: structuredClone(this.#example) } : {}),
    };
  }

  preview(input: PreviewInput): ReviewView | WorldRefused {
    const highlight = input.highlight;
    if (highlight) {
      if (input.edit || input.edits) return refusal("invalid", "Review the highlight on its own.");
      const example = this.#example;
      const base = this.#execution.reader.read(input.world);
      if (
        !example ||
        example.world !== input.world ||
        !base ||
        !matchesSelection(example.reading, highlight)
      )
        return refusal("invalid", "The selection no longer matches this World’s source.");
      const id = `highlight-${randomUUID()}` as NodeId;
      const presentations = base.document.presentations ?? {
        version: 1 as const,
        items: [],
        repeats: [],
        appearances: [],
        assets: [],
        extensions: [],
        sync: [],
      };
      return this.#stage(
        {
          ...input,
          edits: [
            {
              kind: "place",
              node: { id, kind: "highlight", parent: null, pose: transformAt(0, 0) },
            },
            {
              kind: "put-presentation",
              presentations: {
                ...presentations,
                items: [
                  ...presentations.items,
                  {
                    id,
                    target: { kind: "node", world: input.world, id },
                    content: { kind: "text", value: highlight.quote },
                    purpose: "label",
                  },
                ],
              },
            },
          ],
        },
        {
          ...example,
          highlights: [...(example.highlights ?? []), { ...highlight, node: id, author: "Reader" }],
        },
        "Keep this personal highlight?",
      );
    }
    return this.#stage(input);
  }

  compose(input: ComposeInput): ReviewView | WorldRefused {
    if (this.#closed) return refusal("closed");
    if (input.session !== this.id || input.base !== this.#sequence)
      return refusal("stale", "The World changed; preview again.");
    const example = this.#example;
    if (!example) return refusal("unknown", "This World has no example.");
    if (input.world !== example.world)
      return refusal("unknown", "The example belongs to another World.");
    const target = example.statements.find((statement) => statement.id === input.target);
    if (!target) return refusal("unknown", input.target);
    const title = input.title.trim();
    const body = input.body.trim();
    const author = input.author.trim();
    if (!title || !body || !author)
      return refusal("invalid", "Title, reasoning and author are required.");
    const original = input.relationship
      ? example.relationships.find((relationship) => relationship.id === input.relationship)
      : undefined;
    if (input.relationship && !original) return refusal("unknown", input.relationship);
    if (original && original.from !== target.id && original.to !== target.id)
      return refusal(
        "invalid",
        "The challenged relationship does not include the target statement.",
      );
    const base = this.#execution.reader.read(input.world);
    if (!base) return refusal("unknown", input.world);
    const territory = example.territories.find((entry) => entry.id === "reasoning");
    if (!territory) return refusal("unknown", "reasoning");
    const area = base.document.areas.find((entry) => String(entry.id) === territory.area);
    const shape = area?.shape;
    const targetNode = base.document.nodes.find((entry) => String(entry.id) === target.node);
    const targetX = targetNode ? localAffine(targetNode.pose).tx : (shape?.x ?? 0);
    if (!shape) return refusal("unknown", "The reasoning Area is missing.");
    const width = shape.kind === "rect" ? shape.width : shape.rx * 2;
    const height = shape.kind === "rect" ? shape.height : shape.ry * 2;
    const columns = Math.min(8, Math.max(1, Math.floor(width / 240)));
    const columnWidth = width / columns;
    const xs = Array.from(
      { length: columns },
      (_, column) => shape.x - width / 2 + columnWidth * (column + 0.5),
    ).sort((a, b) => Math.abs(a - targetX) - Math.abs(b - targetX));
    const reasoning = new Set(
      example.statements
        .filter((statement) => statement.territory === territory.id)
        .map((statement) => statement.node),
    );
    const occupied = base.document.nodes
      .filter((node) => reasoning.has(node.id))
      .map((node) => localAffine(node.pose));
    let y = shape.y - height / 2 + 55;
    let x = xs.find((slot) =>
      occupied.every((point) => Math.hypot(point.tx - slot, point.ty - y) >= 66),
    );
    for (let row = 0; x === undefined && row < occupied.length; row++) {
      y += 86;
      x = xs.find((slot) =>
        occupied.every((point) => Math.hypot(point.tx - slot, point.ty - y) >= 66),
      );
    }
    if (x === undefined) return refusal("invalid", "No space for another contribution here.");
    const id = `reasoning-${randomUUID()}` as NodeId;
    const statement: ExampleStatement = {
      id,
      node: id,
      territory: "reasoning",
      kind: input.kind,
      authorKind: "participant",
      author,
      title,
      body,
      passages: [],
      ...(input.assumption?.trim() ? { assumption: input.assumption.trim() } : {}),
      ...(input.resolution?.trim() ? { resolution: input.resolution.trim() } : {}),
    };
    const next: Example = {
      ...example,
      statements: [...example.statements, statement],
      relationships: [
        ...example.relationships,
        {
          id: `relationship-${randomUUID()}`,
          from: id,
          to: target.id,
          kind: input.kind === "challenge" ? "challenges" : "alternative",
          label: original
            ? input.kind === "challenge"
              ? `challenges ${original.label}`
              : `offers an alternative to ${original.label}`
            : input.kind === "challenge"
              ? `challenges ${target.title}`
              : `offers an alternative to ${target.title}`,
          ...(original ? { respondsTo: original.id } : {}),
        },
      ],
    };
    return this.#stage(
      {
        session: input.session,
        base: input.base,
        issuer: input.issuer,
        world: input.world,
        edits: [
          {
            kind: "place",
            node: { id, kind: input.kind, parent: null, pose: transformAt(x, y) },
          },
        ],
      },
      next,
      input.relationship
        ? input.kind === "challenge"
          ? "Review this relationship challenge"
          : "Review this relationship alternative"
        : input.kind === "challenge"
          ? "Review this challenge"
          : "Review this alternative",
    );
  }

  bookmark(input: BookmarkInput): SessionView | WorldRefused {
    if (this.#closed) return refusal("closed");
    if (input.session !== this.id || input.base !== this.#sequence)
      return refusal("stale", "The World changed; bookmark again.");
    const example = this.#example;
    if (!example) return refusal("unknown", "This World has no example.");
    if ((input.statement === undefined) === (input.section === undefined))
      return refusal("invalid", "A bookmark names one statement or one reading section.");
    if (
      input.statement !== undefined &&
      !example.statements.some((statement) => statement.id === input.statement)
    )
      return refusal("unknown", input.statement);
    if (
      input.section !== undefined &&
      !example.reading?.sections.some((section) => section.id === input.section)
    )
      return refusal("unknown", input.section);
    this.#example = {
      ...example,
      bookmarks: [
        ...example.bookmarks,
        {
          id: `bookmark-${randomUUID()}`,
          ...(input.statement !== undefined ? { statement: input.statement } : {}),
          ...(input.section !== undefined ? { section: input.section } : {}),
          seconds: input.seconds,
          author: input.author,
          createdAt: new Date().toISOString(),
        },
      ],
    };
    this.#sequence++;
    this.#clearReviews();
    this.#emit({
      sequence: this.#sequence,
      world: example.world,
      kind: "commit",
    });
    return this.read();
  }

  #stage(input: PreviewInput, example?: Example, label?: string): ReviewView | WorldRefused {
    if (this.#closed) return refusal("closed");
    if (input.session !== this.id || input.base !== this.#sequence)
      return refusal("stale", "The World changed; preview again.");
    const edits = input.edits ?? (input.edit ? [input.edit] : []);
    if (!edits.length || (input.edit !== undefined && input.edits !== undefined))
      return refusal("invalid", "Provide one edit or one list of edits.");
    const base = this.#execution.reader.read(input.world);
    if (!base) return refusal("unknown", input.world);
    const nodes = [
      ...base.document.nodes.map((node) => node.id),
      ...edits.flatMap((edit) => (edit.kind === "place" ? [edit.node.id] : [])),
    ];
    const port = new Authoring(this.#execution).reviewed(grant(input.world, nodes, permissions));
    const review = port.review(base);
    const ticket = review.preview(() => port.authoring.stageEdits(edits, base));
    if (!ticket || ticket instanceof WorldRejected) {
      review.cancel();
      return refusal(
        ticket instanceof WorldRejected ? "authority" : "review",
        ticket instanceof WorldRejected ? (ticket.detail ?? ticket.reason) : undefined,
      );
    }
    const candidateExample = example ?? this.#example;
    if (candidateExample) {
      const candidate = ticket.worlds.find((entry) => entry.world === candidateExample.world);
      const committed = candidate
        ? undefined
        : this.#execution.reader.read(candidateExample.world)?.document;
      const world = candidate
        ? { id: candidate.world, document: candidate.view.document }
        : committed
          ? { id: candidateExample.world, document: committed }
          : undefined;
      if (!world) {
        review.cancel();
        return refusal(
          "authority",
          `The example World ${candidateExample.world} is not available.`,
        );
      }
      const problem = exampleProblem(candidateExample, [world]);
      if (problem) {
        review.cancel();
        return refusal("authority", problem);
      }
    }
    const id = randomUUID();
    this.#reviews.set(id, {
      base: input.base,
      issuer: input.issuer,
      review,
      ticket,
      ...(example ? { example } : {}),
      ...(label ? { label } : {}),
    });
    if (this.#reviews.size > 16) {
      const oldest = this.#reviews.entries().next().value;
      if (oldest) {
        this.#reviews.delete(oldest[0]);
        oldest[1].review.cancel();
      }
    }
    const changed = new Set<NodeId>();
    for (const footprint of ticket.worlds[0]?.footprint ?? [])
      for (const node of footprint.changed) changed.add(node);
    return {
      id,
      session: this.id,
      world: input.world,
      base: input.base,
      revision: base.revision,
      candidate: ticket.view.document,
      changed: [...changed],
      ...(candidateExample ? { example: structuredClone(candidateExample) } : {}),
      ...(label ? { label } : {}),
    };
  }

  confirm(input: ConfirmInput): SessionView | WorldRefused {
    if (this.#closed) return refusal("closed");
    if (input.session !== this.id || input.base !== this.#sequence)
      return refusal("stale", "The World changed; preview again.");
    const pending = this.#reviews.get(input.review);
    if (!pending || pending.issuer !== input.issuer || pending.base !== input.base)
      return refusal("review", "Unknown or consumed review.");
    this.#reviews.delete(input.review);
    const world = pending.ticket.view.document.id;
    const result = pending.review.confirm(pending.ticket);
    if (result instanceof WorldRejected)
      return refusal("authority", result.detail ?? result.reason);
    if (pending.example) this.#example = pending.example;
    this.#sequence++;
    this.#clearReviews();
    this.#emit({ sequence: this.#sequence, world, kind: "commit" });
    return this.read();
  }

  cancel(input: CancelInput): boolean {
    const pending = this.#reviews.get(input.review);
    if (input.session !== this.id || !pending || pending.issuer !== input.issuer) return false;
    this.#reviews.delete(input.review);
    pending.review.cancel();
    return true;
  }

  async save(input: SaveInput): Promise<SaveResult | WorldRefused> {
    if (this.#closed) return refusal("closed");
    if (input.session !== this.id || input.base !== this.#sequence)
      return refusal("stale", "The World changed; save again.");
    if (this.#saving) return refusal("save", "A save is already in progress.");
    const target = input.mode === "copy" ? input.path : this.#path;
    if (!target || !isAbsolute(target))
      return refusal("invalid", "The save path must be absolute.");
    const snapshot = this.read();
    const pending = this.#saveSnapshot(input.mode, target, snapshot);
    this.#saving = pending;
    try {
      return await pending;
    } finally {
      this.#saving = undefined;
    }
  }

  subscribe(listener: (event: SessionEvent) => void): () => void {
    if (this.#closed) return () => {};
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  async close(): Promise<void> {
    this.#closed = true;
    this.#clearReviews();
    this.#listeners.clear();
    await this.#saving;
  }

  async #saveSnapshot(mode: SaveInput["mode"], target: string, snapshot: SessionView) {
    const claimedSaved = this.#savedSequence === snapshot.sequence;
    try {
      const path = join(await realpath(dirname(target)), basename(target));
      if (mode === "copy" && path === this.#path)
        return refusal("destination-changed", "The copy must have a different destination.");
      const worlds = snapshot.worlds.map(({ document }) => encodeWorld(document));
      const text = `${JSON.stringify(
        {
          version: 1,
          worlds,
          ...(snapshot.view ? { view: snapshot.view } : {}),
          ...(snapshot.example ? { example: snapshot.example } : {}),
        },
        null,
        2,
      )}\n`;
      const identity = await this.#write(
        path,
        text,
        mode === "save" ? this.#fileIdentity : undefined,
      );
      if (mode === "save") {
        this.#fileIdentity = identity;
        this.#savedSequence = undefined;
      }
      const folder = await open(dirname(path), constants.O_RDONLY);
      try {
        await folder.sync();
      } finally {
        await folder.close();
      }
      if (mode === "save") {
        this.#savedSequence = snapshot.sequence;
        this.#emit({
          sequence: snapshot.sequence,
          world: snapshot.worlds[0]?.id ?? worldId(""),
          kind: "save",
        });
      }
      return { sequence: snapshot.sequence, name: basename(path) };
    } catch (error) {
      // A failed save leaves the on-disk file unverified. Never keep claiming
      // it matches this session, and tell other readers to reread.
      if (mode === "save" && claimedSaved) {
        this.#savedSequence = undefined;
        this.#emit({
          sequence: this.#sequence,
          world: snapshot.worlds[0]?.id ?? worldId(""),
          kind: "status",
        });
      }
      return error instanceof WorldRefused ? error : refusal("save", detail(error));
    }
  }

  #clearReviews(): void {
    for (const pending of this.#reviews.values()) pending.review.cancel();
    this.#reviews.clear();
  }

  #emit(event: SessionEvent): void {
    for (const listener of [...this.#listeners]) {
      try {
        listener(event);
      } catch {
        // One closed event stream cannot affect publication.
      }
    }
  }

  async #write(
    path: string,
    text: string,
    expected: FileIdentity | undefined,
  ): Promise<FileIdentity> {
    const directory = dirname(path);
    const temporary = join(directory, `.${basename(path)}.${randomUUID()}.tmp`);
    const handle = await open(
      temporary,
      constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL,
      0o600,
    );
    let renamed = false;
    try {
      let identity: FileIdentity;
      try {
        await handle.writeFile(text, "utf8");
        await handle.sync();
        const stat = await handle.stat({ bigint: true });
        identity = { device: stat.dev, inode: stat.ino, digest: digest(text) };
      } finally {
        await handle.close();
      }
      if (expected) {
        const source = await readSource(path).catch((error: unknown) => {
          if (fileError(error) === "ENOENT") return undefined;
          throw error;
        });
        const actual = source?.identity;
        if (
          !actual ||
          actual.device !== expected.device ||
          actual.inode !== expected.inode ||
          actual.digest !== expected.digest
        )
          throw refusal("destination-changed", "The file changed outside this session.");
        // Node's portable filesystem API has no conditional rename. Check after
        // staging, immediately before the atomic replacement.
        await rename(temporary, path);
        renamed = true;
      } else {
        try {
          await link(temporary, path);
        } catch (error) {
          if (fileError(error) === "EEXIST")
            throw refusal("destination-changed", "The destination already exists.");
          throw error;
        }
      }
      return identity;
    } finally {
      if (!renamed)
        await unlink(temporary).catch((error: unknown) => {
          if (fileError(error) !== "ENOENT") throw error;
        });
    }
  }
}
