import assert from 'node:assert/strict';
import {
  BOARD_COLS,
  CENTER_COL,
  EMPTY_ROW_REFILL_SEC,
  LINE_UP_BUFFER_SEC,
  MAIN_ROWS,
  MAX_CP,
  NEXT_QUEUE_SIZE,
  PERIODIC_LINEUP_MIN_SEC,
  PomAI,
  PomGameEngine,
  SeededRandom,
  calculateCpReward,
  createEmptyGrid,
  evaluateAllMoves,
  findClearGroups,
  generateSafeGarbageRow,
  generateSafeInitialRows,
  getChainBonusCp,
} from '../index.js';

function test(name: string, fn: () => void): void {
  try {
    fn();
    console.log(`  [PASS] ${name}`);
  } catch (err) {
    console.error(`  [FAIL] ${name}`);
    throw err;
  }
}

console.log('Running Pom! Pom! Party! Revised Core Engine Tests...\n');

test('Seed determinism, 4 starter rows, and NEXT queue NEVER contains s_pom', () => {
  const e1 = new PomGameEngine({ seed: 20261201, initialRows: 4, skipStartIntro: true });
  const e2 = new PomGameEngine({ seed: 20261201, initialRows: 4, skipStartIntro: true });
  const s1 = e1.getSnapshot();
  const s2 = e2.getSnapshot();

  assert.equal(MAIN_ROWS, 13);
  assert.equal(LINE_UP_BUFFER_SEC, 1.4);
  assert.equal(s1.nextQueue.length, NEXT_QUEUE_SIZE);
  assert.deepEqual(s1.nextQueue, s2.nextQueue);
  assert.ok(s1.nextQueue.every((c) => (c as string) !== 's_pom'));

  // Verify NO two consecutive Poms in NEXT queue share the same color (even across refills)
  for (let i = 1; i < s1.nextQueue.length; i++) {
    assert.notEqual(
      s1.nextQueue[i],
      s1.nextQueue[i - 1],
      `Duplicate consecutive color in initial NEXT queue at index ${i}`
    );
  }
  e1.start();
  for (let step = 0; step < 30; step++) {
    const snap = e1.getSnapshot();
    if (snap.activePair) {
      assert.notEqual(snap.activePair.topColor, snap.activePair.bottomColor);
    }
    for (let i = 1; i < snap.nextQueue.length; i++) {
      assert.notEqual(snap.nextQueue[i], snap.nextQueue[i - 1]);
    }
    // Fast-forward soft drop to force next spawn
    e1.setSoftDrop(true);
    for (let t = 0; t < 40; t++) e1.update(0.05);
    e1.setSoftDrop(false);
    if (e1.getPhase() === 'GAME_OVER') break;
  }

  // Verify initial 4 rows exist and have 0 accidental matches
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < BOARD_COLS; c++) {
      assert.ok(s1.grid[r][c] !== null);
    }
  }
  assert.equal(findClearGroups(s1.grid).allCells.length, 0);
});

test('NEXT queue preserves 1-top / 2-bottom order in 1x2 center chimney (row 13..14)', () => {
  const engine = new PomGameEngine({ seed: 42, initialRows: 0, skipStartIntro: true });
  const before = engine.getSnapshot();
  const expectedTop = before.nextQueue[0];
  const expectedBottom = before.nextQueue[1];

  engine.start();
  const after = engine.getSnapshot();

  assert.ok(after.activePair);
  assert.equal(after.activePair.col, CENTER_COL);
  assert.equal(after.activePair.bottomRow, MAIN_ROWS); // row 13 (lower chimney), top at 14
  assert.equal(after.activePair.topColor, expectedTop);
  assert.equal(after.activePair.bottomColor, expectedBottom);
});

