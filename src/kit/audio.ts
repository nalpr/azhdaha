import { webAudioPresentationDevice } from "../engine";

/**
 * Sound goes through final-beast's Web Audio presentation device (triangle voices with an
 * attack/decay envelope and a voice budget). Unlocked by the first gesture, as browsers require.
 */
const device = webAudioPresentationDevice(10);
let n = 0;
/**
 * Phones: (1) iOS only counts touchend/click as a gesture that may resume audio — pointerdown is
 * too early; (2) the ringer switch mutes Web Audio unless the page's audio session is "playback"
 * (navigator.audioSession, Safari 17+) or an HTML media element has played; (3) the context is
 * suspended/interrupted again when the tab is backgrounded. So keep trying on every gesture
 * until the device reports "running", and again whenever the page comes back.
 */
let primed = false;
const SILENT = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";
export function unlock() {
  if (device.state() === "running") return;
  if (!primed) {
    primed = true;
    try { (navigator as Navigator & { audioSession?: { type: string } }).audioSession!.type = "playback"; } catch { /* not Safari */ }
    try { const a = new Audio(SILENT); a.setAttribute("playsinline", ""); void a.play().catch(() => {}); } catch { /* no media element */ }
  }
  device.unlock(); // creates the context once, then resume() on every call
}
for (const ev of ["pointerup", "touchend", "click", "keydown"]) window.addEventListener(ev, unlock, { capture: true, passive: true });
document.addEventListener("visibilitychange", () => { if (!document.hidden && primed) device.unlock(); });
export function note(frequency: number, durationMs = 260, gain = 0.16) {
  device.pulse({ id: `v${n++ % 10}`, item: "azhdaha", position: { x: 0, y: 0 }, frequency, gain, durationMs, loop: false, observation: "foreground" } as never);
}
export const sfx = {
  click: () => note(880, 60, 0.05),
  attach: () => { note(523.25, 120, 0.12); setTimeout(() => note(784, 160, 0.1), 60); },
  refuse: () => { note(98, 220, 0.2); setTimeout(() => note(92.5, 260, 0.18), 90); },
  sad: () => { note(233, 240, 0.14); setTimeout(() => note(174.6, 380, 0.14), 160); },
  crack: () => { note(70, 300, 0.22); note(1400, 90, 0.05); },
  burn: () => { note(110, 400, 0.18); note(116.5, 400, 0.12); },
  whoosh: () => note(330, 120, 0.06),
  win: () => [349.2, 415.3, 523.3, 622.3, 698.5].forEach((f, i) => setTimeout(() => note(f, 420, 0.13), i * 110)),
  enter: () => { note(196, 300, 0.1); setTimeout(() => note(392, 300, 0.08), 120); },
  back: () => { note(392, 200, 0.08); setTimeout(() => note(196, 300, 0.1), 100); },
};
export const audioState = () => device.state();
