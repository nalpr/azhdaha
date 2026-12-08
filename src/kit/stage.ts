import { Application, Container, Graphics, Sprite, Texture, type Ticker } from "pixi.js";
import { STAGE } from "../models/base";
import { ash, blood, cyan, deep, hex, mix, violet, void_ } from "../style/palette";
import { glow } from "./draw";

export type P = { x: number; y: number };
export type Draggable = { at: () => P; r?: number; down?: (p: P) => void; move: (p: P) => void; up: (p: P) => void };
export type Tappable = { at: () => P; r?: number; tap: () => void };
/** Two-finger gesture: ratio of finger spread since the last call, around a screen centre. */
export type Pinch = { start?: () => void; move: (ratio: number, centre: P) => void; end?: () => void };

const CHROME = 56;
/** Finger-sized: never less than 26 stage units (≥ 44 CSS px on a 360px phone). */
const MIN_HIT = 26;

/**
 * The shrine: one Pixi app, a 400×700 altar fitted below the chrome, pointer-event routing to
 * finger-sized draggables / tappables, an optional two-finger pinch, tweens. Levels draw into `layer`.
 */
export class Stage {
  app!: Application;
  root = new Container();
  back = new Container();
  layer = new Container();
  fx = new Container();
  scale = 1;
  ox = 0;
  oy = CHROME;
  drags: Draggable[] = [];
  taps: Tappable[] = [];
  pinch?: Pinch;
  /** A free pointer (nothing hit) — levels that own the whole altar (LAIR) listen here. */
  free?: Draggable & { tap?: (p: P) => void };
  wheel?: (delta: number, at: P) => void;
  firstTouch: (() => void)[] = [];
  private active?: { d: Draggable; moved: boolean; id: number; start: P };
  private fingers = new Map<number, P>();
  private spread = 0;
  private scan!: Graphics;
  onFit?: () => void;