test('Exact CP formula: +1 per normal pom (no 4+ multi bonus), fixed chain ladder, +100 per S-Pom', () => {
  // 3 normal poms, 1 Chain -> +3 CP
  assert.equal(calculateCpReward(3, 0, 1).totalCp, 3);
  // 5 normal poms, 1 Chain -> +5 CP (NO extra multi-clear bonus!)
  assert.equal(calculateCpReward(5, 0, 1).totalCp, 5);
  // Fixed Chain bonus ladder: +0, +10, +25, +45, +75, +75
  assert.equal(getChainBonusCp(1), 0);
  assert.equal(getChainBonusCp(2), 10);
  assert.equal(getChainBonusCp(3), 25);
  assert.equal(getChainBonusCp(4), 45);
  assert.equal(getChainBonusCp(5), 75);
  assert.equal(getChainBonusCp(8), 75);
  // 3 normal + 1 S-Pom on 3 Chain -> 3 + 25 + 100 = 128 CP
  assert.equal(calculateCpReward(3, 1, 3).totalCp, 128);
});

test('Colorless S-Pom never self-matches, clears alongside adjacent normal match for +100 CP', () => {
  const grid = createEmptyGrid();
  grid[0][0] = { id: 1, color: 's_pom' };
  grid[0][1] = { id: 2, color: 's_pom' };
  grid[1][0] = { id: 3, color: 's_pom' };
  assert.equal(findClearGroups(grid).allCells.length, 0);

  grid[0][2] = { id: 4, color: 'blue' };
  grid[0][3] = { id: 5, color: 'blue' };
  grid[1][2] = { id: 6, color: 'blue' };
  const res = findClearGroups(grid);
  assert.equal(res.normalCells.length, 3);
  assert.equal(res.spomCells.length, 1); // (0,1) adjacent to (0,2)
  assert.equal(calculateCpReward(res.normalCells.length, res.spomCells.length, 1).totalCp, 103);
});

test('Safe garbage generator produces zero internal 3-matches across 50 stacked rows', () => {
  const rng = new SeededRandom(123456);
  const stacked: ReturnType<typeof generateSafeGarbageRow>[] = [];
  for (let i = 0; i < 50; i++) {
    const recentAbove = stacked.slice(-2).reverse();
    stacked.push(generateSafeGarbageRow(rng, recentAbove, true));
  }

  for (let start = 0; start <= stacked.length - MAIN_ROWS; start++) {
    const grid = createEmptyGrid();
    for (let r = 0; r < MAIN_ROWS; r++) {
      for (let c = 0; c < BOARD_COLS; c++) {
        grid[r][c] = { id: r * 10 + c, color: stacked[start + r][c] };
      }
    }
    assert.equal(findClearGroups(grid).allCells.length, 0);
  }

  for (let seed = 1; seed <= 20; seed++) {
    const rows = generateSafeInitialRows(new SeededRandom(seed), 4, true);
    const grid = createEmptyGrid();
    for (let r = 0; r < rows.length; r++) {
      for (let c = 0; c < BOARD_COLS; c++) {
        grid[r][c] = { id: r * 10 + c, color: rows[r][c] };
      }
    }
    assert.equal(findClearGroups(grid).allCells.length, 0);
  }
});

test('S-Craft Attack resets ALL CP to 0 and surges immediately within <= 0.5s; Defense resets CP and clears bottom rows', () => {
  const engine = new PomGameEngine({
    seed: 555,
    initialRows: 4,
    skipStartIntro: true,
    enableNaturalLineUp: false,
  });
  engine.start();

  // Attack with 345 CP -> level 3, CP MUST reset completely to 0!
  engine.addDebugCp(345);
  const sent = engine.triggerAttack();
  assert.equal(sent, 3);
  assert.equal(engine.getCp(), 0);

  // Receive 3-line S-Craft Attack -> MUST enter RISING immediately and finish surging within <= 0.5s!
  engine.receiveAttack(3);
  assert.equal(engine.getPhase(), 'RISING');
  assert.equal(engine.getSnapshot().risingRowsCount, 3);
  for (let i = 0; i < 10; i++) engine.update(0.05); // 0.50s total
  assert.notEqual(engine.getPhase(), 'RISING');
  assert.equal(engine.getPendingLineUp(), 0);
  // Board should now have risen from 4 rows -> 7 rows (unless an auto-match cleared some)!
  assert.ok(engine.getSnapshot().centerColHeight >= 6 || engine.getSnapshot().stats.totalCleared > 0);

  // Defense LV.2 resets CP to 0 and clears bottom 2 rows immediately!
  engine.addDebugCp(260);
  engine.triggerDefense();
  assert.equal(engine.getCp(), 0);
  assert.equal(engine.getSnapshot().stats.linesDefended, 2);
});

