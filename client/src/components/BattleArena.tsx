import {
  AI_PRESETS,
  CHARACTERS,
  CRAFT_CUTIN_SEC,
  PomAI,
  PomGameEngine,
  type AIDifficulty,
  type BoardSnapshot,
  type CharacterId,
  type GameEvent,
  type GameStats,
} from '@pom/shared';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { soundEngine } from '../audio/SoundEngine';
import { InputController } from '../game/InputController';
import { PomCanvasRenderer } from '../renderer/CanvasRenderer';
import { CpGauge } from './CpGauge';
import { CraftCutIn, type CraftCutInData } from './CraftCutIn';
import { KeybindHint } from './KeybindHint';
import { ResultOverlay } from './ResultOverlay';

interface BattleArenaProps {
  playerCharacter: CharacterId;
  difficulty: AIDifficulty;
  onExit: () => void;
}

interface BattleHudState {
  p1Cp: number;
  p2Cp: number;
  p1Pending: number;
  p2Pending: number;
  elapsedSec: number;
  fallSpeed: number;
  winner: 'p1' | 'p2' | null;
  p1Stats: GameStats;
  p2Stats: GameStats;
}

const EMPTY_STATS: GameStats = {
  totalCleared: 0,
  spomCleared: 0,
  maxChain: 0,
  attacksSent: 0,
  linesSent: 0,
  defensesUsed: 0,
  linesDefended: 0,
  linesCanceled: 0,
  elapsedSec: 0,
};

/**
 * Dual split-screen Trails Pom! Pom! Party! PvE Battle Arena:
 * - Left: P1 NEXT (1x10) + P1 7x13 Board (with P1 character backdrop)
 * - Center: P1 CP Box, Match Telemetry/Controls, P2 CP Box, and `( P1 ) LINE UP ( P2 )` circles
 * - Right: P2 (AI) 7x13 Board (with AI character backdrop) + P2 NEXT (1x10)
 */
