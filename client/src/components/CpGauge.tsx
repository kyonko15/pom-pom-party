import { CP_PER_LEVEL, MAX_CP } from '@pom/shared';
import React, { useEffect, useRef, useState } from 'react';

interface CpGaugeProps {
  label: string;
  cp: number;
  pendingLineUp?: number;
  compact?: boolean;
  onAttack?: () => void;
  onDefense?: () => void;
  disabled?: boolean;
}

/**
 * Trails-style CP Panel with smooth rolling numeric counter (especially satisfying
 * when S-Pom +100 CP energy beams hit the gauge!) and Priority Counter/Defense preview.
 */
export const CpGauge: React.FC<CpGaugeProps> = ({
  label,
  cp,
  pendingLineUp = 0,
  compact = false,
  onAttack,
  onDefense,
  disabled = false,
}) => {
  const [displayCp, setDisplayCp] = useState(cp);
  const displayRef = useRef(cp);
  const [flashBoost, setFlashBoost] = useState(false);

  useEffect(() => {
    if (cp === 0) {
      displayRef.current = 0;
      setDisplayCp(0);
      return;
    }

    if (cp - displayRef.current >= 50) {
      setFlashBoost(true);
      const t = window.setTimeout(() => setFlashBoost(false), 450);
      // Smoothly roll up
      let raf = 0;
      const step = () => {
        const diff = cp - displayRef.current;
        if (Math.abs(diff) <= 0.6) {
          displayRef.current = cp;
          setDisplayCp(cp);
          return;
        }
        const delta = Math.max(1.8, diff * 0.14);
        displayRef.current = Math.min(cp, displayRef.current + delta);
        setDisplayCp(Math.round(displayRef.current));
        raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
      return () => {
        window.clearTimeout(t);
        cancelAnimationFrame(raf);
      };
    }

    // Small smooth tick for normal clears / chains
    let raf = 0;
    const step = () => {
      const diff = cp - displayRef.current;
      if (Math.abs(diff) <= 0.5) {
        displayRef.current = cp;
        setDisplayCp(cp);
        return;
      }
      displayRef.current += diff > 0 ? Math.max(0.6, diff * 0.22) : Math.min(-0.6, diff * 0.25);
      setDisplayCp(Math.round(displayRef.current));
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [cp]);

  const craftLevel = Math.floor(cp / CP_PER_LEVEL);
  const subPercent = ((displayCp % CP_PER_LEVEL) / CP_PER_LEVEL) * 100;
  const totalPercent = Math.min(100, (displayCp / MAX_CP) * 100);
  const canCast = craftLevel >= 1 && !disabled;

  const cancelPreview = Math.min(craftLevel, pendingLineUp);
  const clearPreview = Math.max(0, craftLevel - cancelPreview);
  const defenseHint =
    craftLevel >= 1
      ? cancelPreview > 0 && clearPreview === 0
        ? `相杀 -${cancelPreview}`
        : cancelPreview > 0
        ? `杀${cancelPreview}/消${clearPreview}`
        : `消底 -${clearPreview}行`
      : '防御';

  return (
    <div
      className={`orbal-cp-box rounded-lg ${
        compact ? 'px-3 py-2.5' : 'px-4 py-3.5'
      } transition-all ${
        flashBoost ? 'ring-2 ring-white/90 shadow-[0_0_28px_rgba(255,255,255,0.7)]' : ''
      }`}
    >
      <div className="flex items-center justify-between gap-2 mb-1">
        <span className="text-[11px] font-semibold tracking-widest uppercase text-cyan-300/85">
          {label}
        </span>
        <span
          className={`text-[11px] font-bold px-1.5 py-0.5 rounded ${
            craftLevel >= 1
              ? 'bg-amber-400/20 text-amber-300 border border-amber-400/50 animate-pulse'
              : 'bg-slate-800/70 text-slate-400 border border-slate-700'
          }`}
        >
          S-CRAFT LV.{craftLevel}
        </span>
      </div>

      {/* Main Digital CP Readout */}
      <div className="flex items-baseline justify-end gap-1.5 mb-2">
        <span
          className={`${
            compact ? 'text-2xl' : 'text-3xl'
          } font-black tracking-tight tabular-nums transition-colors ${
            flashBoost
              ? 'text-white drop-shadow-[0_0_12px_rgba(255,255,255,0.95)]'
              : craftLevel >= 3
              ? 'text-amber-300 drop-shadow-[0_0_8px_rgba(251,191,36,0.7)]'
              : craftLevel >= 1
              ? 'text-cyan-200 drop-shadow-[0_0_8px_rgba(103,232,249,0.65)]'
              : 'text-cyan-300/75'
          }`}
        >
          {displayCp}
        </span>
        <span className="text-xs font-bold tracking-wider text-cyan-400">
          / {MAX_CP} CP
        </span>
      </div>

      {/* Segmented 100-CP Scale Bar (9 full 100-CP blocks) */}
      <div className="grid grid-cols-9 gap-0.5 mb-1.5" title="每满 100 CP 提升 1 档，发动后 CP 全部清零">
        {Array.from({ length: 9 }, (_, i) => {
          const filled = i < Math.floor(displayCp / CP_PER_LEVEL);
          const partial = i === Math.floor(displayCp / CP_PER_LEVEL);
          return (
            <div
              key={i}
              className="h-2 rounded-[2px] bg-slate-900/90 border border-cyan-500/30 overflow-hidden"
            >
              <div
                className={`h-full transition-all duration-75 ${
                  filled
                    ? i >= 4
                      ? 'bg-gradient-to-r from-amber-400 to-rose-400 shadow-[0_0_6px_rgba(251,191,36,0.8)]'
                      : 'bg-gradient-to-r from-cyan-400 to-sky-300 shadow-[0_0_6px_rgba(56,189,248,0.8)]'
                    : 'bg-cyan-500/60'
                }`}
                style={{
                  width: filled ? '100%' : partial ? `${subPercent}%` : '0%',
                }}
              />
            </div>
          );
        })}
      </div>

      <div className="h-1 w-full bg-slate-950/90 rounded-full overflow-hidden mb-2.5">
        <div
          className="h-full bg-gradient-to-r from-cyan-400 via-sky-300 to-amber-300 transition-all duration-75"
          style={{ width: `${totalPercent}%` }}
        />
      </div>

      {(onAttack || onDefense) && (
        <div className="grid grid-cols-2 gap-2">
          {onAttack && (
            <button
              type="button"
              disabled={!canCast}
              onClick={onAttack}
              className={`px-2 py-1.5 rounded text-xs font-bold tracking-wide transition-all border flex flex-col items-center ${
                canCast
                  ? 'bg-rose-500/20 hover:bg-rose-500/35 border-rose-400/70 text-rose-100 shadow-[0_0_12px_rgba(244,63,94,0.35)] cursor-pointer'
                  : 'bg-slate-900/50 border-slate-700/60 text-slate-500 cursor-not-allowed'
              }`}
            >
              <span>攻击 +{craftLevel || 1}行</span>
              <span className="text-[10px] opacity-75 font-normal">X / J / Q</span>
            </button>
          )}
          {onDefense && (
            <button
              type="button"
              disabled={!canCast}
              onClick={onDefense}
              className={`px-2 py-1.5 rounded text-xs font-bold tracking-wide transition-all border flex flex-col items-center ${
                canCast
                  ? pendingLineUp > 0
                    ? 'bg-amber-500/25 hover:bg-amber-500/40 border-amber-300 text-amber-100 shadow-[0_0_14px_rgba(251,191,36,0.45)] cursor-pointer animate-pulse'
                    : 'bg-emerald-500/20 hover:bg-emerald-500/35 border-emerald-400/70 text-emerald-100 shadow-[0_0_12px_rgba(16,185,129,0.35)] cursor-pointer'
                  : 'bg-slate-900/50 border-slate-700/60 text-slate-500 cursor-not-allowed'
              }`}
            >
              <span>{defenseHint}</span>
              <span className="text-[10px] opacity-75 font-normal">C / K / E</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
