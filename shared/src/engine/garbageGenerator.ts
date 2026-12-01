import { BOARD_COLS, POM_COLORS, SHINING_GARBAGE_CHANCE } from '../constants.js';
import type { SeededRandom } from '../prng.js';
import type { NormalPomColor, PomColor } from '../types.js';

/**
 * Checks whether placing `candidate` at `(0, col)` in a new bottom row would
 * form a 4-way connected component of >= 3 identical normal colors within the
 * newly constructed rows block (newRow + rowsAbove stacked directly above it).
 */
function wouldCreateInternalMatch(
  newRow: (PomColor | null)[],
  col: number,
  candidate: NormalPomColor,
  rowsAbove: readonly PomColor[][]
): boolean {
  const stackHeight = 1 + rowsAbove.length;
  const getColor = (r: number, c: number): PomColor | null => {
    if (c < 0 || c >= BOARD_COLS || r < 0 || r >= stackHeight) return null;
    if (r === 0) return c === col ? candidate : newRow[c];
    return rowsAbove[r - 1][c] ?? null;
  };

  const visited = new Set<string>();
  const queue: [number, number][] = [[0, col]];
  visited.add(`0,${col}`);
  let count = 0;

  while (queue.length > 0) {
    const [cr, cc] = queue.shift()!;
    count++;
    if (count >= 3) return true;

    const neighbors: [number, number][] = [
      [cr + 1, cc],
      [cr - 1, cc],
      [cr, cc + 1],
      [cr, cc - 1],
    ];
    for (const [nr, nc] of neighbors) {
      const key = `${nr},${nc}`;
      if (visited.has(key)) continue;
      if (getColor(nr, nc) === candidate) {
        visited.add(key);
        queue.push([nr, nc]);
      }
    }
  }

  return false;
}

/**
 * Generates a single 7-cell row of Poms guaranteed NOT to form any 3+ connected
 * match internally with `rowsAbove`. Colorless Shining S-Poms (`s_pom`) spawn at
 * low probability ONLY in bottom/rising/initial rows (never in NEXT queue!).
 */
export function generateSafeGarbageRow(
  rng: SeededRandom,
  rowsAbove: readonly PomColor[][] = [],
  allowSpom = true
): PomColor[] {
  const row: (PomColor | null)[] = Array(BOARD_COLS).fill(null);
  let spomPlaced = false;

  for (let col = 0; col < BOARD_COLS; col++) {
    if (allowSpom && !spomPlaced && rng.next() < SHINING_GARBAGE_CHANCE) {
      row[col] = 's_pom';
      spomPlaced = true;
      continue;
    }

    const safeColors = POM_COLORS.filter(
      (color) => !wouldCreateInternalMatch(row, col, color, rowsAbove)
    );

    if (safeColors.length > 0) {
      row[col] = rng.pick(safeColors);
    } else {
      const fallback = POM_COLORS.find(
        (color) =>
          color !== (col > 0 ? row[col - 1] : null) &&
          color !== (rowsAbove[0]?.[col] ?? null)
      );
      row[col] = fallback ?? rng.pick(POM_COLORS);
    }
  }

  return row as PomColor[];
}

/**
 * Generates `count` stacked initial starter rows (returned bottom-to-top: index 0 = row 0)
 * guaranteed to contain zero automatic 3-matches across the entire block.
 */
export function generateSafeInitialRows(
  rng: SeededRandom,
  count: number,
  ensureOneSpom = true
): PomColor[][] {
  const rowsTopToBottom: PomColor[][] = [];
  for (let i = 0; i < count; i++) {
    const rowsAbove = [...rowsTopToBottom].reverse();
    const row = generateSafeGarbageRow(rng, rowsAbove, true);
    rowsTopToBottom.push(row);
  }

  const rowsBottomToTop = rowsTopToBottom.reverse();

  // Optionally ensure 1 Shining S-Pom in the initial 4 rows (just like Trails!)
  if (ensureOneSpom && count >= 2) {
    const hasSpom = rowsBottomToTop.some((r) => r.includes('s_pom'));
    if (!hasSpom) {
      const targetRow = 1;
      const targetCol = 2 + rng.nextInt(3);
      rowsBottomToTop[targetRow][targetCol] = 's_pom';
    }
  }

  return rowsBottomToTop;
}
