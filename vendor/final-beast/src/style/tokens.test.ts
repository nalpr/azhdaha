import { describe, expect, test } from "bun:test";
import { cssProperties, label, material, type, detail, detailFor, space } from "./tokens";

const channel = (value: number) => {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

const luminance = (hex: string) => {
  const value = Number.parseInt(hex.slice(1), 16);
  return (
    0.2126 * channel((value >> 16) & 255) +
    0.7152 * channel((value >> 8) & 255) +
    0.0722 * channel(value & 255)
  );
};

const contrast = (a: string, b: string) => {
  const [light, dark] = [luminance(a), luminance(b)].sort((left, right) => right - left);
  return ((light ?? 0) + 0.05) / ((dark ?? 0) + 0.05);
};

const surfaces = [material.canvas, material.raised, material.selected] as const;

describe("visual vocabulary", () => {
  test("text keeps its contrast on every surface", () => {
    for (const surface of surfaces) {
      expect(contrast(material.body, surface)).toBeGreaterThanOrEqual(7);
      expect(contrast(material.heading, surface)).toBeGreaterThanOrEqual(7);
      expect(contrast(material.secondary, surface)).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast(material.caption, material.canvas)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(material.icon, material.canvas)).toBeGreaterThanOrEqual(3);
  });

  test("every label clears 3:1 on every surface, including the selected row", () => {
    const failures = Object.entries(label).flatMap(([role, value]) =>
      surfaces
        .map((surface) => ({ role, surface, ratio: contrast(value, surface) }))
        .filter((entry) => entry.ratio < 3),
    );
    expect(failures).toEqual([]);
  });

  test("one family, roles separated by size and measure", () => {
    const sizes = [
      type.display.size,
      type.title.size,
      type.reading.size,
      type.body.size,
      type.label.size,
      type.caption.size,
    ];
    expect(new Set(sizes).size).toBe(sizes.length);
    expect(type.reading.measure).toBe("62ch");
    for (let index = 1; index < sizes.length; index++)
      expect(sizes[index]).toBeLessThan(sizes[index - 1] ?? 0);
  });

  test("geometry and scale are a 4px rhythm", () => {
    for (const value of Object.values(space)) expect(value % 4).toBe(0);
  });

  test("detail bands are one declaration", () => {
    expect(detailFor(0.2)).toBe("overview");
    expect(detailFor(detail.sections)).toBe("sections");
    expect(detailFor(detail.reading - 0.01)).toBe("sections");
    expect(detailFor(detail.reading)).toBe("reading");
    expect(detailFor(2)).toBe("reading");
  });

  test("no module outside the vocabulary declares a color", async () => {
    const offenders: string[] = [];
    for (const pattern of ["src/**/*.ts", "examples/**/*.ts"]) {
      for await (const file of new Bun.Glob(pattern).scan({
        cwd: new URL("../../", import.meta.url).pathname,
      })) {
        if (file === "src/style/tokens.ts") continue;
        if (/\.(test|proof|bench)\.ts$/.test(file)) continue;
        const text = await Bun.file(new URL(`../../${file}`, import.meta.url)).text();
        if (/#[0-9a-fA-F]{6}\b/.test(text)) offenders.push(file);
      }
    }
    expect(offenders).toEqual([]);
  });

  const root = new URL("../../", import.meta.url).pathname;
  const readCss = async () => {
    const files: string[] = [];
    for (const pattern of ["src/**/*.css", "examples/**/*.css"])
      for await (const file of new Bun.Glob(pattern).scan({ cwd: root })) files.push(file);
    const texts = await Promise.all(
      files.map((file) => Bun.file(new URL(file, `file://${root}`)).text()),
    );
    return texts.join("\n");
  };

  test("no stylesheet declares a raw color", async () => {
    const css = await readCss();
    expect(css.match(/#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/g) ?? []).toEqual([]);
  });

  test("every custom property used by a stylesheet is declared", async () => {
    const css = await readCss();
    const used = new Set([...css.matchAll(/var\((--[a-z0-9-]+)/g)].map((match) => match[1]!));
    const declared = new Set(Object.keys(cssProperties()));
    for (const match of css.matchAll(/(--[a-z0-9-]+)\s*:/g)) declared.add(match[1]!);
    for (const pattern of ["src/**/*.ts", "examples/**/*.ts"]) {
      for await (const file of new Bun.Glob(pattern).scan({ cwd: root })) {
        const text = await Bun.file(new URL(file, `file://${root}`)).text();
        for (const match of text.matchAll(/["'`](--[a-z0-9-]+)["'`]/g)) declared.add(match[1]!);
      }
    }
    expect([...used].filter((name) => !declared.has(name))).toEqual([]);
  });
});
