import { resolve } from "node:path";

const root = resolve(import.meta.dir, "..");
const failures: string[] = [];

type Build = Awaited<ReturnType<typeof Bun.build>>;
const entry = (name: string) => resolve(root, name);
const testing = ["test/", "@xstate/test", "effect/testing"];

// AGENTS.md forbids core and the service from importing the independent
// consumers under test/. Build every core entry so a runtime import outside the
// three production graphs is still resolved, and scan the source for type-only
// imports, which Bun erases before building.
const coreFiles: string[] = [];
for await (const file of new Bun.Glob("src/**/*.ts").scan({ cwd: root })) {
  if (!file.endsWith(".test.ts") && file !== "src/verify-boundaries.ts")
    coreFiles.push(resolve(root, file));
}

const withoutComments = (text: string) =>
  text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/[^\n]*/g, "$1");

const consumerSpecifiers = (text: string) =>
  [...withoutComments(text).matchAll(/["'`]([^"'`]*\/(?:test|examples)\/[^"'`]*)["'`]/g)]
    .map((match) => match[1] ?? "")
    .filter((specifier) => /^(?:\.{1,2}\/|test\/)/.test(specifier));

async function consumerImports(directory: string) {
  const found: string[] = [];
  for await (const path of new Bun.Glob("**/*.ts").scan({ cwd: resolve(root, directory) })) {
    const file = `${directory}/${path}`;
    // This gate carries the negative-control import strings.
    if (file === "src/verify-boundaries.ts") continue;
    const imports = consumerSpecifiers(await Bun.file(resolve(root, file)).text());
    // The source route is the one documented adapter from the service to the
    // Naval example's reading; it may live in the server entry or its app.
    const servesSource = file === "server/main.ts" || file === "server/app.ts";
    const leaked = imports.filter((path) => !(servesSource && path === "../examples/naval/source"));
    if (leaked.length) found.push(file);
  }
  return found;
}

const has = (build: Build, needle: string) =>
  build.success &&
  Object.keys(build.metafile?.inputs ?? {}).some(
    (input) =>
      input.includes(needle) ||
      build.metafile!.inputs[input]!.imports.some((imported) => imported.path.includes(needle)),
  );

async function build(
  name: string | readonly string[],
  target: "bun" | "browser",
  plugins: Bun.BunPlugin[] = [],
  splitting = false,
) {
  const label = typeof name === "string" ? name : "core";
  const result = await Bun.build({
    entrypoints: typeof name === "string" ? [entry(name)] : [...name],
    target,
    ...(target === "bun" ? { packages: "external" as const } : {}),
    metafile: true,
    splitting,
    minify: target === "browser",
    plugins,
  });
  if (!result.success) failures.push(`${label}: ${result.logs.map(String).join("\n")}`);
  return result;
}

const inject = (file: string, line: string): Bun.BunPlugin => ({
  name: `boundary-control-${file}`,
  setup(builder) {
    builder.onLoad(
      { filter: new RegExp(`${file.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`) },
      async (args) => ({
        contents: `${line}\n${await Bun.file(args.path).text()}`,
        loader: "ts",
      }),
    );
  },
});

// The renderer-free engine must not reach Pixi, DOM adapters, navigation,
// optional physics or the local service.
const headless = await build("src/headless.ts", "bun");
for (const forbidden of [
  "pixi.js",
  "@newkrok/nape-js",
  "pixi-world.ts",
  "spatial-world.ts",
  "presentation-pixi.ts",
  "presentation-dom.ts",
  "presentation-webaudio.ts",
  "spatial-html.ts",
  "world-navigation.ts",
  "physics.ts",
  "collision-nape.ts",
  "signal.ts",
  "foundation/",
  "app/",
  "server/",
  ...testing,
])
  if (has(headless, forbidden)) failures.push(`Headless graph reaches ${forbidden}`);

