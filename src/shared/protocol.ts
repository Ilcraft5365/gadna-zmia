export interface Point {
  x: number;
  y: number;
}

export type BotPersonality = 'stupid' | 'passive' | 'defensive' | 'aggressive' | 'greedy';

export interface SnakeSnapshot {
  id: string;
  name: string;
  skinId: string;
  angle: number;
  radius: number;
  mass: number;
  boosting: boolean;
  botPersonality?: BotPersonality;
  /** Flattened [x0, y0, x1, y1, ...] coordinates starting from head */
  points: number[];
}

export interface FoodSnapshot {
  id: number;
  x: number;
  y: number;
  value: number;
  color: string;
  isLoot: boolean;
}

export interface LeaderboardEntry {
  id: string;
  name: string;
  length: number;
  isBot: boolean;
}

export interface MinimapDot {
  x: number;
  y: number;
  isSelf: boolean;
  isLeader: boolean;
}

export type DeathCause = 'snake' | 'wall' | 'zone' | 'nuke';

export interface DeathSummary {
  finalLength: number;
  survivalSeconds: number;
  kills: number;
  killedBy: string;
  bestRank: number;
  cause: DeathCause;
  /** 'victory' for the nuker or the last snake alive; otherwise 'defeat' */
  outcome: 'victory' | 'defeat';
  victoryReason?: 'nuke' | 'last-survivor';
}

// Client -> Server messages
export type ClientMessage =
  | { type: 'join'; name: string; skinId: string }
  | { type: 'input'; angle: number; boosting: boolean }
  | { type: 'nuke' }
  | { type: 'ping'; t: number };

// Server -> Client messages
export type ServerMessage =
  | { type: 'welcome'; id: string; worldRadius: number }
  | {
      type: 'state';
      tick: number;
      selfId: string | null;
      cameraX: number;
      cameraY: number;
      snakes: SnakeSnapshot[];
      foods: FoodSnapshot[];
      leaderboard: LeaderboardEntry[];
      minimap: MinimapDot[];
      playerCount: number;
      totalSnakes: number;
      selfRank: number;
      selfKills: number;
      /** Current safe-zone radius (centered on 0,0) */
      zoneRadius: number;
      /** Seconds until the zone reaches its minimum size (0 once final) */
      zoneSecondsLeft: number;
      /** True once the zone is at minimum: respawns/joins are disabled until a winner emerges */
      finalPhase: boolean;
    }
  | { type: 'dead'; summary: DeathSummary }
  | { type: 'join_denied'; reason: 'final-phase' }
  | { type: 'pong'; t: number };
