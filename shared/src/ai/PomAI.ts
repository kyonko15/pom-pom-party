import {
  BOARD_COLS,
  CENTER_COL,
  CP_PER_LEVEL,
  INTERNAL_ROWS,
  MAIN_ROWS,
} from '../constants.js';
import {
  calculateCpReward,
  cloneGrid,
  computeGravityFalls,
  findClearGroups,
  getColumnHeight,
} from '../engine/boardUtils.js';
import type { PomGameEngine } from '../engine/PomGameEngine.js';
import type {
  AIDifficulty,
  BoardSnapshot,
  NormalPomColor,
  PomCell,
} from '../types.js';

export interface EvaluatedMove {
  col: number;
  swap: boolean;
  score: number;
  clearedNormal: number;
  clearedSpom: number;
  chainDepth: number;
  cpEarned: number;
  resultingCenterHeight: number;
}

interface DifficultyParams {
  thinkDelayMin: number;
  thinkDelayMax: number;
  moveInterval: number;
  softDropChance: number;
  suboptimalChance: number;
  suboptimalPoolSize: number;
  craftCheckInterval: number;
  defenseCenterThreshold: number;
  defenseHesitateChance: number;
  counterSumThreshold: number;
  attackMinLevel: number;
  attackMaxHoardLevel: number;
  attackSafeCenterMax: number;
  lethalDetect: boolean;
}

const DIFFICULTY_PARAMS: Record<AIDifficulty, DifficultyParams> = {
  // LV.1 入门 · 罗伯兹主任
  novice: {
    thinkDelayMin: 0.95,
    thinkDelayMax: 1.5,
    moveInterval: 0.36,
    softDropChance: 0.05,
    suboptimalChance: 0.74,
    suboptimalPoolSize: 10,
    craftCheckInterval: 2.4,
    defenseCenterThreshold: 11,
    defenseHesitateChance: 0.72,
    counterSumThreshold: 13,
    attackMinLevel: 3,
    attackMaxHoardLevel: 3,
    attackSafeCenterMax: 8,
    lethalDetect: false,
  },
  // LV.2 简单 · 艾莉
  easy: {
    thinkDelayMin: 0.72,
    thinkDelayMax: 1.12,
    moveInterval: 0.27,
    softDropChance: 0.16,
    suboptimalChance: 0.56,
    suboptimalPoolSize: 8,
    craftCheckInterval: 1.75,
    defenseCenterThreshold: 11,
    defenseHesitateChance: 0.52,
    counterSumThreshold: 13,
    attackMinLevel: 3,
    attackMaxHoardLevel: 3,
    attackSafeCenterMax: 8,
    lethalDetect: false,
  },
  // LV.3 轻度 · 亚莉莎
  casual: {
    thinkDelayMin: 0.55,
    thinkDelayMax: 0.86,
    moveInterval: 0.21,
    softDropChance: 0.3,
    suboptimalChance: 0.42,
    suboptimalPoolSize: 6,
    craftCheckInterval: 1.25,
    defenseCenterThreshold: 10,
    defenseHesitateChance: 0.36,
    counterSumThreshold: 12,
    attackMinLevel: 3,
    attackMaxHoardLevel: 4,
    attackSafeCenterMax: 8,
    lethalDetect: false,
  },
  // LV.4 普通 · 奥利维尔
  normal: {
    thinkDelayMin: 0.4,
    thinkDelayMax: 0.64,
    moveInterval: 0.155,
    softDropChance: 0.48,
    suboptimalChance: 0.28,
    suboptimalPoolSize: 5,
    craftCheckInterval: 0.9,
    defenseCenterThreshold: 10,
    defenseHesitateChance: 0.24,
    counterSumThreshold: 12,
    attackMinLevel: 3,
    attackMaxHoardLevel: 4,
    attackSafeCenterMax: 8,
    lethalDetect: false,
  },
  // LV.5 进阶 · 黎恩
  advanced: {
    thinkDelayMin: 0.26,
    thinkDelayMax: 0.43,
    moveInterval: 0.115,
    softDropChance: 0.68,
    suboptimalChance: 0.16,
    suboptimalPoolSize: 3,
    craftCheckInterval: 0.6,
    defenseCenterThreshold: 9,
    defenseHesitateChance: 0.14,
    counterSumThreshold: 11,
    attackMinLevel: 4,
    attackMaxHoardLevel: 5,
    attackSafeCenterMax: 8,
    lethalDetect: true,
  },
  // LV.6 高阶 · 亚尔缇娜（黑兔战术演算）
  expert: {
    thinkDelayMin: 0.16,
    thinkDelayMax: 0.28,
    moveInterval: 0.085,
    softDropChance: 0.84,
    suboptimalChance: 0.08,
    suboptimalPoolSize: 2,
    craftCheckInterval: 0.42,
    defenseCenterThreshold: 9,
    defenseHesitateChance: 0.06,
    counterSumThreshold: 11,
    attackMinLevel: 4,
    attackMaxHoardLevel: 5,
    attackSafeCenterMax: 8,
    lethalDetect: true,
  },
  // LV.7 困难 · 玲
  hard: {
    thinkDelayMin: 0.095,
    thinkDelayMax: 0.17,
    moveInterval: 0.062,
    softDropChance: 0.94,
    suboptimalChance: 0.03,
    suboptimalPoolSize: 2,
    craftCheckInterval: 0.28,
    defenseCenterThreshold: 9,
    defenseHesitateChance: 0.02,
    counterSumThreshold: 10,
    attackMinLevel: 4,
    attackMaxHoardLevel: 6,
    attackSafeCenterMax: 8,
    lethalDetect: true,
  },
  // LV.8 噩梦 · 缇欧（闪 4 最强 Boss 级压迫）
  nightmare: {
    thinkDelayMin: 0.045,
    thinkDelayMax: 0.09,
    moveInterval: 0.045,
    softDropChance: 0.99,
    suboptimalChance: 0.0,
    suboptimalPoolSize: 1,
    craftCheckInterval: 0.2,
    defenseCenterThreshold: 9,
    defenseHesitateChance: 0.0,
    counterSumThreshold: 10,
    attackMinLevel: 5,
    attackMaxHoardLevel: 7,
    attackSafeCenterMax: 8,
    lethalDetect: true,
  },
};

