import {
  ATTACK_BURST_RISE_SEC,
  BOARD_COLS,
  CENTER_COL,
  CLEAR_ANIM_SEC,
  CP_PER_LEVEL,
  DEFENSE_ANIM_SEC,
  EMPTY_ROW_REFILL_SEC,
  FAST_REFILL_ROW_THRESHOLD,
  GRAVITY_SPEED,
  INITIAL_STARTER_ROWS,
  INTERNAL_ROWS,
  LINE_UP_BUFFER_SEC,
  LOCK_DELAY_SEC,
  MAIN_ROWS,
  MAX_CP,
  NEXT_QUEUE_SIZE,
  PERIODIC_LINEUP_MAX_SEC,
  PERIODIC_LINEUP_MIN_SEC,
  POM_COLORS,
  RISE_ANIM_SEC,
  SOFT_DROP_SPEED,
  SPEED_PROFILES,
  START_INTRO_SEC,
  SWAP_ANIM_SEC,
  type SpeedProfileId,
} from '../constants.js';
import { SeededRandom } from '../prng.js';
import type {
  ActivePair,
  BoardSnapshot,
  ClearingCell,
  FallingCell,
  GameEvent,
  GamePhase,
  GameStats,
  NormalPomColor,
  PomCell,
  PomColor,
} from '../types.js';
import {
  calculateCpReward,
  cloneGrid,
  computeGravityFalls,
  createEmptyGrid,
  findClearGroups,
  getColumnHeight,
} from './boardUtils.js';
import {
  generateSafeGarbageRow,
  generateSafeInitialRows,
} from './garbageGenerator.js';

export interface PomEngineOptions {
  seed?: number;
  /** Initial pre-risen safe rows at match START (default 4) */
  initialRows?: number;
  /** Skip the brief 0.55s START rise animation (useful for deterministic headless tests) */
  skipStartIntro?: boolean;
  /** Enable independent natural LINE UP auto-rise (default true) */
  enableNaturalLineUp?: boolean;
  /** Fall speed escalation profile (PvE scales with difficulty; PvP uses balanced fixed curve) */
  speedProfile?: SpeedProfileId;
}

/**
 * Pure TypeScript finite-state machine implementing exact Trails Pom! Pom! Party! rules:
 * - 7x13 visible main board (rows 0..12) + 1x2 top center chimney (rows 13..14, col 3)
 * - Side columns (col != 3) overflow safely above row 12 in INTERNAL_ROWS (0..29) without disappearing
 * - Bottom 1x7 non-matching preview row showing the next row to rise
 * - 1x10 NEXT queue: strictly 4 normal colors (NEVER s_pom!), preserving 1-top / 2-bottom order
 * - Colorless Shining S-Pom (`s_pom`) only spawns in bottom/initial rows, clears alongside adjacent matches for +100 CP
 * - Exact CP formula: +1 per normal pom + fixed chain ladder (+10/+25/+45/+75) + 100 per S-Pom (max 999)
 * - Independent dynamic natural LINE UP with 3s buffer delay & strict chain protection
 * - S-Craft Attack/Defense clears ALL CP to 0 (level N = floor(cp / 100)), Defense prioritizes canceling pending LINE UP!
 */
export class PomGameEngine {
  private dropRng: SeededRandom;
  private garbageRng: SeededRandom;
  private nextCellId = 1;
  private enableNaturalLineUp: boolean;
  private skipStartIntro: boolean;
  private speedProfile: SpeedProfileId;

  private phase: GamePhase = 'IDLE';
  private grid: (PomCell | null)[][] = createEmptyGrid();
  private bottomPreviewRow: PomCell[] = [];
  private nextQueue: NormalPomColor[] = [];
  private lastQueuedDropColor: NormalPomColor | null = null;
  private activePair: ActivePair | null = null;
  /** Temporarily stashed pair during an instant S-Craft Attack surge so it respawns cleanly at top chimney */
  private stashedPairAfterAttack: ActivePair | null = null;

  private softDropActive = false;

  // Animation / FSM timers
  private startIntroTimer = 0;
  private clearingCells: ClearingCell[] = [];
  private clearTimer = 0;
  private fallingCells: FallingCell[] = [];
  private postGravityGrid: (PomCell | null)[][] | null = null;

  private riseTimer = 0;
  private riseDuration = RISE_ANIM_SEC;
  private risingRowsCount = 0;
  private risingIsInstantAttack = false;
  private risingPreviewRows: PomCell[][] = [];
  private queuedGarbageRows: PomColor[][] = [];
  private pendingLineUp = 0;
  private pendingInstantAttack = 0;
  private lineUpBufferTimer = 0;

  // Two strictly independent Natural LINE UP timers:
  // 1) Periodic 15s~25s automatic LINE UP (NEVER reset by fast empty-row refill!)
  private naturalLineUpTimer = 0;
  // 2) Fast <= 1.0s refill timer when a row is completely cleared (maxHeight < 4 or empty col)
  private fastRefillTimer = 0;