test('Natural periodic LINE UP triggers at ~15s (low/mid) -> 25s (high), AND empty-row fast refill triggers <= 1s without resetting periodic timer', () => {
  // 1) Periodic natural LINE UP on healthy 4-row board (distribute drops left/right to keep maxH <= 5)
  const engine = new PomGameEngine({
    seed: 888,
    initialRows: 4,
    skipStartIntro: true,
    enableNaturalLineUp: true,
  });
  engine.start();

  let addedAtSec = -1;
  let lastPairTopId = -1;
  let dropIdx = 0;
  const targetCols = [0, 6, 1, 5, 2, 4];
  for (let i = 0; i < 400; i++) {
    const ap = engine.getSnapshot().activePair;
    if (ap && ap.bottomRow <= MAIN_ROWS - 1) {
      if (ap.topId !== lastPairTopId) {
        lastPairTopId = ap.topId;
        dropIdx++;
      }
      const wantedCol = targetCols[dropIdx % targetCols.length];
      if (ap.col > wantedCol) engine.moveLeft();
      else if (ap.col < wantedCol) engine.moveRight();
    }
    engine.update(0.05);
    if (engine.getPendingLineUp() > 0 && addedAtSec < 0) {
      addedAtSec = engine.getSnapshot().stats.elapsedSec;
      break;
    }
  }
  assert.ok(
    addedAtSec >= 8.0 && addedAtSec <= PERIODIC_LINEUP_MIN_SEC + 3.0,
    `Expected first periodic LINE UP within 8s-16s, got ${addedAtSec}s`
  );
  assert.ok(engine.getSnapshot().lineUpBufferTimer >= LINE_UP_BUFFER_SEC - 0.15);

  // 2) Fast empty-row refill (<= 1s) when row is completely cleared (height < 4) AND periodic timer keeps ticking undisturbed!
  const lowEngine = new PomGameEngine({
    seed: 889,
    initialRows: 3, // 1 row below baseline -> simulates completely clearing row 4!
    skipStartIntro: true,
    enableNaturalLineUp: true,
  });
  lowEngine.start();

  const etaBefore = lowEngine.getSnapshot().nextNaturalEtaSec;
  let fastTriggeredAt = -1;
  for (let i = 0; i < 30; i++) {
    lowEngine.update(0.05);
    if (lowEngine.getPendingLineUp() > 0) {
      fastTriggeredAt = lowEngine.getSnapshot().stats.elapsedSec;
      break;
    }
  }
  assert.ok(
    fastTriggeredAt > 0 && fastTriggeredAt <= 1.0,
    `Expected fast refill <= 1.0s (target ${EMPTY_ROW_REFILL_SEC}s), got ${fastTriggeredAt}s`
  );
  // Periodic 15s timer MUST have continued counting down undisturbed (NOT reset back to 15s!)
  const etaAfter = lowEngine.getSnapshot().nextNaturalEtaSec;
  assert.ok(
    etaAfter < etaBefore - 0.5,
    `Periodic timer should NOT reset on fast refill: before=${etaBefore}, after=${etaAfter}`
  );
});

