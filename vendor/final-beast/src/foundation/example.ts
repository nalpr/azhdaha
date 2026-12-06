import { Schema } from "effect";
import { NodeId, WorldId } from "../contracts";
import type { WorldDocument } from "../world-document";

export const ExampleSourceSchema = Schema.Struct({
  libraryItem: Schema.String,
  title: Schema.String,
  url: Schema.String,
  revision: Schema.String,
  transcript: Schema.String,
  html: Schema.String,
  audio: Schema.String,
});
export type ExampleSource = typeof ExampleSourceSchema.Type;

export const ExampleTerritorySchema = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  area: Schema.String,
  summary: Schema.String,
});
export type ExampleTerritory = typeof ExampleTerritorySchema.Type;

export const ExamplePassageSchema = Schema.Struct({
  heading: Schema.String,
  paragraph: Schema.Int,
  text: Schema.String,
});
export type ExamplePassage = typeof ExamplePassageSchema.Type;

export const ExampleStatementSchema = Schema.Struct({
  id: Schema.String,
  node: NodeId,
  territory: Schema.String,
  kind: Schema.Literals(["claim", "interpretation", "challenge", "alternative"]),
  authorKind: Schema.Literals(["naval", "ai", "participant"]),
  author: Schema.String,
  title: Schema.String,
  body: Schema.String,
  passages: Schema.Array(ExamplePassageSchema),
  assumption: Schema.optionalKey(Schema.String),
  resolution: Schema.optionalKey(Schema.String),
});
export type ExampleStatement = typeof ExampleStatementSchema.Type;

export const ExampleRelationshipSchema = Schema.Struct({
  id: Schema.String,
  from: Schema.String,
  to: Schema.String,
  kind: Schema.Literals([
    "supports",
    "contrasts",
    "assumes",
    "interprets",
    "challenges",
    "example",
    "alternative",
  ]),
  label: Schema.String,
  /** The relationship this participant response answers, when explicit. */
  respondsTo: Schema.optionalKey(Schema.String),
});
export type ExampleRelationship = typeof ExampleRelationshipSchema.Type;

export const ExampleBookmarkSchema = Schema.Struct({
  id: Schema.String,
  statement: Schema.optionalKey(Schema.String),
  /** A source section, when the reader marks inside the reading field. */
  section: Schema.optionalKey(Schema.String),
  seconds: Schema.Finite,
  author: Schema.String,
  createdAt: Schema.String,
});
export type ExampleBookmark = typeof ExampleBookmarkSchema.Type;

/**
 * The complete source hierarchy. Sections keep the publication's order and
 * identity; the reading surface renders this material rather than a summary.
 */
export const ReadingParagraphSchema = Schema.Struct({
  id: Schema.String,
  text: Schema.String,
});
export type ReadingParagraph = typeof ReadingParagraphSchema.Type;

export const ReadingSectionSchema = Schema.Struct({
  id: Schema.String,
  number: Schema.Int,
  title: Schema.String,
  paragraphs: Schema.Array(ReadingParagraphSchema),
});
export type ReadingSection = typeof ReadingSectionSchema.Type;

export const ReadingSchema = Schema.Struct({
  version: Schema.Literal(1),
  sections: Schema.Array(ReadingSectionSchema),
});
export type Reading = typeof ReadingSchema.Type;

export const HighlightSelection = Schema.Struct({
  paragraph: Schema.NonEmptyString,
  start: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  quote: Schema.NonEmptyString.check(Schema.isMaxLength(1600)),
});
export type HighlightSelection = typeof HighlightSelection.Type;
const PersonalHighlight = Schema.Struct({
  ...HighlightSelection.fields,
  node: NodeId,
  author: Schema.NonEmptyString,
});

const exampleVersion = Schema.Literal(1);
const exampleFields = {
  source: ExampleSourceSchema,
  reading: Schema.optionalKey(ReadingSchema),
  territories: Schema.Array(ExampleTerritorySchema),
  statements: Schema.Array(ExampleStatementSchema),
  relationships: Schema.Array(ExampleRelationshipSchema),
  bookmarks: Schema.Array(ExampleBookmarkSchema),
  highlights: Schema.optionalKey(Schema.Array(PersonalHighlight)),
};
export const ExampleSchema = Schema.Struct({
  version: exampleVersion,
  world: WorldId,
  ...exampleFields,
});
export type Example = typeof ExampleSchema.Type;

/** Legacy files used `atlas` and did not name their owning World. */
export const LegacyExampleSchema = Schema.Struct({ version: exampleVersion, ...exampleFields });
export type LegacyExample = typeof LegacyExampleSchema.Type;

export type ExampleWorld = Readonly<{ id: WorldId; document: WorldDocument }>;

export function matchesSelection(reading: Reading | undefined, selection: HighlightSelection) {
  const paragraph = reading?.sections
    .flatMap((section) => section.paragraphs)
    .find((entry) => entry.id === selection.paragraph);
  return (
    paragraph?.text.slice(selection.start, selection.start + selection.quote.length) ===
    selection.quote
  );
}

const unique = (values: readonly string[]) => new Set(values).size === values.length;