  private defenseClearedCells: ClearingCell[] = [];
  private defenseTimer = 0;
  private queuedDefense = false;

  private cp = 0;
  private chainCount = 0;
  private events: GameEvent[] = [];

  private stats: GameStats = {
    totalCleared: 0,
    spomCleared: 0,
    maxChain: 0,
    attacksSent: 0,
    linesSent: 0,
    defensesUsed: 0,
    linesDefended: 0,
    linesCanceled: 0,
    elapsedSec: 0,
  };

  constructor(options: PomEngineOptions = {}) {
    const seed = options.seed ?? Date.now();
    this.enableNaturalLineUp = options.enableNaturalLineUp ?? true;
    this.skipStartIntro = options.skipStartIntro ?? false;
    this.speedProfile = options.speedProfile ?? 'solo';
    this.dropRng = new SeededRandom(seed);
    this.garbageRng = new SeededRandom((seed ^ 0x9e3779b9) >>> 0);
    this.reset(seed, options.initialRows ?? INITIAL_STARTER_ROWS);
  }

  public reset(seed: number, initialRows = INITIAL_STARTER_ROWS): void {
    this.dropRng = new SeededRandom(seed);
    this.garbageRng = new SeededRandom((seed ^ 0x9e3779b9) >>> 0);
    this.nextCellId = 1;

    this.phase = 'IDLE';
    this.grid = createEmptyGrid();
    this.nextQueue = [];
    this.lastQueuedDropColor = null;
    this.activePair = null;
    this.stashedPairAfterAttack = null;
    this.softDropActive = false;

    this.startIntroTimer = 0;
    this.clearingCells = [];
    this.clearTimer = 0;
    this.fallingCells = [];
    this.postGravityGrid = null;

    this.riseTimer = 0;
    this.riseDuration = RISE_ANIM_SEC;
    this.risingRowsCount = 0;
    this.risingIsInstantAttack = false;
    this.risingPreviewRows = [];
    this.queuedGarbageRows = [];
    this.pendingLineUp = 0;
    this.pendingInstantAttack = 0;
    this.lineUpBufferTimer = 0;

    this.naturalLineUpTimer = 0;
    this.fastRefillTimer = 0;

    this.defenseClearedCells = [];
    this.defenseTimer = 0;
    this.queuedDefense = false;

    this.cp = 0;
    this.chainCount = 0;
    this.events = [];

    this.stats = {
      totalCleared: 0,
      spomCleared: 0,
      maxChain: 0,
      attacksSent: 0,
      linesSent: 0,
      defensesUsed: 0,
      linesDefended: 0,
      linesCanceled: 0,
      elapsedSec: 0,
    };

    // Populate initial starter rows (default 4 safe rows with zero internal 3-matches)
    const clampedInitRows = Math.max(0, Math.min(6, initialRows));
    if (clampedInitRows > 0) {
      const starter = generateSafeInitialRows(this.dropRng, clampedInitRows, true);
      for (let r = 0; r < starter.length; r++) {
        for (let c = 0; c < BOARD_COLS; c++) {
          this.grid[r][c] = {
            id: this.nextCellId++,
            color: starter[r][c],
          };
        }
      }
    }

    // Generate the non-matching bottom preview row (may contain colorless s_pom)
    this.bottomPreviewRow = this.createBottomPreviewRow();

    // Fill 1x10 NEXT preview column (STRICTLY normal 4 colors — NEVER s_pom!)
    for (let i = 0; i < NEXT_QUEUE_SIZE; i++) {
      this.nextQueue.push(this.rollDropColor());
    }
  }

  public start(): void {
    if (this.phase !== 'IDLE') return;
    if (this.skipStartIntro) {
      this.spawnNextPair();
    } else {
      this.startIntroTimer = START_INTRO_SEC;
      this.phase = 'STARTING';
    }
  }

  public getPhase(): GamePhase {
    return this.phase;
  }

  public getCp(): number {
    return this.cp;
  }

  public getAvailableCraftLevel(): number {
    return Math.floor(this.cp / CP_PER_LEVEL);
  }

  public getPendingLineUp(): number {
    return this.pendingLineUp + this.pendingInstantAttack;
  }

  /** Helper for practice / testing */
  public addDebugCp(amount: number): void {
    this.cp = Math.min(MAX_CP, Math.max(0, this.cp + amount));
  }

  /** Directly inject cells for unit tests */
  public setCellForTest(row: number, col: number, color: PomColor | null): void {
    if (row < 0 || row >= INTERNAL_ROWS || col < 0 || col >= BOARD_COLS) return;
    this.grid[row][col] = color ? { id: this.nextCellId++, color } : null;
  }

  public forceGameOver(reason: 'center_top_out' | 'forfeit' = 'forfeit'): void {
    if (this.phase === 'GAME_OVER') return;
    this.phase = 'GAME_OVER';
    this.activePair = null;
    this.softDropActive = false;
    this.events.push({ type: 'game_over', reason });
  }

