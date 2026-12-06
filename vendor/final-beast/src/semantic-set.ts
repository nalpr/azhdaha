/** Shared identity-based set operations used by compiled semantic queries. */
export function intersectMembers<T>(
  first: readonly T[],
  others: readonly (readonly T[])[],
  key: (member: T) => string,
): readonly T[] {
  const sets = others.map((members) => new Set(members.map(key)));
  return first.filter((member) => sets.every((set) => set.has(key(member))));
}

export function distinctMembers<T>(members: Iterable<T>, key: (member: T) => string): readonly T[] {
  const seen = new Set<string>();
  const result: T[] = [];
  for (const member of members) {
    const id = key(member);
    if (seen.has(id)) continue;
    seen.add(id);
    result.push(member);
  }
  return result;
}

export function excludeMembers<T>(
  members: readonly T[],
  excluded: ReadonlySet<string>,
  key: (member: T) => string,
) {
  return members.filter((member) => !excluded.has(key(member)));
}
