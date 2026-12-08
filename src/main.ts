import { Container, Graphics } from "pixi.js";
import { sfx } from "./kit/audio";
import { celebrate, coachLog, ghost } from "./kit/coach";
import { glass, glow, icon, poly, skull, tube } from "./kit/draw";
import { Stage, type P } from "./kit/stage";
import { award, KEY_NAME, loadScales, saveScales, setTrait, traits, wonLevels, freshScales } from "./models/progress";
import { levels } from "./levels";
import type { Action, Glyph } from "./levels/types";
import { blood, bone, cyan, hex, mix, neon, void_ } from "./style/palette";

/**
 * AZHDAHA — build, wake and tame a dragon inside a neon-dark cyber shrine. Seven wordless
 * levels, one Stage, progress kept as a World document. window.__azhdaha exposes read-only
 * facts for the scripted proof.
 */
const svg: Record<Glyph | "home" | "again", string> = {
  save: `<svg viewBox="0 0 24 24"><path d="M12 3v12M6 10l6 6 6-6" fill="none" stroke-width="2.6"/><path d="M4 20h16" fill="none" stroke-width="2.6"/></svg>`,
  home: `<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>`,
  again: `<svg viewBox="0 0 24 24"><path d="M4 12a8 8 0 1 0 3-6.2"/><path d="M4 4v5h5"/></svg>`,
  play: `<svg viewBox="0 0 24 24"><path d="M8 5l11 7-11 7z"/></svg>`,
  check: `<svg viewBox="0 0 24 24"><path d="M12 3l7 9-7 9-7-9z" fill="none" stroke-width="2.4"/><circle cx="12" cy="12" r="2.6"/></svg>`,
  fire: `<svg viewBox="0 0 24 24"><path d="M12 22c-4 0-6-3-6-6 0-4 4-6 4-10 2 1 3 3 3 5 1-1 1-2 1-3 3 2 4 5 4 8 0 3-2 6-6 6z"/></svg>`,
  roar: `<svg viewBox="0 0 24 24"><path d="M3 12h3l2-6 3 12 3-9 2 5 2-2h3" fill="none" stroke-width="2.4"/></svg>`,
  next: `<svg viewBox="0 0 24 24"><path d="M5 5l8 7-8 7zM12 5l8 7-8 7z"/></svg>`,
  spark: `<svg viewBox="0 0 24 24"><path d="M12 2l2 8 8 2-8 2-2 8-2-8-8-2 8-2z"/></svg>`,
};
document.body.insertAdjacentHTML(
  "beforeend",
  `<div class="chrome"><button class="btn home" aria-label="home">${svg.home}</button><div class="scales">${levels.map((l) => `<i style="--c:${hex(neon[l.hue])}"></i>`).join("")}</div><button class="btn again" aria-label="again">${svg.again}</button></div><button class="act" hidden aria-label="go"></button><div id="safe-bottom"></div>`,
);
const $ = <T extends HTMLElement>(s: string) => document.querySelector(s) as T;
const actBtn = $<HTMLButtonElement>(".act");
const stage = new Stage();
const store = (() => { try { return window.localStorage; } catch { return undefined; } })();
let progress = loadScales(store);
let current = -1;
let unmount: void | (() => void);
type Phase = "home" | "play" | "won" | "lost" | "prize";
let state: { level: number; phase: Phase; advice?: string; facts?: unknown; wins: number } = { level: -1, phase: "home", wins: 0 };
let points: Record<string, () => P> = {};
let factsOf: () => unknown = () => undefined;
let act: Action;

