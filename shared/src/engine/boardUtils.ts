import {
  BOARD_COLS,
  CP_PER_NORMAL_POM,
  INTERNAL_ROWS,
  MAIN_ROWS,
  SHINING_SPOM_CP_BONUS,
  getChainBonusCp,
} from '../constants.js';
import type { ClearingCell, FallingCell, PomCell } from '../types.js';

export function createEmptyGrid(): (PomCell | null)[][] {
  return Array.from({ length: INTERNAL_ROWS }, () =>
    Array.from({ length: BOARD_COLS }, () => null)
  );
}

export function cloneGrid(grid: (PomCell | null)[][]): (PomCell | null)[][] {
  return grid.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
}

export function getColumnHeight(grid: (PomCell | null)[][], col: number): number {
  for (let r = INTERNAL_ROWS - 1; r >= 0; r--) {
    if (grid[r][col] !== null) {
      return r + 1;
    }
  }
  return 0;
}

export interface ClearDetectionResult {
  normalCells: ClearingCell[];
  spomCells: ClearingCell[];
  allCells: ClearingCell[];
  groupCount: number;
}

const DIRS: readonly [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

/**
 * Finds all 4-directionally connected same-color normal Pom groups of size >= 3
 * within the visible 7x13 main playable board (rows 0 .. MAIN_ROWS - 1), plus
 * any colorless Shining S-Poms (s_pom) 4-way adjacent to those cleared normal Poms.
 *
 * S-Poms cannot self-match on their own; they clear ONLY when an orthogonally
 * adjacent normal Pom is cleared, granting +100 CP each!
 * Bottom preview row and off-screen side-column overflow (row >= 13) do not match.
 */
export function findClearGroups(grid: (PomCell | null)[][]): ClearDetectionResult {
  const visited: boolean[][] = Array.from({ length: MAIN_ROWS }, () =>
    Array(BOARD_COLS).fill(false)
  );

  const normalCells: ClearingCell[] = [];
  const normalMask: boolean[][] = Array.from({ length: MAIN_ROWS }, () =>
    Array(BOARD_COLS).fill(false)
  );
  let groupCount = 0;

  for (let r = 0; r < MAIN_ROWS; r++) {
    for (let c = 0; c < BOARD_COLS; c++) {
      if (visited[r][c]) continue;
      const cell = grid[r][c];
      if (!cell || cell.color === 's_pom') continue;

      const targetColor = cell.color;
      const queue: [number, number][] = [[r, c]];
      const component: [number, number][] = [];
      visited[r][c] = true;

      while (queue.length > 0) {
        const [cr, cc] = queue.shift()!;
        component.push([cr, cc]);

        for (const [dr, dc] of DIRS) {
          const nr = cr + dr;
          const nc = cc + dc;
          if (nr < 0 || nr >= MAIN_ROWS || nc < 0 || nc >= BOARD_COLS) continue;
          if (visited[nr][nc]) continue;
          const neighbor = grid[nr][nc];
          if (neighbor && neighbor.color === targetColor) {
            visited[nr][nc] = true;
            queue.push([nr, nc]);
          }
        }
      }

      if (component.length >= 3) {
        groupCount++;
        for (const [cr, cc] of component) {
          const matched = grid[cr][cc]!;
          normalMask[cr][cc] = true;
          normalCells.push({
            row: cr,
            col: cc,
            color: matched.color,
            id: matched.id,
            isSpom: false,
          });
        }
      }
    }
  }

  // Colorless S-Poms adjacent (4-way) to any cleared normal Pom clear alongside for +100 CP each
  const spomCells: ClearingCell[] = [];
  if (normalCells.length > 0) {
    const spomAdded: boolean[][] = Array.from({ length: MAIN_ROWS }, () =>
      Array(BOARD_COLS).fill(false)
    );
    for (const nc of normalCells) {
      for (const [dr, dc] of DIRS) {
        const nr = nc.row + dr;
        const nCol = nc.col + dc;
        if (nr < 0 || nr >= MAIN_ROWS || nCol < 0 || nCol >= BOARD_COLS) continue;
        if (spomAdded[nr][nCol] || normalMask[nr][nCol]) continue;
        const neighbor = grid[nr][nCol];
        if (neighbor && neighbor.color === 's_pom') {
          spomAdded[nr][nCol] = true;
          spomCells.push({
            row: nr,
            col: nCol,
            color: 's_pom',
            id: neighbor.id,
            isSpom: true,
          });
        }
      }
    }
  }

  return {
    normalCells,
    spomCells,
    allCells: [...normalCells, ...spomCells],
    groupCount,
  };
}

export interface GravityResult {
  nextGrid: (PomCell | null)[][];
  falls: FallingCell[];
}

/**
 * Applies gravity across ALL INTERNAL_ROWS (0..29) so side-column poms pushed
 * off-screen above row 12 never disappear and fall back down into view naturally!
 */
export function computeGravityFalls(grid: (PomCell | null)[][]): GravityResult {
  const nextGrid = createEmptyGrid();
  const falls: FallingCell[] = [];

  for (let c = 0; c < BOARD_COLS; c++) {
    let writeRow = 0;
    for (let r = 0; r < INTERNAL_ROWS; r++) {
      const cell = grid[r][c];
      if (!cell) continue;
      nextGrid[writeRow][c] = cell;
      if (writeRow !== r) {
        falls.push({
          col: c,
          fromRow: r,
          toRow: writeRow,
          currentRow: r,
          cell,
        });
      }
      writeRow++;
    }
  }

  return { nextGrid, falls };
}

export interface CpRewardResult {
  totalCp: number;
  normalCp: number;
  chainBonusCp: number;
  spomBonusCp: number;
}

/**
 * Exact Trails Pom! Pom! Party! CP calculation:
 * - Every normal Pom cleared: +1 CP (no multi-clear bonus for 4+)
 * - Chain bonus ladder: 2 Chain = +10, 3 Chain = +25, 4 Chain = +45, 5+ Chain = +75
 * - Every Shining S-Pom cleared alongside: +100 CP fixed
 */
export function calculateCpReward(
  normalCount: number,
  spomCount: number,
  chainLevel: number
): CpRewardResult {
  const normalCp = normalCount * CP_PER_NORMAL_POM;
  const chainBonusCp = getChainBonusCp(chainLevel);
  const spomBonusCp = spomCount * SHINING_SPOM_CP_BONUS;
  return {
    totalCp: normalCp + chainBonusCp + spomBonusCp,
    normalCp,
    chainBonusCp,
    spomBonusCp,
  };
}