  async init(mount: HTMLElement) {
    this.app = new Application();
    await this.app.init({ background: void_, resizeTo: window, antialias: false, autoDensity: true, resolution: Math.min(2, window.devicePixelRatio || 1), preference: "webgl" });
    mount.appendChild(this.app.canvas);
    this.app.stage.addChild(this.back, this.root);
    this.root.addChild(this.layer, this.fx);
    this.backdrop();
    window.addEventListener("resize", () => this.fit());
    this.fit();
    const c = this.app.canvas;
    c.style.touchAction = "none";
    c.addEventListener("pointerdown", (e) => this.down(e));
    window.addEventListener("pointermove", (e) => this.move(e));
    window.addEventListener("pointerup", (e) => this.up(e));
    window.addEventListener("pointercancel", (e) => this.up(e));
    c.addEventListener("wheel", (e) => { e.preventDefault(); this.wheel?.(e.deltaY, { x: e.clientX, y: e.clientY }); }, { passive: false });
    c.addEventListener("contextmenu", (e) => e.preventDefault());
    this.app.ticker.add((t) => this.pulse(t));
  }
  fit() {
    const top = document.querySelector(".chrome")?.getBoundingClientRect().bottom ?? CHROME;
    const bottom = document.getElementById("safe-bottom")?.getBoundingClientRect().height ?? 0;
    const w = window.innerWidth, h = window.innerHeight - top - bottom;
    let s = Math.min(w / STAGE.w, h / STAGE.h);
    const side = w - STAGE.w * s >= 200;
    if (!side) s = Math.min(w / STAGE.w, (h - 88) / STAGE.h);
    this.scale = s;
    this.ox = (w - STAGE.w * s) / 2;
    this.oy = top + (side ? (h - STAGE.h * s) / 2 : Math.max(0, (h - 88 - STAGE.h * s) / 2));
    this.root.scale.set(this.scale);
    this.root.position.set(this.ox, this.oy);
    this.drawBack();
    this.onFit?.();
  }
  toStage(cx: number, cy: number): P {
    return { x: (cx - this.ox) / this.scale, y: (cy - this.oy) / this.scale };
  }
  toScreen(x: number, y: number): P {
    return { x: this.ox + x * this.scale, y: this.oy + y * this.scale };
  }
  clear() {
    this.layer.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.fx.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.drags = [];
    this.taps = [];
    this.pinch = undefined;
    this.free = undefined;
    this.wheel = undefined;
    this.firstTouch = [];
    this.active = undefined;
    this.fingers.clear();
    for (const f of this.ticks) this.app.ticker.remove(f);
    this.ticks = [];
  }
  private ticks: ((t: Ticker) => void)[] = [];
  tick(f: (dt: number, t: Ticker) => void) {
    const fn = (t: Ticker) => f(Math.min(t.deltaMS, 50), t);
    this.ticks.push(fn);
    this.app.ticker.add(fn);
    return () => { this.app.ticker.remove(fn); this.ticks = this.ticks.filter((x) => x !== fn); };
  }
  tween(o: object, to: Record<string, number>, ms = 400, ease = (k: number) => 1 - (1 - k) ** 3) {
    const from = Object.fromEntries(Object.keys(to).map((k) => [k, (o as Record<string, number>)[k]]));
    let t = 0;
    return new Promise<void>((done) => {
      const stop = this.tick((dt) => {
        t = Math.min(1, t + dt / ms);
        for (const k of Object.keys(to)) (o as Record<string, number>)[k] = from[k]! + ((to as Record<string, number>)[k]! - from[k]!) * ease(t);
        if (t >= 1) { stop(); done(); }
      });
    });
  }
  wait(ms: number) {
    return new Promise<void>((r) => { let t = 0; const stop = this.tick((dt) => { t += dt; if (t >= ms) { stop(); r(); } }); });
  }
  private hit<T extends { at: () => P; r?: number }>(list: T[], p: P) {
    let best: T | undefined, bd = Infinity;
    for (const d of list) {
      const q = d.at();
      const dist = Math.hypot(q.x - p.x, q.y - p.y);
      if (dist <= Math.max(MIN_HIT, d.r ?? 0) && dist < bd) { best = d; bd = dist; }
    }
    return best;
  }
  private spreadNow() {
    const [a, b] = [...this.fingers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }
  private down(e: PointerEvent) {
    this.firstTouch.splice(0).forEach((f) => f());
    // a primary pointer starts a fresh gesture: forget any finger whose lift we never saw
    if (e.isPrimary) { this.fingers.clear(); this.spread = 0; }
    this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.fingers.size === 2 && this.pinch) {
      // a second finger turns any drag into a pinch
      if (this.active) { this.active.d.up(this.active.start); this.active = undefined; }
      this.spread = this.spreadNow();
      this.pinch.start?.();
      return;
    }
    if (this.fingers.size > 1) return;
    const p = this.toStage(e.clientX, e.clientY);
    const d = this.hit(this.drags, p);
    if (d) { this.active = { d, moved: false, id: e.pointerId, start: p }; d.down?.(p); return; }
    const t = this.hit(this.taps, p);
    if (t) return t.tap();
    if (this.free) { this.active = { d: this.free, moved: false, id: e.pointerId, start: p }; this.free.down?.(p); }
  }
  private move(e: PointerEvent) {
    if (this.fingers.has(e.pointerId)) this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.fingers.size === 2 && this.pinch) {
      const now = this.spreadNow();
      if (this.spread > 0 && now > 0) {
        const [a, b] = [...this.fingers.values()];
        this.pinch.move(now / this.spread, { x: (a!.x + b!.x) / 2, y: (a!.y + b!.y) / 2 });
      }
      this.spread = now;
      return;
    }
    if (!this.active || this.active.id !== e.pointerId) return;
    const p = this.toStage(e.clientX, e.clientY);
    if (Math.hypot(p.x - this.active.start.x, p.y - this.active.start.y) > 4) this.active.moved = true;
    this.active.d.move(p);
  }
  private up(e: PointerEvent) {
    const wasPinch = this.fingers.size === 2 && this.pinch;
    this.fingers.delete(e.pointerId);
    if (wasPinch) { this.pinch?.end?.(); this.spread = 0; return; }
    const a = this.active;
    if (!a || a.id !== e.pointerId) return;
    this.active = undefined;
    const p = this.toStage(e.clientX, e.clientY);
    if (a.d === this.free && !a.moved && this.free?.tap) { this.free.up(p); this.free.tap(p); return; }
    a.d.up(p);
  }
  /** Void, a hex-circuit floor, a crimson horizon, slow scanlines. */
  private bg = new Graphics();
  private backdrop() {
    this.back.addChild(this.bg);
    this.scan = new Graphics();
    this.back.addChild(this.scan);
    const altar = new Graphics();
    this.root.addChildAt(altar, 0);
    altar.roundRect(-6, -6, STAGE.w + 12, STAGE.h + 12, 18).fill({ color: deep, alpha: 0.72 });
    for (let x = 0; x <= STAGE.w; x += 40) altar.moveTo(x, 0).lineTo(x, STAGE.h);
    for (let y = 0; y <= STAGE.h; y += 40) altar.moveTo(0, y).lineTo(STAGE.w, y);
    altar.stroke({ width: 0.6, color: violet, alpha: 0.09 });
    altar.roundRect(-6, -6, STAGE.w + 12, STAGE.h + 12, 18).stroke({ width: 1.2, color: blood, alpha: 0.45 });
    // corner brackets
    for (const [x, y, sx, sy] of [[-6, -6, 1, 1], [STAGE.w + 6, -6, -1, 1], [-6, STAGE.h + 6, 1, -1], [STAGE.w + 6, STAGE.h + 6, -1, -1]] as const)
      altar.moveTo(x, y + sy * 26).lineTo(x, y).lineTo(x + sx * 26, y).stroke({ width: 2.5, color: cyan, alpha: 0.8 });
  }
  /** The whole backdrop (void, three nebula washes, scanlines) is painted once into one canvas texture. */
  private drawBack() {
    const g = this.bg;
    g.removeChildren().forEach((c) => c.destroy({ texture: true, textureSource: true }));
    g.clear();
    const W = window.innerWidth, H = window.innerHeight;
    const k = Math.min(1.5, window.devicePixelRatio || 1);
    const c = document.createElement("canvas");
    c.width = Math.ceil(W * k); c.height = Math.ceil(H * k);
    const x = c.getContext("2d")!;
    x.scale(k, k);
    x.fillStyle = hex(void_); x.fillRect(0, 0, W, H);
    for (const [px, py, r, col, a] of [[0.5, 1.02, 0.7, blood, 0.16], [0.08, 0.15, 0.5, violet, 0.12], [0.95, 0.45, 0.45, cyan, 0.06]] as const) {
      const R = Math.max(W, H) * r;
      const gr = x.createRadialGradient(W * px, H * py, 0, W * px, H * py, R);
      const [cr, cg, cb] = [(col >> 16) & 255, (col >> 8) & 255, col & 255];
      gr.addColorStop(0, `rgba(${cr},${cg},${cb},${a})`); gr.addColorStop(1, `rgba(${cr},${cg},${cb},0)`);
      x.fillStyle = gr; x.fillRect(0, 0, W, H);
    }
    x.fillStyle = "rgba(0,0,0,0.18)";
    for (let y = 0; y < H; y += 3) x.fillRect(0, y, W, 1);
    const sp = new Sprite(Texture.from(c));
    sp.width = W; sp.height = H;
    g.addChild(sp);
    this.scan.clear().rect(0, 0, W, 90).fill({ color: mix(cyan, void_, 0.5), alpha: 0.025 });
  }
  private pulse(t: Ticker) {
    this.scan.y = ((performance.now() / 18) % (window.innerHeight + 90)) - 90;
    void t; void ash;
  }
}
