import type { Icon } from "../kit/draw";
import type { P, Stage } from "../kit/stage";
import type { Neon } from "../style/palette";

export type Glyph = "play" | "check" | "fire" | "roar" | "next" | "spark" | "save";
export type Action = { glyph: Glyph; run: () => void } | undefined;
export type Ctx = {
  stage: Stage;
  /** Engine-verified outcome; `facts` is what the engine said. */
  win: (facts: unknown) => void;
  lose: (advice: string, facts: unknown) => void;
  action: (a: Action) => void;
  /** Named stage points for the scripted proof (and nothing else). */
  expose: (points: Record<string, () => P>, facts?: () => unknown) => void;
  restart: () => void;
  /** Levels the player has already won (engine read of the progress World). */
  won: () => number[];
  /** Remember a choice in the progress World (it shapes the prize dragon). */
  trait: (key: string, value: string) => void;
};
export type Level = { id: string; hue: Neon; icon: Icon; mount: (ctx: Ctx) => void | (() => void) };
export type LevelMeta = { id: string; hue: Neon; icon: Icon; load: () => Promise<Level> };
