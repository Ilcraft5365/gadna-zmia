import {
  BASE_SPEED,
  BOOST_DROP_INTERVAL,
  BOOST_MASS_LOSS_PER_SEC,
  BOOST_SPEED,
  FOOD_COLORS,
  FOOD_MAGNET_RADIUS,
  INITIAL_MASS,
  MAX_FOOD_COUNT,
  MIN_BOOST_MASS,
  NUKE_KILLS_REQUIRED,
  SKINS,
  TARGET_FOOD_COUNT,
  TARGET_SNAKE_COUNT,
  VIEWPORT_CULL_MARGIN,
  WORLD_RADIUS,
  FINAL_DRAIN_PER_SEC,
  FINAL_GRACE_SECONDS,
  ZONE_DEATH_MASS,
  ZONE_DRAIN_BASE,
  ZONE_DRAIN_PERCENT,
  ZONE_SHRINK_SECONDS,
  getSegmentSpacing,
  getSnakeRadius,
  getSpeedMultiplier,
  getTargetSegmentCount,
  getTurnSpeed,
  getZoneRadius,
  massToLength,
} from '../shared/constants.js';
import type {
  DeathCause,
  DeathSummary,
  FoodSnapshot,
  LeaderboardEntry,
  MinimapDot,
  Point,
  ServerMessage,
  SnakeSnapshot,
} from '../shared/protocol.js';
import { type BotPersonality, pickBotPersonality, updateBotSteering } from './bot.js';
import { generateUniqueBotName } from './bot-names.js';

export interface SnakeEntity {
  id: string;
  name: string;
  skinId: string;
  isBot: boolean;
  x: number;
  y: number;
  angle: number;
  targetAngle: number;
  mass: number;
  boosting: boolean;
  wantsBoost: boolean;
  alive: boolean;
  boostDropTimer: number;
  spawnTime: number;
  kills: number;
  bestRank: number;
  /** Dense head-to-tail polyline for smooth arc-length segment sampling */
  path: Point[];
  /** Sampled evenly-spaced body segments starting at head (index 0) */
  segments: Point[];
  /** Bounding box for fast viewport culling & collision pre-checks */
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  /** Bot-specific persistent AI memory */
  botPersonality: BotPersonality;
  botWanderAngle: number;
  botDecisionTimer: number;
  botBoostTimer: number;
}

export interface FoodEntity {
  id: number;
  x: number;
  y: number;
  value: number;
  color: string;
  isLoot: boolean;
}

export interface DeathEvent {
  snakeId: string;
  summary: DeathSummary;
  x: number;
  y: number;
}

function normalizeAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function randomInCircle(maxRadius: number): Point {
  const r = Math.sqrt(Math.random()) * maxRadius;
  const theta = Math.random() * Math.PI * 2;
  return { x: Math.cos(theta) * r, y: Math.sin(theta) * r };
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export class GameWorld {
  public tick = 0;
  public snakes = new Map<string, SnakeEntity>();
  public foods = new Map<number, FoodEntity>();
  private nextFoodId = 1;
  private nextBotId = 1;
  private leaderboard: LeaderboardEntry[] = [];
  private minimap: MinimapDot[] = [];

  /** Battle-royale round state: the clock starts when the first human joins. */
  public roundActive = false;
  public roundElapsed = 0;
  public zoneRadius = WORLD_RADIUS;
  public finalPhase = false;

  constructor() {
    this.replenishFood();
    this.maintainBotPopulation();
  }

  public spawnSnake(
    id: string,
    rawName: string,
    skinId: string,
    isBot: boolean,
    initialMass = INITIAL_MASS
  ): SnakeEntity {
    const cleanName = (rawName || 'Anonymous').trim().slice(0, 18) || 'Anonymous';
    const validSkin = SKINS.some((s) => s.id === skinId)
      ? skinId
      : SKINS[Math.floor(Math.random() * SKINS.length)].id;

    // Try a few random positions to avoid spawning directly on top of another snake
    const spawnRadius = Math.min(WORLD_RADIUS * 0.72, this.zoneRadius * 0.8);
    let spawn = randomInCircle(spawnRadius);
    for (let attempt = 0; attempt < 12; attempt++) {
      const candidate = randomInCircle(spawnRadius);
      if (this.isSafeSpawn(candidate.x, candidate.y, 180)) {
        spawn = candidate;
        break;
      }
    }

    const angle = Math.random() * Math.PI * 2;
    const radius = getSnakeRadius(initialMass);
    const segCount = getTargetSegmentCount(initialMass);
    const spacing = getSegmentSpacing(radius);

    const path: Point[] = [];
    const segments: Point[] = [];
    for (let i = 0; i < segCount; i++) {
      const px = spawn.x - Math.cos(angle) * spacing * i;
      const py = spawn.y - Math.sin(angle) * spacing * i;
      path.push({ x: px, y: py });
      segments.push({ x: px, y: py });
    }

    const snake: SnakeEntity = {
      id,
      name: cleanName,
      skinId: validSkin,
      isBot,
      x: spawn.x,
      y: spawn.y,
      angle,
      targetAngle: angle,
      mass: initialMass,
      boosting: false,
      wantsBoost: false,
      alive: true,
      boostDropTimer: 0,
      spawnTime: Date.now(),
      kills: 0,
      bestRank: Math.max(1, this.snakes.size + 1),
      path,
      segments,
      minX: spawn.x,
      maxX: spawn.x,
      minY: spawn.y,
      maxY: spawn.y,
      botPersonality: isBot ? pickBotPersonality() : 'passive',
      botWanderAngle: angle,
      botDecisionTimer: 0,
      botBoostTimer: 0,
    };

    this.recomputeBounds(snake);
    this.snakes.set(id, snake);
    if (!isBot) this.roundActive = true;
    return snake;
  }

  /** Respawns/joins are disabled once the zone has reached its minimum size. */
  public canJoin(): boolean {
    return !this.finalPhase;
  }

  /** Kills every snake. Only a player with enough kills may nuke. Returns death events for humans. */
  public nuke(id: string): DeathEvent[] | null {
    const nuker = this.snakes.get(id);
    if (!nuker || !nuker.alive || nuker.kills < NUKE_KILLS_REQUIRED) return null;

    const events: DeathEvent[] = [];
    for (const snake of this.snakes.values()) {
      if (snake.isBot) continue;
      const isNuker = snake.id === id;
      events.push({
        snakeId: snake.id,
        x: snake.x,
        y: snake.y,
        summary: this.buildSummary(
          snake,
          isNuker ? 'Your nuke' : nuker.name,
          'nuke',
          isNuker ? 'victory' : 'defeat',
          isNuker ? 'nuke' : undefined
        ),
      });
    }

    this.resetRound();
    return events;
  }

  /** Wipes the arena and starts a fresh round (new bots, full-size zone). */
  public resetRound(): void {
    this.snakes.clear();
    this.foods.clear();
    this.roundActive = false;
    this.roundElapsed = 0;
    this.zoneRadius = WORLD_RADIUS;
    this.finalPhase = false;
    this.replenishFood();
    this.maintainBotPopulation();
    this.updateLeaderboardAndMinimap();
  }

  private buildSummary(
    snake: SnakeEntity,
    killedBy: string,
    cause: DeathCause,
    outcome: 'victory' | 'defeat',
    victoryReason?: 'nuke' | 'last-survivor'
  ): DeathSummary {
    return {
      finalLength: massToLength(snake.mass),
      survivalSeconds: Math.max(1, Math.floor((Date.now() - snake.spawnTime) / 1000)),
      kills: snake.kills,
      killedBy,
      bestRank: snake.bestRank,
      cause,
      outcome,
      ...(victoryReason ? { victoryReason } : {}),
    };
  }

  public removeSnake(id: string): void {
    this.snakes.delete(id);
  }

  public setPlayerInput(id: string, angle: number, boosting: boolean): void {
    const snake = this.snakes.get(id);
    if (!snake || !snake.alive) return;
    if (Number.isFinite(angle)) {
      snake.targetAngle = angle;
    }
    snake.wantsBoost = Boolean(boosting);
  }

  public step(dt: number): DeathEvent[] {
    this.tick++;
    const deaths: DeathEvent[] = [];

    // 0. Advance the round clock & shrinking zone
    if (this.roundActive) {
      this.roundElapsed += dt;
      this.zoneRadius = getZoneRadius(this.roundElapsed);
      this.finalPhase = this.roundElapsed >= ZONE_SHRINK_SECONDS;
    }

    // 1. Update AI bots
    for (const snake of this.snakes.values()) {
      if (snake.alive && snake.isBot) {
        updateBotSteering(snake, this, dt);
      }
    }

    // 2. Move all snakes & handle boost mass drain
    for (const snake of this.snakes.values()) {
      if (!snake.alive) continue;

      const canBoost = snake.wantsBoost && snake.mass > MIN_BOOST_MASS;
      snake.boosting = canBoost;

      const turnSpeed = getTurnSpeed(snake.mass);
      const diff = normalizeAngle(snake.targetAngle - snake.angle);
      const maxStep = turnSpeed * dt;
      if (Math.abs(diff) <= maxStep) {
        snake.angle = snake.targetAngle;
      } else {
        snake.angle = normalizeAngle(snake.angle + Math.sign(diff) * maxStep);
      }

      const speed =
        (snake.boosting ? BOOST_SPEED : BASE_SPEED) * getSpeedMultiplier(snake.mass);
      snake.x += Math.cos(snake.angle) * speed * dt;
      snake.y += Math.sin(snake.angle) * speed * dt;

      if (snake.boosting) {
        const loss = BOOST_MASS_LOSS_PER_SEC * dt;
        snake.mass = Math.max(MIN_BOOST_MASS, snake.mass - loss);
        snake.boostDropTimer += dt;
        if (snake.boostDropTimer >= BOOST_DROP_INTERVAL) {
          snake.boostDropTimer -= BOOST_DROP_INTERVAL;
          const tail = snake.segments[snake.segments.length - 1] ?? { x: snake.x, y: snake.y };
          const skin = SKINS.find((s) => s.id === snake.skinId);
          const color = skin ? skin.colors[0] : FOOD_COLORS[0];
          this.spawnFood(
            tail.x + (Math.random() - 0.5) * 10,
            tail.y + (Math.random() - 0.5) * 10,
            1.2,
            color,
            true
          );
        }
      } else {
        snake.boostDropTimer = 0;
      }

      // Prepend new head to path & resample body segments
      snake.path.unshift({ x: snake.x, y: snake.y });
      this.resampleSegments(snake);
      this.recomputeBounds(snake);
    }

    // 3. Eat food (with subtle magnetic pull)
    for (const snake of this.snakes.values()) {
      if (!snake.alive) continue;
      const radius = getSnakeRadius(snake.mass);
      const eatDistSq = (radius + 12) * (radius + 12);
      const magnetDistSq = (radius + FOOD_MAGNET_RADIUS) * (radius + FOOD_MAGNET_RADIUS);

      for (const food of this.foods.values()) {
        const dx = snake.x - food.x;
        const dy = snake.y - food.y;
        const distSq = dx * dx + dy * dy;

        if (distSq <= eatDistSq) {
          snake.mass += food.value;
          this.foods.delete(food.id);
        } else if (distSq <= magnetDistSq) {
          const dist = Math.sqrt(distSq) || 1;
          const pull = 280 * dt;
          food.x += (dx / dist) * pull;
          food.y += (dy / dist) * pull;
        }
      }
    }

    // 4. Collisions (arena wall + head vs other snakes' bodies)
    const pendingDeaths: Array<{
      snake: SnakeEntity;
      killer: SnakeEntity | null;
      reason: string;
      cause: DeathCause;
    }> = [];

    for (const snake of this.snakes.values()) {
      if (!snake.alive) continue;
      const radius = getSnakeRadius(snake.mass);

      // Arena boundary check
      const distFromCenter = Math.hypot(snake.x, snake.y);
      if (distFromCenter + radius > WORLD_RADIUS) {
        pendingDeaths.push({ snake, killer: null, reason: 'Arena Wall', cause: 'wall' });
        continue;
      }

      // Shrinking zone: drain mass while the head is outside, die when too small
      let zoneDrain = 0;
      if (distFromCenter > this.zoneRadius) {
        zoneDrain += ZONE_DRAIN_BASE + snake.mass * ZONE_DRAIN_PERCENT;
      }
      // Sudden death: if nobody has won shortly after the zone is final, everyone slowly drains
      if (this.finalPhase && this.roundElapsed > ZONE_SHRINK_SECONDS + FINAL_GRACE_SECONDS) {
        zoneDrain += FINAL_DRAIN_PER_SEC;
      }
      if (zoneDrain > 0) {
        snake.mass -= zoneDrain * dt;
        if (snake.mass <= ZONE_DEATH_MASS) {
          pendingDeaths.push({ snake, killer: null, reason: 'The Zone', cause: 'zone' });
          continue;
        }
      }

      // Head vs other snakes' segments
      let hit = false;
      for (const other of this.snakes.values()) {
        if (!other.alive || other.id === snake.id) continue;

        const otherRadius = getSnakeRadius(other.mass);
        const pad = radius + otherRadius;

        // Fast AABB reject
        if (
          snake.x + pad < other.minX ||
          snake.x - pad > other.maxX ||
          snake.y + pad < other.minY ||
          snake.y - pad > other.maxY
        ) {
          continue;
        }

        const hitDist = (radius + otherRadius) * 0.78;
        const hitDistSq = hitDist * hitDist;

        for (let i = 0; i < other.segments.length; i++) {
          const seg = other.segments[i];
          const dx = snake.x - seg.x;
          const dy = snake.y - seg.y;
          if (dx * dx + dy * dy <= hitDistSq) {
            pendingDeaths.push({ snake, killer: other, reason: other.name, cause: 'snake' });
            hit = true;
            break;
          }
        }
        if (hit) break;
      }
    }

    // 5. Process deaths & spawn loot trails
    for (const { snake, killer, reason, cause } of pendingDeaths) {
      if (!snake.alive) continue;
      snake.alive = false;

      if (killer && killer.alive) {
        killer.kills += 1;
      }

      this.dropDeathLoot(snake);

      deaths.push({
        snakeId: snake.id,
        x: snake.x,
        y: snake.y,
        summary: this.buildSummary(snake, reason, cause, 'defeat'),
      });

      this.snakes.delete(snake.id);
    }

    // 6. Replenish ambient food & bot population
    this.replenishFood();
    if (!this.finalPhase) this.maintainBotPopulation();

    // 7. Recompute leaderboard & minimap
    this.updateLeaderboardAndMinimap();

    // 8. Final phase: the last snake alive wins, then a fresh round starts
    if (this.roundActive && this.finalPhase && this.snakes.size <= 1) {
      const winner = this.snakes.values().next().value as SnakeEntity | undefined;
      if (winner && !winner.isBot) {
        deaths.push({
          snakeId: winner.id,
          x: winner.x,
          y: winner.y,
          summary: this.buildSummary(winner, '', 'snake', 'victory', 'last-survivor'),
        });
      }
      this.resetRound();
    }

    return deaths;
  }

  public buildStateMessage(
    selfId: string | null,
    fallbackX: number,
    fallbackY: number
  ): ServerMessage {
    const selfSnake = selfId ? this.snakes.get(selfId) : undefined;
    const cameraX = selfSnake ? selfSnake.x : fallbackX;
    const cameraY = selfSnake ? selfSnake.y : fallbackY;

    // Larger snakes zoom out more, so send a proportionally larger viewport window
    const zoomScale = selfSnake
      ? Math.min(1.65, 1 + Math.max(0, selfSnake.mass - INITIAL_MASS) / 450)
      : 1.1;
    const halfW = 920 * zoomScale + VIEWPORT_CULL_MARGIN;
    const halfH = 580 * zoomScale + VIEWPORT_CULL_MARGIN;

    const minX = cameraX - halfW;
    const maxX = cameraX + halfW;
    const minY = cameraY - halfH;
    const maxY = cameraY + halfH;

    const visibleSnakes: SnakeSnapshot[] = [];
    for (const snake of this.snakes.values()) {
      if (!snake.alive) continue;
      const r = getSnakeRadius(snake.mass);
      if (
        snake.maxX + r < minX ||
        snake.minX - r > maxX ||
        snake.maxY + r < minY ||
        snake.minY - r > maxY
      ) {
        continue;
      }

      const points: number[] = new Array(snake.segments.length * 2);
      for (let i = 0; i < snake.segments.length; i++) {
        points[i * 2] = round1(snake.segments[i].x);
        points[i * 2 + 1] = round1(snake.segments[i].y);
      }

      visibleSnakes.push({
        id: snake.id,
        name: snake.name,
        skinId: snake.skinId,
        angle: Math.round(snake.angle * 1000) / 1000,
        radius: round1(r),
        mass: round1(snake.mass),
        boosting: snake.boosting,
        ...(snake.isBot ? { botPersonality: snake.botPersonality } : {}),
        points,
      });
    }

    const visibleFoods: FoodSnapshot[] = [];
    for (const food of this.foods.values()) {
      if (food.x < minX || food.x > maxX || food.y < minY || food.y > maxY) {
        continue;
      }
      visibleFoods.push({
        id: food.id,
        x: round1(food.x),
        y: round1(food.y),
        value: round1(food.value),
        color: food.color,
        isLoot: food.isLoot,
      });
    }

    let selfRank = 0;
    let playerCount = 0;
    for (const snake of this.snakes.values()) {
      if (!snake.isBot) playerCount++;
    }

    if (selfSnake) {
      const sorted = Array.from(this.snakes.values()).sort((a, b) => b.mass - a.mass);
      selfRank = sorted.findIndex((s) => s.id === selfSnake.id) + 1;
      if (selfRank > 0 && selfRank < selfSnake.bestRank) {
        selfSnake.bestRank = selfRank;
      }
    }

    const minimap = this.minimap.map((dot, idx) => ({
      ...dot,
      isSelf: selfSnake ? idx === this.getSnakeMinimapIndex(selfSnake.id) : false,
    }));

    return {
      type: 'state',
      tick: this.tick,
      selfId: selfSnake ? selfSnake.id : null,
      cameraX: round1(cameraX),
      cameraY: round1(cameraY),
      snakes: visibleSnakes,
      foods: visibleFoods,
      leaderboard: this.leaderboard,
      minimap,
      playerCount,
      totalSnakes: this.snakes.size,
      selfRank,
      selfKills: selfSnake ? selfSnake.kills : 0,
      zoneRadius: round1(this.zoneRadius),
      zoneSecondsLeft: this.roundActive
        ? Math.max(0, Math.ceil(ZONE_SHRINK_SECONDS - this.roundElapsed))
        : ZONE_SHRINK_SECONDS,
      finalPhase: this.finalPhase,
    };
  }

  private snakeMinimapOrder: string[] = [];

  private getSnakeMinimapIndex(id: string): number {
    return this.snakeMinimapOrder.indexOf(id);
  }

  private updateLeaderboardAndMinimap(): void {
    const sorted = Array.from(this.snakes.values())
      .filter((s) => s.alive)
      .sort((a, b) => b.mass - a.mass);

    this.leaderboard = sorted.slice(0, 10).map((s) => ({
      id: s.id,
      name: s.name,
      length: massToLength(s.mass),
      isBot: s.isBot,
    }));

    const leaderId = sorted[0]?.id;
    this.snakeMinimapOrder = sorted.map((s) => s.id);
    this.minimap = sorted.map((s) => ({
      x: Math.round((s.x / WORLD_RADIUS) * 1000) / 1000,
      y: Math.round((s.y / WORLD_RADIUS) * 1000) / 1000,
      isSelf: false,
      isLeader: s.id === leaderId,
    }));
  }

  private resampleSegments(snake: SnakeEntity): void {
    const radius = getSnakeRadius(snake.mass);
    const targetCount = getTargetSegmentCount(snake.mass);
    const spacing = getSegmentSpacing(radius);

    const segments: Point[] = [{ x: snake.path[0].x, y: snake.path[0].y }];
    let pathIdx = 0;
    let prevX = snake.path[0].x;
    let prevY = snake.path[0].y;
    let distSinceLast = 0;

    while (segments.length < targetCount && pathIdx < snake.path.length - 1) {
      const next = snake.path[pathIdx + 1];
      const dx = next.x - prevX;
      const dy = next.y - prevY;
      const segLen = Math.hypot(dx, dy);

      if (segLen === 0) {
        pathIdx++;
        continue;
      }

      if (distSinceLast + segLen >= spacing) {
        const remain = spacing - distSinceLast;
        const t = remain / segLen;
        const nx = prevX + dx * t;
        const ny = prevY + dy * t;
        segments.push({ x: nx, y: ny });
        prevX = nx;
        prevY = ny;
        distSinceLast = 0;
      } else {
        distSinceLast += segLen;
        prevX = next.x;
        prevY = next.y;
        pathIdx++;
      }
    }

    // If snake grew faster than path history, pad tail slightly
    while (segments.length < targetCount) {
      const last = segments[segments.length - 1];
      segments.push({ x: last.x, y: last.y });
    }

    // Trim unused path history to keep memory bounded
    if (pathIdx + 8 < snake.path.length) {
      snake.path.length = pathIdx + 8;
    }

    snake.segments = segments;
  }

  private recomputeBounds(snake: SnakeEntity): void {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const seg of snake.segments) {
      if (seg.x < minX) minX = seg.x;
      if (seg.x > maxX) maxX = seg.x;
      if (seg.y < minY) minY = seg.y;
      if (seg.y > maxY) maxY = seg.y;
    }
    snake.minX = minX;
    snake.maxX = maxX;
    snake.minY = minY;
    snake.maxY = maxY;
  }

  private spawnFood(
    x: number,
    y: number,
    value: number,
    color: string,
    isLoot: boolean
  ): void {
    if (this.foods.size >= MAX_FOOD_COUNT) return;
    // Clamp inside arena
    const dist = Math.hypot(x, y);
    const maxR = WORLD_RADIUS - 35;
    if (dist > maxR && dist > 0) {
      x = (x / dist) * maxR;
      y = (y / dist) * maxR;
    }
    const id = this.nextFoodId++;
    this.foods.set(id, { id, x, y, value, color, isLoot });
  }

  private dropDeathLoot(snake: SnakeEntity): void {
    const skin = SKINS.find((s) => s.id === snake.skinId);
    const colors = skin ? skin.colors : FOOD_COLORS;
    const totalDropMass = Math.max(10, snake.mass * 0.65);
    const step = Math.max(1, Math.floor(snake.segments.length / 45));
    const dropCount = Math.max(4, Math.ceil(snake.segments.length / step));
    const valuePerDrop = Math.min(6, Math.max(1.8, totalDropMass / dropCount));

    for (let i = 0; i < snake.segments.length; i += step) {
      const seg = snake.segments[i];
      const jitter = getSnakeRadius(snake.mass) * 0.7;
      const color = colors[i % colors.length];
      this.spawnFood(
        seg.x + (Math.random() - 0.5) * jitter,
        seg.y + (Math.random() - 0.5) * jitter,
        valuePerDrop,
        color,
        true
      );
    }
  }

  private replenishFood(): void {
    while (this.foods.size < TARGET_FOOD_COUNT) {
      const pos = randomInCircle(WORLD_RADIUS - 60);
      const isMedium = Math.random() < 0.16;
      const value = isMedium ? 1.8 + Math.random() * 1.4 : 0.7 + Math.random() * 0.7;
      const color = FOOD_COLORS[Math.floor(Math.random() * FOOD_COLORS.length)];
      this.spawnFood(pos.x, pos.y, value, color, false);
    }
  }

  private maintainBotPopulation(): void {
    const total = this.snakes.size;
    if (total < TARGET_SNAKE_COUNT) {
      const needed = TARGET_SNAKE_COUNT - total;
      const takenNames = new Set<string>();
      for (const existing of this.snakes.values()) takenNames.add(existing.name);
      for (let i = 0; i < needed; i++) {
        const botId = `bot_${this.nextBotId++}`;
        const name = generateUniqueBotName(takenNames);
        takenNames.add(name);
        const skin = SKINS[Math.floor(Math.random() * SKINS.length)].id;
        // Vary initial bot mass slightly so the arena feels alive immediately
        const startMass = INITIAL_MASS + Math.floor(Math.random() * 45);
        this.spawnSnake(botId, name, skin, true, startMass);
      }
    }
  }

  private isSafeSpawn(x: number, y: number, clearance: number): boolean {
    const cSq = clearance * clearance;
    for (const snake of this.snakes.values()) {
      for (let i = 0; i < snake.segments.length; i += 2) {
        const seg = snake.segments[i];
        const dx = x - seg.x;
        const dy = y - seg.y;
        if (dx * dx + dy * dy < cSq) {
          return false;
        }
      }
    }
    return true;
  }
}