  public drainEvents(): GameEvent[] {
    if (this.events.length === 0) return [];
    const out = this.events;
    this.events = [];
    return out;
  }

  // ---- Player Inputs (No Hard Drop!) ----

  public setSoftDrop(active: boolean): void {
    this.softDropActive = active;
  }

  public moveLeft(): boolean {
    return this.tryMoveHorizontal(-1);
  }

  public moveRight(): boolean {
    return this.tryMoveHorizontal(1);
  }

  /** Vertically swaps the top and bottom Pom of the falling pair (no 90-degree rotation). */
  public swap(): boolean {
    if (this.phase !== 'FALLING' || !this.activePair) return false;
    const tmpColor = this.activePair.topColor;
    const tmpId = this.activePair.topId;
    this.activePair.topColor = this.activePair.bottomColor;
    this.activePair.topId = this.activePair.bottomId;
    this.activePair.bottomColor = tmpColor;
    this.activePair.bottomId = tmpId;
    this.activePair.swapProgress = 0;
    this.events.push({ type: 'swap' });
    return true;
  }

  /**
   * S-Craft Attack: requires CP >= 100. Resets ALL CP to 0 and returns craft level
   * N = floor(CP / 100) to add to opponent's pending LINE UP.
   */
  public triggerAttack(): number {
    if (this.phase === 'GAME_OVER' || this.phase === 'IDLE' || this.phase === 'STARTING') {
      return 0;
    }
    const level = this.getAvailableCraftLevel();
    if (level < 1) return 0;

    const spent = this.cp;
    this.cp = 0;
    this.stats.attacksSent++;
    this.stats.linesSent += level;
    this.events.push({ type: 'attack_sent', lines: level, cpSpent: spent });
    return level;
  }

  /**
   * S-Craft Defense with Priority Counter/Cancel (优先相杀抵消):
   * Resets ALL CP to 0, level N = floor(CP / 100).
   * First cancels pending LINE UP (`canceled = min(N, pending)`).
   * Only leftover `N - canceled` rows delete bottom rows of own board!
   */
  public triggerDefense(): number {
    if (this.phase === 'GAME_OVER' || this.phase === 'IDLE' || this.phase === 'STARTING') {
      return 0;
    }
    const level = this.getAvailableCraftLevel();
    if (level < 1) return 0;

    if (this.phase !== 'FALLING') {
      this.queuedDefense = true;
      return level;
    }

    return this.executeDefenseNow();
  }

  /**
   * Immediate S-Craft Attack from opponent: bypasses the slow LINE UP buffer
   * and surges ALL `lines` upward in a single rapid <= 0.42s burst animation!
   */
  public receiveAttack(lines: number): void {
    if (lines <= 0 || this.phase === 'GAME_OVER') return;

    this.enqueueSafeGarbageRows(lines);
    this.pendingInstantAttack += lines;

    this.events.push({
      type: 'line_up_added',
      source: 'attack',
      addedLines: lines,
      pendingLines: this.pendingLineUp + this.pendingInstantAttack,
    });

    // Trigger immediate 0.42s surge right now if not mid-chain / mid-clear!
    if (this.phase === 'FALLING') {
      this.beginRisingPhase(this.pendingInstantAttack, true);
    }
  }

  private enqueueSafeGarbageRows(lines: number): void {
    const prevRowsForGen: PomColor[][] = [
      this.bottomPreviewRow.map((c) => c.color),
      ...this.queuedGarbageRows,
    ];
    for (let i = 0; i < lines; i++) {
      const recentContext = prevRowsForGen.slice(-2).reverse();
      const nextRow = generateSafeGarbageRow(this.garbageRng, recentContext, true);
      this.queuedGarbageRows.push(nextRow);
      prevRowsForGen.push(nextRow);
    }
  }

  private addPendingLineUp(lines: number, source: 'natural' | 'attack'): void {
    if (lines <= 0 || this.phase === 'GAME_OVER') return;

    this.enqueueSafeGarbageRows(lines);
    const wasZero = this.pendingLineUp === 0;
    this.pendingLineUp += lines;

    if (wasZero) {
      this.lineUpBufferTimer = LINE_UP_BUFFER_SEC;
    }

    this.events.push({
      type: 'line_up_added',
      source,
      addedLines: lines,
      pendingLines: this.pendingLineUp + this.pendingInstantAttack,
    });
  }

  // ---- Main Fixed-Timestep Update ----

