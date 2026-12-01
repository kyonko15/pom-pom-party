import {
  BOARD_COLS,
  BUFFER_ROWS,
  CENTER_COL,
  INITIAL_STARTER_ROWS,
  MAIN_ROWS,
  NEXT_QUEUE_SIZE,
  type BoardSnapshot,
  type CharacterId,
  type GameEvent,
} from '@pom/shared';
import { drawCharacterBackdrop } from './characterPainter';
import { BoardEffects } from './effects';
import { drawPom, roundedRectPath } from './pomPainter';

export interface RendererConfig {
  cellSize: number;
  nextPosition: 'left' | 'right';
  characterId: CharacterId;
  /** Direction of the CP gauge so S-Pom white beams shoot straight toward it */
  cpBeamDirection?: 'left' | 'right';
}

export interface BoardGeometry {
  canvasWidth: number;
  canvasHeight: number;
  boardX: number;
  boardY: number; // Top Y of 7x13 main board
  boardW: number;
  boardH: number;
  chuteX: number;
  chuteY: number; // Top Y of 1x2 center chimney
  chuteH: number;
  previewBarY: number; // Top Y of bottom 1x7 preview tray
  nextX: number;
  nextY: number;
  nextW: number;
  nextH: number;
  nextCellSize: number;
}

/**
 * 60fps HTML5 Canvas renderer faithfully recreating Trails Pom! Pom! Party!:
 * - 7x13 visible main checkerboard + 1x2 center chimney (col 3 only)
 * - Side columns overflow cleanly above row 12 (clipped visually, preserved in engine!)
 * - Translucent cyan vertical aiming beam on the active falling pair's column
 * - Dynamic character chibi portrait inside circular halo behind the grid
 * - Glowing floor divider bar with central '^' arrow + non-matching 1x7 bottom preview tray
 * - Dedicated 1x10 NEXT queue column preserving exact 1-top / 2-bottom visual order
 * - White energy beam fired from cleared Shining S-Pom toward CP panel
 */
export class PomCanvasRenderer {
  private ctx: CanvasRenderingContext2D;
  private config: RendererConfig;
  private geo: BoardGeometry;
  public effects = new BoardEffects();
  private time = 0;