/**
 * Simulates dropping `(topColor, bottomColor)` vertically into `col` on a cloned grid
 * and resolving all resulting match + gravity chains, returning a heuristic score.
 */
export function evaluateCandidateMove(
  grid: (PomCell | null)[][],
  col: number,
  topColor: NormalPomColor,
  bottomColor: NormalPomColor,
  swap: boolean
): EvaluatedMove {
  const simGrid = cloneGrid(grid);
  const actualTop = swap ? bottomColor : topColor;
  const actualBottom = swap ? topColor : bottomColor;

  const colH = getColumnHeight(simGrid, col);
  // If placing into a non-center column already overflowing past top, avoid unless forced
  if (colH >= INTERNAL_ROWS - 2) {
    return {
      col,
      swap,
      score: -200000,
      clearedNormal: 0,
      clearedSpom: 0,
      chainDepth: 0,
      cpEarned: 0,
      resultingCenterHeight: getColumnHeight(simGrid, CENTER_COL),
    };
  }

  simGrid[colH][col] = { id: -1, color: actualBottom };
  simGrid[colH + 1][col] = { id: -2, color: actualTop };

  let chainDepth = 0;
  let clearedNormal = 0;
  let clearedSpom = 0;
  let cpEarned = 0;

  let currentGrid = simGrid;
  while (true) {
    const res = findClearGroups(currentGrid);
    if (res.allCells.length === 0) break;

    chainDepth++;
    clearedNormal += res.normalCells.length;
    clearedSpom += res.spomCells.length;
    cpEarned += calculateCpReward(
      res.normalCells.length,
      res.spomCells.length,
      chainDepth
    ).totalCp;

    for (const c of res.allCells) {
      currentGrid[c.row][c.col] = null;
    }
    currentGrid = computeGravityFalls(currentGrid).nextGrid;
  }

  // Board topology features after full chain settlement
  const heights: number[] = [];
  let maxH = 0;
  let sumH = 0;
  for (let c = 0; c < BOARD_COLS; c++) {
    const h = getColumnHeight(currentGrid, c);
    heights.push(h);
    if (h > maxH) maxH = h;
    sumH += h;
  }
  const centerH = heights[CENTER_COL];

  // Immediate defeat if center col overflows past row 12 (row index 13 occupied)
  if (centerH > MAIN_ROWS) {
    return {
      col,
      swap,
      score: -100000 + clearedSpom * 100 + chainDepth * 50,
      clearedNormal,
      clearedSpom,
      chainDepth,
      cpEarned,
      resultingCenterHeight: centerH,
    };
  }

  // Measure same-color adjacency (chain setup potential), S-Pom proximity, and buried isolated cells
  let sameColorPairs = 0;
  let spomNearMatchBonus = 0;
  let isolatedDeadCells = 0;

  for (let r = 0; r < MAIN_ROWS; r++) {
    for (let c = 0; c < BOARD_COLS; c++) {
      const cell = currentGrid[r][c];
      if (!cell || cell.color === 's_pom') continue;

      let sameNeighbors = 0;
      let adjacentSpom = false;

      if (c + 1 < BOARD_COLS) {
        const right = currentGrid[r][c + 1];
        if (right?.color === cell.color) {
          sameColorPairs++;
          sameNeighbors++;
        } else if (right?.color === 's_pom') {
          adjacentSpom = true;
        }
      }
      if (c - 1 >= 0) {
        const left = currentGrid[r][c - 1];
        if (left?.color === cell.color) sameNeighbors++;
        else if (left?.color === 's_pom') adjacentSpom = true;
      }
      if (r + 1 < MAIN_ROWS) {
        const up = currentGrid[r + 1][c];
        if (up?.color === cell.color) {
          sameColorPairs++;
          sameNeighbors++;
        } else if (up?.color === 's_pom') {
          adjacentSpom = true;
        }
      }
      if (r - 1 >= 0) {
        const down = currentGrid[r - 1][c];
        if (down?.color === cell.color) sameNeighbors++;
        else if (down?.color === 's_pom') adjacentSpom = true;
      }

      if (adjacentSpom && sameNeighbors >= 1) {
        // Two same-color poms touching an S-Pom -> 1 pom away from +100 CP!
        spomNearMatchBonus += 24;
      }

      // Buried isolated cell: has poms above it and zero same-color neighbors
      if (sameNeighbors === 0 && r + 1 < heights[c]) {
        isolatedDeadCells++;
      }
    }
  }

  // Height variance / bumpiness penalty
  let bumpiness = 0;
  for (let c = 0; c < BOARD_COLS - 1; c++) {
    bumpiness += Math.abs(heights[c] - heights[c + 1]);
  }

  let score = 0;
  // 1. Rewards for clears, chains, S-Poms (+100 CP!), and CP gain
  score += clearedNormal * 20;
  score += clearedSpom * 480;
  if (chainDepth >= 2) {
    score += chainDepth * chainDepth * 62;
  }
  score += cpEarned * 1.4;

  // 2. Setup & board shape rewards
  score += sameColorPairs * 11;
  score += spomNearMatchBonus;

  // 3. Strong center column safety penalty (exponential near top!)
  if (centerH >= 5) {
    score -= Math.pow(centerH - 4, 2.35) * 14;
  }
  if (centerH >= 11) {
    score -= (centerH - 10) * 260;
  }

  // 4. General height, bumpiness & buried dead-cell penalties
  score -= sumH * 1.8;
  score -= maxH > 9 ? (maxH - 9) * 18 : 0;
  score -= bumpiness * 4.2;
  score -= isolatedDeadCells * 7.5;

  // Gentle preference for dropping on side columns when scores tie
  score += Math.abs(col - CENTER_COL) * 1.2;

  return {
    col,
    swap,
    score,
    clearedNormal,
    clearedSpom,
    chainDepth,
    cpEarned,
    resultingCenterHeight: centerH,
  };
}

