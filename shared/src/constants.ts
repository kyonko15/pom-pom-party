export const BOARD_COLS = 7;
export const MAIN_ROWS = 13; // Visible playable rows: 0 (bottom) .. 12 (13th row top)
export const BUFFER_ROWS = 2; // Top spawn chimney rows: 13 .. 14 (center column only visually)
export const INTERNAL_ROWS = 30; // Generous hidden overflow height so side columns never lose poms off-screen
export const CENTER_COL = 3; // 4th column (0-indexed: 0,1,2,[3],4,5,6)
export const NEXT_QUEUE_SIZE = 10; // Dedicated 1x10 side preview column (5 upcoming pairs)

export const POM_COLORS = ['red', 'blue', 'green', 'yellow'] as const;

// Glowing S-Poms NEVER appear in the falling NEXT queue — only in bottom/rising rows & initial board!
export const SHINING_GARBAGE_CHANCE = 0.065;
export const INITIAL_STARTER_ROWS = 4;

export const MAX_CP = 999;
export const CP_PER_LEVEL = 100;
export const CP_PER_NORMAL_POM = 1;
export const SHINING_SPOM_CP_BONUS = 100;

/**
 * Exact Trails Pom! Pom! Party! fixed Chain bonus ladder:
 * 1 Chain: +0, 2 Chain: +10, 3 Chain: +25, 4 Chain: +45, 5+ Chain: +75 per wave
 */
export function getChainBonusCp(chain: number): number {
  if (chain <= 1) return 0;
  if (chain === 2) return 10;
  if (chain === 3) return 25;
  if (chain === 4) return 45;
  return 75;
}

// Timing constants (seconds)
export const START_INTRO_SEC = 0.5; // Brief START rise-in animation for initial 4 rows
export const BASE_FALL_SPEED = 1.95; // cells per second
export const MAX_FALL_SPEED = 6.2;
export const FALL_SPEED_RAMP_PER_SEC = 0.042;
export const SOFT_DROP_SPEED = 15.0; // cells per second (no hard drop!)
export const LOCK_DELAY_SEC = 0.22;
export const CLEAR_ANIM_SEC = 0.44;
export const GRAVITY_SPEED = 20.0; // cells per second
export const LINE_UP_BUFFER_SEC = 1.4; // Natural LINE UP brief buffer
export const RISE_ANIM_SEC = 0.16; // Natural single-row rise
export const ATTACK_BURST_RISE_SEC = 0.42; // Instant S-Craft Attack multi-row surge (<= 0.5s total!)
export const DEFENSE_ANIM_SEC = 0.24; // Instant S-Craft Defense clear (<= 0.5s total!)
export const SWAP_ANIM_SEC = 0.085;
export const CRAFT_CUTIN_SEC = 0.28; // Snappy brief S-Craft flash

export type SpeedProfileId = 'solo' | 'pve_easy' | 'pve_normal' | 'pve_hard' | 'pvp';

export interface SpeedProfileConfig {
  baseSpeed: number;
  /** Seconds over which speed smoothly eases from baseSpeed to maxSpeed (S-curve, imperceptible ramp) */
  rampDurationSec: number;
  maxSpeed: number;
  /** Multiplier applied to periodic LINE UP intervals (lower = more intense pressure!) */
  lineUpPaceScale: number;
}

/**
 * Smooth S-curve fall speed & pressure escalation profiles:
 * Uses smoothstep(t / rampDurationSec) so speed glides upward imperceptibly with zero abrupt jumps.
 */
export const SPEED_PROFILES: Record<SpeedProfileId, SpeedProfileConfig> = {
  pve_easy: {
    baseSpeed: 1.15,
    rampDurationSec: 210,
    maxSpeed: 3.0,
    lineUpPaceScale: 1.15,
  },
  pve_normal: {
    baseSpeed: 1.45,
    rampDurationSec: 185,
    maxSpeed: 4.2,
    lineUpPaceScale: 0.96,
  },
  pve_hard: {
    baseSpeed: 1.9,
    rampDurationSec: 140,
    maxSpeed: 6.4,
    lineUpPaceScale: 0.76,
  },
  pvp: {
    baseSpeed: 1.6,
    rampDurationSec: 165,
    maxSpeed: 4.8,
    lineUpPaceScale: 0.88,
  },
  solo: {
    baseSpeed: 1.55,
    rampDurationSec: 175,
    maxSpeed: 4.5,
    lineUpPaceScale: 0.92,
  },
};

