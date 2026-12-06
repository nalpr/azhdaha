import { afterEach, describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rename, rm, symlink, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { nodeId, worldId } from "../contracts";
import { transformAt } from "../spatial-affine";
import { emptyWorld, writeWorld } from "../world-document";
import { FoundationSession } from "./session";
import { WorldRefused } from "./schema";

const spaces: string[] = [];
const issuer = crypto.randomUUID();
const space = async () => {
  const path = await mkdtemp(join(tmpdir(), "final-beast-foundation-"));
  spaces.push(path);
  return path;
};
const fixture = () => {
  const hall = {
    ...emptyWorld("hall"),
    nodes: [
      { id: nodeId("north"), kind: "panel", parent: null, pose: transformAt(40, 30) },
      { id: nodeId("south"), kind: "panel", parent: null, pose: transformAt(180, 90) },
    ],
    areas: [
      {
        id: "study" as never,
        label: "Study",
        shape: { kind: "rect" as const, x: 100, y: 60, width: 240, height: 160 },
        intensity: 0.5,
        edge: "inclusive" as const,
      },
      {
        id: "reasoning" as never,
        label: "Your reasoning",
        shape: { kind: "rect" as const, x: 300, y: 30, width: 400, height: 200 },
        intensity: 0.5,
        edge: "inclusive" as const,
      },
    ],
    entrances: [
      {
        id: "door" as never,
        object: nodeId("south"),
        destination: worldId("garden"),
        point: { x: 20, y: 0 },
        focus: { x: 0, y: 0 },
        zoom: 1,
        radius: 20,
        apertureRadius: 12,
      },
    ],
  };
  const garden = {
    ...emptyWorld("garden"),
    nodes: [{ id: nodeId("flower"), kind: "panel", parent: null, pose: transformAt(10, 10) }],
  };
  return {
    version: 1 as const,
    worlds: [hall, garden],
    example: {
      version: 1 as const,
      world: worldId("hall"),
      source: {
        libraryItem: "naval:rich",
        title: "How to Get Rich",
        url: "https://nav.al/rich",
        revision: "2025-11-07",
        transcript: "/source/naval/transcript",
        html: "/source/naval/html",
        audio: "/source/naval/audio",
      },
      territories: [
        {
          id: "reasoning",
          title: "Your reasoning",
          area: "reasoning",
          summary: "Participant-authored challenges.",
        },
      ],
      statements: [
        {
          id: "claim-north",
          node: nodeId("north"),
          territory: "reasoning",
          kind: "claim" as const,
          authorKind: "naval" as const,
          author: "Naval Ravikant",
          title: "North claim",
          body: "A source claim.",
          passages: [
            {
              heading: "North",
              paragraph: 0,
              text: "A retained source passage for the session fixture.",
            },
          ],
        },
        {
          id: "claim-south",
          node: nodeId("south"),
          territory: "reasoning",
          kind: "claim" as const,
          authorKind: "naval" as const,
          author: "Naval Ravikant",
          title: "South claim",
          body: "A second source claim.",
          passages: [
            {
              heading: "South",
              paragraph: 1,
              text: "A retained second source passage for the session fixture.",
            },
          ],
        },
      ],
      relationships: [
        {
          id: "rel-north-south",
          from: "claim-north",
          to: "claim-south",
          kind: "supports" as const,
          label: "north supports south",
        },
      ],
      bookmarks: [],
    },
  };
};
const write = async (path: string, value: unknown) => {
  await writeFile(path, `${JSON.stringify(value, null, 2)}\n`, "utf8");
  return path;
};
const open = async () => {
  const directory = await space();
  const path = join(directory, "world.json");
  await write(path, fixture());
  return { directory, path, session: await FoundationSession.open(path) };
};

afterEach(async () => {
  for (const path of spaces.splice(0)) await rm(path, { recursive: true, force: true });
});

describe("foundation session", () => {
  test("retains one exact review and publishes one committed move", async () => {
    const { session } = await open();
    const before = session.read();
    expect(before.sequence).toBe(0);
    expect(before.worlds.map((world) => String(world.id))).toEqual(["hall", "garden"]);

    const review = session.preview({
      session: session.id,
      issuer,
      base: before.sequence,
      world: worldId("hall"),
      edit: { kind: "move", id: nodeId("north"), edit: { translate: { x: 25, y: -10 } } },
    });
    if (review instanceof WorldRefused) throw review;
    expect(review.candidate.nodes.find((node) => node.id === "north")).toBeDefined();
    expect(review.changed.map(String)).toContain("north");

    expect(
      session.confirm({ session: session.id, issuer: "other", base: 0, review: review.id }),
    ).toMatchObject({ reason: "review" });
    expect(session.cancel({ session: session.id, issuer: "other", review: review.id })).toBe(false);
    expect(session.confirm({ session: "other", issuer, base: 0, review: review.id })).toMatchObject(
      { reason: "stale" },
    );
    const committed = session.confirm({
      session: session.id,
      issuer,
      base: before.sequence,
      review: review.id,
    });
    if (committed instanceof WorldRefused) throw committed;
    expect(committed.sequence).toBe(1);
    expect(committed.saved).toBe(false);
    expect(
      session.confirm({ session: session.id, issuer, base: 1, review: review.id }),
    ).toMatchObject({ reason: "review" });
    expect(session.read().sequence).toBe(1);
  });

  test("rejects stale and unknown review tickets without changing the World", async () => {
    const { session } = await open();
    const first = session.preview({
      session: session.id,
      issuer,
      base: 0,
      world: worldId("hall"),
      edit: { kind: "move", id: nodeId("north"), edit: { translate: { x: 10, y: 0 } } },
    });
    if (first instanceof Error) throw first;
    session.cancel({ session: session.id, issuer, review: first.id });

    const second = session.preview({
      session: session.id,
      issuer,
      base: 0,
      world: worldId("hall"),
      edit: { kind: "move", id: nodeId("south"), edit: { translate: { x: 0, y: 10 } } },
    });
    if (second instanceof WorldRefused) throw second;
    expect(
      session.confirm({ session: session.id, issuer, base: 0, review: first.id }),
    ).toMatchObject({ reason: "review" });

    const committed = session.confirm({ session: session.id, issuer, base: 0, review: second.id });
    if (committed instanceof WorldRefused) throw committed;
    expect(
      session.preview({
        session: session.id,
        issuer,
        base: 0,
        world: worldId("hall"),
        edit: { kind: "move", id: nodeId("north"), edit: { translate: { x: 1, y: 0 } } },
      }),
    ).toMatchObject({ reason: "stale" });
    expect(session.read().sequence).toBe(1);
  });

  test("save is atomic, refuses external changes and reopens in a fresh session", async () => {
    const { path, session } = await open();
    const review = session.preview({
      session: session.id,
      issuer,
      base: 0,
      world: worldId("hall"),
      edit: { kind: "move", id: nodeId("north"), edit: { translate: { x: 30, y: 15 } } },
    });
    if (review instanceof WorldRefused) throw review;
    const committed = session.confirm({ session: session.id, issuer, base: 0, review: review.id });
    if (committed instanceof WorldRefused) throw committed;
    const saved = await session.save({ session: session.id, base: 1, mode: "save" });
    if (saved instanceof WorldRefused) throw saved;
    expect(saved.sequence).toBe(1);

    const disk = JSON.parse(await readFile(path, "utf8"));
    expect(disk.version).toBe(1);
    expect(disk.worlds).toHaveLength(2);

    const reopened = await FoundationSession.open(path);
    const north = reopened.read().worlds[0]!.document.nodes.find((node) => node.id === "north");
    expect(north).toBeDefined();

    const text = await readFile(path, "utf8");
    await writeFile(path, `${text}\n`, "utf8");
    expect(await session.save({ session: session.id, base: 1, mode: "save" })).toMatchObject({
      reason: "destination-changed",
    });
    expect(reopened.read().sequence).toBe(0);
  });

  test("a copy never overwrites and a stale save writes nothing", async () => {
    const { directory, path, session } = await open();
    const before = await readFile(path, "utf8");
    const copy = join(directory, "copy.json");
    await writeFile(copy, "occupied", "utf8");
    expect(
      await session.save({ session: session.id, base: 0, mode: "copy", path: copy }),
    ).toMatchObject({
      reason: "destination-changed",
    });
    expect(await readFile(copy, "utf8")).toBe("occupied");

    const review = session.preview({
      session: session.id,
      issuer,
      base: 0,
      world: worldId("hall"),
      edit: { kind: "move", id: nodeId("south"), edit: { translate: { x: 5, y: 5 } } },
    });
    if (review instanceof WorldRefused) throw review;
    const saved = await session.save({ session: session.id, base: 0, mode: "save" });
    if (saved instanceof WorldRefused) throw saved;
    const savedText = await readFile(path, "utf8");
    const committed = session.confirm({ session: session.id, issuer, base: 0, review: review.id });
    if (committed instanceof WorldRefused) throw committed;
    expect(await session.save({ session: session.id, base: 0, mode: "save" })).toMatchObject({
      reason: "stale",
    });
    expect(await readFile(path, "utf8")).toBe(savedText);
    expect(before).toBe(savedText);
  });

  test("a successful copy leaves the open file's provenance and saved revision alone", async () => {
    const { directory, path, session } = await open();
    const original = await readFile(path, "utf8");
    const review = session.preview({
      session: session.id,
      issuer,
      base: 0,
      world: worldId("hall"),
      edit: { kind: "move", id: nodeId("north"), edit: { translate: { x: 7, y: 0 } } },
    });
    if (review instanceof WorldRefused) throw review;
    expect(
      session.confirm({ session: session.id, issuer, base: 0, review: review.id }),
    ).toMatchObject({ sequence: 1 });
    const copy = join(directory, "copy.json");
    expect(
      await session.save({ session: session.id, base: 1, mode: "copy", path: copy }),
    ).toMatchObject({ sequence: 1 });
    expect(session.read().saved).toBe(false);
    expect(await readFile(path, "utf8")).toBe(original);
    expect(await session.save({ session: session.id, base: 1, mode: "save" })).toMatchObject({
      sequence: 1,
    });
    expect(await readFile(path, "utf8")).toBe(await readFile(copy, "utf8"));
  });

  test("a commit arriving during save remains unsaved and the result identifies the bytes written", async () => {
    const { path, session } = await open();
    const review = session.preview({
      session: session.id,
      issuer,
      base: 0,
      world: worldId("hall"),
      edit: { kind: "move", id: nodeId("north"), edit: { translate: { x: 7, y: 0 } } },
    });
    if (review instanceof WorldRefused) throw review;
    const saving = session.save({ session: session.id, base: 0, mode: "save" });
    const competing = session.save({ session: session.id, base: 0, mode: "save" });
    expect(
      session.confirm({ session: session.id, issuer, base: 0, review: review.id }),
    ).toMatchObject({ sequence: 1 });
    expect(await competing).toMatchObject({ reason: "save" });
    expect(await saving).toMatchObject({ sequence: 0 });
    expect(session.read()).toMatchObject({ sequence: 1, saved: false });
    expect((await FoundationSession.open(path)).read().worlds[0]?.document.nodes[0]?.pose.x).toBe(
      40,
    );
  });

  test("a concurrent contribution cannot mix new Example data into the older World save", async () => {
    const { path, session } = await open();
    const review = session.compose({
      session: session.id,
      issuer,
      base: 0,
      world: worldId("hall"),
      kind: "challenge",
      target: "claim-north",
      title: "Concurrent reasoning",
      body: "This contribution belongs to the next snapshot.",
      author: "Reader",
    });
    if (review instanceof WorldRefused) throw review;
    const saving = session.save({ session: session.id, base: 0, mode: "save" });
    expect(
      session.confirm({ session: session.id, issuer, base: 0, review: review.id }),
    ).toMatchObject({
      sequence: 1,
      saved: false,
    });
    expect(await saving).toMatchObject({ sequence: 0 });
    const reopened = await FoundationSession.open(path);
    expect(reopened.read().example?.statements).toHaveLength(2);
    expect(session.read().example?.statements).toHaveLength(3);
    expect(session.read().saved).toBe(false);
    await reopened.close();
    await session.close();
  });

  test("a new file is unsaved, uses no-clobber creation, and refuses a same-byte replacement", async () => {
    const directory = await space();
    const path = join(directory, "world.json");
    const session = await FoundationSession.open(path);
    const save = { session: session.id, base: 0, mode: "save" } as const;
    expect(session.read().saved).toBe(false);
    expect(await session.save({ ...save, mode: "copy", path })).toMatchObject({
      reason: "destination-changed",
    });
    expect(await session.save(save)).toMatchObject({ sequence: 0 });
    expect(session.read().saved).toBe(true);
    const text = await readFile(path, "utf8");
    const replacement = join(directory, "replacement.json");
    await writeFile(replacement, text);
    await rename(replacement, path);
    expect(await session.save(save)).toMatchObject({ reason: "destination-changed" });
    expect(session.read().saved).toBe(false);
    const alias = join(directory, "alias.json");
    await symlink(path, alias);
    await expect(FoundationSession.open(alias)).rejects.toMatchObject({ reason: "document" });
  });

  test("an invalid edit and an unknown World are refused before publication", async () => {
    const { session } = await open();
    expect(
      session.preview({
        session: session.id,
        issuer,
        base: 0,
        world: worldId("hall"),
        edit: { kind: "move", id: nodeId("missing"), edit: { translate: { x: 1, y: 0 } } },
      }),
    ).toMatchObject({ reason: "authority" });
    expect(
      session.preview({
        session: session.id,
        issuer,
        base: 0,
        world: worldId("unknown"),
        edit: { kind: "move", id: nodeId("north"), edit: { translate: { x: 1, y: 0 } } },
      }),
    ).toMatchObject({ reason: "unknown" });
    expect(session.read().sequence).toBe(0);
  });

  test("a portable file preserves World v2 inside the envelope", async () => {
    const { session } = await open();
    const encoded = JSON.parse(writeWorld(session.read().worlds[0]!.document));
    expect(encoded.version).toBe(2);
    await session.save({ session: session.id, base: 0, mode: "save" });
    const disk = JSON.parse(await readFile(session.path, "utf8"));
    expect(disk.worlds[0].version).toBe(2);
  });

  test("a failed save check clears saved state and notifies other readers", async () => {
    const { path, session } = await open();
    const save = { session: session.id, base: 0, mode: "save" } as const;
    expect(await session.save(save)).toMatchObject({ sequence: 0 });
    expect(session.read().saved).toBe(true);
    const events: string[] = [];
    const stop = session.subscribe((event) => events.push(event.kind));

    await unlink(path);
    await mkdir(path);
    expect(await session.save(save)).toMatchObject({ reason: "save" });
    expect(session.read().saved).toBe(false);
    expect(events).toEqual(["status"]);

    await rm(path, { recursive: true, force: true });
    const other = join(path, "..", "other.json");
    await writeFile(other, "elsewhere");
    await symlink(other, path);
    expect(await session.save(save)).toMatchObject({ reason: "save" });
    expect(session.read().saved).toBe(false);
    expect(events).toEqual(["status"]);
    stop();
  });

  test("malformed UTF-8 is refused instead of silently substituted", async () => {
    const directory = await space();
    const path = join(directory, "world.json");
    const bytes = Buffer.from(JSON.stringify(fixture()));
    const index = bytes.indexOf('"hall"');
    bytes[index + 1] = 0xff;
    await writeFile(path, bytes);
    await expect(FoundationSession.open(path)).rejects.toMatchObject({ reason: "document" });
  });

  test("a participant challenge is previewed, committed, bookmarked and persisted", async () => {
    const { path, session } = await open();
    const review = session.compose({
      session: session.id,
      issuer,
      base: 0,
      world: worldId("hall"),
      kind: "challenge",
      target: "claim-north",
      title: "A different reader",
      body: "The next learner may need a different example.",
      assumption: "The same explanation fits the next learner.",
      resolution: "Show a learner whose need changes after the explanation is recorded.",
      author: "Nima",
    });
    if (review instanceof WorldRefused) throw review;
    const statement = review.example?.statements.find((entry) => entry.id.startsWith("reasoning-"));
    expect(statement).toMatchObject({
      kind: "challenge",
      authorKind: "participant",
      author: "Nima",
      title: "A different reader",
      assumption: "The same explanation fits the next learner.",
    });
    const node = review.candidate.nodes.find((entry) => entry.id === statement!.node);
    expect(node?.kind).toBe("challenge");
    expect(review.changed).toContain(statement!.node);
    const relationship = review.example?.relationships.find(
      (entry) => entry.from === statement!.id,
    );
    expect(relationship).toMatchObject({ kind: "challenges", to: "claim-north" });
    expect(
      session.confirm({ session: session.id, issuer: "other", base: 0, review: review.id }),
    ).toMatchObject({ reason: "review" });
    expect(
      session.confirm({ session: session.id, issuer, base: 0, review: review.id }),
    ).toMatchObject({ sequence: 1 });
    expect(
      session.bookmark({
        session: session.id,
        issuer,
        base: 1,
        statement: statement!.id,
        seconds: 65,
        author: "Nima",
      }),
    ).toMatchObject({ sequence: 2 });
    expect(session.read().example?.bookmarks.at(-1)).toMatchObject({
      statement: statement!.id,
      seconds: 65,
      author: "Nima",
    });
    await session.save({ session: session.id, base: 2, mode: "save" });

    const reopened = await FoundationSession.open(path);
    expect(reopened.read().example?.statements.some((entry) => entry.id === statement!.id)).toBe(
      true,
    );
    expect(reopened.read().example?.bookmarks).toHaveLength(1);
    expect(
      reopened.read().worlds[0]!.document.nodes.some((entry) => entry.id === statement!.node),
    ).toBe(true);
  });

  test("a legacy atlas file opens as an Example bound to its World", async () => {
    const directory = await space();
    const path = join(directory, "world.json");
    const value = fixture();
    const { example, ...rest } = value;
    const legacy: Record<string, unknown> = { ...example! };
    delete legacy.world;
    await write(path, { ...rest, atlas: legacy });
    const session = await FoundationSession.open(path);
    expect(session.read().example).toMatchObject({ world: worldId("hall") });
    expect(session.read().example?.statements).toHaveLength(2);
    await session.close();
  });

  test("blank reasoning never becomes a revised Example", async () => {
    const { session } = await open();
    const refused = session.compose({
      session: session.id,
      issuer,
      base: 0,
      world: worldId("hall"),
      kind: "challenge",
      target: "claim-north",
      title: " ",
      body: " ",
      author: " ",
    });
    expect(refused).toBeInstanceOf(WorldRefused);
    expect((refused as WorldRefused).reason).toBe("invalid");
    expect(session.read().sequence).toBe(0);
    expect(session.read().example?.statements).toHaveLength(2);
  });

  test("a relationship challenge keeps the link it answers", async () => {
    const { session } = await open();
    const review = session.compose({
      session: session.id,
      issuer,
      base: 0,
      world: worldId("hall"),
      kind: "challenge",
      target: "claim-south",
      relationship: "rel-north-south",
      title: "The support is conditional",
      body: "The link holds only when the learner shares the same constraint.",
      assumption: "North always supports south.",
      resolution: "Show a learner for whom north is a constraint rather than a support.",
      author: "Nima",
    });
    if (review instanceof WorldRefused) throw review;
    const statement = review.example?.statements.find((entry) => entry.id.startsWith("reasoning-"));
    const relationship = review.example?.relationships.find(
      (entry) => entry.from === statement!.id,
    );
    expect(relationship).toMatchObject({
      to: "claim-south",
      kind: "challenges",
      respondsTo: "rel-north-south",
    });
    expect(relationship?.label).toBe("challenges north supports south");
    const snapshot = session.read().example!;
    Reflect.set(snapshot.statements[0]!, "title", "Outside mutation");
    Reflect.set(statement!, "body", "Unreviewed mutation");
    expect(session.read().example?.statements[0]?.title).toBe("North claim");
    const committed = session.confirm({ session: session.id, issuer, base: 0, review: review.id });
    if (committed instanceof WorldRefused) throw committed;
    expect(committed.example?.statements.find((entry) => entry.id === statement?.id)?.body).toBe(
      "The link holds only when the learner shares the same constraint.",
    );
    await session.close();
  });

  test("an alternative preserves the relationship it answers", async () => {
    const { session } = await open();
    const review = session.compose({
      session: session.id,
      issuer,
      base: 0,
      world: worldId("hall"),
      kind: "alternative",
      target: "claim-south",
      relationship: "rel-north-south",
      title: "A different support",
      body: "A different constraint could carry the same learner.",
      author: "Nima",
    });
    if (review instanceof WorldRefused) throw review;
    const statement = review.example?.statements.find((entry) => entry.id.startsWith("reasoning-"));
    const relationship = review.example?.relationships.find(
      (entry) => entry.from === statement!.id,
    );
    expect(relationship).toMatchObject({
      to: "claim-south",
      kind: "alternative",
      respondsTo: "rel-north-south",
    });
    expect(relationship?.label).toBe("offers an alternative to north supports south");
  });

  test("a preview cannot delete a claim the Example still names", async () => {
    const { session } = await open();
    const refused = session.preview({
      session: session.id,
      issuer,
      base: 0,
      world: worldId("hall"),
      edit: { kind: "delete", id: nodeId("north") },
    });
    expect(refused).toBeInstanceOf(WorldRefused);
    expect((refused as WorldRefused).reason).toBe("authority");
    expect((refused as WorldRefused).detail).toMatch(/outside World hall/);
    expect(session.read().sequence).toBe(0);
  });
});