/**
 * Evaluates all 7 columns x 2 vertical orders (14 candidates) sorted best-first.
 */
export function evaluateAllMoves(
  grid: (PomCell | null)[][],
  topColor: NormalPomColor,
  bottomColor: NormalPomColor
): EvaluatedMove[] {
  const candidates: EvaluatedMove[] = [];
  for (let col = 0; col < BOARD_COLS; col++) {
    candidates.push(evaluateCandidateMove(grid, col, topColor, bottomColor, false));
    candidates.push(evaluateCandidateMove(grid, col, topColor, bottomColor, true));
  }
  candidates.sort((a, b) => b.score - a.score);
  return candidates;
}

export interface AICraftDecision {
  action: 'none' | 'attack' | 'defense';
}

/**
 * Stateful heuristic AI controller driving an opponent `PomGameEngine` via the exact
 * same legal controls as a human player (moveLeft, moveRight, swap, softDrop, attack, defense).
 */
export class PomAI {
  private difficulty: AIDifficulty;
  private params: DifficultyParams;

  private plannedPairKey: string | null = null;
  private targetCol = CENTER_COL;
  private needsSwap = false;
  private swapDone = false;
  private useSoftDrop = false;

  private thinkTimer = 0;
  private moveTimer = 0;
  private craftCheckTimer = 0;