// Two strictly independent Natural LINE UP mechanisms:
// 1) Periodic automatic LINE UP: starts ~13-15s early game, escalates faster as match progresses
//    (and slows down slightly on very high boards), completely undisturbed by fast refill
// 2) Fast empty-row / sparse-board refill: <= 1.0s (0.85s) whenever a row is cleared / bottom 3 rows sparse
export const PERIODIC_LINEUP_MIN_SEC = 13.0;
export const PERIODIC_LINEUP_MAX_SEC = 21.0;
export const EMPTY_ROW_REFILL_SEC = 0.85;
export const FAST_REFILL_ROW_THRESHOLD = 4;

export type CharacterId = 'rean' | 'renne' | 'lloyd' | 'tio' | 'olivier' | 'roberts';

export interface CharacterProfile {
  id: CharacterId;
  name: string;
  title: string;
  accentColor: string;
  secondaryColor: string;
  hairColor: string;
  eyeColor: string;
  outfitColor: string;
}

export const CHARACTERS: Record<CharacterId, CharacterProfile> = {
  rean: {
    id: 'rean',
    name: '黎恩',
    title: '灰色骑士',
    accentColor: '#38bdf8',
    secondaryColor: '#e2e8f0',
    hairColor: '#2c3548',
    eyeColor: '#b967c7',
    outfitColor: '#e5e7eb',
  },
  renne: {
    id: 'renne',
    name: '玲',
    title: '歼灭天使',
    accentColor: '#c084fc',
    secondaryColor: '#f472b6',
    hairColor: '#c48fd8',
    eyeColor: '#eab308',
    outfitColor: '#e9d5ff',
  },
  lloyd: {
    id: 'lloyd',
    name: '罗伊德',
    title: '特务支援课',
    accentColor: '#3b82f6',
    secondaryColor: '#f97316',
    hairColor: '#5c4b43',
    eyeColor: '#60a5fa',
    outfitColor: '#f8fafc',
  },
  tio: {
    id: 'tio',
    name: '缇欧',
    title: '爱普斯泰恩财团',
    accentColor: '#22d3ee',
    secondaryColor: '#a5f3fc',
    hairColor: '#5eead4',
    eyeColor: '#22c55e',
    outfitColor: '#1e293b',
  },
  olivier: {
    id: 'olivier',
    name: '奥利维尔',
    title: '放荡皇子',
    accentColor: '#fb7185',
    secondaryColor: '#fde047',
    hairColor: '#f5d061',
    eyeColor: '#f59e0b',
    outfitColor: '#f8fafc',
  },
  roberts: {
    id: 'roberts',
    name: '罗伯兹主任',
    title: '导力网络主任',
    accentColor: '#fbbf24',
    secondaryColor: '#94a3b8',
    hairColor: '#475569',
    eyeColor: '#38bdf8',
    outfitColor: '#475569',
  },
};

export const CHARACTER_LIST: CharacterProfile[] = Object.values(CHARACTERS);

export interface AIPresetProfile {
  difficulty: 'easy' | 'normal' | 'hard';
  characterId: CharacterId;
  label: string;
  tag: string;
  description: string;
  speedProfile: SpeedProfileId;
}

export const AI_PRESETS: Record<'easy' | 'normal' | 'hard', AIPresetProfile> = {
  easy: {
    difficulty: 'easy',
    characterId: 'roberts',
    label: '罗伯兹主任',
    tag: '简单 EASY',
    description: '轻松热身节奏，落子偏慢且偶有失误，下落提速温和。',
    speedProfile: 'pve_easy',
  },
  normal: {
    difficulty: 'normal',
    characterId: 'olivier',
    label: '奥利维尔',
    tag: '普通 NORMAL',
    description: '华丽稳健的攻防节奏，会主动制造连锁并伺机反制。',
    speedProfile: 'pve_normal',
  },
  hard: {
    difficulty: 'hard',
    characterId: 'tio',
    label: '缇欧',
    tag: '困难 HARD',
    description: '财团级高精度演算，高速连锁、抢收 S 波姆与精准相杀压制。',
    speedProfile: 'pve_hard',
  },
};
