import { test } from "bun:test";
import { breathWorld, breath } from "../src/models/breath";
test("s", () => { const r: string[] = [];
  for (let taps = -14; taps <= 14; taps++) { const t = breathWorld(); const b = breath(t); for (let k = 0; k < Math.abs(taps); k++) b.nudge(taps < 0 ? -1 : 1); let i = 0; for (; i < 300 && !b.settled; i++) b.step(); const a = b.aim(); b.fire(); for (let j = 0; j < 240; j++) b.step(); r.push(`${taps} ${i} ${a.toFixed(3)} ${b.fractured().join(",")} d${b.drowned().length}`); b.stop(); }
  console.log(r.join("\n")); });