  constructor(difficulty: AIDifficulty) {
    this.difficulty = difficulty;
    this.params = DIFFICULTY_PARAMS[difficulty];
  }

  public getDifficulty(): AIDifficulty {
    return this.difficulty;
  }

  public reset(): void {
    this.plannedPairKey = null;
    this.targetCol = CENTER_COL;
    this.needsSwap = false;
    this.swapDone = false;
    this.useSoftDrop = false;
    this.thinkTimer = 0;
    this.moveTimer = 0;
    this.craftCheckTimer = 0;
  }

  /**
   * Advances AI decision-making and drives `ownEngine` smoothly.
   * Returns any S-Craft attack lines sent so the battle controller can forward them to opponent.
   */
  public update(
    dt: number,
    ownEngine: PomGameEngine,
    opponentSnap: BoardSnapshot
  ): { attackSentLines: number } {
    const ownSnap = ownEngine.getSnapshot();
    let attackSentLines = 0;

    if (ownSnap.phase === 'GAME_OVER' || ownSnap.phase === 'IDLE' || ownSnap.phase === 'STARTING') {
      ownEngine.setSoftDrop(false);
      return { attackSentLines: 0 };
    }

    // 1. Evaluate CP Attack / Priority Counter-Defense strategy
    this.craftCheckTimer -= dt;
    if (this.craftCheckTimer <= 0) {
      this.craftCheckTimer = this.params.craftCheckInterval;
      const craft = this.decideCraftAction(ownSnap, opponentSnap);
      if (craft.action === 'defense') {
        ownEngine.triggerDefense();
        return { attackSentLines: 0 };
      } else if (craft.action === 'attack') {
        attackSentLines = ownEngine.triggerAttack();
        return { attackSentLines };
      }
    }

    // 2. Active falling pair movement & vertical swap execution
    const ap = ownSnap.activePair;
    if (ownSnap.phase !== 'FALLING' || !ap) {
      ownEngine.setSoftDrop(false);
      return { attackSentLines };
    }

    const pairKey = `${Math.min(ap.topId, ap.bottomId)}:${Math.max(ap.topId, ap.bottomId)}`;
    if (pairKey !== this.plannedPairKey) {
      this.planForNewPair(ownSnap);
      this.plannedPairKey = pairKey;
      ownEngine.setSoftDrop(false);
    }

    // Wait for human-like think reaction delay
    if (this.thinkTimer > 0) {
      this.thinkTimer -= dt;
      return { attackSentLines };
    }

    // Execute vertical swap first (legal immediately even inside 1x2 chimney!)
    if (this.needsSwap && !this.swapDone) {
      if (ownEngine.swap()) {
        this.swapDone = true;
        this.moveTimer = this.params.moveInterval * 0.65;
      }
      return { attackSentLines };
    }

    // Step horizontally once pair has exited the top 1x2 center chimney
    if (ap.col !== this.targetCol) {
      ownEngine.setSoftDrop(false);
      if (ap.bottomRow <= MAIN_ROWS - 0.55) {
        this.moveTimer -= dt;
        if (this.moveTimer <= 0) {
          this.moveTimer = this.params.moveInterval;
          const moved =
            ap.col > this.targetCol
              ? ownEngine.moveLeft()
              : ownEngine.moveRight();
          if (!moved) {
            // Path blocked by high stack — accept current column and continue smoothly
            this.targetCol = ap.col;
          }
        }
      }
      return { attackSentLines };
    }

    // Aligned on target column -> optionally accelerate with smooth Soft Drop (NO hard drop!)
    ownEngine.setSoftDrop(this.useSoftDrop);
    return { attackSentLines };
  }

