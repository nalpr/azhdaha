// Plays all seven levels in headless Chrome under a touch-emulated phone (CDP touch events →
// pointer events) at 390x844 and 360x640, plus a desktop mouse/wheel pass. For every level: the
// wordless ghost tutorial is shown, a wrong move earns engine-read advice (+ a ghost showing the
// fix), the win is read from engine facts, and progress survives a reload. Zero page errors.
import { chromium } from "/home/box/.npm/_npx/9833c18b2d85bc59/node_modules/playwright-core/index.mjs";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = new URL("../docs", import.meta.url).pathname;
const out = process.env.SHOTS ?? "/workspace/azhdaha-shots";
fs.mkdirSync(out, { recursive: true });
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
const srv = http.createServer((q, r) => { let p = path.join(root, decodeURIComponent(q.url.split("?")[0])); if (p.endsWith("/")) p += "index.html"; fs.readFile(p, (e, d) => (e ? (r.writeHead(404), r.end()) : (r.writeHead(200, { "content-type": types[path.extname(p)] || "application/octet-stream" }), r.end(d)))); }).listen(8833);
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--autoplay-policy=no-user-gesture-required"] });
const w = (ms) => new Promise((r) => setTimeout(r, ms));
const checks = [];
const check = (ok, what, extra) => { checks.push({ ok: !!ok, what }); console.log(ok ? "  ✓" : "  ✗", what, ok ? "" : JSON.stringify(extra ?? "").slice(0, 400)); };