  public update(dt: number): void {
    if (this.phase === 'IDLE' || this.phase === 'GAME_OVER') return;
    const clampedDt = Math.min(Math.max(dt, 0), 0.1);
    this.stats.elapsedSec += clampedDt;

    if (this.phase === 'STARTING') {
      this.startIntroTimer -= clampedDt;
      if (this.startIntroTimer <= 0) {
        this.startIntroTimer = 0;
        this.spawnNextPair();
      }
      return;
    }

    // Independent Natural LINE UP pauses strictly during clearing/gravity/rising/defense animations
    if (this.phase === 'FALLING') {
      this.updateNaturalLineUp(clampedDt);
    }

    // Buffer countdown runs only while FALLING (chain protection guarantees zero mid-chain rises)
    if (this.pendingLineUp > 0 && this.lineUpBufferTimer > 0 && this.phase === 'FALLING') {
      this.lineUpBufferTimer = Math.max(0, this.lineUpBufferTimer - clampedDt);
    }

    switch (this.phase) {
      case 'FALLING':
        this.updateFalling(clampedDt);
        break;
      case 'CLEARING':
        this.updateClearing(clampedDt);
        break;
      case 'GRAVITY':
        this.updateGravity(clampedDt);
        break;
      case 'RISING':
        this.updateRising(clampedDt);
        break;
      case 'DEFENSE_CLEARING':
        this.updateDefenseClearing(clampedDt);
        break;
    }
  }

  /**
   * Returns the current natural fall speed (cells/sec) using a seamless smoothstep
   * S-curve so acceleration glides upward imperceptibly with no abrupt tier jumps.
   */
  public getCurrentFallSpeed(): number {
    const prof = SPEED_PROFILES[this.speedProfile];
    const p = Math.min(1, Math.max(0, this.stats.elapsedSec / prof.rampDurationSec));
    const smooth = p * p * (3 - 2 * p);
    return prof.baseSpeed + (prof.maxSpeed - prof.baseSpeed) * smooth;
  }

  /**
   * Independent periodic automatic LINE UP interval:
   * Scales dynamically with BOTH board height (slower when high) AND match duration
   * + difficulty pace (progressively faster over time so matches never stalemate!).
   */
  public computeNaturalLineUpInterval(): number {
    let maxH = 0;
    for (let c = 0; c < BOARD_COLS; c++) {
      const h = getColumnHeight(this.grid, c);
      if (h > maxH) maxH = h;
    }

    let baseInterval: number;
    if (maxH <= 5) {
      baseInterval = PERIODIC_LINEUP_MIN_SEC;
    } else if (maxH >= 10) {
      baseInterval = PERIODIC_LINEUP_MAX_SEC;
    } else {
      const t = (maxH - 5) / 5;
      baseInterval = PERIODIC_LINEUP_MIN_SEC + t * (PERIODIC_LINEUP_MAX_SEC - PERIODIC_LINEUP_MIN_SEC);
    }

    // Time-pressure escalation: steadily tightens interval down to 36% in late-game Overdrive!
    const prof = SPEED_PROFILES[this.speedProfile];
    const timeFactor = Math.max(0.36, 1 - this.stats.elapsedSec / 135);
    return Math.max(3.2, baseInterval * prof.lineUpPaceScale * timeFactor);
  }

