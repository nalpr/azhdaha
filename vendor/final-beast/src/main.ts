import { Effect, Fiber, Layer } from "effect";
import { BrowserHost } from "effect/ui/html";
import { App } from "./app/app";
import { applyTokens } from "./style/tokens";

applyTokens();

const host = document.getElementById("app");
if (!host) throw new Error("Missing #app"); // DEFECT: index.html always provides #app.
host.textContent = "";

const mount = () => Effect.runFork(Layer.launch(BrowserHost.mount(App, {}, host)));
let running = mount();
let hidden = false;
let lifecycle = Promise.resolve<unknown>(undefined);

// Page lifecycle events can overlap: a second hide can arrive before the first
// teardown settles, and a show can arrive while that teardown is still pending.
// Serialize every transition so exactly one mount and one subscription exist.
const enqueue = (task: () => Promise<unknown>) => {
  lifecycle = lifecycle.then(task, task);
};

window.addEventListener("pagehide", () => {
  if (hidden) return;
  hidden = true;
  enqueue(() => Effect.runPromise(Fiber.interrupt(running)));
});

window.addEventListener("pageshow", (event) => {
  if (!event.persisted || !hidden) return;
  hidden = false;
  enqueue(async () => {
    running = mount();
  });
});