async function session(tag, viewport, touch) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: touch ? 2 : 1, isMobile: touch, hasTouch: touch });
  const p = await ctx.newPage();
  const errs = [];
  p.on("pageerror", (e) => errs.push(e.message));
  p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
  const cdp = touch ? await ctx.newCDPSession(p) : null;
  const G = (f, ...a) => p.evaluate(([f, a]) => window.__azhdaha[f](...a), [f, a]);
  const pt = async (name) => { const q = await G("point", name); if (!q) throw new Error(`no point ${name}`); return q; };
  const scr = (x, y) => G("toScreen", x, y);
  const touches = (type, pts) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : pts.map((q, i) => ({ x: q.x, y: q.y, radiusX: 8, radiusY: 8, force: 1, id: i + 1 })) });
  async function drag(a, b, steps = 14) {
    if (touch) { await touches("touchStart", [a]); await w(40); for (let i = 1; i <= steps; i++) { await touches("touchMove", [{ x: a.x + ((b.x - a.x) * i) / steps, y: a.y + ((b.y - a.y) * i) / steps }]); await w(14); } await w(60); await touches("touchEnd", []); }
    else { await p.mouse.move(a.x, a.y); await p.mouse.down(); for (let i = 1; i <= steps; i++) { await p.mouse.move(a.x + ((b.x - a.x) * i) / steps, a.y + ((b.y - a.y) * i) / steps); await w(14); } await p.mouse.up(); }
    await w(360);
  }
  async function tap(q, after = 220) { if (touch) { await touches("touchStart", [q]); await w(40); await touches("touchEnd", []); } else await p.mouse.click(q.x, q.y); await w(after); }
  /** Two fingers around `c`, spreading (out=true → zoom in) or closing; desktop uses the wheel. */
  async function pinch(c, spread) {
    if (touch) {
      const [r0, r1] = spread ? [22, 150] : [150, 22];
      const at = (r) => [{ x: c.x - r, y: c.y }, { x: c.x + r, y: c.y }];
      await touches("touchStart", at(r0)); await w(30);
      for (let i = 1; i <= 12; i++) { await touches("touchMove", at(r0 + ((r1 - r0) * i) / 12)); await w(30); }
      await touches("touchEnd", []);
    } else { await p.mouse.move(c.x, c.y); for (let i = 0; i < 6; i++) { await p.mouse.wheel(0, spread ? -100 : 100); await w(50); } }
    await w(700);
  }
  async function act() { const b = await p.waitForSelector(".act:not([hidden])", { timeout: 20000 }); const r = await b.boundingBox(); await tap({ x: r.x + r.width / 2, y: r.y + r.height / 2 }); }
  const S = () => G("state");
  const F = () => G("facts");
  async function until(pred, ms = 20000) { for (let t = 0; t < ms; t += 120) { const s = await S(); if (pred(s)) return s; await w(120); } return S(); }
  const ended = (s) => s.phase === "won" || s.phase === "lost";
  const shot = (name) => p.screenshot({ path: `${out}/${tag}-${name}.png` });
  const noWords = async (where) => { const t = await p.evaluate(() => document.body.innerText.replace(/\s+/g, "")); check(t.length === 0, `${tag} ${where}: no words on screen`, t); };
  async function begin(i, name, wait = 1100) {
    const g0 = (await S()).ghosts;
    if ((await S()).phase === "won") await act(); else await G("open", i);
    await w(wait);
    const s = await S();
    check(s.level === i && s.ghosts > g0, `${tag} ${name}: ghost tutorial shown`, s);
    await shot(`${i + 1}-${name}-tutorial`);
    await noWords(name);
  }
  async function advice(name, s, want, g0) {
    check(s.phase === "lost" && s.advice === want && s.ghosts > g0, `${tag} ${name}: wrong move → advice "${want}" + ghost fix`, s);
    await w(250); await shot(`${s.level + 1}-${name}-advice`);
  }
  async function won(name, s, cond, what) {
    check(s.phase === "won" && cond(s.facts), `${tag} ${name} WON — ${what}`, s);
    await w(900); await shot(`${s.level + 1}-${name}-win`);
  }

  await p.goto("http://localhost:8833/" + (process.env.FROM ? "?level=" + process.env.FROM : ""));
  await w(1800);
  await G("reset"); await G("home"); await w(500);
  await shot("0-home");
  await noWords("home");
  let s, g;

  // ── 1 SPINE: attach + Areas
  await tap(await pt("card-0")); await w(1100);
  check((await S()).level === 0 && (await S()).ghosts > 0, `${tag} spine: ghost tutorial shown`, await S());
  await shot("1-spine-tutorial");
  g = (await S()).ghosts;
  const v0 = await pt("v0");
  await drag(v0, { x: v0.x + 40, y: v0.y - 60 });
  await advice("spine", await S(), "socket", g);
  for (const v of ["v0", "v1", "v2", "v3", "v4"]) await drag(await pt(v), await pt("socket"));
  check((await F()).attached === 5, `${tag} spine: five vertebrae attached (connected query)`, await F());
  await drag(await pt("skull"), await scr(320, 190), 20);
  s = await until(ended, 3000);
  await won("spine", s, (f) => f.attached === 5 && f.inAltar === 6, "5 attached, 6 inside the altar Area");

  // ── 2 BIND: collective tool
  await begin(1, "bind");
  g = (await S()).ghosts;
  await tap(await pt("ccw"), 700);
  await advice("bind", await S(), "cw", g);
  for (let i = 0; i < 3; i++) await tap(await pt("cw"), 650);
  for (let i = 0; i < 2; i++) await tap(await pt("grow"), 650);
  await drag(await pt("lock"), await scr(200, 600));
  check((await F()).refusal === "unavailable", `${tag} bind: ungranted sigil frame → collective tool "unavailable"`, await F());
  { const f = await F(); const c = await pt("centroid"); const o = await scr(0, 0), d = await scr(f.drift.x, f.drift.y); await drag(c, { x: c.x + d.x - o.x, y: c.y + d.y - o.y }, 18); }
  s = await until(ended, 3000);
  await won("bind", s, (f) => f.bound === 7, "7 stars inside the sigil (semantic within)");

  // ── 3 HEART: behavior timeline
  await begin(2, "heart", 3600); // the dragon's call plays first, then the ghost
  g = (await S()).ghosts;
  await tap(await pt("c0-0"));
  await act();
  s = await until(ended, 8000);
  await advice("heart", s, "beat-0", g);
  await tap(await pt("c0-2")); await tap(await pt("c1-0")); await tap(await pt("c2-3")); await tap(await pt("c3-1"));
  await act();
  s = await until(ended, 8000);
  await won("heart", s, (f) => f.ok && f.outcomes === 4, "cue outcomes match the call [2,0,3,1]");

  // ── 4 BREATH: motor, fluid, sensors, fracture
  await begin(3, "breath");
  g = (await S()).ghosts;
  await act();
  s = await until(ended, 10000);
  await advice("breath", s, "mist", g);
  await until(() => false, 600);
  async function aim(taps) {
    for (let k = 0; k < 40; k++) { const f = await F(); const now = Math.round(f.target / 0.05); if (now === taps) break; await tap(await pt(now < taps ? "cw" : "ccw"), 90); }
    for (let k = 0; k < 60 && !(await F()).settled; k++) await w(100);
  }
  async function shoot(want) {
    await act();
    for (let k = 0; k < 80; k++) { const f = await F(); if (!f.busy && f.fractured.includes(want)) break; await w(120); }
  }
  await aim(-10); await shoot("seal-l");
  await aim(10); await shoot("seal-r");
  await aim(12); await shoot("seal-c");
  s = await until((x) => x.phase === "won", 6000);
  await won("breath", s, (f) => f.fractured.length === 3 && f.drowned === 1, "3 seals fractured (sensor → fracture), 1 ember drowned in mist");

  // ── 5 VEIN: reviewed path edit, rays, signal
  await begin(4, "vein");
  g = (await S()).ghosts;
  await act();
  s = await until(ended, 6000);
  await advice("vein", s, "burn", g);
  await w(400);
  await drag(await pt("first"), await scr(360, 475), 18);
  await drag(await pt("second"), await scr(50, 190), 18);
  check((await F()).burn === undefined || (await F()).burn === null, `${tag} vein: rays find no firewall on the reshaped vein`, await F());
  await act();
  s = await until(ended, 8000);
  await won("vein", s, (f) => f.delivered >= 1 && f.burn === null, "signal delivered to the gate");

  // ── 6 LAIR: World navigation, exact Return
  await begin(5, "lair");
  g = (await S()).ghosts;
  await tap(await pt("portal-ember"), 700);
  s = await S();
  await advice("lair", s, "approach", g);
  check((await F()).snapshot.visits.length === 0, `${tag} lair: a tap never navigates (still home)`, await F());
  for (const ch of ["ember", "venom", "cyan"]) {
    for (let k = 0; k < 4 && (await F()).snapshot.visits.length === 0; k++) await pinch(await pt(`portal-${ch}`), true);
    check((await F()).snapshot.visits.length === 1, `${tag} lair: approached ${ch} → entered its chamber World`, await F());
    if (ch === "venom") await shot("6-lair-inside");
    await tap(await pt("egg"), 500);
    check((await F()).hatched.some((h) => h.includes(ch)), `${tag} lair: ${ch} egg hatched → sigil committed`, await F());
    for (let k = 0; k < 4 && (await F()).snapshot.visits.length === 1; k++) await pinch(await pt("centre"), false);
    check((await F()).snapshot.visits.length === 0, `${tag} lair: zoomed out → returned home`, await F());
  }
  s = await until(ended, 3000);
  await won("lair", s, (f) => f.hatched.length === 3 && f.exact.length === 3 && f.exact.every(Boolean), "3 hatched, 3 exact Lens returns");

  // ── 7 HOARD: grid occupancy
  await begin(6, "hoard");
  await drag(await pt("relic-a"), await pt("slot-a"), 16);
  check((await F()).placed === 1, `${tag} hoard: relic a placed in its slot`, await F());
  g = (await S()).ghosts;
  await drag(await pt("relic-c"), await pt("slot-a"), 16);
  await advice("hoard", await S(), "occupied", g);
  for (const id of ["b", "c", "d", "e", "f"]) await drag(await pt(`relic-${id}`), await pt(`slot-${id}`), 16);
  s = await until(ended, 3000);
  await won("hoard", s, (f) => f.filled === 24 && f.components === 1, "24 cells filled, one connected component (grid occupancy)");

  // ── 8 FORGE: conserving resource transforms + access
  await begin(7, "forge");
  g = (await S()).ghosts;
  await tap(await pt("vein-ember")); await tap(await pt("vein-ember")); await act(); await w(300);
  await advice("forge", await S(), "conservation", g);
  await tap(await pt("crucible"));
  g = (await S()).ghosts;
  for (let k = 0; k < 3; k++) await tap(await pt("vein-bone"));
  await act(); await w(300);
  await advice("forge-bone", await S(), "access", g);
  await tap(await pt("crucible"));
  for (let k = 0; k < 3; k++) { for (const v of ["ember", "venom", "cyan"]) await tap(await pt(`vein-${v}`)); await act(); await w(400); }
  s = await until(ended, 3000);
  await won("forge", s, (f) => f.scales === 3, "3 scales forged, essence conserved");

  // ── 9 BROOD: compiled fixed-step simulation session
  await begin(8, "brood");
  g = (await S()).ghosts;
  await tap(await pt("cell-0")); await tap(await pt("cell-1")); await act();
  s = await until((x) => x.phase === "lost" || x.phase === "won", 12000);
  await advice("brood", s, "cold", g);
  { const hint = s.facts.hint; for (const r of (await F()).runes) await tap(await pt(`cell-${r}`)); for (const h of hint) await tap(await pt(`cell-${h}`)); }
  check(JSON.stringify((await F()).runes.slice().sort()) === JSON.stringify(s.facts.hint.slice().sort()), `${tag} brood: runes moved to the ghost's pair`, await F());
  await act();
  s = await until((x) => x.phase === "won", 12000);
  await won("brood", s, (f) => f.warm === 5, "all 5 eggs warm after the 48-step simulation commit");

  // ── 10 HUNT: motion simulation + motion blocking
  await begin(9, "hunt");
  g = (await S()).ghosts;
  await drag(await pt("drake"), await pt("up"), 12);
  s = await until((x) => x.phase === "lost", 6000);
  await advice("hunt", s, "blocked", g);
  check(s.facts.rock === "ledge-low" && s.facts.at.y === 600, `${tag} hunt: blocked glide clipped at the ledge and NOT committed`, s.facts);
  for (let k = 0; k < 6 && !(await F()).caught; k++) {
    await drag(await pt("drake"), await pt("hop"), 12);
    for (let j = 0; j < 60 && (await F()).flying !== false; j++) await w(100);
    await w(150);
    if (k === 1) await shot("10-hunt-glide");
  }
  s = await until((x) => x.phase === "won", 3000);
  await won("hunt", s, (f) => f.caught && f.glides === 4, "4 clean glides committed, moth caught (semantic within)");

  // ── 11 UNLEASH: reusable construction, detach, breakable joints
  await begin(10, "unleash");
  g = (await S()).ghosts;
  { const b = await pt("body"); await drag(b, { x: b.x, y: b.y - 40 }); }
  s = await S();
  await advice("unleash", s, "detach", g);
  check(s.facts.linked === true, `${tag} unleash: moving a managed member is refused (reusable)`, s.facts);
  await tap(await pt("plus"));
  check((await F()).wings === 2, `${tag} unleash: wings parameter → 2 engine-materialized members`, await F());
  await tap(await pt("lock"), 400);
  check((await F()).linked === false, `${tag} unleash: detached`, await F());
  g = (await S()).ghosts;
  await act();
  s = await until(ended, 40000);
  await advice("unleash-weak", s, "wings", g);
  check(s.facts.breaks < 3 || !s.facts.flew, `${tag} unleash: 2 wings — the chains hold`, s.facts);
  await until((x) => x.phase === "play", 4000); await w(600);
  await tap(await pt("plus")); await tap(await pt("plus"));
  check((await F()).wings === 3, `${tag} unleash: 3 wings`, await F());
  await tap(await pt("lock"), 400);
  await act();
  await w(2600); await shot("11-unleash-roar");
  s = await until(ended, 40000);
  await won("unleash", s, (f) => f.breaks === 3 && f.flew, "3 chains broke, sky sensor reached");

  // ── THE PRIZE: Lens flight, seal card, trophy hall
  await act();
  s = await until((x) => x.phase === "prize", 6000);
  check(s.phase === "prize", `${tag} prize: unleash win opens the dragon's flight`, s);
  await w(5000); await shot("12-prize-flight");
  { const f = await F(); check(f.flown > 0 && f.flown < 1 && Object.keys(f.traits).length >= 4, `${tag} prize: Lens flight in progress, shaped by ${Object.keys(f.traits).length} saved traits`, f); }
  for (let k = 0; k < 120 && !(await F()).cardShown; k++) await w(150);
  await w(1200); await shot("13-prize-seal");
  check((await F()).cardShown, `${tag} prize: dragon seal card shown`, await F());
  await act(); await w(800);
  check((await F()).saved > 10000, `${tag} prize: seal saved as a PNG image`, await F());
  await act(); await w(900);
  s = await S();
  check(s.phase === "home" && (await pt("trophy")), `${tag} prize: back home, trophy hall seal present`, s);
  await shot("14-home-trophy");
  await tap(await pt("trophy")); await w(1500);
  check((await S()).phase === "prize", `${tag} prize: trophy replays the flight`, await S());
  await G("home"); await w(500);

  // ── progress is a World document
  await p.reload(); await w(1800);
  s = await S();
  check(JSON.stringify(s.scales) === "[0,1,2,3,4,5,6,7,8,9,10]", `${tag} all 11 scales survive reload (World document)`, s);
  await shot("15-home-tamed");
  check(errs.length === 0, `${tag} no page errors`, errs);
  await ctx.close();
}

const only = process.env.ONLY;
for (const [tag, vp, touch] of [["phone390", { width: 390, height: 844 }, true], ["phone360", { width: 360, height: 640 }, true], ["desktop", { width: 1280, height: 800 }, false]]) {
  if (only && only !== tag) continue;
  console.log(`— ${tag}`);
  try { await session(tag, vp, touch); } catch (e) { check(false, `${tag} session crashed: ${e.message}`); }
}
const bad = checks.filter((c) => !c.ok);
console.log(`\n${checks.length - bad.length}/${checks.length} checks passed`);
fs.writeFileSync(`${out}/proof.json`, JSON.stringify({ at: new Date().toISOString(), checks }, null, 1));
await browser.close(); srv.close();
process.exit(bad.length ? 1 : 0);