/** The Example and its World must be one mutually valid reading structure. */
export function exampleProblem(
  example: Example,
  worlds: readonly ExampleWorld[],
): string | undefined {
  const world = worlds.find((entry) => entry.id === example.world);
  if (!world) return `The example names World ${example.world}, which is not in the file.`;
  if (!unique(example.territories.map((territory) => territory.id)))
    return "Example territory ids must be unique.";
  if (!unique(example.statements.map((statement) => statement.id)))
    return "Example statement ids must be unique.";
  if (!unique(example.statements.map((statement) => String(statement.node))))
    return "Example statements must name distinct nodes.";
  if (!unique(example.relationships.map((relationship) => relationship.id)))
    return "Example relationship ids must be unique.";
  if (!unique(example.bookmarks.map((bookmark) => bookmark.id)))
    return "Example bookmark ids must be unique.";

  const nodes = new Set(world.document.nodes.map((node) => String(node.id)));
  const areas = new Set(world.document.areas.map((area) => String(area.id)));
  const territories = new Set(example.territories.map((territory) => territory.id));
  const statements = new Set(example.statements.map((statement) => statement.id));

  for (const territory of example.territories)
    if (!areas.has(territory.area))
      return `Territory ${territory.id} names an unknown Area in World ${example.world}.`;

  for (const statement of example.statements) {
    if (!territories.has(statement.territory))
      return `Statement ${statement.id} names an unknown territory.`;
    if (!nodes.has(String(statement.node)))
      return `Statement ${statement.id} names a node outside World ${example.world}.`;
    if (statement.authorKind === "naval" && statement.kind !== "claim")
      return `Naval statement ${statement.id} must be a claim.`;
    if (statement.authorKind === "naval" && statement.passages.length === 0)
      return `Naval statement ${statement.id} must retain a source passage.`;
    if (statement.authorKind === "ai" && statement.passages.length > 0)
      return `AI statement ${statement.id} must not claim Naval passages.`;
    if (
      statement.authorKind === "participant" &&
      statement.kind !== "challenge" &&
      statement.kind !== "alternative"
    )
      return `Participant statement ${statement.id} must be a challenge or alternative.`;
  }

  for (const relationship of example.relationships) {
    if (!statements.has(relationship.from) || !statements.has(relationship.to))
      return `Relationship ${relationship.id} names an unknown statement.`;
    if (relationship.respondsTo !== undefined) {
      if (relationship.respondsTo === relationship.id)
        return `Relationship ${relationship.id} cannot respond to itself.`;
      if (!example.relationships.some((entry) => entry.id === relationship.respondsTo))
        return `Relationship ${relationship.id} responds to an unknown relationship.`;
    }
  }

  const readingSections = new Set(example.reading?.sections.map((entry) => entry.id) ?? []);
  for (const bookmark of example.bookmarks)
    if (bookmark.statement === undefined && bookmark.section === undefined)
      return `Bookmark ${bookmark.id} names neither a statement nor a section.`;
    else if (bookmark.statement !== undefined && bookmark.section !== undefined)
      return `Bookmark ${bookmark.id} names both a statement and a section.`;
    else if (bookmark.statement !== undefined && !statements.has(bookmark.statement))
      return `Bookmark ${bookmark.id} names an unknown statement.`;
    else if (bookmark.section !== undefined && !readingSections.has(bookmark.section))
      return `Bookmark ${bookmark.id} names an unknown reading section.`;

  if (
    !unique((example.highlights ?? []).map(({ node }) => node)) ||
    example.highlights?.some(
      (item) =>
        !matchesSelection(example.reading, item) ||
        !nodes.has(item.node) ||
        !world.document.presentations?.items.some(
          (presentation) =>
            presentation.id === item.node &&
            presentation.target?.kind === "node" &&
            presentation.target.id === item.node &&
            presentation.content.kind === "text" &&
            presentation.content.value === item.quote,
        ),
    )
  )
    return "A personal highlight has an invalid source anchor or presentation.";

  if (example.reading) {
    const identities = new Set<string>();
    for (const section of example.reading.sections) {
      if (identities.has(section.id)) return `Reading section ${section.id} is duplicated.`;
      identities.add(section.id);
      if (!section.title.trim()) return `Reading section ${section.id} has no title.`;
      if (!section.paragraphs.length) return `Reading section ${section.id} has no paragraphs.`;
      for (const paragraph of section.paragraphs) {
        if (identities.has(paragraph.id)) return `Reading identity ${paragraph.id} is duplicated.`;
        if (!paragraph.text.trim()) return `Reading paragraph ${paragraph.id} is empty.`;
        identities.add(paragraph.id);
      }
    }
  }

  return undefined;
}

/** Bind a legacy Example to the one World that resolves its authored references. */
export function legacyExampleWorld(
  example: LegacyExample,
  worlds: readonly WorldDocument[],
): WorldId | undefined {
  const matches = worlds.filter(
    (document) =>
      !exampleProblem({ ...example, world: document.id }, [{ id: document.id, document }]),
  );
  return matches.length === 1 ? matches[0]!.id : undefined;
}