const headlessControl = await build("src/headless.ts", "bun", [
  inject("src/headless.ts", 'import "pixi.js";'),
]);
if (!has(headlessControl, "pixi.js"))
  failures.push("Boundary gate cannot detect a renderer import in the headless graph");

const consumerControl = await build("src/headless.ts", "bun", [
  inject("src/world-execution.ts", 'import "../test/delivery-holdout/consumer.ts";'),
]);
if (!has(consumerControl, "test/delivery-holdout/"))
  failures.push("Boundary gate cannot detect an independent test consumer imported by core");

// Every core module is an entry, so an import outside the three production
// graphs is resolved too. The control uses a commented dynamic import, which a
// naive source regex would miss.
const core = await build(coreFiles, "bun");
if (has(core, "test/") || has(core, "examples/naval/"))
  failures.push("Core graph reaches an independent consumer");
const coreRuntimeControl = await build(coreFiles, "bun", [
  inject(
    "src/physics.ts",
    'const boundaryControl = import(/* boundary-control */ "../test/sample-routing/receipt-journal.ts");',
  ),
]);
if (!has(coreRuntimeControl, "test/sample-routing/"))
  failures.push("Boundary gate cannot detect a commented runtime consumer import in core");

const scanControl = [
  'import type { Probe } from "../test/delivery-holdout/consumer.ts";',
  'import /* boundary-control */ type { Probe } from "../test/delivery-holdout/consumer.ts";',
  'export type { Probe } from "../test/delivery-holdout/consumer.ts";',
  'import "../test/sample-routing/receipt-journal.ts";',
  'const probe = import(/* boundary-control */ "../test/archive-accession/archive.test.ts");',
  "const probe = import(`../test/archive-accession/archive.test.ts`);",
  'import type { Probe } from "../examples/naval/navigation";',
];
if (!scanControl.every((text) => consumerSpecifiers(text).length === 1))
  failures.push("Boundary gate cannot detect every consumer import form");
const leakedConsumers = [...(await consumerImports("src")), ...(await consumerImports("server"))];
if (leakedConsumers.length)
  failures.push(`Core or service imports an independent consumer: ${leakedConsumers.join(", ")}`);

// The service owns files, authority and session state; it must not reach the
// browser renderer, Effect UI or the browser entry.
const service = await build("server/main.ts", "bun");
for (const forbidden of [
  "pixi.js",
  "src/main.ts",
  "app/app.ts",
  "app/canvas.ts",
  "effect/ui",
  "world-navigation.ts",
  "spatial-world.ts",
  "howler",
  ...testing,
])
  if (has(service, forbidden)) failures.push(`Service graph reaches ${forbidden}`);

const serviceControl = await build("server/main.ts", "bun", [
  inject("server/main.ts", 'import { Application } from "pixi.js";'),
]);
if (!has(serviceControl, "pixi.js"))
  failures.push("Boundary gate cannot detect a renderer import in the service graph");

// The browser entry may share schemas, but must not reach service authority,
// filesystem access or a second World owner.
const browser = await build("index.html", "browser", [], true);
const naval = await build("examples/naval/index.html", "browser", [], true);
for (const forbidden of [
  "server/",
  "foundation/session.ts",
  "node:fs",
  "node:path",
  "node:crypto",
  ...testing,
]) {
  if (has(browser, forbidden)) failures.push(`Browser graph reaches ${forbidden}`);
  if (has(naval, forbidden)) failures.push(`Naval browser graph reaches ${forbidden}`);
}
if (has(browser, "examples/naval/") || has(browser, "howler"))
  failures.push("Personal World browser graph reaches the Naval consumer");
if (has(naval, "app/app.ts") || has(naval, "app/canvas.ts"))
  failures.push("Naval browser graph reaches the Personal World UI");