function placeAct() {
  const sb = document.getElementById("safe-bottom")?.getBoundingClientRect().height ?? 0;
  const below = window.innerHeight - sb - (stage.oy + 700 * stage.scale);
  const right = window.innerWidth - (stage.ox + 400 * stage.scale);
  if (below >= 84) { actBtn.style.left = `${window.innerWidth / 2 - 38}px`; actBtn.style.top = `${window.innerHeight - sb - below / 2 - 38}px`; }
  else if (right >= 100) { actBtn.style.left = `${stage.ox + 400 * stage.scale + Math.min(right / 2, 90) - 38}px`; actBtn.style.top = `${stage.oy + 600 * stage.scale}px`; }
  else { actBtn.style.left = `${window.innerWidth - 90}px`; actBtn.style.top = `${window.innerHeight - sb - 90}px`; }
}
function setAction(a: Action) {
  act = a;
  actBtn.hidden = !a;
  if (a) { actBtn.innerHTML = svg[a.glyph]; actBtn.classList.toggle("cool", a.glyph === "next" || a.glyph === "check"); }
}
actBtn.addEventListener("click", () => {
  if (!act) return;
  if (state.phase === "lost") state = { ...state, phase: "play", advice: undefined, facts: undefined };
  sfx.click();
  act.run();
});
function paintScales() {
  const won = new Set(wonLevels(progress)); // engine fact from the progress World
  document.querySelectorAll(".scales i").forEach((el, i) => { el.classList.toggle("on", won.has(i)); el.classList.toggle("here", i === current); });
  state.wins = won.size;
}

/** Home: the eleven levels are vertebrae of a sleeping drake coiled across the shrine. */
const spinePts: P[] = [
  { x: 300, y: 160 }, { x: 180, y: 170 }, { x: 85, y: 240 }, { x: 110, y: 335 }, { x: 225, y: 345 }, { x: 330, y: 420 }, { x: 270, y: 505 }, { x: 150, y: 510 }, { x: 70, y: 580 }, { x: 150, y: 655 }, { x: 285, y: 640 },
];
function home() {
  opening++;
  unmount?.();
  unmount = undefined;
  current = -1;
  stage.clear();
  setAction(undefined);
  state = { ...state, level: -1, phase: "home", advice: undefined, facts: undefined };
  points = {};
  paintScales();
  const won = new Set(wonLevels(progress));
  const next = levels.findIndex((_, i) => !won.has(i));
  const L = stage.layer;
  // the coil
  const coil = new Graphics();
  const pts: P[] = [{ x: 380, y: 120 }, ...spinePts, { x: 370, y: 585 }];
  const smooth: P[] = [];
  for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < 10; k++) {
    const a = pts[Math.max(0, i - 1)]!, b = pts[i]!, c = pts[i + 1]!, d = pts[Math.min(pts.length - 1, i + 2)]!, t = k / 10;
    const f = (p0: number, p1: number, p2: number, p3: number) => 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
    smooth.push({ x: f(a.x, b.x, c.x, d.x), y: f(a.y, b.y, c.y, d.y) });
  }
  tube(coil, smooth, mix(blood, void_, 0.35), 4);
  L.addChild(coil);
  const head = skull(blood, won.size === levels.length ? 0x9dff3a : 0xff8a1f, 34);
  head.position.set(352, 108);
  head.rotation = -0.5;
  L.addChild(head);
  let flick = 0;
  stage.tick((dt) => { flick += dt / 1000; head.rotation = -0.5 + Math.sin(flick * 1.3) * 0.05; coil.alpha = 0.75 + 0.25 * Math.sin(flick * 2); });
  levels.forEach((lv, i) => {
    const p = spinePts[i]!;
    const c = new Container();
    c.position.set(p.x, p.y);
    const col = neon[lv.hue];
    const lit = won.has(i);
    c.addChild(glow(col, 70, lit ? 0.55 : 0.25));
    c.addChild(glass(poly(6, 40, Math.PI / 6), lit ? col : mix(col, void_, 0.35), lit ? 3 : 2, 0.8));
    const ic = icon(lv.icon, 34, lit ? mix(col, bone, 0.4) : col, 2.4);
    c.addChild(ic);
    for (let k = 0; k <= i; k++) c.addChild(Object.assign(new Graphics().poly([0, -3, 3, 0, 0, 3, -3, 0]).fill(lit ? col : mix(col, void_, 0.4)), { x: (k - i / 2) * 8, y: 50 }));
    L.addChild(c);
    if (i === next) stage.tick(() => c.scale.set(1 + 0.05 * Math.sin(performance.now() / 300)));
    stage.taps.push({ at: () => p, r: 44, tap: () => open(i) });
    points[`card-${i}`] = () => p;
  });
  // warm the next level's chunk while the player looks at the coil
  if (next >= 0) setTimeout(() => void levels[next]!.load(), 400);
  if (won.size === levels.length) {
    // the trophy hall: the dragon seal waits by the skull; tap it to fly again
    const seal = new Container();
    seal.position.set(70, 95);
    seal.addChild(glow(0xffd36b, 80, 0.55), glass(poly(6, 34, Math.PI / 6), 0xffd36b, 3, 0.75), icon("drake", 34, 0xfff2c4, 2.4));
    L.addChild(seal);
    stage.tick(() => { seal.rotation = Math.sin(performance.now() / 900) * 0.12; });
    stage.taps.push({ at: () => ({ x: 70, y: 95 }), r: 44, tap: () => void prize() });
    points.trophy = () => ({ x: 70, y: 95 });
  }
  if (next === 0) ghost(stage, { kind: "tap", at: spinePts[0]! });
}

