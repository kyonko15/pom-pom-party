import type { PomColor } from '@pom/shared';

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  star?: boolean;
}

export interface FloatingCallout {
  text: string;
  subtext?: string;
  x: number;
  y: number;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

/** White glowing energy beam/orb fired from a cleared Shining S-Pom toward the CP gauge! */
export interface SpomEnergyBeam {
  startX: number;
  startY: number;
  ctrlX: number;
  ctrlY: number;
  endX: number;
  endY: number;
  life: number;
  maxLife: number;
}

const PARTICLE_COLORS: Record<PomColor, string[]> = {
  red: ['#ffb3b5', '#ee6f73', '#ffffff'],
  blue: ['#a5e4ff', '#4eb3eb', '#ffffff'],
  green: ['#9bf09b', '#48c456', '#ffffff'],
  yellow: ['#fef08a', '#f2cb3b', '#ffffff'],
  s_pom: ['#ffffff', '#fef9c3', '#bae6fd', '#fde047'],
};

export class BoardEffects {
  public particles: Particle[] = [];
  public callouts: FloatingCallout[] = [];
  public spomBeams: SpomEnergyBeam[] = [];
  /** Tracks landing bounce squash/stretch per pom cell id (0..1 remaining decay) */
  public bounceMap = new Map<number, number>();
  public shakeTime = 0;
  public shakeIntensity = 0;

  public triggerBounce(cellId: number): void {
    this.bounceMap.set(cellId, 1.0);
  }

  public triggerShake(intensity: number, duration = 0.22): void {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeTime = Math.max(this.shakeTime, duration);
  }

