# AGENTS.md

Guidelines for working on this Slither.io multiplayer project.

## Tech Stack

- **Client**: TypeScript, Vite, HTML5 Canvas 2D, native `<dialog>` modals
- **Server**: Node.js, TypeScript (`tsx`), WebSocket (`ws`)
- **Shared**: Common constants and wire protocol types in `src/shared/`

## Commands

- `npm run dev` — Run both the WebSocket game server (`:3001`) and Vite dev server (`:5173`, proxies `/ws` to `:3001`) concurrently
- `npm run dev:server` — Run only the game server with watch mode
- `npm run dev:client` — Run only the Vite client dev server
- `npm run build` — Type-check (`tsc --noEmit`) and build the client bundle into `dist/`
- `npm start` — Run the production Node server (serves `dist/` over HTTP and WebSockets on `PORT` or `3001`)

## Conventions

- Keep `strict: true` TypeScript compliance (`npm run build` must pass cleanly).
- Avoid adding unnecessary runtime dependencies; keep Canvas rendering and server physics lightweight and dependency-free.
- Follow the architectural invariants documented in [`docs/architecture.md`](docs/architecture.md) (do not duplicate architecture or invariant details in `AGENTS.md` — keep them in `docs/`).

## Documentation Maintenance

Keep architecture, protocol, and AI details inside `docs/` rather than `AGENTS.md`. Whenever you modify behavior, constants, protocol fields, bot AI, controls, or scripts, **always update the corresponding documentation in the same change**:

- **Gameplay features, controls, nameplate colors, or setup commands** → update [`README.md`](README.md)
- **Architecture, key invariants, arena dimensions, physics formulas, culling, or rendering pipeline** → update [`docs/architecture.md`](docs/architecture.md)
- **WebSocket message types or payload fields (`src/shared/protocol.ts`)** → update [`docs/protocol.md`](docs/protocol.md)
- **Bot radar, personalities, spawn weights, or AI tuning (`src/server/bot.ts`)** → update [`docs/bots.md`](docs/bots.md) and [`README.md`](README.md)
- **Project conventions or scripts** → update [`AGENTS.md`](AGENTS.md)
