export const WORLD_RADIUS = 4800;

export const SERVER_TICK_RATE = 30; // Simulation ticks per second
export const SNAPSHOT_RATE = 20; // Network snapshots per second

export const BASE_SPEED = 205; // px/s
export const BOOST_SPEED = 365; // px/s
export const BASE_TURN_SPEED = 4.6; // rad/s
export const MIN_TURN_SPEED = 2.4; // rad/s

export const MIN_SPEED_FACTOR = 0.6; // speed multiplier for the biggest snakes
export const MASS_FOR_MIN_SPEED = 900; // mass at which MIN_SPEED_FACTOR is reached

export const NUKE_KILLS_REQUIRED = 5; // kills needed to unlock the nuke button

export const ZONE_SHRINK_SECONDS = 300; // time for the zone to shrink from WORLD_RADIUS to ZONE_MIN_RADIUS
export const ZONE_MIN_RADIUS = 500;
export const ZONE_DRAIN_BASE = 6; // mass lost per second while outside the zone
export const ZONE_DRAIN_PERCENT = 0.03; // extra fraction of current mass lost per second outside the zone
export const ZONE_DEATH_MASS = 10; // snakes outside the zone die when mass falls to this
export const FINAL_GRACE_SECONDS = 60; // after the zone is final, sudden death starts this many seconds later
export const FINAL_DRAIN_PER_SEC = 3; // sudden death: mass every snake loses per second (guarantees a winner)

export const INITIAL_MASS = 25;
export const MIN_BOOST_MASS = 18;
export const BOOST_MASS_LOSS_PER_SEC = 7.5;
export const BOOST_DROP_INTERVAL = 0.22; // seconds between trail food drops

export const TARGET_FOOD_COUNT = 1400;
export const MAX_FOOD_COUNT = 2600;
export const TARGET_SNAKE_COUNT = 22;

export const FOOD_MAGNET_RADIUS = 68;
export const VIEWPORT_CULL_MARGIN = 320;

export interface SkinDefinition {
  id: string;
  name: string;
  colors: string[];
  eyeColor?: string;
}

export const SKINS: SkinDefinition[] = [
  { id: 'neon-cyan', name: 'Cyber Cyan', colors: ['#00f5d4', '#00bbf9', '#0077b6'] },
  { id: 'plasma', name: 'Plasma', colors: ['#ff006e', '#fb5607', '#ffbe0b'] },
  { id: 'emerald', name: 'Venom', colors: ['#38b000', '#70e000', '#008000'] },
  { id: 'rainbow', name: 'Prism', colors: ['#ff595e', '#ffca3a', '#8ac926', '#1982c4', '#6a4c93'] },
  { id: 'galaxy', name: 'Nebula', colors: ['#7209b7', '#3a0ca3', '#4361ee', '#4cc9f0'] },
  { id: 'magma', name: 'Magma', colors: ['#d00000', '#e85d04', '#faa307', '#370617'] },
  { id: 'bumble', name: 'Hornet', colors: ['#ffd60a', '#ffd60a', '#1b1b1e'] },
  { id: 'frost', name: 'Glacier', colors: ['#caf0f8', '#90e0ef', '#00b4d8', '#0077b6'] },
  { id: 'coral', name: 'Coral', colors: ['#ff6b6b', '#ff8e72', '#ffd166'] },
  { id: 'mint', name: 'Mint', colors: ['#06d6a0', '#1b9aaa', '#ef476f'] },
];

export const FOOD_COLORS = [
  '#ff595e',
  '#ffca3a',
  '#8ac926',
  '#1982c4',
  '#c77dff',
  '#00f5d4',
  '#ff9f1c',
  '#ff70a6',
];

/** Visual & collision radius of a snake head/segment based on mass. */
export function getSnakeRadius(mass: number): number {
  return Math.min(34, 12 + Math.pow(Math.max(0, mass - 10), 0.42) * 1.15);
}

/** Number of rendered/collidable body segments for a given mass. */
export function getTargetSegmentCount(mass: number): number {
  return Math.max(10, Math.floor(8 + Math.pow(mass, 0.78) * 1.15));
}

/** Distance between consecutive body segments. */
export function getSegmentSpacing(radius: number): number {
  return radius * 0.52;
}

/** Angular turn speed (rad/s) scales down slightly as snake gets huge. */
export function getTurnSpeed(mass: number): number {
  const factor = Math.min(1, Math.max(0, (mass - INITIAL_MASS) / 600));
  return BASE_TURN_SPEED - factor * (BASE_TURN_SPEED - MIN_TURN_SPEED);
}

/** Speed multiplier (1 → MIN_SPEED_FACTOR) that shrinks as the snake grows. */
export function getSpeedMultiplier(mass: number): number {
  const t = Math.min(1, Math.max(0, (mass - INITIAL_MASS) / (MASS_FOR_MIN_SPEED - INITIAL_MASS)));
  return 1 - t * (1 - MIN_SPEED_FACTOR);
}

/** Current safe-zone radius after `elapsedSeconds` of the round. */
export function getZoneRadius(elapsedSeconds: number): number {
  const t = Math.min(1, Math.max(0, elapsedSeconds / ZONE_SHRINK_SECONDS));
  return WORLD_RADIUS - t * (WORLD_RADIUS - ZONE_MIN_RADIUS);
}

/** Displayed score/length derived from mass. */
export function massToLength(mass: number): number {
  return Math.floor(mass * 10);
}