/** The big prize: the awakened drake flies the shrine (lazy chunk), then the dragon seal. */
async function prize() {
  const ticket = ++opening;
  const { mountPrize } = await import("./prize");
  if (ticket !== opening) return;
  unmount?.();
  current = -1;
  stage.clear();
  points = {};
  setAction(undefined);
  state = { ...state, level: -1, phase: "prize", advice: undefined, facts: undefined };
  unmount = mountPrize(stage, { traits: traits(progress), won: wonLevels(progress), hues: levels.map((l) => l.hue), sigils: spinePts }, {
    action: (a) => setAction(a),
    done: home,
    expose: (f) => { factsOf = f; },
  });
}
let opening = 0;
async function open(i: number) {
  const ticket = ++opening;
  const lv = await levels[i]!.load(); // the level's chunk (and its runtime) on demand
  if (ticket !== opening) return;
  unmount?.();
  unmount = undefined;
  current = i;
  stage.clear();
  points = {};
  factsOf = () => undefined;
  state = { ...state, level: i, phase: "play", advice: undefined, facts: undefined };
  paintScales();
  setAction(undefined);
  const sig = icon(lv.icon, 18, neon[lv.hue]);
  sig.position.set(20, 20);
  stage.layer.addChild(sig);
  unmount = lv.mount({
    stage,
    action: setAction,
    expose: (p, f) => { points = { ...points, ...p }; if (f) factsOf = f; },
    restart: () => open(i),
    won: () => wonLevels(progress),
    trait: (k, v) => { setTrait(progress, k, v); saveScales(progress, store); },
    win: (facts) => {
      state = { ...state, phase: "won", facts };
      award(progress, i);
      saveScales(progress, store); // the progress World document, persisted
      paintScales();
      sfx.win();
      celebrate(stage, { x: 200, y: 330 });
      setAction(i + 1 < levels.length ? { glyph: "next", run: () => open(i + 1) } : { glyph: "next", run: () => void prize() });
    },
    lose: (advice, facts) => { state = { ...state, phase: "lost", advice, facts }; sfx.sad(); },
  });
}

$(".home").addEventListener("click", home);
$(".again").addEventListener("click", () => (current >= 0 ? open(current) : home()));
// no pull-to-refresh, no double-tap zoom, no pinch-zoom of the page
document.addEventListener("touchmove", (e) => e.preventDefault(), { passive: false });
document.addEventListener("gesturestart", (e) => e.preventDefault());
document.addEventListener("dblclick", (e) => e.preventDefault());

await stage.init(document.getElementById("world")!);
stage.onFit = placeAct;
const splash = document.getElementById("splash");
if (splash) { splash.style.opacity = "0"; setTimeout(() => splash.remove(), 600); }
placeAct();
const want = Number(new URLSearchParams(location.search).get("level"));
if (want >= 1 && want <= levels.length) open(want - 1);
else home();

Object.assign(window, {
  __azhdaha: {
    state: () => ({ ...state, scales: wonLevels(progress), ghosts: coachLog.length, lastGhost: coachLog.at(-1) }),
    facts: () => factsOf(),
    point: (name: string) => { const f = points[name]; if (!f) return undefined; const p = f(); return stage.toScreen(p.x, p.y); },
    names: () => Object.keys(points),
    toScreen: (x: number, y: number) => stage.toScreen(x, y),
    open: (i: number) => open(i),
    prize: () => prize(),
    home,
    reset: () => { store?.removeItem(KEY_NAME); progress = freshScales(); paintScales(); },
  },
});
