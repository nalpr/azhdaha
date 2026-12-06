# Final Beast

Nima owns the project. Follow the [Environment engineering baseline](/home/nima/Environment/docs/engineering.md).

- Begin with an actual spatial construction. Use native Pixi geometry and containers, and factor out a capability only after the construction shows a need.
- Keep authored geometry in ordinary TypeScript functions that construct fresh Pixi instances. Keep renderer lifetimes at the Effect entry point.
- Use the pinned `mise` toolchain: `mise run verify`, `mise run verify:collision`, `mise run typecheck:tsrs`.
- Use the mise-managed `agent-browser` directly; do not wrap it in `mise exec node@...`.
- The project configures one `effect-tsgo` TypeScript server. Do not add `typescript-language-server` or a second MCP/LSP bridge.
- Run `bun run verify` and inspect the rendered canvas when changing a construction.
- The visual vocabulary is `src/style/tokens.ts`: material, label, type, space, radius, stroke, motion and detail bands. CSS reads custom properties emitted there and Pixi reads the numeric values; do not declare colors elsewhere.
- Naval reading is native HTML projected into World coordinates by `src/spatial-html.ts`, not a modal or fixed panel. The claim graph, AI annotation layer and authoring composers are deferred; retain their seed data.

- The Personal World entry is `src/main.ts` → `src/foundation/app.ts` → `src/foundation/canvas.ts`. The independent Naval presentation entry is `examples/naval/index.html` → `examples/naval/main.ts`. Core does not import Naval; `server/main.ts` wires the source routes.
- The local service is `server/main.ts`; `src/foundation/session.ts` owns the open file and committed World authority. Do not add a second World owner, a database or a page-oriented editor shell.
- World v2 stays the authored structural contract. Portable files are versioned envelopes around unchanged World v2 documents.
- Preserve Effect 4.2, Effect UI, HttpApi, Pixi, XState and scoped runtime ownership unless a measured incompatibility requires a recorded change.
- The independent engine consumers live under `test/delivery-holdout`, `test/sample-routing` and `test/archive-accession`. Core code and `src/headless.ts` must not import them.
- Run `bun run verify:boundaries` when changing imports, the service, the browser entry or the boundary gate.
- The Personal World browser gate is `test/foundation.browser.ts`; the Naval gate is `examples/naval/browser.ts`. Use the mise-managed Agent Browser session against the built service and inspect the rendered canvas.
- The sole shipped example is `examples/naval/seed.json`, Naval Ravikant's *How to Get Rich*. Do not add a second example or restore the retired generic card board.
