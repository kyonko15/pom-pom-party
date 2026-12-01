import { CHARACTERS, type CharacterId } from '@pom/shared';
import React, { useEffect, useRef } from 'react';
import { drawCharacterBackdrop } from '../renderer/characterPainter';

export interface CraftCutInData {
  id: number;
  characterId: CharacterId;
  playerName: string;
  kind: 'attack' | 'defense';
  level: number;
  canceledLines?: number;
}

interface CraftCutInProps {
  cutIn: CraftCutInData | null;
}

/**
 * Clean, sharp Trails Orbal-style S-Craft Cut-in banner (no cheesy skill names/quotes!)
 * displayed during the brief freeze-frame pause when casting Attack or Defense.
 */
export const CraftCutIn: React.FC<CraftCutInProps> = ({ cutIn }) => {
  const portraitCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!cutIn || !portraitCanvasRef.current) return;
    const canvas = portraitCanvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = 116;
    const h = 96;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    drawCharacterBackdrop(ctx, cutIn.characterId, w / 2, h / 2 + 4, 46, 0, 0);
  }, [cutIn]);

  if (!cutIn) return null;

  const char = CHARACTERS[cutIn.characterId] ?? CHARACTERS.rean;
  const isAttack = cutIn.kind === 'attack';
  const headline = isAttack
    ? `ATTACK  +${cutIn.level} LINE`
    : cutIn.canceledLines && cutIn.canceledLines > 0
    ? `COUNTER  -${cutIn.level} LV`
    : `DEFENSE  -${cutIn.level} LINE`;

  return (
    <div className="fixed inset-0 z-50 pointer-events-none flex items-center justify-center overflow-hidden">
      <div className="absolute inset-0 bg-slate-950/30" />

      <div
        className={`relative w-full max-w-3xl mx-4 py-2.5 px-6 flex items-center justify-between gap-5 border-y-2 shadow-2xl transform -skew-x-6 ${
          isAttack
            ? 'bg-gradient-to-r from-rose-950/95 via-slate-950/92 to-rose-900/90 border-rose-400 shadow-[0_0_38px_rgba(244,63,94,0.6)]'
            : 'bg-gradient-to-r from-emerald-950/95 via-slate-950/92 to-cyan-900/90 border-cyan-300 shadow-[0_0_38px_rgba(34,211,238,0.6)]'
        }`}
      >
        <div className="flex items-center gap-4 skew-x-6">
          <div className="relative rounded-full overflow-hidden border-2 border-white/60 bg-slate-900/80 shadow-lg">
            <canvas
              ref={portraitCanvasRef}
              style={{ width: 116, height: 96 }}
              className="block"
            />
          </div>

          <div>
            <div className="flex items-center gap-2 mb-1">
              <span
                className={`px-2 py-0.5 rounded text-[11px] font-black tracking-widest uppercase ${
                  isAttack
                    ? 'bg-rose-500 text-white'
                    : 'bg-emerald-400 text-slate-950'
                }`}
              >
                S-CRAFT
              </span>
              <span className="text-xs font-semibold text-slate-300">
                {cutIn.playerName} · {char.name}
              </span>
            </div>
            <div className="text-2xl sm:text-3xl font-black tracking-wider text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)]">
              {headline}
            </div>
          </div>
        </div>

        <div className="hidden sm:flex flex-col items-end skew-x-6 pr-2">
          <span
            className={`text-4xl font-black italic tracking-tighter ${
              isAttack ? 'text-rose-300' : 'text-cyan-200'
            }`}
          >
            LV.{cutIn.level}
          </span>
        </div>
      </div>
    </div>
  );
};