test('Fall speed escalates faster on PvE Hard than PvE Easy, while PvP uses balanced fixed ramp', () => {
  const easy = new PomGameEngine({ seed: 1, initialRows: 0, skipStartIntro: true, enableNaturalLineUp: false, speedProfile: 'pve_easy' });
  const hard = new PomGameEngine({ seed: 1, initialRows: 0, skipStartIntro: true, enableNaturalLineUp: false, speedProfile: 'pve_hard' });
  const pvp = new PomGameEngine({ seed: 1, initialRows: 0, skipStartIntro: true, enableNaturalLineUp: false, speedProfile: 'pvp' });
  easy.start();
  hard.start();
  pvp.start();

  // Keep center column empty so all three engines run a full 45s match smoothly
  for (let i = 0; i < 900; i++) {
    if (i % 15 === 0) {
      easy.moveLeft();
      hard.moveLeft();
      pvp.moveLeft();
    }
    easy.update(0.05);
    hard.update(0.05);
    pvp.update(0.05);
  }

  assert.ok(hard.getCurrentFallSpeed() > pvp.getCurrentFallSpeed());
  assert.ok(pvp.getCurrentFallSpeed() > easy.getCurrentFallSpeed());
});

test('Side columns overflow safely above row 12 without losing or disappearing, and fall back down on clear', () => {
  const engine = new PomGameEngine({
    seed: 909,
    initialRows: 0,
    skipStartIntro: true,
    enableNaturalLineUp: false,
  });
  engine.start();

  // Stack column 0 to 15 rows high (rows 0..14 — exceeding 13th row off-screen!)
  const colors = ['red', 'blue', 'green', 'yellow'] as const;
  for (let r = 0; r < 15; r++) {
    engine.setCellForTest(r, 0, colors[r % 4]);
  }
  const topOverflowColor = engine.getSnapshot().grid[14][0]?.color;

  // Step engine — MUST NOT trigger GAME_OVER because col 3 is empty!
  for (let i = 0; i < 5; i++) engine.update(0.05);
  assert.notEqual(engine.getPhase(), 'GAME_OVER');

  // Defense LV.3 clears bottom 3 rows -> off-screen row 14 should drop cleanly into visible row 11!
  engine.addDebugCp(300);
  engine.triggerDefense();
  for (let i = 0; i < 40; i++) engine.update(0.05);

  const after = engine.getSnapshot();
  assert.notEqual(after.phase, 'GAME_OVER');
  assert.equal(after.grid[11][0]?.color, topOverflowColor);
  assert.equal(after.grid[12][0], null);
});

test('Center column (col 3) overflowing past row 13 (row index 13+) triggers immediate GAME_OVER', () => {
  const engine = new PomGameEngine({
    seed: 303,
    initialRows: 4,
    skipStartIntro: true,
    enableNaturalLineUp: false,
  });
  engine.start();

  // Push 10 attack lines onto initial 4 rows -> col 3 reaches row index 13 (14th row = chimney!)
  engine.receiveAttack(10);
  for (let i = 0; i < 200; i++) {
    engine.update(0.05);
    if (engine.getPhase() === 'GAME_OVER') break;
  }

  assert.equal(engine.getPhase(), 'GAME_OVER');
  assert.equal(MAX_CP, 999);
});

test('Sparse bottom-3-rows (< 6 blocks total) triggers <= 1s fast refill even if a tall pillar exists', () => {
  const engine = new PomGameEngine({
    seed: 404,
    initialRows: 0,
    skipStartIntro: true,
    enableNaturalLineUp: true,
  });
  engine.start();
  // Put a single 5-tall column on col 0 (so maxH = 5 >= 4, but bottom 3 rows only have 3 blocks total < 6!)
  const colors = ['red', 'blue', 'green', 'yellow'] as const;
  for (let r = 0; r < 5; r++) {
    engine.setCellForTest(r, 0, colors[r % 4]);
  }
  let fastAt = -1;
  for (let i = 0; i < 30; i++) {
    engine.update(0.05);
    if (engine.getPendingLineUp() > 0) {
      fastAt = engine.getSnapshot().stats.elapsedSec;
      break;
    }
  }
  assert.ok(fastAt > 0 && fastAt <= 1.0, `Expected sparse-board refill <= 1s, got ${fastAt}s`);
});