  private updateNaturalLineUp(dt: number): void {
    if (!this.enableNaturalLineUp) return;

    // 1) Independent periodic 15s~25s natural timer (NEVER reset by fast empty-row refill!)
    const periodicInterval = this.computeNaturalLineUpInterval();
    this.naturalLineUpTimer += dt;
    if (this.naturalLineUpTimer >= periodicInterval) {
      this.naturalLineUpTimer = 0;
      this.addPendingLineUp(1, 'natural');
    }

    // 2) Independent fast empty-row / sparse-board refill (<= 1.0s):
    // Triggers when:
    //  - any row is completely cleared below 4 rows (maxH < 4), OR
    //  - any column becomes empty (minH === 0), OR
    //  - bottom 3 rows average < 2 blocks per row (total < 6 blocks in rows 0..2) / very sparse board!
    let maxH = 0;
    let minH = INTERNAL_ROWS;
    let totalHeightSum = 0;
    for (let c = 0; c < BOARD_COLS; c++) {
      const h = getColumnHeight(this.grid, c);
      if (h > maxH) maxH = h;
      if (h < minH) minH = h;
      totalHeightSum += h;
    }

    let bottom3Blocks = 0;
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < BOARD_COLS; c++) {
        if (this.grid[r][c] !== null) bottom3Blocks++;
      }
    }
    const bottom3Sparse = bottom3Blocks < 6 || totalHeightSum / BOARD_COLS < 2.2;

    const needsFastRefill =
      ((minH === 0 || bottom3Sparse) && this.pendingLineUp === 0) ||
      maxH + this.pendingLineUp < FAST_REFILL_ROW_THRESHOLD;

    if (needsFastRefill) {
      this.fastRefillTimer += dt;
      if (this.fastRefillTimer >= EMPTY_ROW_REFILL_SEC) {
        this.fastRefillTimer = 0;
        this.addPendingLineUp(1, 'natural');
      }
    } else {
      this.fastRefillTimer = 0;
    }
  }

  public getSnapshot(): BoardSnapshot {
    const centerColHeight = getColumnHeight(this.grid, CENTER_COL);
    const dangerLevel = Math.max(0, Math.min(1, (centerColHeight - 7) / (MAIN_ROWS - 7)));
    const nextNaturalEtaSec = this.enableNaturalLineUp
      ? Math.max(0, this.computeNaturalLineUpInterval() - this.naturalLineUpTimer)
      : 999;

    return {
      phase: this.phase,
      grid: cloneGrid(this.grid),
      bottomPreviewRow: this.bottomPreviewRow.map((c) => ({ ...c })),
      nextQueue: [...this.nextQueue],
      activePair: this.activePair ? { ...this.activePair } : null,
      clearingCells: this.clearingCells.map((c) => ({ ...c })),
      clearProgress:
        this.phase === 'CLEARING'
          ? Math.min(1, 1 - this.clearTimer / CLEAR_ANIM_SEC)
          : 0,
      fallingCells: this.fallingCells.map((f) => ({
        ...f,
        cell: { ...f.cell },
      })),
      startProgress:
        this.phase === 'STARTING'
          ? Math.min(1, 1 - this.startIntroTimer / START_INTRO_SEC)
          : 1,
      riseOffset:
        this.phase === 'RISING'
          ? Math.min(1, 1 - this.riseTimer / Math.max(0.01, this.riseDuration))
          : 0,
      risingRowsCount: this.risingRowsCount,
      risingPreviewRows: this.risingPreviewRows.map((row) =>
        row.map((c) => ({ ...c }))
      ),
      defenseClearedCells: this.defenseClearedCells.map((c) => ({ ...c })),
      defenseProgress:
        this.phase === 'DEFENSE_CLEARING'
          ? Math.min(1, 1 - this.defenseTimer / DEFENSE_ANIM_SEC)
          : 0,
      cp: this.cp,
      chainCount: this.chainCount,
      pendingLineUp: this.pendingLineUp + this.pendingInstantAttack,
      lineUpBufferTimer: this.lineUpBufferTimer,
      lineUpWarningActive: this.pendingLineUp > 0 || this.pendingInstantAttack > 0,
      nextNaturalEtaSec,
      centerColHeight,
      dangerLevel,
      stats: { ...this.stats },
    };
  }

  // ---- Internal Mechanics ----

  /**
   * Falling NEXT queue ONLY spawns normal 4 colors (NEVER s_pom) AND guarantees
   * NO two consecutive Poms anywhere in the NEXT sequence share the same color!
   */
  private rollDropColor(): NormalPomColor {
    const candidates = this.lastQueuedDropColor
      ? POM_COLORS.filter((c) => c !== this.lastQueuedDropColor)
      : POM_COLORS;
    const picked = this.dropRng.pick(candidates);
    this.lastQueuedDropColor = picked;
    return picked;
  }

  private createBottomPreviewRow(): PomCell[] {
    const existingRowsAbove: PomColor[][] = [];
    for (let r = 0; r < 2; r++) {
      const rowColors: PomColor[] = [];
      for (let c = 0; c < BOARD_COLS; c++) {
        rowColors.push(this.grid[r][c]?.color ?? 's_pom');
      }
      existingRowsAbove.push(rowColors);
    }
    const colors = generateSafeGarbageRow(this.garbageRng, existingRowsAbove, true);
    return colors.map((color) => ({
      id: this.nextCellId++,
      color,
    }));
  }

  private tryMoveHorizontal(delta: -1 | 1): boolean {
    if (this.phase !== 'FALLING' || !this.activePair) return false;

    const targetCol = this.activePair.col + delta;
    if (targetCol < 0 || targetCol >= BOARD_COLS) return false;

    if (this.activePair.bottomRow > MAIN_ROWS - 0.55) {
      return false;
    }

    const checkBottomRow = Math.floor(this.activePair.bottomRow);
    const checkTopRow = checkBottomRow + 1;

    if (checkBottomRow >= 0 && checkBottomRow < INTERNAL_ROWS) {
      if (this.grid[checkBottomRow][targetCol] !== null) return false;
    }
    if (checkTopRow >= 0 && checkTopRow < MAIN_ROWS) {
      if (this.grid[checkTopRow][targetCol] !== null) return false;
    }
    const ceilBottom = Math.ceil(this.activePair.bottomRow);
    if (ceilBottom >= 0 && ceilBottom < MAIN_ROWS) {
      if (this.grid[ceilBottom][targetCol] !== null) return false;
    }

    this.activePair.col = targetCol;
    this.events.push({ type: 'move', col: targetCol });
    return true;
  }

  private getSupportingFloorRow(col: number, currentBottomRow: number): number {
    const startCheck = Math.min(INTERNAL_ROWS - 1, Math.floor(currentBottomRow));
    for (let r = startCheck; r >= 0; r--) {
      if (this.grid[r][col] !== null) {
        return r + 1;
      }
    }
    return 0;
  }

  private updateFalling(dt: number): void {
    if (this.queuedDefense) {
      this.queuedDefense = false;
      if (this.getAvailableCraftLevel() >= 1) {
        this.executeDefenseNow();
        return;
      }
    }

    if (this.pendingInstantAttack > 0) {
      this.beginRisingPhase(this.pendingInstantAttack, true);
      return;
    }

    if (this.pendingLineUp > 0 && this.lineUpBufferTimer <= 0) {
      this.beginRisingPhase(1, false);
      return;
    }

    if (!this.activePair) {
      this.spawnNextPair();
      return;
    }

    if (this.activePair.swapProgress < 1) {
      this.activePair.swapProgress = Math.min(
        1,
        this.activePair.swapProgress + dt / SWAP_ANIM_SEC
      );
    }

    const naturalSpeed = this.getCurrentFallSpeed();
    const fallSpeed = this.softDropActive ? SOFT_DROP_SPEED : naturalSpeed;

    const floorRow = this.getSupportingFloorRow(
      this.activePair.col,
      this.activePair.bottomRow
    );
    const nextRow = this.activePair.bottomRow - fallSpeed * dt;

    if (nextRow <= floorRow) {
      this.activePair.bottomRow = floorRow;
      this.activePair.grounded = true;
      const lockRate = this.softDropActive ? 2.4 : 1.0;
      this.activePair.lockTimer += dt * lockRate;
      if (this.activePair.lockTimer >= LOCK_DELAY_SEC) {
        this.lockActivePair();
      }
    } else {
      this.activePair.bottomRow = nextRow;
      this.activePair.grounded = false;
      this.activePair.lockTimer = 0;
    }
  }

  private lockActivePair(): void {
    if (!this.activePair) return;
    const col = this.activePair.col;
    const bottomRow = Math.round(this.activePair.bottomRow);
    const topRow = bottomRow + 1;

    if (bottomRow >= 0 && bottomRow < INTERNAL_ROWS) {
      this.grid[bottomRow][col] = {
        id: this.activePair.bottomId,
        color: this.activePair.bottomColor,
      };
    }
    if (topRow >= 0 && topRow < INTERNAL_ROWS) {
      this.grid[topRow][col] = {
        id: this.activePair.topId,
        color: this.activePair.topColor,
      };
    }

    this.events.push({ type: 'lock', col, bottomRow, topRow });
    this.activePair = null;
    this.chainCount = 0;

    this.checkMatchesOrFinishTurn();
  }

  private checkMatchesOrFinishTurn(): void {
    const result = findClearGroups(this.grid);

    if (result.allCells.length > 0) {
      this.chainCount++;
      if (this.chainCount > this.stats.maxChain) {
        this.stats.maxChain = this.chainCount;
      }

      const cpReward = calculateCpReward(
        result.normalCells.length,
        result.spomCells.length,
        this.chainCount
      );
      this.cp = Math.min(MAX_CP, this.cp + cpReward.totalCp);
      this.stats.totalCleared += result.allCells.length;
      this.stats.spomCleared += result.spomCells.length;

      this.clearingCells = result.allCells;
      this.clearTimer = CLEAR_ANIM_SEC;
      this.phase = 'CLEARING';

      this.events.push({
        type: 'clear',
        cells: result.allCells,
        chain: this.chainCount,
        normalCount: result.normalCells.length,
        spomCount: result.spomCells.length,
        chainBonusCp: cpReward.chainBonusCp,
        spomBonusCp: cpReward.spomBonusCp,
        cpGained: cpReward.totalCp,
      });
      return;
    }

    if (this.queuedDefense && this.getAvailableCraftLevel() >= 1) {
      this.queuedDefense = false;
      this.executeDefenseNow();
      return;
    }

    if (this.pendingInstantAttack > 0) {
      this.beginRisingPhase(this.pendingInstantAttack, true);
      return;
    }

    if (this.pendingLineUp > 0 && this.lineUpBufferTimer <= 0) {
      this.beginRisingPhase(1, false);
      return;
    }

    if (this.isCenterColumnToppedOut()) {
      this.triggerCenterTopOut();
      return;
    }

    if (this.activePair) {
      this.phase = 'FALLING';
    } else if (this.stashedPairAfterAttack) {
      this.activePair = this.stashedPairAfterAttack;
      this.stashedPairAfterAttack = null;
      this.phase = 'FALLING';
    } else {
      this.spawnNextPair();
    }
  }

  private updateClearing(dt: number): void {
    this.clearTimer -= dt;
    if (this.clearTimer > 0) return;

    for (const c of this.clearingCells) {
      if (c.row >= 0 && c.row < INTERNAL_ROWS) {
        this.grid[c.row][c.col] = null;
      }
    }
    this.clearingCells = [];

    this.startGravityPhase();
  }

  private startGravityPhase(): void {
    const { nextGrid, falls } = computeGravityFalls(this.grid);
    if (falls.length === 0) {
      this.grid = nextGrid;
      this.checkMatchesOrFinishTurn();
      return;
    }

    for (const f of falls) {
      this.grid[f.fromRow][f.col] = null;
    }
    this.fallingCells = falls;
    this.postGravityGrid = nextGrid;
    this.phase = 'GRAVITY';
  }

  private updateGravity(dt: number): void {
    let anyMoving = false;
    for (const f of this.fallingCells) {
      if (f.currentRow > f.toRow) {
        f.currentRow = Math.max(f.toRow, f.currentRow - GRAVITY_SPEED * dt);
        if (f.currentRow > f.toRow) {
          anyMoving = true;
        }
      }
    }

    if (!anyMoving) {
      if (this.postGravityGrid) {
        this.grid = this.postGravityGrid;
        this.postGravityGrid = null;
      }
      this.fallingCells = [];
      this.checkMatchesOrFinishTurn();
    }
  }

  private executeDefenseNow(): number {
    const level = this.getAvailableCraftLevel();
    if (level < 1) return 0;

    const spent = this.cp;
    this.cp = 0;
    this.stats.defensesUsed++;

    // Priority Counter/Cancel: cancel any pending instant attack first, then natural LINE UP!
    const cancelInstant = Math.min(level, this.pendingInstantAttack);
    this.pendingInstantAttack -= cancelInstant;
    const cancelNatural = Math.min(level - cancelInstant, this.pendingLineUp);
    this.pendingLineUp -= cancelNatural;
    const canceledLines = cancelInstant + cancelNatural;
    this.stats.linesCanceled += canceledLines;

    if (canceledLines > 0) {
      this.queuedGarbageRows.splice(0, canceledLines);
      if (this.pendingLineUp === 0) {
        this.lineUpBufferTimer = 0;
      }
    }

    const rowsToClear = Math.min(level - canceledLines, MAIN_ROWS);
    this.stats.linesDefended += rowsToClear;

    if (rowsToClear <= 0) {
      this.events.push({
        type: 'defense_used',
        level,
        canceledLines,
        rowsCleared: 0,
        cpSpent: spent,
        clearedCells: [],
      });
      return level;
    }

    const cleared: ClearingCell[] = [];
    for (let r = 0; r < rowsToClear; r++) {
      for (let c = 0; c < BOARD_COLS; c++) {
        const cell = this.grid[r][c];
        if (cell) {
          cleared.push({
            row: r,
            col: c,
            color: cell.color,
            id: cell.id,
            isSpom: cell.color === 's_pom',
          });
        }
      }
    }

    this.defenseClearedCells = cleared;
    this.defenseTimer = DEFENSE_ANIM_SEC;
    this.phase = 'DEFENSE_CLEARING';
    this.chainCount = 0;

    this.events.push({
      type: 'defense_used',
      level,
      canceledLines,
      rowsCleared: rowsToClear,
      cpSpent: spent,
      clearedCells: cleared,
    });

    return level;
  }

  private updateDefenseClearing(dt: number): void {
    this.defenseTimer -= dt;
    if (this.defenseTimer > 0) return;

    for (const c of this.defenseClearedCells) {
      this.grid[c.row][c.col] = null;
    }
    this.defenseClearedCells = [];

    const { nextGrid, falls } = computeGravityFalls(this.grid);
    if (falls.length > 0) {
      for (const f of falls) {
        this.grid[f.fromRow][f.col] = null;
      }
      this.fallingCells = falls;
      this.postGravityGrid = nextGrid;
      this.phase = 'GRAVITY';
      return;
    }

    this.grid = nextGrid;
    this.checkMatchesOrFinishTurn();
  }

  private beginRisingPhase(count: number, isInstantAttack: boolean): void {
    const clampedCount = Math.max(1, Math.min(count, MAIN_ROWS));
    this.risingRowsCount = clampedCount;
    this.risingIsInstantAttack = isInstantAttack;
    this.riseDuration = isInstantAttack ? ATTACK_BURST_RISE_SEC : RISE_ANIM_SEC;
    this.riseTimer = this.riseDuration;

    // Build exact rising rows array: index 0 = top incoming row (current bottomPreviewRow),
    // followed by (clampedCount - 1) queued safe rows sliding directly behind it!
    const rows: PomCell[][] = [this.bottomPreviewRow.map((c) => ({ ...c }))];
    for (let i = 1; i < clampedCount; i++) {
      const nextColors =
        this.queuedGarbageRows.shift() ??
        generateSafeGarbageRow(
          this.garbageRng,
          [rows[rows.length - 1].map((c) => c.color)],
          true
        );
      rows.push(
        nextColors.map((color) => ({
          id: this.nextCellId++,
          color,
        }))
      );
    }
    this.risingPreviewRows = rows;
    // On opponent S-Craft Attack surge, temporarily remove active falling pair and
    // reset it cleanly to the top center chimney after the surge (authentic Trails behavior, zero clipping!)
    if (isInstantAttack && this.activePair) {
      this.stashedPairAfterAttack = {
        ...this.activePair,
        col: CENTER_COL,
        bottomRow: MAIN_ROWS,
        topId: this.nextCellId++,
        bottomId: this.nextCellId++,
        swapProgress: 1,
        lockTimer: 0,
        grounded: false,
      };
      this.activePair = null;
    }
    this.phase = 'RISING';
  }

  private updateRising(dt: number): void {
    this.riseTimer -= dt;
    if (this.riseTimer > 0) return;

    const count = Math.max(1, this.risingRowsCount);

    // Shift entire INTERNAL_ROWS grid upward by `count` rows (preserving side-column overflow!)
    for (let r = INTERNAL_ROWS - 1; r >= count; r--) {
      this.grid[r] = this.grid[r - count];
    }

    // Place all `count` surging rows into rows 0 .. count - 1
    // risingPreviewRows[0] (the old bottomPreviewRow) sits highest at row `count - 1`,
    // and risingPreviewRows[count - 1] sits at row 0!
    for (let i = 0; i < count; i++) {
      const targetRow = count - 1 - i;
      const rowCells = this.risingPreviewRows[i];
      if (rowCells) {
        this.grid[targetRow] = rowCells.map((c) => ({ ...c }));
      }
    }
    this.risingPreviewRows = [];

    // Refill bottomPreviewRow with next queued or freshly generated safe row
    const nextColors =
      this.queuedGarbageRows.shift() ??
      generateSafeGarbageRow(
        this.garbageRng,
        [this.grid[0].map((c) => c?.color ?? 's_pom')],
        true
      );
    this.bottomPreviewRow = nextColors.map((color) => ({
      id: this.nextCellId++,
      color,
    }));

    if (this.activePair) {
      const floor = this.getSupportingFloorRow(
        this.activePair.col,
        this.activePair.bottomRow + count
      );
      if (this.activePair.bottomRow < floor) {
        this.activePair.bottomRow = Math.min(MAIN_ROWS, floor);
      }
    }

    if (this.risingIsInstantAttack) {
      this.pendingInstantAttack = Math.max(0, this.pendingInstantAttack - count);
    } else {
      this.pendingLineUp = Math.max(0, this.pendingLineUp - count);
    }
    this.risingRowsCount = 0;
    this.events.push({ type: 'attack_rise', lines: count });

    if (this.isCenterColumnToppedOut()) {
      this.triggerCenterTopOut();
      return;
    }

    // If another instant attack arrived during this burst, surge it right away!
    if (this.pendingInstantAttack > 0) {
      this.beginRisingPhase(this.pendingInstantAttack, true);
      return;
    }

    if (this.pendingLineUp > 0 && this.lineUpBufferTimer <= 0) {
      this.beginRisingPhase(1, false);
      return;
    }

    // Rise-triggered auto-match check (awards normal CP & chains!)
    const result = findClearGroups(this.grid);
    if (result.allCells.length > 0) {
      this.chainCount = 0;
      this.checkMatchesOrFinishTurn();
      return;
    }

    if (this.activePair) {
      this.phase = 'FALLING';
    } else if (this.stashedPairAfterAttack) {
      this.activePair = this.stashedPairAfterAttack;
      this.stashedPairAfterAttack = null;
      this.phase = 'FALLING';
    } else {
      this.spawnNextPair();
    }
  }

  /**
   * Center column (index 3) defeat rule:
   * Strictly triggers ONLY when column 3 overflows past the 13th row (row index >= 13,
   * entering the top 2-cell spawn chimney). Side columns never trigger defeat and
   * remain stored off-screen above row 12 until dropped back in by gravity!
   */
  private isCenterColumnToppedOut(): boolean {
    return this.grid[MAIN_ROWS][CENTER_COL] !== null;
  }

  private triggerCenterTopOut(): void {
    this.phase = 'GAME_OVER';
    this.activePair = null;
    this.softDropActive = false;
    this.events.push({ type: 'game_over', reason: 'center_top_out' });
  }

  private spawnNextPair(): void {
    if (this.isCenterColumnToppedOut()) {
      this.triggerCenterTopOut();
      return;
    }

    const topColor = this.nextQueue.shift() ?? this.rollDropColor();
    const bottomColor = this.nextQueue.shift() ?? this.rollDropColor();

    while (this.nextQueue.length < NEXT_QUEUE_SIZE) {
      this.nextQueue.push(this.rollDropColor());
    }

    this.activePair = {
      col: CENTER_COL,
      bottomRow: MAIN_ROWS, // row 13 (lower chimney), top at row 14 (upper chimney)
      topColor,
      bottomColor,
      topId: this.nextCellId++,
      bottomId: this.nextCellId++,
      swapProgress: 1,
      lockTimer: 0,
      grounded: false,
    };

    this.phase = 'FALLING';
  }
}
