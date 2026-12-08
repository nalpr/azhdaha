import { expect, test } from "bun:test";
import * as spine from "./spine";
import * as bind from "./bind";
import * as heart from "./heart";
import * as breath from "./breath";
import * as vein from "./vein";
import * as lair from "./lair";
import * as unleash from "./unleash";
import * as progress from "./progress";

test("SPINE: attach five bones at the socket, carry the family into the altar", () => {
  const t = spine.spineWorld();
  expect(spine.advice(spine.facts(t))).toBe("bones");
  // a drop away from the socket just lies there
  expect(spine.drop(t, "v0", { x: 200, y: 400 }).attached).toBe(false);
  for (const id of spine.ids) expect(spine.drop(t, id, spine.socket(t)).attached).toBe(true);
  expect(spine.facts(t).attached).toBe(5);
  expect(spine.advice(spine.facts(t))).toBe("altar");
  spine.drop(t, "skull", { x: 320, y: 190 }); // the whole spine follows
  const f = spine.facts(t);
  expect(f).toMatchObject({ attached: 5, inAltar: 6 });
  expect(spine.won(f)).toBe(true);
});

test("BIND: the collective tool turns, grows and drags all seven stars; the sigil is refused", () => {
  const t = bind.bindWorld();
  expect(bind.tool(t, ["s0", "sigil"])).toMatchObject({ refused: "unavailable" });
  expect(bind.advice(bind.facts(t))).toBe("cw");
  expect(bind.apply(t, { kind: "rotate", radians: -bind.TURN })).toBe("ok");
  expect(bind.advice(bind.facts(t))).toBe("cw"); // worse: the wrong way
  for (let i = 0; i < 3; i++) bind.apply(t, { kind: "rotate", radians: bind.TURN });
  expect(bind.advice(bind.facts(t))).toBe("grow");
  bind.apply(t, { kind: "scale", factor: bind.GROW });
  bind.apply(t, { kind: "scale", factor: bind.GROW });
  expect(bind.advice(bind.facts(t))).toBe("drag");
  const d = bind.facts(t).drift;
  bind.apply(t, { kind: "translate", delta: d });
  const f = bind.facts(t);
  expect(f.bound).toBe(7);
  expect(bind.won(f)).toBe(true);
});

test("HEART: the behavior timeline fires exactly the lit cues; the call is matched", async () => {
  const call = await heart.play("call", heart.CALL);
  expect(call.fired.map((f) => [f.beat, f.rune])).toEqual([[0, 2], [1, 0], [2, 3], [3, 1]]);
  const wrong = await heart.play("you-1", [2, 1, 3, undefined]);
  expect(heart.judge(call, wrong)).toMatchObject({ ok: false, wrong: 1 });
  const right = await heart.play("you-2", [...heart.CALL]);
  expect(heart.judge(call, right).ok).toBe(true);
});

test("BREATH: motor aim, mist drowns, bank shot off the elastic wall, three fractures", () => {
  const t = breath.breathWorld();
  const b = breath.breath(t);
  const aimTo = (taps: number) => {
    const now = Math.round(b.target / breath.STEP);
    for (let k = 0; k < Math.abs(taps - now); k++) b.nudge(taps > now ? 1 : -1);
    for (let i = 0; i < 240 && !b.settled; i++) b.step();
  };
  const shoot = () => { b.fire(); for (let i = 0; i < 200 && b.busy; i++) b.step(); for (let i = 0; i < 10; i++) b.step(); };
  shoot(); // straight up: the mist drowns it
  expect(b.drowned().length).toBe(1);
  aimTo(-10); shoot();
  aimTo(10); shoot();
  aimTo(12); shoot();
  expect(b.fractured().sort()).toEqual(["seal-c", "seal-l", "seal-r"]);
  expect(breath.won(b.fractured())).toBe(true);
  b.stop();
});

test("VEIN: rays find the burning firewall; a clean vein delivers the signal", () => {
  const t = vein.veinWorld();
  expect(vein.burns(t)?.wall).toBe("fw-0");
  expect(vein.reshape(t, "first", { x: 360, y: 475 })).toBeUndefined();
  expect(vein.burns(t)?.wall).toBe("fw-3");
  vein.reshape(t, "second", { x: 50, y: 190 });
  expect(vein.burns(t)).toBeUndefined();
  const s = vein.spark(t);
  for (let at = 0; at < 4000 && !s.delivered.length; at += 16) s.advance(at);
  expect(s.delivered.length).toBe(1);
  expect(vein.won(vein.burns(t), s.delivered.length)).toBe(true);
});

test("LAIR: hatching commits sigils into the crown row", () => {
  const t = lair.lairWorld();
  lair.hatch(t, "venom");
  lair.hatch(t, "ember");
  expect(lair.hatched(t)).toEqual(["sigil-ember", "sigil-venom"]);
  lair.hatch(t, "cyan");
  expect(lair.hatched(t).length).toBe(3);
});

test("UNLEASH: refused while linked, wings by parameter, detach, three wings break three chains", () => {
  const run = (n: number) => {
    const t = unleash.unleashWorld();
    expect(unleash.lift(t, -20)).toMatchObject({ reason: "reusable" });
    expect(unleash.setWings(t, n)).toBeUndefined();
    expect(unleash.wings(t).length).toBe(n);
    expect(unleash.detach(t)).toBeUndefined();
    expect(unleash.linked(t)).toBe(false);
    const r = unleash.roar(t);
    for (let i = 0; i < 400; i++) { if (i % 22 === 0 && i < 88) r.beat(); r.step(); }
    r.stop();
    return r.facts();
  };
  expect(unleash.won(run(2))).toBe(false);
  expect(unleash.won(run(3))).toBe(true);
});

