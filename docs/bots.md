# AI Bots & Personalities

Bot logic lives in [`src/server/bot.ts`](../src/server/bot.ts) and is invoked every simulation tick by [`GameWorld.step`](../src/server/world.ts). Bots obey the exact same speed, turn rate, boost drain, and collision rules as human players.

## Population Management

- `GameWorld.maintainBotPopulation` keeps the arena populated up to `TARGET_SNAKE_COUNT` (`22` total snakes including human players).
- Bots stop respawning once the zone is final (`finalPhase`). Each newly spawned bot receives a unique human-looking name from `generateUniqueBotName` (`src/server/bot-names.ts`: first names mostly English plus some Bulgarian/other/Cyrillic, in styles like `Mike92`, `sarah_k`, `liam.walker`, `xX_Tyler_Xx`, `itsjake`), a random skin from `SKINS`, initial mass between `25` and `69`, and a weighted random `BotPersonality` via `pickBotPersonality()`.

## Decision Loop

Each bot updates its steering whenever its `botDecisionTimer` expires (randomized between `reactionMin` and `reactionMax` per archetype):

1. **Arena Wall & Zone Avoidance**: If within `wallMargin + radius × 2` (capped at 35% of the boundary) of `min(WORLD_RADIUS, zoneRadius)`, steer back toward `(0, 0)`; a bot already outside the zone also boosts to get back in.
2. **Food & Loot Pre-Scan**: Finds the highest-scoring pellet within `foodSearchRadius`, weighting death loot (`isLoot`) by `lootWeight`. Knowing whether loot is nearby allows archetypes like `greedy` to drop danger attentiveness when chasing fresh death trails.
3. **360° Proximity Radar**: With probability `attentiveness` (or `lootAttentiveness` when loot is in sight), scans all rival snake segments within `dangerBase + radius × dangerRadiusMult` in **all directions (360°)**, summing inverse-distance-squared repulsion vectors away from nearby bodies plus `dodgeNoise`. High-defense bots may trigger a short defensive boost burst if a rival gets closer than `defensiveBoostRange + radius`.
4. **Aggressive Interception**: Archetypes with `huntRange > 0` (`aggressive`; every bot uses `FINAL_HUNT_RANGE` = `1400` during the final phase) look for the nearest rival head within `huntRange` (and `> 95 px` away), project a lead point `115 px` ahead of that rival's current heading, and steer/boost to cut across their path.
5. **Foraging & Wandering**: Steers toward the best food pellet (boosting for loot at `lootBoostChance`) or smoothly perturbs `botWanderAngle` by `wanderJitter`.

## Personality Profiles

| Personality | Spawn Weight | Reaction | 360° Radar | Attentiveness (Loot) | Food Range (Loot Wt) | Special Behavior | Nameplate Color |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- | :--- |
| **`stupid`** | 25% | 420–680 ms | `90 + 1.1r` | 55% (45%) | 300 px (2.0×) | Heavy wobble (`±0.65`), occasional random boost | Slate gray (`#94a3b8`) |
| **`passive`** | 30% | 240–380 ms | `155 + 1.8r` | 90% (85%) | 420 px (2.2×) | Calm grazer, rarely boosts | Soft green (`#86efac`) |
| **`defensive`** | 20% | 150–250 ms | `215 + 2.4r` | 96% (94%) | 390 px (1.8×) | Wide radar, large wall margin, defensive boost bursts | Sky blue (`#60a5fa`) |
| **`aggressive`** | 15% | 140–230 ms | `145 + 1.6r` | 88% (82%) | 380 px (2.6×) | Intercepts rival heads within `480 px` & boosts to cut off | Coral red (`#fb7185`) |
| **`greedy`** | 10% | 180–280 ms | `140 + 1.5r` | 85% (65%) | 600 px (5.0×) | Long-range loot vulture, boosts eagerly & gets tunnel vision on loot | Gold (`#facc15`) |