export const BattleArena: React.FC<BattleArenaProps> = ({
  playerCharacter,
  difficulty,
  onExit,
}) => {
  const preset = AI_PRESETS[difficulty];
  const aiCharacter = preset.characterId;
  const p1CharName = CHARACTERS[playerCharacter].name;
  const p2CharName = preset.label;

  const p1CanvasRef = useRef<HTMLCanvasElement | null>(null);
  const p2CanvasRef = useRef<HTMLCanvasElement | null>(null);

  const p1EngineRef = useRef<PomGameEngine | null>(null);
  const p2EngineRef = useRef<PomGameEngine | null>(null);
  const aiRef = useRef<PomAI | null>(null);
  const p1RendererRef = useRef<PomCanvasRenderer | null>(null);
  const p2RendererRef = useRef<PomCanvasRenderer | null>(null);
  const inputRef = useRef<InputController | null>(null);

  const pausedRef = useRef(false);
  const cutInTimerRef = useRef(0);
  const cutInIdRef = useRef(1);
  const finishedRef = useRef(false);

  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(soundEngine.isMuted());
  const [cutIn, setCutIn] = useState<CraftCutInData | null>(null);
  const [hud, setHud] = useState<BattleHudState>({
    p1Cp: 0,
    p2Cp: 0,
    p1Pending: 0,
    p2Pending: 0,
    elapsedSec: 0,
    fallSpeed: 1.65,
    winner: null,
    p1Stats: EMPTY_STATS,
    p2Stats: EMPTY_STATS,
  });

  const triggerCutIn = useCallback(
    (
      side: 'p1' | 'p2',
      kind: 'attack' | 'defense',
      level: number,
      canceledLines?: number
    ) => {
      cutInTimerRef.current = CRAFT_CUTIN_SEC;
      setCutIn({
        id: cutInIdRef.current++,
        characterId: side === 'p1' ? playerCharacter : aiCharacter,
        playerName: side === 'p1' ? 'PLAYER' : `AI (${preset.tag})`,
        kind,
        level,
        canceledLines,
      });
    },
    [playerCharacter, aiCharacter, preset.tag]
  );

  const syncHud = useCallback((s1: BoardSnapshot, s2: BoardSnapshot, fallSpeed: number) => {
    setHud((prev) => ({
      ...prev,
      p1Cp: s1.cp,
      p2Cp: s2.cp,
      p1Pending: s1.pendingLineUp,
      p2Pending: s2.pendingLineUp,
      elapsedSec: Math.max(s1.stats.elapsedSec, s2.stats.elapsedSec),
      fallSpeed,
      p1Stats: s1.stats,
      p2Stats: s2.stats,
    }));
  }, []);

  const startFreshMatch = useCallback(() => {
    const seed = Date.now();
    const p1 = p1EngineRef.current;
    const p2 = p2EngineRef.current;
    const ai = aiRef.current;
    if (!p1 || !p2 || !ai) return;

    p1.reset(seed, 4);
    p2.reset(seed, 4);
    ai.reset();
    p1.start();
    p2.start();

    pausedRef.current = false;
    finishedRef.current = false;
    cutInTimerRef.current = 0;
    setCutIn(null);
    setPaused(false);
    inputRef.current?.setEnabled(true);

    const s1 = p1.getSnapshot();
    const s2 = p2.getSnapshot();
    setHud({
      p1Cp: s1.cp,
      p2Cp: s2.cp,
      p1Pending: s1.pendingLineUp,
      p2Pending: s2.pendingLineUp,
      elapsedSec: 0,
      fallSpeed: p1.getCurrentFallSpeed(),
      winner: null,
      p1Stats: s1.stats,
      p2Stats: s2.stats,
    });
  }, []);

  const handleP1Attack = useCallback(() => {
    const p1 = p1EngineRef.current;
    const p2 = p2EngineRef.current;
    if (!p1 || !p2 || pausedRef.current || finishedRef.current || cutInTimerRef.current > 0) {
      return;
    }
    const lines = p1.triggerAttack();
    if (lines > 0) {
      p2.receiveAttack(lines);
    }
  }, []);

  const handleP1Defense = useCallback(() => {
    const p1 = p1EngineRef.current;
    if (!p1 || pausedRef.current || finishedRef.current || cutInTimerRef.current > 0) {
      return;
    }
    p1.triggerDefense();
  }, []);

  const togglePause = useCallback(() => {
    if (finishedRef.current) return;
    const next = !pausedRef.current;
    pausedRef.current = next;
    setPaused(next);
    inputRef.current?.setEnabled(!next);
  }, []);

  const toggleMute = useCallback(() => {
    setMuted(soundEngine.toggleMute());
  }, []);

  useEffect(() => {
    const c1 = p1CanvasRef.current;
    const c2 = p2CanvasRef.current;
    if (!c1 || !c2) return;

    const seed = Date.now();
    const p1Engine = new PomGameEngine({
      seed,
      initialRows: 4,
      speedProfile: preset.speedProfile,
    });
    const p2Engine = new PomGameEngine({
      seed,
      initialRows: 4,
      speedProfile: preset.speedProfile,
    });
    const ai = new PomAI(difficulty);

    p1Engine.start();
    p2Engine.start();

    p1EngineRef.current = p1Engine;
    p2EngineRef.current = p2Engine;
    aiRef.current = ai;

    // Responsive cell size so dual split-screen fits comfortably on standard 1280px+ screens
    const cellSize = window.innerWidth >= 1440 ? 35 : 31;

    const p1Renderer = new PomCanvasRenderer(c1, {
      cellSize,
      nextPosition: 'left',
      characterId: playerCharacter,
      cpBeamDirection: 'right',
    });
    const p2Renderer = new PomCanvasRenderer(c2, {
      cellSize,
      nextPosition: 'right',
      characterId: aiCharacter,
      cpBeamDirection: 'left',
    });

    p1RendererRef.current = p1Renderer;
    p2RendererRef.current = p2Renderer;

    const input = new InputController({
      onMoveLeft: () => {
        if (cutInTimerRef.current <= 0 && !finishedRef.current) p1Engine.moveLeft();
      },
      onMoveRight: () => {
        if (cutInTimerRef.current <= 0 && !finishedRef.current) p1Engine.moveRight();
      },
      onSwap: () => {
        if (cutInTimerRef.current <= 0 && !finishedRef.current) p1Engine.swap();
      },
      onSoftDropChange: (active) => p1Engine.setSoftDrop(active),
      onAttack: () => {
        if (cutInTimerRef.current <= 0 && !finishedRef.current) {
          const lines = p1Engine.triggerAttack();
          if (lines > 0) p2Engine.receiveAttack(lines);
        }
      },
      onDefense: () => {
        if (cutInTimerRef.current <= 0 && !finishedRef.current) {
          p1Engine.triggerDefense();
        }
      },
      onPause: () => togglePause(),
    });
    input.attach();
    inputRef.current = input;

    const processAudioAndCutIn = (side: 'p1' | 'p2', events: GameEvent[]) => {
      for (const ev of events) {
        if (side === 'p1') {
          if (ev.type === 'move') soundEngine.playMove();
          else if (ev.type === 'swap') soundEngine.playSwap();
          else if (ev.type === 'lock') soundEngine.playLock();
          else if (ev.type === 'clear') soundEngine.playClear(ev.chain, ev.spomCount > 0);
          else if (ev.type === 'line_up_added' && ev.source === 'attack') soundEngine.playWarning();
          else if (ev.type === 'attack_rise') soundEngine.playRise();
        } else {
          // Subtle audio feedback for opponent big chains & S-Pom clears
          if (ev.type === 'clear' && (ev.chain >= 2 || ev.spomCount > 0)) {
            soundEngine.playClear(ev.chain, ev.spomCount > 0);
          }
        }

        if (ev.type === 'attack_sent') {
          soundEngine.playAttack();
          triggerCutIn(side, 'attack', ev.lines);
        } else if (ev.type === 'defense_used') {
          soundEngine.playDefense();
          triggerCutIn(side, 'defense', ev.level, ev.canceledLines);
        }
      }
    };

    let rafId = 0;
    let lastTime = performance.now();
    let hudTimer = 0;

    const loop = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;

      if (!pausedRef.current && !finishedRef.current) {
        if (cutInTimerRef.current > 0) {
          // Brief dramatic Cut-in freeze-frame pausing BOTH boards!
          cutInTimerRef.current = Math.max(0, cutInTimerRef.current - dt);
          if (cutInTimerRef.current === 0) {
            setCutIn(null);
          }
          p1Renderer.render(p1Engine.getSnapshot(), dt * 0.25);
          p2Renderer.render(p2Engine.getSnapshot(), dt * 0.25);
        } else {
          input.update(dt);
          p1Engine.update(dt);

          // AI observes player's board state and drives P2 engine
          const p1SnapMid = p1Engine.getSnapshot();
          const aiAction = ai.update(dt, p2Engine, p1SnapMid);
          if (aiAction.attackSentLines > 0) {
            p1Engine.receiveAttack(aiAction.attackSentLines);
          }
          p2Engine.update(dt);

          const e1 = p1Engine.drainEvents();
          const e2 = p2Engine.drainEvents();
          const s1 = p1Engine.getSnapshot();
          const s2 = p2Engine.getSnapshot();

          if (e1.length > 0) {
            processAudioAndCutIn('p1', e1);
            p1Renderer.ingestEvents(e1, s1);
          }
          if (e2.length > 0) {
            processAudioAndCutIn('p2', e2);
            p2Renderer.ingestEvents(e2, s2);
          }

          p1Renderer.render(s1, dt);
          p2Renderer.render(s2, dt);

          // Victory / Defeat Check
          if (s1.phase === 'GAME_OVER' || s2.phase === 'GAME_OVER') {
            finishedRef.current = true;
            input.setEnabled(false);
            const winner: 'p1' | 'p2' = s2.phase === 'GAME_OVER' ? 'p1' : 'p2';
            if (winner === 'p1') soundEngine.playWin();
            else soundEngine.playLose();

            setHud({
              p1Cp: s1.cp,
              p2Cp: s2.cp,
              p1Pending: s1.pendingLineUp,
              p2Pending: s2.pendingLineUp,
              elapsedSec: Math.max(s1.stats.elapsedSec, s2.stats.elapsedSec),
              fallSpeed: p1Engine.getCurrentFallSpeed(),
              winner,
              p1Stats: s1.stats,
              p2Stats: s2.stats,
            });
          } else {
            hudTimer += dt;
            if (hudTimer >= 0.08 || e1.length > 0 || e2.length > 0) {
              hudTimer = 0;
              syncHud(s1, s2, p1Engine.getCurrentFallSpeed());
            }
          }
        }
      } else {
        input.pollPauseOnly();
        p1Renderer.render(p1Engine.getSnapshot(), 0);
        p2Renderer.render(p2Engine.getSnapshot(), 0);
      }

      rafId = requestAnimationFrame(loop);
    };

    syncHud(p1Engine.getSnapshot(), p2Engine.getSnapshot(), p1Engine.getCurrentFallSpeed());
    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      input.detach();
    };
  }, [difficulty, playerCharacter, aiCharacter, preset.speedProfile, syncHud, triggerCutIn]);

  const mins = Math.floor(hud.elapsedSec / 60);
  const secs = Math.floor(hud.elapsedSec % 60);
  const timerStr = `${mins}:${secs.toString().padStart(2, '0')}`;

  return (
    <div className="min-h-screen orbal-backdrop flex flex-col items-center justify-between px-3 py-2.5 gap-2.5">
      <CraftCutIn cutIn={cutIn} />

      {hud.winner && (
        <ResultOverlay
          winner={hud.winner}
          p1Name={`PLAYER (${p1CharName})`}
          p2Name={`AI · ${p2CharName}`}
          p1Char={playerCharacter}
          p2Char={aiCharacter}
          p1Stats={hud.p1Stats}
          p2Stats={hud.p2Stats}
          onRematch={startFreshMatch}
          onExit={onExit}
        />
      )}

      {/* Compact Top Control Bar */}
      <header className="w-full max-w-[1380px] orbal-panel rounded-xl px-4 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-2.5 h-2.5 rounded-full bg-cyan-400 shadow-[0_0_10px_#22d3ee]" />
          <span className="font-black text-sm sm:text-base tracking-wider text-cyan-100">
            POM! POM! PARTY!
          </span>
          <span className="px-2 py-0.5 rounded bg-cyan-500/20 border border-cyan-400/40 text-[11px] font-bold text-cyan-200">
            PvE · {preset.tag} · VS {p2CharName}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-mono text-cyan-300/90 px-2.5 py-1 rounded bg-slate-950/70 border border-cyan-500/30">
            TIME {timerStr} · SPD {hud.fallSpeed.toFixed(2)}x
          </span>
          <button
            type="button"
            onClick={togglePause}
            className="px-3 py-1 rounded-md text-xs font-semibold bg-cyan-950/80 hover:bg-cyan-900 border border-cyan-400/50 text-cyan-100 transition"
          >
            {paused ? '继续' : '暂停'}
          </button>
          <button
            type="button"
            onClick={startFreshMatch}
            className="px-3 py-1 rounded-md text-xs font-semibold bg-sky-950/80 hover:bg-sky-900 border border-sky-400/50 text-sky-100 transition"
          >
            重开
          </button>
          <button
            type="button"
            onClick={toggleMute}
            className="px-3 py-1 rounded-md text-xs font-semibold bg-slate-900/80 hover:bg-slate-800 border border-slate-600 text-slate-200 transition"
          >
            {muted ? '静音' : '音效'}
          </button>
          <button
            type="button"
            onClick={onExit}
            className="px-3 py-1 rounded-md text-xs font-semibold bg-rose-950/70 hover:bg-rose-900/80 border border-rose-500/50 text-rose-100 transition"
          >
            主菜单
          </button>
        </div>
      </header>

      {/* Main Split-Screen Versus Layout (matching Trails reference screenshot!) */}
      <main className="w-full max-w-[1380px] flex flex-col xl:flex-row items-center justify-center gap-3.5 relative">
        {/* Left: Player 1 Board (NEXT on Left) */}
        <div className="orbal-panel rounded-2xl p-2.5 flex flex-col items-center">
          <div className="w-full flex items-center justify-between px-2 mb-1 text-xs">
            <span className="font-black text-cyan-200 tracking-wider">
              P1 · {p1CharName}
            </span>
            <span className="text-[11px] text-slate-400">YOU</span>
          </div>
          <canvas ref={p1CanvasRef} className="block rounded-lg" />
        </div>

        {/* Center: Trails-style Dual CP Boxes + Bottom Dual LINE UP Indicator */}
        <section className="w-full xl:w-[238px] flex flex-col justify-between gap-4 self-stretch py-2">
          {/* Upper Center: P1 CP Box */}
          <div className="flex flex-col gap-2">
            <CpGauge
              label={`P1 · ${p1CharName}`}
              cp={hud.p1Cp}
              pendingLineUp={hud.p1Pending}
              compact
              onAttack={handleP1Attack}
              onDefense={handleP1Defense}
              disabled={paused || hud.winner !== null}
            />
          </div>

          {/* Center Emblem Divider */}
          <div className="hidden xl:flex flex-col items-center justify-center py-2">
            <div className="w-12 h-12 rounded-full border-2 border-cyan-400/60 bg-cyan-950/60 flex items-center justify-center shadow-[0_0_20px_rgba(56,189,248,0.3)]">
              <span className="text-sm font-black italic text-cyan-200">VS</span>
            </div>
          </div>

          {/* Lower Center: P2 AI CP Box */}
          <div className="flex flex-col gap-3">
            <CpGauge
              label={`AI · ${p2CharName}`}
              cp={hud.p2Cp}
              pendingLineUp={hud.p2Pending}
              compact
            />

            {/* Iconic Bottom Center Dual `( 0 )  LINE UP  ( 0 )` Widget! */}
            <div className="orbal-cp-box rounded-xl px-3 py-2.5 flex items-center justify-between gap-2">
              <div
                className={`w-11 h-11 rounded-full flex items-center justify-center text-lg font-black tabular-nums border-2 transition-all ${
                  hud.p1Pending > 0
                    ? 'bg-rose-500/30 border-rose-400 text-rose-100 shadow-[0_0_16px_rgba(244,63,94,0.65)] animate-pulse'
                    : 'bg-cyan-950/80 border-cyan-400/60 text-cyan-200'
                }`}
                title="己方待顶起 LINE UP 行数"
              >
                {hud.p1Pending}
              </div>

              <div className="text-center leading-tight">
                <div className="text-[11px] font-black tracking-widest text-cyan-200">
                  LINE
                </div>
                <div className="text-[11px] font-black tracking-widest text-cyan-400">
                  UP
                </div>
              </div>

              <div
                className={`w-11 h-11 rounded-full flex items-center justify-center text-lg font-black tabular-nums border-2 transition-all ${
                  hud.p2Pending > 0
                    ? 'bg-amber-500/30 border-amber-300 text-amber-100 shadow-[0_0_16px_rgba(251,191,36,0.65)] animate-pulse'
                    : 'bg-cyan-950/80 border-cyan-400/60 text-cyan-200'
                }`}
                title="对手待顶起 LINE UP 行数"
              >
                {hud.p2Pending}
              </div>
            </div>
          </div>
        </section>

        {/* Right: AI Opponent Board (NEXT on Right) */}
        <div className="orbal-panel rounded-2xl p-2.5 flex flex-col items-center">
          <div className="w-full flex items-center justify-between px-2 mb-1 text-xs">
            <span className="text-[11px] text-amber-300/90 font-semibold">
              {preset.tag}
            </span>
            <span className="font-black text-purple-200 tracking-wider">
              AI · {p2CharName}
            </span>
          </div>
          <canvas ref={p2CanvasRef} className="block rounded-lg" />
        </div>

        {/* Pause Overlay */}
        {paused && !hud.winner && (
          <div className="absolute inset-0 z-30 bg-slate-950/72 backdrop-blur-sm rounded-2xl flex flex-col items-center justify-center gap-3">
            <div className="text-3xl font-black tracking-widest text-cyan-200">
              PAUSED
            </div>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={togglePause}
                className="px-5 py-2 rounded-lg bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-black text-sm transition"
              >
                继续对战
              </button>
              <button
                type="button"
                onClick={onExit}
                className="px-5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-cyan-500/50 text-cyan-100 font-bold text-sm transition"
              >
                返回主菜单
              </button>
            </div>
          </div>
        )}
      </main>

      <footer className="w-full max-w-[1380px]">
        <KeybindHint />
      </footer>
    </div>
  );
};
