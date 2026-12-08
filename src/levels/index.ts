import type { Level, LevelMeta } from "./types";

/**
 * Level list for the home coil: colour and glyph only. Each level's code (and the physics /
 * signal runtime it needs) is a separate chunk fetched when the level opens.
 */
const meta = (id: string, hue: LevelMeta["hue"], icon: LevelMeta["icon"], load: () => Promise<Level>): LevelMeta => {
  let p: Promise<Level> | undefined;
  return { id, hue, icon, load: () => (p ??= load()) };
};
export const levels: readonly LevelMeta[] = [
  meta("spine", "blood", "bone", () => import("./spine").then((m) => m.spine)),
  meta("bind", "cyan", "star", () => import("./bind").then((m) => m.bind)),
  meta("heart", "magenta", "heart", () => import("./heart").then((m) => m.heart)),
  meta("breath", "ember", "flame", () => import("./breath").then((m) => m.breath)),
  meta("vein", "venom", "vein", () => import("./vein").then((m) => m.vein)),
  meta("lair", "violet", "egg", () => import("./lair").then((m) => m.lair)),
  meta("hoard", "ember", "chain", () => import("./hoard").then((m) => m.hoard)),
  meta("forge", "cyan", "spark", () => import("./forge").then((m) => m.forge)),
  meta("brood", "venom", "rune2", () => import("./brood").then((m) => m.brood)),
  meta("hunt", "venom", "wing", () => import("./hunt").then((m) => m.hunt)),
  meta("unleash", "magenta", "drake", () => import("./unleash").then((m) => m.unleash)),
];
