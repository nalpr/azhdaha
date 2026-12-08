import { $ } from "bun";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";

/** Builds docs/ (GitHub Pages: main /docs): the game at /, the engine map at /map/. */
const gen = ".gen";
rmSync(gen, { recursive: true, force: true });
rmSync("docs", { recursive: true, force: true });
mkdirSync(`${gen}/game`, { recursive: true });
const icon = `data:image/svg+xml,<svg xmlns=%27http://www.w3.org/2000/svg%27 viewBox=%270 0 100 100%27><rect width=%27100%27 height=%27100%27 rx=%2720%27 fill=%27%2307060c%27/><polygon points=%2750,10 86,30 86,70 50,90 14,70 14,30%27 fill=%27none%27 stroke=%27%23ff2a55%27 stroke-width=%275%27/><circle cx=%2750%27 cy=%2750%27 r=%2712%27 fill=%27%2300f0ff%27/></svg>`;
const head = (title: string) => `<meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover" />
    <meta name="theme-color" content="#05040a" />
    <title>${title}</title>
    <link rel="icon" href="${icon}" />`;
writeFileSync(
  `${gen}/game/index.html`,
  `<!doctype html>
<html lang="fa">
  <head>
    ${head("Azhdaha")}
    <link rel="stylesheet" href="../../src/style/azhdaha.css" />
    <meta name="description" content="Azhdaha · build, wake and tame a neon dragon — a wordless cyber shrine" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="mobile-web-app-capable" content="yes" />
    <script type="module" src="../../src/main.ts"></script>
  </head>
  <body><div id="world"></div><div id="splash" style="position:fixed;inset:0;display:grid;place-items:center;background:#05040a;z-index:9;transition:opacity .5s"><div style="width:46px;height:46px;transform:rotate(45deg);background:radial-gradient(circle,#00f0ff 0 22%,#05040a 24%);box-shadow:0 0 40px #ff2a55aa,inset 0 0 18px #ff2a55;border:2px solid #ff2a55;animation:gs 1.2s ease-in-out infinite"></div><style>@keyframes gs{50%{transform:rotate(45deg) scale(.82);opacity:.7}}</style></div></body>
</html>
`,
);
await $`bun build ./${gen}/game/index.html --target=browser --outdir=./docs --minify --splitting`.quiet();
mkdirSync("docs/map", { recursive: true });
const { renderMap } = await import("./map-page");
const catalog = existsSync("catalog/catalog.json") ? JSON.parse(readFileSync("catalog/catalog.json", "utf8")) : { modules: [], totals: {} };
writeFileSync("docs/map/index.html", renderMap(catalog, head("Azhdaha · engine map")));
writeFileSync("docs/.nojekyll", "");
console.log("built docs/");