test("progress is a World document: award, save, restore, query", () => {
  const t = progress.freshScales();
  progress.award(t, 0);
  progress.award(t, 3);
  const store = new Map<string, string>();
  progress.saveScales(t, { setItem: (k, v) => store.set(k, v) });
  const back = progress.loadScales({ getItem: (k) => store.get(k) ?? null });
  expect(progress.wonLevels(back)).toEqual([0, 3]);
});

import * as hoard from "./hoard";
import * as forgeM from "./forge";
import * as brood from "./brood";
test("HOARD: overlaps (relic or wall) are refused by grid occupancy; six relics fill one heap", () => {
  const t = hoard.hoardWorld();
  expect(hoard.drop(t, "a", { x: hoard.BOARD.x, y: hoard.BOARD.y })).toEqual({ placed: true });
  expect(hoard.drop(t, "c", { x: hoard.BOARD.x, y: hoard.BOARD.y })).toMatchObject({ refused: "occupied" });
  expect(hoard.drop(t, "c", { x: hoard.BOARD.x + 3 * hoard.C, y: hoard.BOARD.y + 3 * hoard.C })).toMatchObject({ refused: "occupied" }); // runs into the wall
  for (const [id, [c, r]] of Object.entries(hoard.solution)) hoard.drop(t, id, { x: hoard.BOARD.x + c * hoard.C, y: hoard.BOARD.y + r * hoard.C });
  expect(hoard.won(hoard.facts(t))).toBe(true);
});
test("FORGE: conservation, access and stock decide each strike; three scales", () => {
  const f = forgeM.forge();
  expect(forgeM.strike(f, { ember: 2 })).toMatchObject({ reason: "conservation" });
  expect(forgeM.strike(f, { bone: 3 })).toMatchObject({ reason: "access" });
  for (let i = 0; i < 3; i++) expect(forgeM.strike(f, { ember: 1, venom: 1, cyan: 1 })).toBeUndefined();
  expect(forgeM.won(forgeM.facts(f))).toBe(true);
});
test("BROOD: the simulation session warms the eggs and commits them into the World", () => {
  const good = brood.bestRunes();
  expect(good.length).toBeGreaterThan(0);
  const run = (runes: number[]) => {
    const t = brood.broodWorld();
    const s = brood.breathe(t, runes);
    let snap = s.advance(0);
    for (let i = 0; i < 200 && snap.tick < brood.STEPS; i++) snap = s.advance(brood.STEP_MS);
    s.commit(); s.close();
    return brood.warm(t).length;
  };
  expect(run([0, 1])).toBeLessThan(5);
  expect(run(good[0]!)).toBe(5);
});

import * as huntM from "./hunt";
test("HUNT: a blocked glide is clipped and never committed; four clean glides catch the moth", () => {
  const t = huntM.huntWorld(), b = huntM.blocking();
  const fly = (d: { x: number; y: number }) => {
    const g = huntM.glide(t, b, d);
    let s = g.advance(0);
    for (let i = 0; i < 40 && !s.done; i++) s = g.advance(huntM.STEP_MS * 3);
    if (!s.hit) g.commit();
    g.close();
    return s;
  };
  expect(huntM.preview(t, b, { x: 0, y: -200 })?.hit).toBe("ledge-low");
  expect(fly({ x: 0, y: -200 }).hit).toBe("ledge-low");
  expect(t.at("drake")).toEqual(huntM.START);
  for (const r of huntM.route) { const p = t.at("drake")!; expect(fly({ x: r.x - p.x, y: r.y - p.y }).hit).toBeUndefined(); }
  expect(huntM.caught(t)).toBe(true);
});
test("progress: a 10-level save keeps its wins and moves its finale to the last level", () => {
  const store = new Map<string, string>();
  const ten = new (progress.freshScales().constructor as any)({ ...progress.freshScales().read().document, nodes: progress.freshScales().read().document.nodes.slice(0, 10) });
  progress.award(ten, 2); progress.award(ten, 9);
  progress.saveScales(ten, { setItem: (k, v) => store.set(k, v) });
  expect(progress.wonLevels(progress.loadScales({ getItem: (k) => store.get(k) ?? null }))).toEqual([2, 10]);
});

test("BREATH: the same aim hits no matter how long the player waited (parked embers held, broken-seal shards swept away)", () => {
  for (const pre of [0, 30, 100, 300, 900]) for (const gap of [0, 10, 30, 60, 120]) {
    const t = breath.breathWorld();
    const b = breath.breath(t);
    for (let i = 0; i < pre; i++) b.step();
    b.fire();
    for (let i = 0; i < 400 && b.busy; i++) b.step(); // straight into the mist
    for (const taps of [-10, 10, 12]) {
      const want = taps * breath.STEP;
      for (let k = 0; k < 40 && Math.abs(b.target - want) > 1e-6; k++) b.nudge(b.target < want ? 1 : -1);
      while (!b.settled) b.step();
      for (let i = 0; i < gap; i++) b.step();
      b.fire();
      for (let i = 0; i < 400 && b.busy; i++) b.step();
    }
    expect(b.fractured().sort()).toEqual(["seal-c", "seal-l", "seal-r"]);
    expect(b.drowned().length).toBe(1);
    b.stop();
  }
});
