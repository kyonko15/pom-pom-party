import type { CharacterId } from './constants.js';

export type NormalPomColor = 'red' | 'blue' | 'green' | 'yellow';
export type PomColor = NormalPomColor | 's_pom';

export interface PomCell {
  id: number;
  color: PomColor;
}

export interface ActivePair {
  col: number;
  /** Continuous float row of the bottom pom (0 = floor, 13 = lower chimney cell). Top pom is at bottomRow + 1. */
  bottomRow: number;
  /** Falling pairs ONLY contain normal 4 colors — S-Poms never appear in NEXT/falling queue! */
  topColor: NormalPomColor;
  bottomColor: NormalPomColor;
  topId: number;
  bottomId: number;
  /** 0..1 animation progress for vertical swap */
  swapProgress: number;
  /** Lock delay timer in seconds while grounded */
  lockTimer: number;
  grounded: boolean;
}

export type GamePhase =
  | 'IDLE'
  | 'STARTING'
  | 'FALLING'
  | 'CLEARING'
  | 'GRAVITY'
  | 'RISING'
  | 'DEFENSE_CLEARING'
  | 'GAME_OVER';

export interface ClearingCell {
  row: number;
  col: number;
  color: PomColor;
  id: number;
  isSpom: boolean;
}

export interface FallingCell {
  col: number;
  fromRow: number;
  toRow: number;
  currentRow: number;
  cell: PomCell;
}

export interface GameStats {
  totalCleared: number;
  spomCleared: number;
  maxChain: number;
  attacksSent: number;
  linesSent: number;
  defensesUsed: number;
  linesDefended: number;
  linesCanceled: number;
  elapsedSec: number;
}

export type GameEvent =
  | { type: 'move'; col: number }
  | { type: 'swap' }
  | { type: 'lock'; col: number; bottomRow: number; topRow: number }
  | {
      type: 'clear';
      cells: ClearingCell[];
      chain: number;
      normalCount: number;
      spomCount: number;
      chainBonusCp: number;
      spomBonusCp: number;
      cpGained: number;
    }
  | { type: 'attack_sent'; lines: number; cpSpent: number }
  | { type: 'line_up_added'; source: 'natural' | 'attack'; addedLines: number; pendingLines: number }
  | { type: 'attack_rise'; lines: number }
  | {
      type: 'defense_used';
      level: number;
      canceledLines: number;
      rowsCleared: number;
      cpSpent: number;
      clearedCells: ClearingCell[];
    }
  | { type: 'game_over'; reason: 'center_top_out' | 'forfeit' };

export interface BoardSnapshot {
  phase: GamePhase;
  /** INTERNAL_ROWS x BOARD_COLS grid (rows 0..12 = visible 7x13 main board; 13+ = side overflow / chimney) */
  grid: (PomCell | null)[][];
  /** Dedicated 1x7 bottom preview row (non-matching, may contain s_pom) */
  bottomPreviewRow: PomCell[];
  /** Dedicated 1x10 side NEXT queue (ONLY normal colors, never s_pom; index 0 = top '1', index 1 = '2') */
  nextQueue: NormalPomColor[];
  activePair: ActivePair | null;
  clearingCells: ClearingCell[];
  clearProgress: number; // 0..1
  fallingCells: FallingCell[];
  startProgress: number; // 0..1 during STARTING 4-row rise intro
  riseOffset: number; // 0..1 visual upward shift during RISING
  risingRowsCount: number; // Number of rows surging in this RISING animation (1 for natural, N for instant S-Craft Attack!)
  /** Preview rows visually sliding up during a multi-row instant S-Craft Attack surge */
  risingPreviewRows: PomCell[][];
  defenseClearedCells: ClearingCell[];
  defenseProgress: number; // 0..1
  cp: number;
  chainCount: number;
  pendingLineUp: number;
  lineUpBufferTimer: number;
  lineUpWarningActive: boolean;
  nextNaturalEtaSec: number;
  centerColHeight: number;
  dangerLevel: number; // 0..1 based on center col proximity to row 13
  stats: GameStats;
}

export type AIDifficulty =
  | 'novice'
  | 'easy'
  | 'casual'
  | 'normal'
  | 'advanced'
  | 'expert'
  | 'hard'
  | 'nightmare';

// Multiplayer protocol types (Phase 3)
export interface RoomPlayerInfo {
  id: string;
  nickname: string;
  character: CharacterId;
  ready: boolean;
  connected: boolean;
}

export interface RoomStatePayload {
  roomCode: string;
  hostId: string;
  status: 'waiting' | 'playing' | 'finished';
  players: RoomPlayerInfo[];
  rematchVotes: string[];
}

export interface MatchStartPayload {
  roomCode: string;
  seed: number;
  initialRows: number;
  round: number;
  players: RoomPlayerInfo[];
}

export interface MatchEndedPayload {
  roomCode: string;
  winnerId: string;
  loserId: string;
  reason: 'center_top_out' | 'forfeit' | 'disconnect';
  statsByPlayer: Record<string, GameStats>;
}

export interface RoomActionResult {
  ok: boolean;
  error?: string;
  roomState?: RoomStatePayload;
  playerId?: string;
}

export interface SyncBoardPayload {
  roomCode: string;
  snapshot: BoardSnapshot;
}

export interface RelayEventPayload {
  roomCode: string;
  event: GameEvent;
}

export interface ClientToServerEvents {
  'room:create': (
    payload: { nickname: string; character: CharacterId },
    ack: (res: RoomActionResult) => void
  ) => void;
  'room:join': (
    payload: { roomCode: string; nickname: string; character: CharacterId },
    ack: (res: RoomActionResult) => void
  ) => void;
  'room:leave': (payload: { roomCode: string }) => void;
  'room:update_character': (payload: {
    roomCode: string;
    character: CharacterId;
  }) => void;
  'room:set_ready': (payload: { roomCode: string; ready: boolean }) => void;
  'game:sync_state': (payload: SyncBoardPayload) => void;
  'game:event': (payload: RelayEventPayload) => void;
  'game:over': (payload: {
    roomCode: string;
    reason: 'center_top_out' | 'forfeit';
    stats: GameStats;
  }) => void;
  'game:rematch_vote': (payload: { roomCode: string }) => void;
}

export interface ServerToClientEvents {
  'room:state': (state: RoomStatePayload) => void;
  'match:start': (payload: MatchStartPayload) => void;
  'opponent:state': (payload: { playerId: string; snapshot: BoardSnapshot }) => void;
  'opponent:event': (payload: { playerId: string; event: GameEvent }) => void;
  'match:ended': (payload: MatchEndedPayload) => void;
  'room:error': (payload: { message: string }) => void;
}