const browserControl = await build(
  "index.html",
  "browser",
  [inject("src/app/client.ts", 'import "node:fs";')],
  true,
);
if (!has(browserControl, "node:fs"))
  failures.push("Boundary gate cannot detect a filesystem import in the browser graph");

// Nape is optional and must stay out of the Personal World startup graph.
const production = browser;
if (production.success) {
  const outputs = production.metafile!.outputs;
  const html = production.outputs.find((output) => output.path.endsWith(".html"));
  const script = html ? /<script[^>]*src="([^"]+)"[^>]*>/.exec(await html.text())?.[1] : undefined;
  if (!script) failures.push("Production build has no module script");
  else {
    const reached = new Set<string>();
    const queue = [script.replace(/^\.\//, "./")];
    while (queue.length) {
      const path = queue.shift()!;
      if (reached.has(path)) continue;
      reached.add(path);
      for (const imported of outputs[path]?.imports ?? [])
        if (imported.kind === "import-statement") queue.push(imported.path);
    }
    const nape = [...reached].filter((path) =>
      Object.keys(outputs[path]?.inputs ?? {}).some((input) => input.includes("nape-js")),
    );
    if (nape.length) failures.push(`Production entry statically reaches Nape: ${nape.join(", ")}`);
  }
}

const napeControl = await build(
  "index.html",
  "browser",
  [inject("src/main.ts", 'import "@newkrok/nape-js";')],
  true,
);
if (!has(napeControl, "nape-js"))
  failures.push("Boundary gate cannot detect an eager Nape import in the production graph");

// The named browser entry is the engine's browser surface, not the consumer app.
const browserEntry = await build("src/browser.ts", "browser");
for (const forbidden of [
  "server/",
  "foundation/",
  "node:fs",
  "node:path",
  "node:crypto",
  ...testing,
])
  if (has(browserEntry, forbidden)) failures.push(`Browser entry reaches ${forbidden}`);
const browserEntryControl = await build("src/browser.ts", "browser", [
  inject("src/lens.ts", 'import "node:fs";'),
]);
if (!has(browserEntryControl, "node:fs"))
  failures.push("Boundary gate cannot detect a filesystem import in the browser entry");

// The named service entry is the local authority and HttpApi contract.
const serviceEntry = await build("src/service.ts", "bun");
for (const forbidden of [
  "pixi.js",
  "effect/ui",
  "world-navigation.ts",
  "spatial-world.ts",
  "presentation-pixi.ts",
  "presentation-dom.ts",
  "spatial-html.ts",
  "howler",
  ...testing,
])
  if (has(serviceEntry, forbidden)) failures.push(`Service entry reaches ${forbidden}`);
const serviceEntryControl = await build("src/service.ts", "bun", [
  inject("src/foundation/session.ts", 'import "pixi.js";'),
]);
if (!has(serviceEntryControl, "pixi.js"))
  failures.push("Boundary gate cannot detect a renderer import in the service entry");

// The optional runtime entry owns physical and signal capabilities. It may
// pull Nape, but never the renderer, the service or the consumer app.
const runtimeEntry = await build("src/runtime.ts", "bun");
for (const forbidden of ["pixi.js", "effect/ui", "foundation/", "app/", "server/", ...testing])
  if (has(runtimeEntry, forbidden)) failures.push(`Runtime entry reaches ${forbidden}`);
const runtimeEntryControl = await build("src/runtime.ts", "bun", [
  inject("src/physics.ts", 'import "pixi.js";'),
]);
if (!has(runtimeEntryControl, "pixi.js"))
  failures.push("Boundary gate cannot detect a renderer import in the runtime entry");

if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}

const count = (result: Build) => Object.keys(result.metafile?.inputs ?? {}).length;
console.log(
  `Boundaries: headless ${count(headless)}; runtime entry ${count(runtimeEntry)}; browser entry ${count(browserEntry)}; service entry ${count(serviceEntry)}; Personal World ${count(browser)}; Naval ${count(naval)} modules.`,
);
