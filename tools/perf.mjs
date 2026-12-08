// Perf probe: 390x844 @dpr3 touch phone, CPU throttled 4x. Per level: FPS (rAF), long tasks (sum/max ms),
// JS heap, after pressing the level's verb once. Also time-to-interactive (navigation → first level ready).
// usage: node tools/perf.mjs <baseUrl> [label]
import { chromium } from "/home/box/.npm/_npx/9833c18b2d85bc59/node_modules/playwright-core/index.mjs";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
let base = process.argv[2] ?? "local";
const label = process.argv[3] ?? "run";
let srv;
if (base === "local") {
  const root = new URL("../docs", import.meta.url).pathname;
  srv = http.createServer((q, r) => { let p = path.join(root, q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html"; fs.readFile(p, (e, d) => (e ? (r.writeHead(404), r.end()) : (r.writeHead(200, { "content-type": p.endsWith(".js") ? "text/javascript" : p.endsWith(".css") ? "text/css" : "text/html" }), r.end(d)))); }).listen(8840);
  base = "http://localhost:8840/";
}
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const w = (ms) => new Promise((r) => setTimeout(r, ms));
const levels = Number(process.env.LEVELS ?? 7);
const rows = [];
for (let i = 1; i <= levels; i++) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  const cdp = await ctx.newCDPSession(p);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await p.addInitScript(() => {
    window.__perf = { long: [], frames: 0, t0: 0 };
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__perf.long.push(e.duration); }).observe({ type: "longtask", buffered: true });
  });
  const t0 = Date.now();
  await p.goto(`${base}?level=${i}`);
  await p.waitForFunction(() => window.__azhdaha && window.__azhdaha.state().level >= 0, null, { timeout: 60000 });
  const tti = Date.now() - t0;
  await w(1500);
  const btn = await p.$(".act:not([hidden])");
  if (btn) { const r = await btn.boundingBox(); await p.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2); }
  await cdp.send("Performance.enable");
  const m0 = Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));
  await p.evaluate(() => { window.__perf.long = []; window.__perf.frames = 0; const f = () => { window.__perf.frames++; requestAnimationFrame(f); }; requestAnimationFrame(f); window.__perf.t0 = performance.now(); });
  await w(6000);
  const r = await p.evaluate(() => { const d = (performance.now() - window.__perf.t0) / 1000; const L = window.__perf.long; return { fps: +(window.__perf.frames / d).toFixed(1), longSum: Math.round(L.reduce((a, b) => a + b, 0)), longMax: Math.round(Math.max(0, ...L)), longN: L.length, heapMB: +((performance.memory?.usedJSHeapSize ?? 0) / 1e6).toFixed(1), canvas: (() => { const c = document.querySelector("canvas"); return c ? `${c.width}x${c.height}` : ""; })() }; });
  const m1 = Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));
  const span = m1.Timestamp - m0.Timestamp;
  r.scriptMsPerS = Math.round(((m1.ScriptDuration - m0.ScriptDuration) * 1000) / span);
  r.taskMsPerS = Math.round(((m1.TaskDuration - m0.TaskDuration) * 1000) / span);
  rows.push({ level: i, tti, ...r });
  console.log(JSON.stringify({ level: i, tti, ...r }));
  await ctx.close();
}
fs.mkdirSync("/workspace/azhdaha-work/perf", { recursive: true });
fs.writeFileSync(`/workspace/azhdaha-work/perf/${label}.json`, JSON.stringify(rows, null, 1));
await browser.close(); srv?.close();
