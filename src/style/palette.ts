/** Neon-dark shrine palette: void, blood-neon, hex-cyan, venom, ember, ultraviolet. */
export const void_ = 0x05040a;
export const deep = 0x0d0a18;
export const plate = 0x15111f;
export const blood = 0xff2a4d;
export const cyan = 0x2af6ff;
export const venom = 0x9dff3a;
export const ember = 0xff8a1f;
export const violet = 0xa64dff;
export const magenta = 0xff3df2;
export const bone = 0xe9e4f2;
export const ash = 0x5c5670;
export const neon = { blood, cyan, venom, ember, violet, magenta } as const;
export type Neon = keyof typeof neon;
export const hex = (c: number) => `#${c.toString(16).padStart(6, "0")}`;
export function mix(a: number, b: number, t: number) {
  const ch = (s: number) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}
