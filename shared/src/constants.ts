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

export type SpeedProfileId =
  | 'solo'
  | 'pve_novice'
  | 'pve_easy'
  | 'pve_casual'
  | 'pve_normal'
  | 'pve_advanced'
  | 'pve_expert'
  | 'pve_hard'
  | 'pve_nightmare'
  | 'pvp';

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
  pve_novice: {
    baseSpeed: 1.1,
    rampDurationSec: 225,
    maxSpeed: 2.6,
    lineUpPaceScale: 1.22,
  },
  pve_easy: {
    baseSpeed: 1.22,
    rampDurationSec: 210,
    maxSpeed: 3.1,
    lineUpPaceScale: 1.12,
  },
  pve_casual: {
    baseSpeed: 1.35,
    rampDurationSec: 195,
    maxSpeed: 3.65,
    lineUpPaceScale: 1.04,
  },
  pve_normal: {
    baseSpeed: 1.48,
    rampDurationSec: 185,
    maxSpeed: 4.25,
    lineUpPaceScale: 0.96,
  },
  pve_advanced: {
    baseSpeed: 1.62,
    rampDurationSec: 170,
    maxSpeed: 4.9,
    lineUpPaceScale: 0.89,
  },
  pve_expert: {
    baseSpeed: 1.74,
    rampDurationSec: 158,
    maxSpeed: 5.5,
    lineUpPaceScale: 0.83,
  },
  pve_hard: {
    baseSpeed: 1.85,
    rampDurationSec: 148,
    maxSpeed: 6.05,
    lineUpPaceScale: 0.78,
  },
  pve_nightmare: {
    baseSpeed: 1.95,
    rampDurationSec: 135,
    maxSpeed: 6.6,
    lineUpPaceScale: 0.74,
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

export type CharacterId =
  | 'rean'
  | 'alisa'
  | 'altina'
  | 'elie'
  | 'lloyd'
  | 'tio'
  | 'renne'
  | 'olivier'
  | 'roberts';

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
  alisa: {
    id: 'alisa',
    name: '亚莉莎',
    title: '莱恩福尔特',
    accentColor: '#f43f5e',
    secondaryColor: '#fde047',
    hairColor: '#f6d365',
    eyeColor: '#d97706',
    outfitColor: '#fff1f2',
  },
  altina: {
    id: 'altina',
    name: '亚尔缇娜',
    title: '黑兔',
    accentColor: '#818cf8',
    secondaryColor: '#38bdf8',
    hairColor: '#e2e8f0',
    eyeColor: '#ef4444',
    outfitColor: '#1e1b4b',
  },
  elie: {
    id: 'elie',
    name: '艾莉',
    title: '特务支援课',
    accentColor: '#34d399',
    secondaryColor: '#fef08a',
    hairColor: '#f3cf7a',
    eyeColor: '#10b981',
    outfitColor: '#f8fafc',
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
  difficulty:
    | 'novice'
    | 'easy'
    | 'casual'
    | 'normal'
    | 'advanced'
    | 'expert'
    | 'hard'
    | 'nightmare';
  level: number;
  characterId: CharacterId;
  label: string;
  tag: string;
  description: string;
  speedProfile: SpeedProfileId;
}

export const AI_DIFFICULTY_ORDER: readonly AIPresetProfile['difficulty'][] = [
  'novice',
  'easy',
  'casual',
  'normal',
  'advanced',
  'expert',
  'hard',
  'nightmare',
] as const;

export const AI_PRESETS: Record<AIPresetProfile['difficulty'], AIPresetProfile> = {
  novice: {
    difficulty: 'novice',
    level: 1,
    characterId: 'roberts',
    label: '罗伯兹主任',
    tag: 'LV.1 入门',
    description: '超轻松热身，落子缓慢且常有失误，适合熟悉规则。',
    speedProfile: 'pve_novice',
  },
  easy: {
    difficulty: 'easy',
    level: 2,
    characterId: 'elie',
    label: '艾莉',
    tag: 'LV.2 简单',
    description: '温柔稳健的支援课节奏，会做基础三消与少量防御。',
    speedProfile: 'pve_easy',
  },
  casual: {
    difficulty: 'casual',
    level: 3,
    characterId: 'alisa',
    label: '亚莉莎',
    tag: 'LV.3 轻度',
    description: '莱恩福尔特轻快打法，开始尝试连击与适度施压。',
    speedProfile: 'pve_casual',
  },
  normal: {
    difficulty: 'normal',
    level: 4,
    characterId: 'olivier',
    label: '奥利维尔',
    tag: 'LV.4 普通',
    description: '节奏舒展优雅，擅长适时连锁与 3~4 档攻防。',
    speedProfile: 'pve_normal',
  },
  advanced: {
    difficulty: 'advanced',
    level: 5,
    characterId: 'rean',
    label: '黎恩',
    tag: 'LV.5 进阶',
    description: '攻守均衡，下落提速加快，善用 4~5 档瞬发施压。',
    speedProfile: 'pve_advanced',
  },
  expert: {
    difficulty: 'expert',
    level: 6,
    characterId: 'altina',
    label: '亚尔缇娜',
    tag: 'LV.6 高阶',
    description: '黑兔战术演算：精准控高、高速连击并主动抢收 S 波姆。',
    speedProfile: 'pve_expert',
  },
  hard: {
    difficulty: 'hard',
    level: 7,
    characterId: 'renne',
    label: '玲',
    tag: 'LV.7 困难',
    description: '凌厉高压打法，高速连锁、抢收 S 波姆与精准斩杀。',
    speedProfile: 'pve_hard',
  },
  nightmare: {
    difficulty: 'nightmare',
    level: 8,
    characterId: 'tio',
    label: '缇欧',
    tag: 'LV.8 噩梦',
    description: '财团最高算力 Boss：零失误极速运算、5~7 档核爆与瞬间相杀。',
    speedProfile: 'pve_nightmare',
  },
};