test('PomAI 14-move heuristic prioritizes S-Pom +100 CP harvest and smart Counter/Lethal Crafts', () => {
  const grid = createEmptyGrid();
  // Col 5 has red + red adjacent to an S-Pom on Col 4 -> dropping a red bottom into Col 5 clears the S-Pom!
  grid[0][4] = { id: 1, color: 's_pom' };
  grid[0][5] = { id: 2, color: 'red' };
  grid[1][5] = { id: 3, color: 'red' };

  const moves = evaluateAllMoves(grid, 'red', 'blue');
  assert.equal(moves.length, 14);
  // Best move MUST harvest the S-Pom (+100 CP) by completing the 3-red match (via col 5 or col 6)!
  assert.equal(moves[0].clearedSpom, 1);
  assert.ok(moves[0].col === 5 || moves[0].col === 6);
  assert.equal(moves[0].cpEarned, 103);

  // Test Nightmare AI (Tio) Counter-Defense & Lethal Attack craft decisions
  const tio = new PomAI('nightmare');
  const baseEngine = new PomGameEngine({ seed: 12, initialRows: 4, skipStartIntro: true });
  baseEngine.start();
  const ownSnap = baseEngine.getSnapshot();
  const oppSnap = baseEngine.getSnapshot();

  // Incoming 4 lines with center height 7 -> Tio MUST counter with defense!
  ownSnap.cp = 250;
  ownSnap.centerColHeight = 7;
  ownSnap.pendingLineUp = 4;
  assert.equal(tio.decideCraftAction(ownSnap, oppSnap).action, 'defense');

  // Own board safe, opponent center at 11 -> Tio fires lethal LV.2 Attack!
  ownSnap.pendingLineUp = 0;
  ownSnap.centerColHeight = 5;
  oppSnap.centerColHeight = 11;
  assert.equal(tio.decideCraftAction(ownSnap, oppSnap).action, 'attack');
});

test('Headless PvE simulation (Roberts Novice vs Tio Nightmare) resolves decisively without stalemate', () => {
  const p1 = new PomGameEngine({ seed: 7777, initialRows: 4, skipStartIntro: true, speedProfile: 'pve_nightmare' });
  const p2 = new PomGameEngine({ seed: 7777, initialRows: 4, skipStartIntro: true, speedProfile: 'pve_nightmare' });
  const ai1 = new PomAI('novice');
  const ai2 = new PomAI('nightmare');
  p1.start();
  p2.start();

  let ended = false;
  for (let i = 0; i < 2400; i++) {
    const r1 = ai1.update(0.05, p1, p2.getSnapshot());
    if (r1.attackSentLines > 0) p2.receiveAttack(r1.attackSentLines);
    const r2 = ai2.update(0.05, p2, p1.getSnapshot());
    if (r2.attackSentLines > 0) p1.receiveAttack(r2.attackSentLines);

    p1.update(0.05);
    p2.update(0.05);
    p1.drainEvents();
    p2.drainEvents();
    if (p1.getPhase() === 'GAME_OVER' || p2.getPhase() === 'GAME_OVER') {
      ended = true;
      break;
    }
  }

  assert.ok(ended, 'Hard Tio vs Easy Roberts should end decisively within 120s (no stalemate!)');
  assert.ok(
    p2.getSnapshot().stats.totalCleared > 0,
    'Hard AI should actively clear poms in simulated match'
  );
});

console.log('\nAll revised core engine & AI tests passed!\n');
