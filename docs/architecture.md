# Architecture Overview

This project is a single-repo TypeScript application split into three layers under `src/`:

- **`src/shared/`** — Constants, scaling formulas, skins, and typed WebSocket protocol definitions shared by both client and server.
- **`src/server/`** — Authoritative Node.js game server (`ws`) running the world simulation and AI bots.
- **`src/client/`** — Vite + TypeScript browser client using HTML5 Canvas 2D and native `<dialog>` modals.

```mermaid
flowchart LR
    Client["Browser Client (Canvas 2D + NetworkClient)"]
    Server["HTTP / WebSocket Server (src/server/index.ts)"]
    World["GameWorld (30 Hz Simulation)"]
    Bots["Bot AI (src/server/bot.ts)"]

    Client -- "join / input / ping" --> Server
    Server -- "welcome / state (20 Hz) / dead / pong" --> Client
    Server <--> World
    World <--> Bots
```

## Server Simulation (`src/server/world.ts`)

- **Fixed-Timestep Tick (30 Hz)**: `src/server/index.ts` steps `GameWorld.step(dt)` 30 times per second (with `dt` clamped to `<= 0.1s` to prevent large jumps).
- **Arc-Length Path Resampling**: Each snake moves continuously along its `angle` at `BASE_SPEED` (`205 px/s`) or `BOOST_SPEED` (`365 px/s`). Every tick, the new head position is prepended to `snake.path`, and `snake.segments` is resampled at fixed arc-length spacing (`getSegmentSpacing(radius)`) for `getTargetSegmentCount(mass)` segments. Excess path history is trimmed. This keeps segment spacing uniform during sharp turns and boosts.
- **Mass & Scaling (`src/shared/constants.ts`)**:
  - `WORLD_RADIUS = 4800`
  - `getSnakeRadius(mass)` scales segment radius smoothly up to `34 px`.
  - `getTurnSpeed(mass)` scales turn speed from `4.6 rad/s` down to `2.4 rad/s` for giant snakes.
  - Boosting requires `mass > MIN_BOOST_MASS` (`18`), drains `7.5 mass/s`, and drops trail pellets every `0.22 s`.
- **Size-Based Speed**: `getSpeedMultiplier(mass)` scales both `BASE_SPEED` and `BOOST_SPEED` linearly from `1.0` (starting mass) down to `MIN_SPEED_FACTOR` (`0.6`) at `MASS_FOR_MIN_SPEED` (`900`).
- **Rounds & Shrinking Zone**:
  - The round clock starts when the first human joins (`roundActive`). The safe zone (centered on `0,0`) shrinks linearly from `WORLD_RADIUS` to `ZONE_MIN_RADIUS` (`500`) over `ZONE_SHRINK_SECONDS` (`300`) via `getZoneRadius`.
  - A snake whose head is outside the zone loses `ZONE_DRAIN_BASE + mass × ZONE_DRAIN_PERCENT` mass per second and dies (`cause: 'zone'`) at `ZONE_DEATH_MASS`. New snakes spawn inside the zone.
  - Once the zone is at minimum (`finalPhase`), bots stop respawning, `join` is rejected (`join_denied`), all bots hunt (`FINAL_HUNT_RANGE`), and after `FINAL_GRACE_SECONDS` (`60`) every snake also drains `FINAL_DRAIN_PER_SEC` (`3`) mass/s (sudden death) so a winner is guaranteed.
  - When one snake or none is left in the final phase, a human survivor gets a victory `dead` message and `GameWorld.resetRound()` starts a fresh round.
- **Nuke**: `nuke` is accepted only from a living snake with `NUKE_KILLS_REQUIRED` (`5`) kills. It kills every human (nuker gets `outcome: 'victory'`, others `cause: 'nuke'`) and calls `resetRound()`.
- **Food Magnetism & Loot**:
  - Ambient food is replenished up to `TARGET_FOOD_COUNT` (`1400`), capped at `MAX_FOOD_COUNT` (`2600`).
  - Pellets within `radius + FOOD_MAGNET_RADIUS` (`68 px`) are pulled toward the snake's head before being consumed.
  - Dead snakes convert `65%` of their mass into glowing loot pellets along their body path using their skin colors.
- **Collisions**:
  - Crossing your own body is **safe** (matching Slither.io).
  - Hitting the circular arena wall (`hypot(x, y) + radius > WORLD_RADIUS`) or another snake's segments (`dist <= (r1 + r2) * 0.78`) is lethal and credits the other snake with a kill.
- **Viewport Culling (20 Hz)**:
  - `GameWorld.buildStateMessage` sends each client only the snakes (via AABB overlap) and food pellets inside their zoomed camera window plus `VIEWPORT_CULL_MARGIN` (`320 px`), with coordinates rounded to 1 decimal place.

## Client Rendering & Networking (`src/client/`)

- **Interpolation (`src/client/network.ts`)**: `NetworkClient` stores the previous and latest `state` snapshots and linearly interpolates camera coordinates, segment positions, and shortest-arc heading angles over the `50 ms` snapshot interval (`1000 / SNAPSHOT_RATE`).
- **Canvas 2D Renderer (`src/client/renderer.ts`)**:
  - Pre-renders a seamless hexagonal tile onto an offscreen canvas (`CanvasPattern`) for single-call background fills.
  - Dynamically zooms out as player mass increases (`targetZoom` down to `0.58`).
  - Draws the safe zone as a purple tinted area outside a glowing ring (and a ring on the minimap) from `state.zoneRadius`.
  - Renders food pellets with sinusoidal pulsing, snakes tail-to-head with glossy highlights and boost auras, directional eyes, personality-colored nameplates, pulsing red arena border, and a circular radar minimap.
- **Modals & HUD (`index.html`, `src/client/main.ts`, `src/client/style.css`)**:
  - Lobby and game-over overlays use native `<dialog>` elements opened via `showModal()` with `closedby="none"` and a `cancel` listener fallback so `Esc` cannot leave a player stranded without a snake.

- **Ads (`src/client/ads.ts`)**: A fixed set of fictional parody-brand ads rendered with DOM `textContent` (no external requests) in the lobby, a small non-interactive HUD corner card (rotates every 20 s), and the game-over dialog. Every ad carries an "Ad" badge.

## Key Invariants

- **`src/shared/constants.ts`** is the single source of truth for arena dimensions, physics speeds, turn rates, scaling formulas, skins, and tick/snapshot rates.
- **Arc-length body sampling**: Snake segments are always resampled at fixed arc-length spacing along the path buffer so boosting and turning never stretch or bunch segments.
- **No self-collision**: Crossing your own body is always safe; only arena boundary and head-to-other-body collisions are lethal.
- **Native `<dialog>` modals**: Always open modals with `showModal()`, never add redundant `role="dialog"` or `aria-modal`, and always scope `display` rules to `dialog[open]`.