  constructor(canvas: HTMLCanvasElement, config: RendererConfig) {
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Could not acquire 2D canvas context');
    }
    this.ctx = context;
    this.config = { ...config };
    this.geo = this.computeGeometry(config);
    this.resizeCanvas(canvas);
  }

  public setCharacter(characterId: CharacterId): void {
    this.config.characterId = characterId;
  }

  public getGeometry(): BoardGeometry {
    return this.geo;
  }

  private computeGeometry(cfg: RendererConfig): BoardGeometry {
    const cs = cfg.cellSize;
    const padX = 12;
    const padTop = 8;
    const padBottom = 10;
    const chuteH = BUFFER_ROWS * cs;
    const boardW = BOARD_COLS * cs;
    const boardH = MAIN_ROWS * cs;
    const dividerH = 12;
    const previewH = cs + 4;

    const nextGap = 14;
    // Align NEXT capsule top & bottom strictly with the 7x13 main board (excluding bottom preview row)
    const nextH = boardH;
    const nextHeaderH = 22;
    const nextGapAfterPair = 8;
    const nextBottomPad = 6;
    const nextCellSize = (nextH - nextHeaderH - nextGapAfterPair - nextBottomPad) / NEXT_QUEUE_SIZE;
    const nextW = Math.round(nextCellSize + 16);

    const boardX = cfg.nextPosition === 'left' ? padX + nextW + nextGap : padX;
    const chuteY = padTop;
    const boardY = chuteY + chuteH;
    const chuteX = boardX + CENTER_COL * cs;
    const previewBarY = boardY + boardH + dividerH;

    const nextX =
      cfg.nextPosition === 'left' ? padX : boardX + boardW + nextGap;
    const nextY = boardY;

    const canvasWidth = padX * 2 + boardW + nextGap + nextW;
    const canvasHeight = previewBarY + previewH + padBottom;

    return {
      canvasWidth,
      canvasHeight,
      boardX,
      boardY,
      boardW,
      boardH,
      chuteX,
      chuteY,
      chuteH,
      previewBarY,
      nextX,
      nextY,
      nextW,
      nextH,
      nextCellSize,
    };
  }

  private resizeCanvas(canvas: HTMLCanvasElement): void {
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    canvas.width = Math.round(this.geo.canvasWidth * dpr);
    canvas.height = Math.round(this.geo.canvasHeight * dpr);
    canvas.style.width = `${this.geo.canvasWidth}px`;
    canvas.style.height = `${this.geo.canvasHeight}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /** Converts logical (col, row) where row 0 = bottom of 7x13 board to Canvas pixel center. */
  public cellToCenter(col: number, row: number): { x: number; y: number } {
    const cs = this.config.cellSize;
    const x = this.geo.boardX + (col + 0.5) * cs;
    const y = this.geo.boardY + (MAIN_ROWS - 1 - row + 0.5) * cs;
    return { x, y };
  }

  public ingestEvents(events: GameEvent[], snapshot: BoardSnapshot): void {
    const beamDir =
      this.config.cpBeamDirection ??
      (this.config.nextPosition === 'left' ? 'right' : 'right');
    const cpTargetX = beamDir === 'left' ? -10 : this.geo.canvasWidth + 10;
    const cpTargetY = this.geo.boardY + this.geo.boardH * 0.28;

    for (const ev of events) {
      if (ev.type === 'lock') {
        const bottomCell = snapshot.grid[ev.bottomRow]?.[ev.col];
        const topCell = snapshot.grid[ev.topRow]?.[ev.col];
        if (bottomCell) this.effects.triggerBounce(bottomCell.id);
        if (topCell) this.effects.triggerBounce(topCell.id);
      } else if (ev.type === 'clear') {
        let sumX = 0;
        let sumY = 0;
        for (const cell of ev.cells) {
          const pt = this.cellToCenter(cell.col, cell.row);
          sumX += pt.x;
          sumY += pt.y;
          this.effects.spawnClearBurst(pt.x, pt.y, cell.color, cell.isSpom);
          if (cell.isSpom) {
            // Fire glowing white energy beam toward CP panel!
            this.effects.spawnSpomBeam(pt.x, pt.y, cpTargetX, cpTargetY);
          }
        }
        const avgX = sumX / Math.max(1, ev.cells.length);
        const avgY = sumY / Math.max(1, ev.cells.length);
        const cx = Math.min(
          this.geo.boardX + this.geo.boardW - 56,
          Math.max(this.geo.boardX + 56, avgX)
        );
        const cy = Math.max(this.geo.boardY + 42, avgY);

        if (ev.chain >= 2) {
          // Pure Chain bonus only (+10 / +25 / +45 / +75 CP) without mixing normal Pom +1 CP!
          this.effects.spawnCallout(
            `${ev.chain} CHAIN!`,
            cx,
            cy,
            ev.chain >= 4 ? '#f472b6' : ev.chain === 3 ? '#fbbf24' : '#67e8f9',
            Math.min(1.4, 0.96 + ev.chain * 0.12),
            `+${ev.chainBonusCp} CP`
          );
          if (ev.spomCount > 0) {
            this.effects.spawnCallout(
              'SHINING POM!',
              cx,
              Math.max(this.geo.boardY + 24, cy - 34),
              '#ffffff',
              1.02,
              `+${ev.spomBonusCp} CP`
            );
          }
          this.effects.triggerShake(Math.min(6, 1.5 + ev.chain * 1.1), 0.24);
        } else if (ev.spomCount > 0) {
          this.effects.spawnCallout(
            'SHINING POM!',
            cx,
            cy,
            '#ffffff',
            1.12,
            `+${ev.spomBonusCp} CP`
          );
          this.effects.triggerShake(2.8, 0.2);
        } else {
          this.effects.spawnCallout(`+${ev.cpGained} CP`, cx, cy, '#7dd3fc', 0.8);
        }
      } else if (ev.type === 'attack_sent') {
        this.effects.spawnCallout(
          `ATTACK +${ev.lines}`,
          this.geo.boardX + this.geo.boardW / 2,
          this.geo.boardY + this.geo.boardH * 0.3,
          '#fb7185',
          1.15,
          `CP RESET`
        );
        this.effects.triggerShake(3.5, 0.2);
      } else if (ev.type === 'defense_used') {
        for (const cell of ev.clearedCells) {
          const pt = this.cellToCenter(cell.col, cell.row);
          this.effects.spawnClearBurst(pt.x, pt.y, cell.color, cell.isSpom);
        }
        const label =
          ev.canceledLines > 0 && ev.rowsCleared === 0
            ? `COUNTER -${ev.canceledLines}!`
            : ev.canceledLines > 0
            ? `相杀 ${ev.canceledLines} / 消 ${ev.rowsCleared} 行`
            : `DEFENSE -${ev.rowsCleared}`;
        this.effects.spawnCallout(
          label,
          this.geo.boardX + this.geo.boardW / 2,
          this.geo.boardY + this.geo.boardH * 0.72,
          '#34d399',
          1.08,
          `S-GUARD LV.${ev.level}`
        );
        this.effects.triggerShake(3.0, 0.2);
      } else if (ev.type === 'attack_rise') {
        this.effects.triggerShake(2.4, 0.14);
      }
    }
  }

  public render(snapshot: BoardSnapshot, dt: number): void {
    this.time += dt;
    this.effects.update(dt);

    const ctx = this.ctx;
    const g = this.geo;
    const cs = this.config.cellSize;

    ctx.clearRect(0, 0, g.canvasWidth, g.canvasHeight);

    ctx.save();
    if (this.effects.shakeTime > 0) {
      const mag = this.effects.shakeIntensity * (this.effects.shakeTime / 0.24);
      ctx.translate(
        (Math.random() - 0.5) * mag * 2,
        (Math.random() - 0.5) * mag * 2
      );
    }

    // 1. Main 7x13 Checkerboard + Connected 1x2 Center Chimney Backdrop
    this.drawBoardAndChuteBackdrop(ctx, snapshot);

    // 2. Dynamic Character Portrait behind grid
    drawCharacterBackdrop(
      ctx,
      this.config.characterId,
      g.boardX + g.boardW / 2,
      g.boardY + g.boardH * 0.42,
      g.boardW * 0.39,
      this.time,
      snapshot.dangerLevel
    );

    // 3. Translucent Cyan Vertical Aiming Beam on active falling column!
    if (snapshot.activePair && snapshot.phase === 'FALLING') {
      const colX = g.boardX + snapshot.activePair.col * cs;
      const beamGrad = ctx.createLinearGradient(0, g.boardY, 0, g.boardY + g.boardH);
      beamGrad.addColorStop(0, 'rgba(103, 232, 249, 0.24)');
      beamGrad.addColorStop(0.65, 'rgba(56, 189, 248, 0.14)');
      beamGrad.addColorStop(1, 'rgba(56, 189, 248, 0.05)');
      ctx.fillStyle = beamGrad;
      ctx.fillRect(colX + 1, g.boardY, cs - 2, g.boardH);

      // Subtle glowing vertical beam edges for crisp alignment
      ctx.save();
      ctx.strokeStyle = 'rgba(103, 232, 249, 0.36)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(colX + 1, g.boardY);
      ctx.lineTo(colX + 1, g.boardY + g.boardH);
      ctx.moveTo(colX + cs - 1, g.boardY);
      ctx.lineTo(colX + cs - 1, g.boardY + g.boardH);
      ctx.stroke();
      ctx.restore();
    }

    // 4. Center column danger pulse when near row 13
    if (snapshot.dangerLevel > 0.25 && snapshot.phase !== 'GAME_OVER') {
      const pulse = 0.14 + Math.sin(this.time * 9) * 0.1;
      ctx.fillStyle = `rgba(244, 63, 94, ${pulse * snapshot.dangerLevel})`;
      ctx.fillRect(g.chuteX + 1, g.chuteY, cs - 2, g.chuteH + g.boardH);
    }

    // 5. Render Grid Poms (clipped strictly to 7x13 board + 1x2 center chimney!)
    const riseShiftPx =
      snapshot.phase === 'RISING'
        ? easeOutCubic(snapshot.riseOffset) * Math.max(1, snapshot.risingRowsCount) * cs
        : 0;
    // Brief START intro animation sliding the 4 pre-filled rows smoothly up from the floor!
    const startShiftPx =
      snapshot.phase === 'STARTING'
        ? (1 - easeOutCubic(snapshot.startProgress)) * INITIAL_STARTER_ROWS * cs
        : 0;

    ctx.save();
    this.clipBoardAndChute(ctx);

    const clearingSet = new Set(snapshot.clearingCells.map((c) => `${c.row},${c.col}`));
    const defenseSet = new Set(snapshot.defenseClearedCells.map((c) => `${c.row},${c.col}`));

    for (let r = 0; r < MAIN_ROWS + 2; r++) {
      for (let c = 0; c < BOARD_COLS; c++) {
        // Side columns above row 12 stay clipped off-screen (preserved in engine, invisible above border)
        if (r >= MAIN_ROWS && c !== CENTER_COL) continue;
        const cell = snapshot.grid[r]?.[c];
        if (!cell) continue;

        const key = `${r},${c}`;
        if (clearingSet.has(key) || defenseSet.has(key)) continue;

        const pt = this.cellToCenter(c, r);
        const bounce = this.effects.bounceMap.get(cell.id) ?? 0;
        const sx = 1 + Math.sin(bounce * Math.PI) * 0.18;
        const sy = 1 - Math.sin(bounce * Math.PI) * 0.18;

        const isPanic =
          snapshot.dangerLevel > 0.65 && (c === CENTER_COL || r >= MAIN_ROWS - 3);

        drawPom(ctx, {
          cx: pt.x,
          cy: pt.y - riseShiftPx + startShiftPx,
          size: cs,
          color: cell.color,
          time: this.time,
          pomId: cell.id,
          scaleX: sx,
          scaleY: sy,
          expression: isPanic ? 'panic' : 'normal',
        });
      }
    }

    // During RISING, draw ALL surging rows sliding smoothly upward from beneath row 0!
    if (snapshot.phase === 'RISING') {
      const surgeRows =
        snapshot.risingPreviewRows.length > 0
          ? snapshot.risingPreviewRows
          : [snapshot.bottomPreviewRow];
      for (let i = 0; i < surgeRows.length; i++) {
        const rowCells = surgeRows[i];
        for (let c = 0; c < BOARD_COLS; c++) {
          const previewCell = rowCells[c];
          if (!previewCell) continue;
          const pt = this.cellToCenter(c, -1 - i);
          drawPom(ctx, {
            cx: pt.x,
            cy: pt.y - riseShiftPx,
            size: cs,
            color: previewCell.color,
            time: this.time,
            pomId: previewCell.id,
          });
        }
      }
    }

    // 6. Render Gravity-Falling Poms (including side-column overflow returning into view!)
    for (const f of snapshot.fallingCells) {
      if (f.currentRow > MAIN_ROWS + 1 && f.col !== CENTER_COL) continue;
      const pt = this.cellToCenter(f.col, f.currentRow);
      drawPom(ctx, {
        cx: pt.x,
        cy: pt.y,
        size: cs,
        color: f.cell.color,
        time: this.time,
        pomId: f.cell.id,
        scaleX: 0.94,
        scaleY: 1.08,
      });
    }

    // 7. Render Clearing Poms
    for (const c of snapshot.clearingCells) {
      const pt = this.cellToCenter(c.col, c.row);
      const p = snapshot.clearProgress;
      const scale = p < 0.45 ? 1 + p * 0.42 : Math.max(0.05, 1.19 - (p - 0.45) * 2.1);
      const alpha = p < 0.6 ? 1 : Math.max(0, (1 - p) / 0.4);

      drawPom(ctx, {
        cx: pt.x,
        cy: pt.y,
        size: cs,
        color: c.color,
        time: this.time,
        pomId: c.id,
        scaleX: scale,
        scaleY: scale,
        alpha,
        expression: 'clearing',
      });

      if (p < 0.55) {
        ctx.save();
        ctx.strokeStyle = c.isSpom
          ? `rgba(255, 255, 255, ${1 - p / 0.55})`
          : `rgba(255, 255, 255, ${0.85 * (1 - p / 0.55)})`;
        ctx.lineWidth = c.isSpom ? 3.5 : 2.2;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, cs * (0.35 + p * 0.65), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 8. Render Defense-Clearing Bottom Rows
    if (snapshot.phase === 'DEFENSE_CLEARING' && snapshot.defenseClearedCells.length > 0) {
      const p = snapshot.defenseProgress;
      for (const c of snapshot.defenseClearedCells) {
        const pt = this.cellToCenter(c.col, c.row);
        drawPom(ctx, {
          cx: pt.x,
          cy: pt.y,
          size: cs,
          color: c.color,
          time: this.time,
          pomId: c.id,
          scaleX: 1 + p * 0.25,
          scaleY: Math.max(0.05, 1 - p),
          alpha: Math.max(0, 1 - p),
          expression: 'happy',
        });
      }
      const maxClearedRow = Math.max(...snapshot.defenseClearedCells.map((c) => c.row));
      const bandTop = g.boardY + (MAIN_ROWS - 1 - maxClearedRow) * cs;
      const bandH = (maxClearedRow + 1) * cs;
      const grad = ctx.createLinearGradient(g.boardX, bandTop, g.boardX + g.boardW, bandTop);
      grad.addColorStop(0, `rgba(52, 211, 153, ${0.42 * (1 - p)})`);
      grad.addColorStop(0.5, `rgba(103, 232, 249, ${0.68 * (1 - p)})`);
      grad.addColorStop(1, `rgba(52, 211, 153, ${0.42 * (1 - p)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(g.boardX, bandTop, g.boardW, bandH);
    }

    // 9. Render Active Falling Pair (lifts smoothly with natural 1-row rise to prevent any clipping)
    if (snapshot.activePair) {
      const ap = snapshot.activePair;
      const baseBottomPt = this.cellToCenter(ap.col, ap.bottomRow);
      const baseTopPt = this.cellToCenter(ap.col, ap.bottomRow + 1);

      let naturalRiseLiftPx = 0;
      if (snapshot.phase === 'RISING' && riseShiftPx > 0) {
        // Check column stack height beneath activePair so it lifts smoothly if touching/near stack
        let colH = 0;
        for (let r = MAIN_ROWS - 1; r >= 0; r--) {
          if (snapshot.grid[r]?.[ap.col] !== null) {
            colH = r + 1;
            break;
          }
        }
        const projectedFloor = colH + Math.max(1, snapshot.risingRowsCount);
        if (ap.bottomRow < projectedFloor) {
          naturalRiseLiftPx = Math.min(
            riseShiftPx,
            (projectedFloor - ap.bottomRow) * cs
          );
        }
      }

      const swapT = ap.swapProgress;
      const ease = easeOutCubic(swapT);
      const swapOffsetPx = (1 - ease) * cs;
      const arcX = Math.sin(swapT * Math.PI) * cs * 0.2;

      drawPom(ctx, {
        cx: baseBottomPt.x - arcX,
        cy: baseBottomPt.y - swapOffsetPx - naturalRiseLiftPx,
        size: cs,
        color: ap.bottomColor,
        time: this.time,
        pomId: ap.bottomId,
        scaleX: ap.grounded ? 1.07 : 1,
        scaleY: ap.grounded ? 0.93 : 1,
      });

      drawPom(ctx, {
        cx: baseTopPt.x + arcX,
        cy: baseTopPt.y + swapOffsetPx - naturalRiseLiftPx,
        size: cs,
        color: ap.topColor,
        time: this.time,
        pomId: ap.topId,
      });
    }

    ctx.restore(); // End board & chute clip

    // 10. Draw Glowing Neon Frame around 7x13 Main Board + 1x2 Center Chimney
    this.drawBoardAndChuteFrame(ctx, snapshot);

    // 11. Draw Floor Divider Bar + Central '^' Arrow + Non-Matching 1x7 Bottom Preview Tray
    this.drawBottomPreviewTray(ctx, snapshot);

    // 12. Draw Dedicated 1x10 Side NEXT Column
    this.drawNextQueueColumn(ctx, snapshot);

    // 13. START! Banner during brief 4-row intro
    if (snapshot.phase === 'STARTING') {
      ctx.save();
      const pop = 0.8 + Math.sin(snapshot.startProgress * Math.PI) * 0.35;
      ctx.translate(g.boardX + g.boardW / 2, g.boardY + g.boardH * 0.42);
      ctx.scale(pop, pop);
      ctx.font = '900 30px "Orbitron", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#070b22';
      ctx.strokeText('START!', 0, 0);
      ctx.fillStyle = '#67e8f9';
      ctx.fillText('START!', 0, 0);
      ctx.restore();
    }

    // 14. Particles, S-Pom White Energy Beams & Floating Callouts
    this.effects.draw(ctx);

    // 15. Game Over Overlay
    if (snapshot.phase === 'GAME_OVER') {
      ctx.save();
      this.clipBoardAndChute(ctx);
      ctx.fillStyle = 'rgba(10, 8, 24, 0.64)';
      ctx.fillRect(g.boardX, g.chuteY, g.boardW, g.chuteH + g.boardH);
      ctx.restore();

      ctx.save();
      ctx.font = '900 24px "Orbitron", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#090d20';
      ctx.strokeText('KO!', g.boardX + g.boardW / 2, g.boardY + g.boardH * 0.48);
      ctx.fillStyle = '#fb7185';
      ctx.fillText('KO!', g.boardX + g.boardW / 2, g.boardY + g.boardH * 0.48);
      ctx.restore();
    }

    ctx.restore();
  }

  private clipBoardAndChute(ctx: CanvasRenderingContext2D): void {
    const g = this.geo;
    const cs = this.config.cellSize;
    ctx.beginPath();
    ctx.rect(g.boardX, g.boardY, g.boardW, g.boardH);
    ctx.rect(g.chuteX, g.chuteY, cs, g.chuteH + 2);
    ctx.clip();
  }

  private drawBoardAndChuteBackdrop(
    ctx: CanvasRenderingContext2D,
    snapshot: BoardSnapshot
  ): void {
    const g = this.geo;
    const cs = this.config.cellSize;

    // 7x13 checkerboard cells
    for (let r = 0; r < MAIN_ROWS; r++) {
      for (let c = 0; c < BOARD_COLS; c++) {
        const x = g.boardX + c * cs;
        const y = g.boardY + r * cs;
        const isLight = (r + c) % 2 === 0;
        ctx.fillStyle = isLight
          ? 'rgba(30, 88, 138, 0.34)'
          : 'rgba(8, 20, 48, 0.72)';
        ctx.fillRect(x, y, cs, cs);
      }
    }

    // 1x2 Center chimney cells (col 3 only)
    for (let br = 0; br < BUFFER_ROWS; br++) {
      const y = g.chuteY + br * cs;
      ctx.fillStyle =
        br % 2 === 0 ? 'rgba(18, 52, 92, 0.62)' : 'rgba(32, 96, 148, 0.42)';
      ctx.fillRect(g.chuteX, y, cs, cs);
    }

    // Subtle downward entry chevrons in chimney
    ctx.save();
    ctx.strokeStyle =
      snapshot.dangerLevel > 0.6
        ? 'rgba(251, 113, 133, 0.5)'
        : 'rgba(103, 232, 249, 0.25)';
    ctx.lineWidth = 2;
    const midX = g.chuteX + cs / 2;
    for (let i = 0; i < 2; i++) {
      const cy = g.chuteY + cs * (0.45 + i * 0.9);
      ctx.beginPath();
      ctx.moveTo(midX - 7, cy - 4);
      ctx.lineTo(midX, cy + 3);
      ctx.lineTo(midX + 7, cy - 4);
      ctx.stroke();
    }
    ctx.restore();

    // Dashed defeat threshold line at the entrance between chimney (row 13) & 7x13 board
    ctx.save();
    ctx.strokeStyle =
      snapshot.dangerLevel > 0.5
        ? 'rgba(244, 63, 94, 0.85)'
        : 'rgba(103, 232, 249, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(g.chuteX + 2, g.boardY);
    ctx.lineTo(g.chuteX + cs - 2, g.boardY);
    ctx.stroke();
    ctx.restore();
  }

  private drawBoardAndChuteFrame(
    ctx: CanvasRenderingContext2D,
    snapshot: BoardSnapshot
  ): void {
    const g = this.geo;
    const cs = this.config.cellSize;
    const warnFlash =
      snapshot.lineUpWarningActive &&
      snapshot.lineUpBufferTimer <= 1.2 &&
      Math.sin(this.time * 22) > 0;
    const strokeColor = warnFlash
      ? '#fb7185'
      : snapshot.dangerLevel > 0.72
      ? '#f43f5e'
      : '#67e8f9';

    ctx.save();
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 2.4;
    ctx.shadowColor = strokeColor;
    ctx.shadowBlur = warnFlash ? 14 : 8;

    ctx.beginPath();
    ctx.moveTo(g.chuteX, g.chuteY);
    ctx.lineTo(g.chuteX, g.boardY);
    ctx.lineTo(g.boardX, g.boardY);
    ctx.lineTo(g.boardX, g.boardY + g.boardH);
    ctx.lineTo(g.boardX + g.boardW, g.boardY + g.boardH);
    ctx.lineTo(g.boardX + g.boardW, g.boardY);
    ctx.lineTo(g.chuteX + cs, g.boardY);
    ctx.lineTo(g.chuteX + cs, g.chuteY);
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
    ctx.lineWidth = 1;
    ctx.strokeRect(g.boardX - 3, g.boardY - 3, g.boardW + 6, g.boardH + 6);
    ctx.restore();
  }

  private drawBottomPreviewTray(
    ctx: CanvasRenderingContext2D,
    snapshot: BoardSnapshot
  ): void {
    const g = this.geo;
    const cs = this.config.cellSize;
    const warnActive = snapshot.lineUpWarningActive;
    const urgent = warnActive && snapshot.lineUpBufferTimer <= 1.4;
    const warnPulse = warnActive ? 0.55 + Math.sin(this.time * (urgent ? 24 : 12)) * 0.45 : 0;

    const divY = g.boardY + g.boardH;
    const divH = g.previewBarY - divY;

    ctx.save();
    const divGrad = ctx.createLinearGradient(g.boardX, divY, g.boardX + g.boardW, divY);
    if (warnActive) {
      divGrad.addColorStop(0, `rgba(244, 63, 94, ${0.4 + warnPulse * 0.5})`);
      divGrad.addColorStop(0.5, `rgba(251, 113, 133, ${0.7 + warnPulse * 0.3})`);
      divGrad.addColorStop(1, `rgba(244, 63, 94, ${0.4 + warnPulse * 0.5})`);
    } else {
      divGrad.addColorStop(0, 'rgba(14, 116, 144, 0.45)');
      divGrad.addColorStop(0.5, 'rgba(103, 232, 249, 0.85)');
      divGrad.addColorStop(1, 'rgba(14, 116, 144, 0.45)');
    }
    ctx.fillStyle = divGrad;
    ctx.fillRect(g.boardX, divY + 2, g.boardW, divH - 4);

    // Central upward triangle emblem '^'
    const midX = g.boardX + g.boardW / 2;
    ctx.beginPath();
    ctx.moveTo(midX, divY - 2);
    ctx.lineTo(midX - 10, divY + divH - 1);
    ctx.lineTo(midX + 10, divY + divH - 1);
    ctx.closePath();
    ctx.fillStyle = warnActive ? '#ffe4e6' : '#0c1e3e';
    ctx.fill();
    ctx.strokeStyle = warnActive ? '#fb7185' : '#67e8f9';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Bottom 1x7 tray background
    roundedRectPath(ctx, g.boardX, g.previewBarY, g.boardW, cs + 4, 5);
    ctx.fillStyle = warnActive
      ? `rgba(127, 29, 29, ${0.4 + warnPulse * 0.38})`
      : 'rgba(7, 16, 40, 0.84)';
    ctx.fill();
    ctx.strokeStyle = warnActive
      ? `rgba(251, 113, 133, ${0.65 + warnPulse * 0.35})`
      : 'rgba(56, 189, 248, 0.65)';
    ctx.lineWidth = warnActive ? 2.2 : 1.5;
    if (warnActive) {
      ctx.shadowColor = '#f43f5e';
      ctx.shadowBlur = 12;
    }
    ctx.stroke();
    ctx.shadowBlur = 0;

    const previewY = g.previewBarY + (cs + 4) / 2;
    for (let c = 0; c < BOARD_COLS; c++) {
      const cell = snapshot.bottomPreviewRow[c];
      if (!cell) continue;
      const px = g.boardX + (c + 0.5) * cs;
      drawPom(ctx, {
        cx: px,
        cy: previewY + (urgent ? Math.sin(this.time * 32 + c) * 1.4 : 0),
        size: cs * 0.96,
        color: cell.color,
        time: this.time,
        pomId: cell.id,
        dimmed: !warnActive,
      });
    }

    if (warnActive && snapshot.pendingLineUp > 0) {
      const badgeW = 114;
      const badgeH = 18;
      const bx = midX - badgeW / 2;
      const by = g.previewBarY - 10;
      roundedRectPath(ctx, bx, by, badgeW, badgeH, 9);
      ctx.fillStyle = 'rgba(190, 18, 60, 0.95)';
      ctx.fill();
      ctx.strokeStyle = '#fda4af';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.font = '800 10px "Orbitron", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffffff';
      const sec = Math.max(0, snapshot.lineUpBufferTimer).toFixed(1);
      ctx.fillText(`▲ +${snapshot.pendingLineUp} LINE (${sec}s)`, midX, by + badgeH / 2 + 0.5);
    }

    ctx.restore();
  }

  private drawNextQueueColumn(
    ctx: CanvasRenderingContext2D,
    snapshot: BoardSnapshot
  ): void {
    const g = this.geo;
    const ncs = g.nextCellSize;
    const headerH = 22;
    const gapAfterTopPair = 8;
    const totalH = g.nextH;

    ctx.save();

    roundedRectPath(ctx, g.nextX, g.nextY, g.nextW, totalH, 7);
    const panelGrad = ctx.createLinearGradient(g.nextX, g.nextY, g.nextX, g.nextY + totalH);
    panelGrad.addColorStop(0, 'rgba(12, 34, 72, 0.88)');
    panelGrad.addColorStop(1, 'rgba(7, 17, 42, 0.86)');
    ctx.fillStyle = panelGrad;
    ctx.fill();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.8;
    ctx.shadowColor = '#38bdf8';
    ctx.shadowBlur = 6;
    ctx.stroke();
    ctx.shadowBlur = 0;

    const midX = g.nextX + g.nextW / 2;
    ctx.beginPath();
    ctx.moveTo(midX, g.nextY - 7);
    ctx.lineTo(midX - 7, g.nextY);
    ctx.lineTo(midX + 7, g.nextY);
    ctx.closePath();
    ctx.fillStyle = '#67e8f9';
    ctx.fill();

    ctx.font = '800 11px "Orbitron", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#e0f2fe';
    ctx.fillText('NEXT', midX, g.nextY + 12);

    const topPairY = g.nextY + headerH;
    roundedRectPath(ctx, g.nextX + 4, topPairY, g.nextW - 8, ncs * 2 + 2, 6);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(103, 232, 249, 0.72)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    const sepY = topPairY + ncs * 2 + 5;
    ctx.strokeStyle = '#67e8f9';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(g.nextX + 5, sepY);
    ctx.lineTo(g.nextX + g.nextW - 5, sepY);
    ctx.stroke();

    for (let i = 0; i < Math.min(NEXT_QUEUE_SIZE, snapshot.nextQueue.length); i++) {
      const color = snapshot.nextQueue[i];
      const extraGap = i >= 2 ? gapAfterTopPair : 0;
      const cy = topPairY + (i + 0.5) * ncs + extraGap + 1;

      drawPom(ctx, {
        cx: midX,
        cy,
        size: i < 2 ? ncs * 0.98 : ncs * 0.94,
        color,
        time: this.time,
        pomId: 1000 + i,
        alpha: i < 2 ? 1 : 0.93,
      });
    }

    ctx.restore();
  }
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 3);
}
