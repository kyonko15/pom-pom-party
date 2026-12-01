import type { PomColor } from '@pom/shared';

export type PomExpression = 'normal' | 'blink' | 'happy' | 'panic' | 'clearing';

const SPRITE_URLS: Record<PomColor, string> = {
  red: '/sprites/pom-red.png',
  blue: '/sprites/pom-blue.png',
  green: '/sprites/pom-green.png',
  yellow: '/sprites/pom-yellow.png',
  s_pom: '/sprites/pom-spom.png',
};

const spriteCache: Partial<Record<PomColor, HTMLImageElement>> = {};
const spriteReady: Record<PomColor, boolean> = {
  red: false,
  blue: false,
  green: false,
  yellow: false,
  s_pom: false,
};

let spritesInitialized = false;

export function preloadPomSprites(): void {
  if (spritesInitialized || typeof window === 'undefined') return;
  spritesInitialized = true;

  (Object.keys(SPRITE_URLS) as PomColor[]).forEach((color) => {
    const img = new Image();
    img.src = SPRITE_URLS[color];
    img.onload = () => {
      spriteReady[color] = true;
    };
    spriteCache[color] = img;
  });
}

// Kick off preloading immediately on module import
preloadPomSprites();

const FALLBACK_COLORS: Record<PomColor, string> = {
  red: '#ee6f73',
  blue: '#4eb3eb',
  green: '#48c456',
  yellow: '#f2cb3b',
  s_pom: '#f5f3ea',
};

export interface DrawPomOptions {
  cx: number;
  cy: number;
  size: number;
  color: PomColor;
  time: number;
  pomId?: number;
  scaleX?: number;
  scaleY?: number;
  alpha?: number;
  expression?: PomExpression;
  dimmed?: boolean;
}

/**
 * Renders the exact user-provided Pom PNG sprites via Canvas drawImage, layered with
 * dynamic 60fps effects (S-Pom radiant aura, landing squash-stretch, panic tremble,
 * clearing flash, and dimmed bottom-preview styling).
 */
export function drawPom(ctx: CanvasRenderingContext2D, opts: DrawPomOptions): void {
  const {
    cx,
    cy,
    size,
    color,
    time,
    pomId = 1,
    scaleX = 1,
    scaleY = 1,
    alpha = 1,
    expression = 'normal',
    dimmed = false,
  } = opts;

  ctx.save();

  // Gentle anxious tremble when board center column is dangerously high
  let jitterX = 0;
  let jitterY = 0;
  if (expression === 'panic' && !dimmed) {
    jitterX = Math.sin(time * 36 + pomId * 2.1) * 1.1;
    jitterY = Math.cos(time * 28 + pomId * 1.7) * 0.7;
  }

  ctx.translate(cx + jitterX, cy + jitterY);
  ctx.scale(scaleX, scaleY);
  ctx.globalAlpha = dimmed ? alpha * 0.68 : alpha;

  // Radiant pearlescent glow behind Shining S-Pom
  if (color === 's_pom') {
    const pulse = 0.86 + Math.sin(time * 5.2 + pomId) * 0.14;
    const auraR = size * 0.66 * pulse;
    const aura = ctx.createRadialGradient(0, 0, size * 0.12, 0, 0, auraR);
    aura.addColorStop(0, 'rgba(255, 255, 255, 0.72)');
    aura.addColorStop(0.5, 'rgba(186, 244, 255, 0.36)');
    aura.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, auraR, 0, Math.PI * 2);
    ctx.fill();
  }

  const img = spriteCache[color];
  const drawSize = size * 1.04;

  if (img && spriteReady[color]) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    if (expression === 'clearing') {
      ctx.filter = 'brightness(1.45) contrast(1.08)';
    } else if (dimmed) {
      ctx.filter = 'brightness(0.76) saturate(0.85)';
    }
    ctx.drawImage(img, -drawSize / 2, -drawSize / 2, drawSize, drawSize);
    ctx.filter = 'none';
  } else {
    // Instant lightweight fallback only during the first ~10ms before PNG finishes loading
    ctx.fillStyle = FALLBACK_COLORS[color];
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.4, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

export function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}
