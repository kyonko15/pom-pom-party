import {
  CHARACTER_LIST,
  CRAFT_CUTIN_SEC,
  MAIN_ROWS,
  PomGameEngine,
  type BoardSnapshot,
  type CharacterId,
  type GameEvent,
} from '@pom/shared';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { soundEngine } from '../audio/SoundEngine';
import { InputController } from '../game/InputController';
import { PomCanvasRenderer } from '../renderer/CanvasRenderer';
import { CpGauge } from './CpGauge';
import { CraftCutIn, type CraftCutInData } from './CraftCutIn';
import { KeybindHint } from './KeybindHint';

interface SoloPracticeViewProps {
  initialCharacter?: CharacterId;
  onExit?: () => void;
}

export const SoloPracticeView: React.FC<SoloPracticeViewProps> = ({
  initialCharacter = 'rean',
  onExit,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<PomGameEngine | null>(null);
  const rendererRef = useRef<PomCanvasRenderer | null>(null);
  const inputRef = useRef<InputController | null>(null);
  const pausedRef = useRef(false);
  const cutInTimerRef = useRef(0);
  const cutInIdRef = useRef(1);

  const [characterId, setCharacterId] = useState<CharacterId>(initialCharacter);
  const characterIdRef = useRef<CharacterId>(initialCharacter);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(soundEngine.isMuted());
  const [cutIn, setCutIn] = useState<CraftCutInData | null>(null);

  const [hud, setHud] = useState<{
    cp: number;
    phase: BoardSnapshot['phase'];
    pendingLineUp: number;
    lineUpBufferTimer: number;
    nextNaturalEtaSec: number;
    centerColHeight: number;
    totalCleared: number;
    spomCleared: number;
    maxChain: number;
    linesSent: number;
    linesDefended: number;
    linesCanceled: number;
  }>({
    cp: 0,
    phase: 'STARTING',
    pendingLineUp: 0,
    lineUpBufferTimer: 0,
    nextNaturalEtaSec: 15,
    centerColHeight: 4,
    totalCleared: 0,
    spomCleared: 0,
    maxChain: 0,
    linesSent: 0,
    linesDefended: 0,
    linesCanceled: 0,
  });

  const triggerCutIn = useCallback(
    (kind: 'attack' | 'defense', level: number, canceledLines?: number) => {
      cutInTimerRef.current = CRAFT_CUTIN_SEC;
      setCutIn({
        id: cutInIdRef.current++,
        characterId: characterIdRef.current,
        playerName: 'PLAYER 1',
        kind,
        level,
        canceledLines,
      });
    },
    []
  );

  const handleEngineEvents = useCallback(
    (events: GameEvent[]) => {
      for (const ev of events) {
        switch (ev.type) {
          case 'move':
            soundEngine.playMove();
            break;
          case 'swap':
            soundEngine.playSwap();
            break;
          case 'lock':
            soundEngine.playLock();
            break;
          case 'clear':
            soundEngine.playClear(ev.chain, ev.spomCount > 0);
            break;
          case 'attack_sent':
            soundEngine.playAttack();
            triggerCutIn('attack', ev.lines);
            break;
          case 'line_up_added':
            if (ev.source === 'attack') {
              soundEngine.playWarning();
            }
            break;
          case 'attack_rise':
            soundEngine.playRise();
            break;
          case 'defense_used':
            soundEngine.playDefense();
            triggerCutIn('defense', ev.level, ev.canceledLines);
            break;
          case 'game_over':
            soundEngine.playLose();
            break;
        }
      }
    },
    [triggerCutIn]
  );

  const syncHudFromSnapshot = useCallback((snap: BoardSnapshot) => {
    setHud({
      cp: snap.cp,
      phase: snap.phase,
      pendingLineUp: snap.pendingLineUp,
      lineUpBufferTimer: snap.lineUpBufferTimer,
      nextNaturalEtaSec: snap.nextNaturalEtaSec,
      centerColHeight: snap.centerColHeight,
      totalCleared: snap.stats.totalCleared,
      spomCleared: snap.stats.spomCleared,
      maxChain: snap.stats.maxChain,
      linesSent: snap.stats.linesSent,
      linesDefended: snap.stats.linesDefended,
      linesCanceled: snap.stats.linesCanceled,
    });
  }, []);

  const triggerAttack = useCallback(() => {
    const engine = engineRef.current;
    if (!engine || pausedRef.current || cutInTimerRef.current > 0) return;
    engine.triggerAttack();
  }, []);

  const triggerDefense = useCallback(() => {
    const engine = engineRef.current;
    if (!engine || pausedRef.current || cutInTimerRef.current > 0) return;
    engine.triggerDefense();
  }, []);

  const resetGame = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.reset(Date.now(), 4);
    engine.start();
    pausedRef.current = false;
    cutInTimerRef.current = 0;
    setCutIn(null);
    setPaused(false);
    inputRef.current?.setEnabled(true);
    syncHudFromSnapshot(engine.getSnapshot());
  }, [syncHudFromSnapshot]);

  const togglePause = useCallback(() => {
    const next = !pausedRef.current;
    pausedRef.current = next;
    setPaused(next);
    inputRef.current?.setEnabled(!next);
  }, []);

  const toggleMute = useCallback(() => {
    setMuted(soundEngine.toggleMute());
  }, []);

  const simulateIncomingAttack = useCallback((lines: number) => {
    const engine = engineRef.current;
    if (!engine || pausedRef.current) return;
    engine.receiveAttack(lines);
  }, []);

  const addPracticeCp = useCallback(
    (amount: number) => {
      const engine = engineRef.current;
      if (!engine) return;
      engine.addDebugCp(amount);
      syncHudFromSnapshot(engine.getSnapshot());
    },
    [syncHudFromSnapshot]
  );

  useEffect(() => {
    characterIdRef.current = characterId;
    rendererRef.current?.setCharacter(characterId);
  }, [characterId]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = new PomGameEngine({ seed: Date.now(), initialRows: 4 });
    engine.start();
    engineRef.current = engine;

    const renderer = new PomCanvasRenderer(canvas, {
      cellSize: 36,
      nextPosition: 'right',
      characterId,
    });
    rendererRef.current = renderer;

    const input = new InputController({
      onMoveLeft: () => {
        if (cutInTimerRef.current <= 0) engine.moveLeft();
      },
      onMoveRight: () => {
        if (cutInTimerRef.current <= 0) engine.moveRight();
      },
      onSwap: () => {
        if (cutInTimerRef.current <= 0) engine.swap();
      },
      onSoftDropChange: (active) => engine.setSoftDrop(active),
      onAttack: () => {
        if (cutInTimerRef.current <= 0) engine.triggerAttack();
      },
      onDefense: () => {
        if (cutInTimerRef.current <= 0) engine.triggerDefense();
      },
      onPause: () => togglePause(),
    });
    input.attach();
    inputRef.current = input;

    let rafId = 0;
    let lastTime = performance.now();
    let hudTimer = 0;

    const loop = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;

      if (!pausedRef.current) {
        if (cutInTimerRef.current > 0) {
          // Brief Cut-in freeze-frame pause while S-Craft banner plays!
          cutInTimerRef.current = Math.max(0, cutInTimerRef.current - dt);
          if (cutInTimerRef.current === 0) {
            setCutIn(null);
          }
          renderer.render(engine.getSnapshot(), dt * 0.25);
        } else {
          input.update(dt);
          engine.update(dt);
          const events = engine.drainEvents();
          const snap = engine.getSnapshot();
          if (events.length > 0) {
            handleEngineEvents(events);
            renderer.ingestEvents(events, snap);
            syncHudFromSnapshot(snap);
          }
          renderer.render(snap, dt);

          hudTimer += dt;
          if (hudTimer >= 0.1) {
            hudTimer = 0;
            syncHudFromSnapshot(snap);
          }
        }
      } else {
        input.pollPauseOnly();
        renderer.render(engine.getSnapshot(), 0);
      }

      rafId = requestAnimationFrame(loop);
    };

    syncHudFromSnapshot(engine.getSnapshot());
    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      input.detach();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="min-h-screen orbal-backdrop flex flex-col items-center justify-between px-4 py-3 gap-3">
      <CraftCutIn cutIn={cutIn} />

      {/* Top Orbal Header */}
      <header className="w-full max-w-5xl orbal-panel rounded-xl px-5 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-2.5 h-2.5 rounded-full bg-cyan-400 shadow-[0_0_10px_#22d3ee]" />
          <div>
            <h1 className="text-base sm:text-lg font-black tracking-wider text-cyan-100">
              POM! POM! PARTY!{' '}
              <span className="text-xs font-semibold text-cyan-400/90 ml-1">
                阶段 1 · 原版规则精校单人版
              </span>
            </h1>
            <p className="text-[11px] text-slate-400">
              7×13 主棋盘 + 1×2 烟囱 + 开局 4 行 + 精准 CP (+1 / 连锁阶梯 / S波姆+100) + 自然 LINE UP + 优先相杀
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={togglePause}
            className="px-3 py-1.5 rounded-md text-xs font-semibold bg-cyan-950/80 hover:bg-cyan-900/80 border border-cyan-400/50 text-cyan-100 transition"
          >
            {paused ? '继续' : '暂停'}
          </button>
          <button
            type="button"
            onClick={resetGame}
            className="px-3 py-1.5 rounded-md text-xs font-semibold bg-sky-950/80 hover:bg-sky-900/80 border border-sky-400/50 text-sky-100 transition"
          >
            重新开始
          </button>
          <button
            type="button"
            onClick={toggleMute}
            className="px-3 py-1.5 rounded-md text-xs font-semibold bg-slate-900/80 hover:bg-slate-800 border border-slate-600 text-slate-200 transition"
          >
            {muted ? '音效：关' : '音效：开'}
          </button>
          {onExit && (
            <button
              type="button"
              onClick={onExit}
              className="px-3 py-1.5 rounded-md text-xs font-semibold bg-rose-950/70 hover:bg-rose-900/80 border border-rose-500/50 text-rose-100 transition"
            >
              返回主菜单
            </button>
          )}
        </div>
      </header>

      {/* Main Arena */}
      <main className="w-full max-w-5xl flex flex-col lg:flex-row items-center lg:items-start justify-center gap-5">
        <div className="relative orbal-panel rounded-2xl p-3 flex items-center justify-center">
          <canvas ref={canvasRef} className="block rounded-lg" />

          {paused && hud.phase !== 'GAME_OVER' && (
            <div className="absolute inset-0 bg-slate-950/70 backdrop-blur-sm rounded-2xl flex flex-col items-center justify-center gap-3">
              <div className="text-2xl font-black tracking-widest text-cyan-200">
                PAUSED
              </div>
              <button
                type="button"
                onClick={togglePause}
                className="px-5 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-sm transition"
              >
                继续游戏
              </button>
            </div>
          )}

          {hud.phase === 'GAME_OVER' && (
            <div className="absolute inset-0 bg-slate-950/75 backdrop-blur-sm rounded-2xl flex flex-col items-center justify-center gap-3 px-6 text-center">
              <div className="text-3xl font-black tracking-widest text-rose-400 drop-shadow-[0_0_12px_rgba(244,63,94,0.65)]">
                GAME OVER
              </div>
              <p className="text-xs text-slate-300">
                中央第 4 列超过第 13 行进入烟囱！本次消除 {hud.totalCleared} 个波姆，最大连锁 {hud.maxChain} Chain。
              </p>
              <button
                type="button"
                onClick={resetGame}
                className="px-5 py-2 rounded-lg bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-bold text-sm transition shadow-[0_0_16px_rgba(34,211,238,0.45)]"
              >
                再来一局
              </button>
            </div>
          )}
        </div>

        {/* Right Side Controls & Telemetry */}
        <aside className="w-full max-w-sm flex flex-col gap-3.5">
          <CpGauge
            label="PLAYER CP"
            cp={hud.cp}
            pendingLineUp={hud.pendingLineUp}
            onAttack={triggerAttack}
            onDefense={triggerDefense}
            disabled={hud.phase === 'GAME_OVER' || paused}
          />

          {/* LINE UP & Board Telemetry */}
          <div className="orbal-panel rounded-xl p-3.5">
            <div className="flex items-center justify-between mb-2.5">
              <span className="text-xs font-bold tracking-wider text-cyan-300 uppercase">
                对战与自然 LINE UP 监控
              </span>
              <div className="flex items-center gap-1.5 text-xs">
                <span className="text-slate-400">LINE UP</span>
                <span
                  className={`inline-flex items-center justify-center min-w-[28px] h-6 px-1.5 rounded-full font-black border ${
                    hud.pendingLineUp > 0
                      ? 'bg-rose-500/30 border-rose-400 text-rose-200 animate-pulse'
                      : 'bg-cyan-950/80 border-cyan-500/40 text-cyan-200'
                  }`}
                >
                  {hud.pendingLineUp}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <StatTile label="总消除波姆" value={hud.totalCleared} />
              <StatTile label="最大连锁" value={`${hud.maxChain} Chain`} accent="text-amber-300" />
              <StatTile label="消除 S波姆" value={hud.spomCleared} accent="text-yellow-300" />
              <StatTile
                label="中央列高度"
                value={`${hud.centerColHeight} / ${MAIN_ROWS}`}
                accent={hud.centerColHeight >= 10 ? 'text-rose-400' : 'text-cyan-200'}
              />
              <StatTile
                label="下次自然涨行"
                value={`${Math.ceil(hud.nextNaturalEtaSec)}s`}
                accent="text-sky-300"
              />
              <StatTile
                label="相杀 / 消底行"
                value={`${hud.linesCanceled} / ${hud.linesDefended}`}
                accent="text-emerald-300"
              />
            </div>
          </div>

          {/* Dynamic Character Portrait Selector */}
          <div className="orbal-panel rounded-xl p-3.5">
            <div className="text-xs font-bold tracking-wider text-cyan-300 uppercase mb-2">
              棋盘角色立绘切换（含 Cut-in 台词）
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {CHARACTER_LIST.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => setCharacterId(ch.id)}
                  className={`px-2 py-1.5 rounded-md text-xs font-semibold border transition ${
                    characterId === ch.id
                      ? 'bg-cyan-500/25 border-cyan-300 text-cyan-100 shadow-[0_0_10px_rgba(34,211,238,0.3)]'
                      : 'bg-slate-900/60 border-slate-700/70 text-slate-300 hover:border-cyan-500/40'
                  }`}
                >
                  {ch.name}
                </button>
              ))}
            </div>
          </div>

          {/* Verification Tools */}
          <div className="orbal-panel rounded-xl p-3.5">
            <div className="text-xs font-bold tracking-wider text-amber-300 uppercase mb-2">
              机制验证工具（测试相杀 / Cut-in）
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => simulateIncomingAttack(2)}
                className="px-2.5 py-1.5 rounded bg-rose-950/70 hover:bg-rose-900/80 border border-rose-500/50 text-rose-200 text-xs font-semibold transition"
              >
                模拟对手攻击 +2
              </button>
              <button
                type="button"
                onClick={() => simulateIncomingAttack(4)}
                className="px-2.5 py-1.5 rounded bg-rose-950/70 hover:bg-rose-900/80 border border-rose-500/50 text-rose-200 text-xs font-semibold transition"
              >
                模拟对手攻击 +4
              </button>
              <button
                type="button"
                onClick={() => addPracticeCp(100)}
                className="px-2.5 py-1.5 rounded bg-amber-950/70 hover:bg-amber-900/80 border border-amber-500/50 text-amber-200 text-xs font-semibold transition"
              >
                快速充能 +100 CP
              </button>
              <button
                type="button"
                onClick={() => addPracticeCp(300)}
                className="px-2.5 py-1.5 rounded bg-amber-950/70 hover:bg-amber-900/80 border border-amber-500/50 text-amber-200 text-xs font-semibold transition"
              >
                快速充能 +300 CP
              </button>
            </div>
            <p className="mt-2 text-[11px] text-slate-400 leading-relaxed">
              提示：点击「模拟对手攻击 +4」后趁 1.5 秒缓冲期按防御键（C/K/E），即可直观体验“优先相杀抵消”与 S-Craft 特写！
            </p>
          </div>
        </aside>
      </main>

      <footer className="w-full max-w-5xl">
        <KeybindHint />
      </footer>
    </div>
  );
};

const StatTile: React.FC<{
  label: string;
  value: string | number;
  accent?: string;
}> = ({ label, value, accent = 'text-slate-100' }) => (
  <div className="bg-slate-950/55 border border-cyan-500/20 rounded-lg px-2.5 py-1.5 flex items-center justify-between">
    <span className="text-slate-400">{label}</span>
    <span className={`font-bold tabular-nums ${accent}`}>{value}</span>
  </div>
);
