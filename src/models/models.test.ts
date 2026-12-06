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
