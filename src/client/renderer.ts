import { INITIAL_MASS, SKINS, WORLD_RADIUS } from '../shared/constants.js';
import type { BotPersonality, FoodSnapshot, MinimapDot, SnakeSnapshot } from '../shared/protocol.js';
import type { StateMessage } from './network.js';

const SKIN_MAP = new Map(SKINS.map((s) => [s.id, s]));

const BOT_NAME_COLORS: Record<BotPersonality, string> = {
  stupid: '#94a3b8',
  passive: '#86efac',
  defensive: '#60a5fa',
  aggressive: '#fb7185',
  greedy: '#facc15',
};

export class GameRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private hexPattern: CanvasPattern | null = null;

  private width = window.innerWidth;
  private height = window.innerHeight;
  private dpr = Math.min(window.devicePixelRatio || 1, 2);

  private worldRadius = WORLD_RADIUS;
  private camX = 0;
  private camY = 0;
  private zoom = 1;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) {
      throw new Error('Could not initialize 2D canvas context');
    }
    this.ctx = ctx;
    this.hexPattern = this.createHexPattern();
    this.resize();
  }

  public setWorldRadius(radius: number): void {
    this.worldRadius = radius;
  }

  public resize(): void {
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
  }

  public render(state: StateMessage | null, now: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // Clear background
    ctx.fillStyle = '#090c14';
    ctx.fillRect(0, 0, this.width, this.height);

    if (!state) {
      this.drawBackgroundGrid(now * 0.015, now * 0.01, 1);
      ctx.restore();
      return;
    }

    // Smooth camera tracking & dynamic zoom based on self mass
    const selfSnake = state.selfId
      ? state.snakes.find((s) => s.id === state.selfId)
      : undefined;

    const targetZoom = selfSnake
      ? Math.max(0.58, 1.05 - Math.pow(Math.max(0, selfSnake.mass - INITIAL_MASS), 0.45) * 0.032)
      : 0.85;

    this.camX += (state.cameraX - this.camX) * 0.22;
    this.camY += (state.cameraY - this.camY) * 0.22;
    this.zoom += (targetZoom - this.zoom) * 0.06;

    // World space transform
    ctx.save();
    ctx.translate(this.width / 2, this.height / 2);
    ctx.scale(this.zoom, this.zoom);
    ctx.translate(-this.camX, -this.camY);

    // 1. Hexagonal arena background
    this.drawArenaBackground();

    // 2. Food pellets
    this.drawFoods(state.foods, now);

    // 2b. Shrinking safe zone (tinted danger area outside + glowing edge)
    this.drawZone(state.zoneRadius, now);

    // 3. Snakes (draw self last so your head is always on top)
    for (const snake of state.snakes) {
      if (snake.id !== state.selfId) {
        this.drawSnake(snake, now, false);
      }
    }
    if (selfSnake) {
      this.drawSnake(selfSnake, now, true);
    }

    // 4. Arena boundary ring
    this.drawArenaBoundary(now);

    ctx.restore();

    // 5. Screen-space minimap (only when playing or spectating live state)
    if (state.minimap.length > 0) {
      this.drawMinimap(state.minimap, now, state.zoneRadius);
    }

    ctx.restore();
  }

  private drawBackgroundGrid(offsetX: number, offsetY: number, scale: number): void {
    const ctx = this.ctx;
    if (!this.hexPattern) return;
    ctx.save();
    ctx.translate(this.width / 2, this.height / 2);
    ctx.scale(scale, scale);
    ctx.translate(-offsetX, -offsetY);
    ctx.fillStyle = this.hexPattern;
    ctx.fillRect(
      offsetX - this.width,
      offsetY - this.height,
      this.width * 2,
      this.height * 2
    );
    ctx.restore();
  }

  private drawArenaBackground(): void {
    const ctx = this.ctx;
    const halfW = this.width / (2 * this.zoom) + 120;
    const halfH = this.height / (2 * this.zoom) + 120;

    if (this.hexPattern) {
      ctx.fillStyle = this.hexPattern;
      ctx.fillRect(this.camX - halfW, this.camY - halfH, halfW * 2, halfH * 2);
    }
  }

  private drawArenaBoundary(now: number): void {
    const ctx = this.ctx;
    const r = this.worldRadius;

    // Darkened out-of-bounds region using even-odd fill
    ctx.save();
    ctx.beginPath();
    ctx.rect(this.camX - 6000, this.camY - 6000, 12000, 12000);
    ctx.arc(0, 0, r, 0, Math.PI * 2, true);
    ctx.fillStyle = 'rgba(4, 6, 12, 0.72)';
    ctx.fill('evenodd');

    // Pulsing neon red border
    const pulse = 0.75 + Math.sin(now * 0.004) * 0.25;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.lineWidth = 10;
    ctx.strokeStyle = `rgba(255, 59, 92, ${0.28 * pulse})`;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = '#ff3b5c';
    ctx.stroke();
    ctx.restore();
  }

  private drawZone(zoneRadius: number, now: number): void {
    if (zoneRadius >= this.worldRadius - 1) return;
    const ctx = this.ctx;

    ctx.save();
    ctx.beginPath();
    ctx.rect(this.camX - 6000, this.camY - 6000, 12000, 12000);
    ctx.arc(0, 0, zoneRadius, 0, Math.PI * 2, true);
    ctx.fillStyle = 'rgba(147, 51, 234, 0.2)';
    ctx.fill('evenodd');

    const pulse = 0.7 + Math.sin(now * 0.005) * 0.3;
    ctx.beginPath();
    ctx.arc(0, 0, zoneRadius, 0, Math.PI * 2);
    ctx.lineWidth = 14;
    ctx.strokeStyle = `rgba(168, 85, 247, ${0.3 * pulse})`;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, zoneRadius, 0, Math.PI * 2);
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#c084fc';
    ctx.stroke();
    ctx.restore();
  }

  private drawFoods(foods: FoodSnapshot[], now: number): void {
    const ctx = this.ctx;
    const t = now * 0.004;

    for (let i = 0; i < foods.length; i++) {
      const f = foods[i];
      const pulse = 1 + Math.sin(t + f.id * 0.9) * 0.14;
      const baseR = f.isLoot ? 6.5 + Math.min(5, f.value * 0.85) : 4.2 + f.value * 2.1;
      const r = baseR * pulse;

      // Soft outer glow
      ctx.beginPath();
      ctx.arc(f.x, f.y, r * 2.1, 0, Math.PI * 2);
      ctx.fillStyle = f.color;
      ctx.globalAlpha = f.isLoot ? 0.24 : 0.15;
      ctx.fill();

      // Core orb
      ctx.beginPath();
      ctx.arc(f.x, f.y, r, 0, Math.PI * 2);
      ctx.globalAlpha = 0.95;
      ctx.fill();

      // Bright specular center
      ctx.beginPath();
      ctx.arc(f.x - r * 0.22, f.y - r * 0.22, r * 0.4, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.globalAlpha = 0.55;
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  private drawSnake(snake: SnakeSnapshot, now: number, isSelf: boolean): void {
    const ctx = this.ctx;
    const pts = snake.points;
    const segCount = pts.length / 2;
    if (segCount < 1) return;

    const skin = SKIN_MAP.get(snake.skinId) ?? SKINS[0];
    const colors = skin.colors;
    const radius = snake.radius;

    // Boost aura along body
    if (snake.boosting) {
      const auraPulse = 1.45 + Math.sin(now * 0.02) * 0.18;
      ctx.save();
      ctx.globalAlpha = 0.18;
      for (let i = segCount - 1; i >= 0; i -= 2) {
        const x = pts[i * 2];
        const y = pts[i * 2 + 1];
        ctx.beginPath();
        ctx.arc(x, y, radius * auraPulse, 0, Math.PI * 2);
        ctx.fillStyle = colors[i % colors.length];
        ctx.fill();
      }
      ctx.restore();
    }

    // Body segments drawn tail -> head
    for (let i = segCount - 1; i >= 0; i--) {
      const x = pts[i * 2];
      const y = pts[i * 2 + 1];

      // Slight tail taper on last 4 segments
      const tailRatio = i > segCount - 5 ? 0.65 + ((segCount - 1 - i) / 4) * 0.35 : 1;
      const segR = radius * tailRatio;
      const color = colors[Math.floor(i / 2) % colors.length];

      // Subtle dark outline for depth
      ctx.beginPath();
      ctx.arc(x, y, segR + 1.2, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
      ctx.fill();

      // Main orb
      ctx.beginPath();
      ctx.arc(x, y, segR, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();

      // Glossy top-left highlight
      ctx.beginPath();
      ctx.arc(x - segR * 0.25, y - segR * 0.25, segR * 0.38, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.fill();
    }

    // Head eyes
    const headX = pts[0];
    const headY = pts[1];
    const angle = snake.angle;
    const eyeForward = radius * 0.42;
    const eyeSide = radius * 0.46;
    const eyeR = Math.max(3.4, radius * 0.29);
    const pupilR = eyeR * 0.54;

    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const perpX = -sin;
    const perpY = cos;

    for (const side of [-1, 1]) {
      const ex = headX + cos * eyeForward + perpX * eyeSide * side;
      const ey = headY + sin * eyeForward + perpY * eyeSide * side;

      ctx.beginPath();
      ctx.arc(ex, ey, eyeR, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(ex + cos * (eyeR * 0.28), ey + sin * (eyeR * 0.28), pupilR, 0, Math.PI * 2);
      ctx.fillStyle = '#0d1117';
      ctx.fill();
    }

    // Nameplate
    const nameColor = isSelf
      ? '#00f5d4'
      : snake.botPersonality
        ? BOT_NAME_COLORS[snake.botPersonality]
        : '#ffffff';

    ctx.save();
    ctx.font = `700 ${Math.max(12, Math.min(16, radius * 0.72))}px Inter, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = 'rgba(5, 8, 16, 0.85)';
    ctx.strokeText(snake.name, headX, headY - radius - 8);
    ctx.fillStyle = nameColor;
    ctx.fillText(snake.name, headX, headY - radius - 8);
    ctx.restore();
  }

  private drawMinimap(dots: MinimapDot[], now: number, zoneRadius: number): void {
    const ctx = this.ctx;
    const radius = 64;
    const margin = 20;
    const cx = this.width - margin - radius;
    const cy = this.height - margin - radius;

    ctx.save();
    // Backdrop circle
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(11, 16, 28, 0.78)';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.stroke();

    // Subtle crosshairs
    ctx.beginPath();
    ctx.moveTo(cx - radius + 6, cy);
    ctx.lineTo(cx + radius - 6, cy);
    ctx.moveTo(cx, cy - radius + 6);
    ctx.lineTo(cx, cy + radius - 6);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Safe zone ring
    const innerR = radius - 7;
    if (zoneRadius < this.worldRadius - 1) {
      ctx.beginPath();
      ctx.arc(cx, cy, innerR * (zoneRadius / this.worldRadius), 0, Math.PI * 2);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(192, 132, 252, 0.9)';
      ctx.stroke();
    }

    // Plot snakes
    for (const dot of dots) {
      const dx = cx + dot.x * innerR;
      const dy = cy + dot.y * innerR;

      if (dot.isSelf) {
        const pulse = 3.5 + Math.sin(now * 0.008) * 1.2;
        ctx.beginPath();
        ctx.arc(dx, dy, pulse + 2.5, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(0, 245, 212, 0.3)';
        ctx.fill();

        ctx.beginPath();
        ctx.arc(dx, dy, 3.6, 0, Math.PI * 2);
        ctx.fillStyle = '#00f5d4';
        ctx.fill();
      } else if (dot.isLeader) {
        ctx.beginPath();
        ctx.arc(dx, dy, 3.2, 0, Math.PI * 2);
        ctx.fillStyle = '#ffd166';
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(dx, dy, 2.2, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(226, 232, 240, 0.55)';
        ctx.fill();
      }
    }

    ctx.restore();
  }

  private createHexPattern(): CanvasPattern | null {
    const size = 44;
    const h = Math.sqrt(3) * size;
    const tile = document.createElement('canvas');
    tile.width = Math.ceil(size * 3);
    tile.height = Math.ceil(h);

    const tctx = tile.getContext('2d');
    if (!tctx) return null;

    tctx.fillStyle = '#0e1320';
    tctx.fillRect(0, 0, tile.width, tile.height);

    const drawHex = (cx: number, cy: number) => {
      tctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i;
        const x = cx + (size - 2) * Math.cos(a);
        const y = cy + (size - 2) * Math.sin(a);
        if (i === 0) tctx.moveTo(x, y);
        else tctx.lineTo(x, y);
      }
      tctx.closePath();
      tctx.fillStyle = '#131929';
      tctx.fill();
      tctx.lineWidth = 1.4;
      tctx.strokeStyle = '#1b243b';
      tctx.stroke();
    };

    drawHex(0, 0);
    drawHex(size * 3, 0);
    drawHex(0, h);
    drawHex(size * 3, h);
    drawHex(size * 1.5, h / 2);

    return this.ctx.createPattern(tile, 'repeat');
  }
}