  private planForNewPair(snap: BoardSnapshot): void {
    const ap = snap.activePair;
    if (!ap) return;

    const moves = evaluateAllMoves(snap.grid, ap.topColor, ap.bottomColor);
    const p = this.params;

    let chosen = moves[0];
    if (Math.random() < p.suboptimalChance && moves.length > 1) {
      const safeSuboptimal = moves
        .slice(1, Math.min(moves.length, p.suboptimalPoolSize))
        .filter((m) => m.score > -50000);
      if (safeSuboptimal.length > 0) {
        chosen = safeSuboptimal[Math.floor(Math.random() * safeSuboptimal.length)];
      }
    }

    this.targetCol = chosen.col;
    this.needsSwap = chosen.swap;
    this.swapDone = false;
    this.useSoftDrop = Math.random() < p.softDropChance;
    this.thinkTimer =
      p.thinkDelayMin + Math.random() * (p.thinkDelayMax - p.thinkDelayMin);
    this.moveTimer = 0;
  }

  public decideCraftAction(
    ownSnap: BoardSnapshot,
    oppSnap: BoardSnapshot
  ): AICraftDecision {
    const level = Math.floor(ownSnap.cp / CP_PER_LEVEL);
    if (level < 1) return { action: 'none' };

    const p = this.params;
    const myCenter = ownSnap.centerColHeight;
    const myPending = ownSnap.pendingLineUp;
    const oppCenter = oppSnap.centerColHeight;
    const oppPending = oppSnap.pendingLineUp;

    // 1. Instant Lethal Kill Shot FIRST! (Since S-Craft Attack hits immediately in 0.42s!)
    if (p.lethalDetect && level >= 2 && oppCenter + oppPending + level >= MAIN_ROWS) {
      return { action: 'attack' };
    }

    // 2. Priority Counter-Defense if natural/pending LINE UP threatens center top-out
    if (myPending >= 2 && myCenter + myPending >= p.counterSumThreshold) {
      if (Math.random() >= p.defenseHesitateChance) {
        return { action: 'defense' };
      }
    }

    // 3. Emergency self-rescue when own center column is dangerously high
    if (myCenter >= p.defenseCenterThreshold) {
      if (Math.random() >= p.defenseHesitateChance) {
        return { action: 'defense' };
      }
    }

    // 4. Heavy decisive offensive bursts (higher tiers hoard larger bursts & punish exposed stacks!)
    const isHighTier =
      this.difficulty === 'advanced' ||
      this.difficulty === 'expert' ||
      this.difficulty === 'hard' ||
      this.difficulty === 'nightmare';
    if (myCenter <= p.attackSafeCenterMax && myPending <= 1) {
      if (isHighTier && level >= 3 && oppCenter >= 7) {
        return { action: 'attack' };
      }
      if (level >= p.attackMaxHoardLevel) {
        return { action: 'attack' };
      }
      if (level >= p.attackMinLevel) {
        if (this.difficulty === 'nightmare' && level < 6 && oppCenter < 7 && Math.random() < 0.55) {
          return { action: 'none' };
        }
        return { action: 'attack' };
      }
    }

    return { action: 'none' };
  }
}
