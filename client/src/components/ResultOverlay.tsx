import type { CharacterId, GameStats } from '@pom/shared';
import { CHARACTERS } from '@pom/shared';
import React from 'react';
import { CharacterAvatarCanvas } from './CharacterAvatarCanvas';

interface ResultOverlayProps {
  winner: 'p1' | 'p2';
  p1Name: string;
  p2Name: string;
  p1Char: CharacterId;
  p2Char: CharacterId;
  p1Stats: GameStats;
  p2Stats: GameStats;
  reasonText?: string;
  onRematch: () => void;
  onExit: () => void;
  rematchLabel?: string;
}

export const ResultOverlay: React.FC<ResultOverlayProps> = ({
  winner,
  p1Name,
  p2Name,
  p1Char,
  p2Char,
  p1Stats,
  p2Stats,
  reasonText,
  onRematch,
  onExit,
  rematchLabel = '再来一局',
}) => {
  const isWin = winner === 'p1';
  const durationSec = Math.round(Math.max(p1Stats.elapsedSec, p2Stats.elapsedSec));
  const mins = Math.floor(durationSec / 60);
  const secs = durationSec % 60;
  const timeStr = `${mins}:${secs.toString().padStart(2, '0')}`;

  return (
    <div className="fixed inset-0 z-40 bg-slate-950/78 backdrop-blur-md flex items-center justify-center p-4">
      <div className="orbal-panel rounded-2xl max-w-2xl w-full p-6 border-2 border-cyan-400/60 shadow-[0_0_48px_rgba(14,165,233,0.3)]">
        {/* Outcome Banner */}
        <div className="text-center mb-5">
          <div
            className={`text-4xl sm:text-5xl font-black tracking-widest italic ${
              isWin
                ? 'text-cyan-300 drop-shadow-[0_0_20px_rgba(34,211,238,0.85)]'
                : 'text-rose-400 drop-shadow-[0_0_20px_rgba(244,63,94,0.85)]'
            }`}
          >
            {isWin ? 'VICTORY!' : 'DEFEAT'}
          </div>
          <p className="text-xs text-slate-300 mt-1.5">
            {reasonText ??
              (isWin
                ? `${p1Name} 突破防线，取得导力对局胜利！（用时 ${timeStr}）`
                : `${p2Name} 赢得了本局对决！（用时 ${timeStr}）`)}
          </p>
        </div>

        {/* Side-by-side Player Comparison */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 mb-6">
          <PlayerResultCard
            title={p1Name}
            characterId={p1Char}
            stats={p1Stats}
            isWinner={winner === 'p1'}
          />
          <PlayerResultCard
            title={p2Name}
            characterId={p2Char}
            stats={p2Stats}
            isWinner={winner === 'p2'}
          />
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onRematch}
            className="px-6 py-2.5 rounded-lg bg-gradient-to-r from-cyan-400 to-sky-400 hover:from-cyan-300 hover:to-sky-300 text-slate-950 font-black text-sm tracking-wider transition shadow-[0_0_20px_rgba(34,211,238,0.45)]"
          >
            {rematchLabel}
          </button>
          <button
            type="button"
            onClick={onExit}
            className="px-6 py-2.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-cyan-500/40 text-cyan-100 font-bold text-sm tracking-wider transition"
          >
            返回主菜单
          </button>
        </div>
      </div>
    </div>
  );
};

const PlayerResultCard: React.FC<{
  title: string;
  characterId: CharacterId;
  stats: GameStats;
  isWinner: boolean;
}> = ({ title, characterId, stats, isWinner }) => {
  const ch = CHARACTERS[characterId];
  return (
    <div
      className={`rounded-xl p-3.5 border ${
        isWinner
          ? 'bg-cyan-950/55 border-cyan-300/70 shadow-[0_0_18px_rgba(34,211,238,0.2)]'
          : 'bg-slate-950/65 border-slate-700/70'
      }`}
    >
      <div className="flex items-center gap-2.5 mb-3">
        <CharacterAvatarCanvas characterId={characterId} size={46} />
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="font-black text-sm text-white truncate">{title}</span>
            {isWinner && (
              <span className="px-1.5 py-0.5 rounded bg-amber-400/25 border border-amber-300 text-amber-200 text-[10px] font-black">
                WIN
              </span>
            )}
          </div>
          <div className="text-[11px] text-cyan-300/80">{ch.name} · {ch.title}</div>
        </div>
      </div>

      <div className="space-y-1.5 text-xs">
        <Row label="总消除波姆" value={stats.totalCleared} />
        <Row label="最大连锁" value={`${stats.maxChain} Chain`} highlight="text-amber-300" />
        <Row label="消除闪耀波姆" value={stats.spomCleared} highlight="text-yellow-300" />
        <Row label="战技攻击行数" value={stats.linesSent} highlight="text-rose-300" />
        <Row
          label="防御相杀 / 消底行"
          value={`${stats.linesCanceled} / ${stats.linesDefended}`}
          highlight="text-emerald-300"
        />
      </div>
    </div>
  );
};

const Row: React.FC<{ label: string; value: string | number; highlight?: string }> = ({
  label,
  value,
  highlight = 'text-slate-100',
}) => (
  <div className="flex items-center justify-between bg-slate-900/55 rounded px-2.5 py-1">
    <span className="text-slate-400">{label}</span>
    <span className={`font-bold tabular-nums ${highlight}`}>{value}</span>
  </div>
);