  public spawnClearBurst(x: number, y: number, color: PomColor, isSpom: boolean): void {
    const palette = PARTICLE_COLORS[color];
    const count = isSpom ? 20 : 10;
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const speed = (isSpom ? 115 : 72) + Math.random() * 90;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 28,
        size: isSpom ? 4.2 + Math.random() * 4 : 3 + Math.random() * 3.2,
        color: palette[i % palette.length],
        life: 0,
        maxLife: 0.42 + Math.random() * 0.28,
        star: isSpom || i % 3 === 0,
      });
    }
  }

  public spawnSpomBeam(startX: number, startY: number, endX: number, endY: number): void {
    const midX = (startX + endX) * 0.5;
    const midY = Math.min(startY, endY) - 48;
    this.spomBeams.push({
      startX,
      startY,
      ctrlX: midX,
      ctrlY: midY,
      endX,
      endY,
      life: 0,
      maxLife: 0.52,
    });
  }

  public spawnCallout(
    text: string,
    x: number,
    y: number,
    color: string,
    scale = 1,
    subtext?: string
  ): void {
    this.callouts.push({
      text,
      subtext,
      x,
      y,
      color,
      life: 0,
      maxLife: 1.08,
      scale,
    });
  }

  public update(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 250 * dt;
    }

    for (let i = this.spomBeams.length - 1; i >= 0; i--) {
      const b = this.spomBeams[i];
      b.life += dt;
      if (b.life >= b.maxLife) {
        this.spomBeams.splice(i, 1);
        continue;
      }
      // Leave shimmering white trail sparkles along the Bezier path
      const t = Math.min(1, b.life / b.maxLife);
      const pt = evalQuadBezier(b, t);
      if (Math.random() < 0.7) {
        this.particles.push({
          x: pt.x + (Math.random() - 0.5) * 6,
          y: pt.y + (Math.random() - 0.5) * 6,
          vx: (Math.random() - 0.5) * 24,
          vy: (Math.random() - 0.5) * 24,
          size: 3 + Math.random() * 2.5,
          color: '#ffffff',
          life: 0,
          maxLife: 0.25,
          star: true,
        });
      }
    }

    for (let i = this.callouts.length - 1; i >= 0; i--) {
      const c = this.callouts[i];
      c.life += dt;
      if (c.life >= c.maxLife) {
        this.callouts.splice(i, 1);
        continue;
      }
      c.y -= 28 * dt;
    }

    for (const [id, val] of this.bounceMap.entries()) {
      const next = val - dt * 5.2;
      if (next <= 0) {
        this.bounceMap.delete(id);
      } else {
        this.bounceMap.set(id, next);
      }
    }

    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      if (this.shakeTime === 0) {
        this.shakeIntensity = 0;
      }
    }
  }

  public draw(ctx: CanvasRenderingContext2D): void {
    // 1. Draw glowing white S-Pom energy beams shooting toward CP gauge
    for (const b of this.spomBeams) {
      const progress = Math.min(1, b.life / b.maxLife);
      const headT = 1 - Math.pow(1 - progress, 2);
      const tailT = Math.max(0, headT - 0.34);

      ctx.save();
      ctx.lineCap = 'round';
      ctx.shadowColor = '#ffffff';
      ctx.shadowBlur = 16;

      // Tapered white light streak
      const steps = 10;
      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const t = tailT + ((headT - tailT) * i) / steps;
        const p = evalQuadBezier(b, t);
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.lineWidth = 6 * (1 - progress * 0.45);
      ctx.stroke();

      // Bright luminous orb at beam head
      const head = evalQuadBezier(b, headT);
      const orb = ctx.createRadialGradient(head.x, head.y, 1, head.x, head.y, 16);
      orb.addColorStop(0, '#ffffff');
      orb.addColorStop(0.45, 'rgba(224, 242, 254, 0.85)');
      orb.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = orb;
      ctx.beginPath();
      ctx.arc(head.x, head.y, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 2. Draw particles
    for (const p of this.particles) {
      const t = 1 - p.life / p.maxLife;
      ctx.save();
      ctx.globalAlpha = Math.max(0, t);
      ctx.fillStyle = p.color;
      ctx.translate(p.x, p.y);
      if (p.star) {
        ctx.rotate(p.life * 7);
        const s = p.size * t;
        ctx.beginPath();
        for (let k = 0; k < 4; k++) {
          const a = (Math.PI / 2) * k;
          ctx.lineTo(Math.cos(a) * s * 1.4, Math.sin(a) * s * 1.4);
          ctx.lineTo(
            Math.cos(a + Math.PI / 4) * s * 0.45,
            Math.sin(a + Math.PI / 4) * s * 0.45
          );
        }
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(0.5, p.size * t), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 3. Draw floating Chain/CP/Craft callouts
    for (const c of this.callouts) {
      const progress = c.life / c.maxLife;
      const pop = progress < 0.16 ? 0.65 + (progress / 0.16) * 0.55 : 1.05;
      const alpha = progress > 0.72 ? Math.max(0, (1 - progress) / 0.28) : 1;

      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.scale(pop * c.scale, pop * c.scale);
      ctx.globalAlpha = alpha;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      ctx.font = '900 21px "Orbitron", "Microsoft YaHei", sans-serif';
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(5, 8, 25, 0.92)';
      ctx.strokeText(c.text, 0, 0);
      ctx.fillStyle = c.color;
      ctx.fillText(c.text, 0, 0);

      if (c.subtext) {
        ctx.font = '800 13px "Orbitron", "Microsoft YaHei", sans-serif';
        ctx.lineWidth = 3.5;
        ctx.strokeText(c.subtext, 0, 22);
        ctx.fillStyle = '#fde047';
        ctx.fillText(c.subtext, 0, 22);
      }

      ctx.restore();
    }
  }
}

function evalQuadBezier(
  b: SpomEnergyBeam,
  t: number
): { x: number; y: number } {
  const inv = 1 - t;
  return {
    x: inv * inv * b.startX + 2 * inv * t * b.ctrlX + t * t * b.endX,
    y: inv * inv * b.startY + 2 * inv * t * b.ctrlY + t * t * b.endY,
  };
}
