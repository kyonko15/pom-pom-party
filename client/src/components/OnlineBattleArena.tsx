import {
  CHARACTERS,
  CRAFT_CUTIN_SEC,
  PomGameEngine,
  type BoardSnapshot,
  type GameEvent,
  type GameStats,
  type MatchEndedPayload,
  type MatchStartPayload,
  type RoomStatePayload,
} from '@pom/shared';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { soundEngine } from '../audio/SoundEngine';
import { InputController } from '../game/InputController';
import { connectSocket } from '../net/socketClient';
import { PomCanvasRenderer } from '../renderer/CanvasRenderer';
import { CpGauge } from './CpGauge';
import { CraftCutIn, type CraftCutInData } from './CraftCutIn';
import { KeybindHint } from './KeybindHint';
import { ResultOverlay } from './ResultOverlay';

interface OnlineBattleArenaProps {
  match: MatchStartPayload;
  myPlayerId: string;
  onNextMatch: (nextMatch: MatchStartPayload) => void;
  onReturnToLobby: (latestRoomState: RoomStatePayload | null) => void;
  onExitToMenu: () => void;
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

const SYNC_INTERVAL_SEC = 0.075; // ~13 Hz smooth real-time opponent sync

/**
 * Real-time 2-Player Online PvP Battle Arena:
 * - Local player runs authoritative 60fps PomGameEngine initialized with the server's
 *   shared PRNG seed (`speedProfile: 'pvp'`).
 * - Syncs lightweight BoardSnapshots & discrete GameEvents over Socket.io.
 * - Opponent's attacks trigger instant 0.42s surge + Cut-in flash on local board.
 * - Supports disconnect forfeit handling & synchronized 2-player Rematch voting.
 */
export const OnlineBattleArena: React.FC<OnlineBattleArenaProps> = ({
  match,
  myPlayerId,
  onNextMatch,
  onReturnToLobby,
  onExitToMenu,
}) => {
  const meInfo =
    match.players.find((p) => p.id === myPlayerId) ?? match.players[0];
  const oppInfo =
    match.players.find((p) => p.id !== myPlayerId) ?? match.players[1] ?? match.players[0];

  const p1CanvasRef = useRef<HTMLCanvasElement | null>(null);
  const p2CanvasRef = useRef<HTMLCanvasElement | null>(null);

  const localEngineRef = useRef<PomGameEngine | null>(null);
  const oppSnapRef = useRef<BoardSnapshot | null>(null);
  const p1RendererRef = useRef<PomCanvasRenderer | null>(null);
  const p2RendererRef = useRef<PomCanvasRenderer | null>(null);
  const inputRef = useRef<InputController | null>(null);

  const cutInTimerRef = useRef(0);
  const cutInIdRef = useRef(1);
  const finishedRef = useRef(false);
  const roomStateRef = useRef<RoomStatePayload | null>(null);

  const [muted, setMuted] = useState(soundEngine.isMuted());
  const [cutIn, setCutIn] = useState<CraftCutInData | null>(null);
  const [matchEnded, setMatchEnded] = useState<MatchEndedPayload | null>(null);
  const [rematchVotes, setRematchVotes] = useState<string[]>([]);
  const [opponentLeft, setOpponentLeft] = useState(false);

  const [hud, setHud] = useState({
    p1Cp: 0,
    p2Cp: 0,
    p1Pending: 0,
    p2Pending: 0,
    elapsedSec: 0,
    fallSpeed: 1.6,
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
        characterId: side === 'p1' ? meInfo.character : oppInfo.character,
        playerName: side === 'p1' ? meInfo.nickname : oppInfo.nickname,
        kind,
        level,
        canceledLines,
      });
    },
    [meInfo.character, meInfo.nickname, oppInfo.character, oppInfo.nickname]
  );

  const handleLocalAttack = useCallback(() => {
    const engine = localEngineRef.current;
    if (!engine || finishedRef.current || cutInTimerRef.current > 0) return;
    engine.triggerAttack();
  }, []);

  const handleLocalDefense = useCallback(() => {
    const engine = localEngineRef.current;
    if (!engine || finishedRef.current || cutInTimerRef.current > 0) return;
    engine.triggerDefense();
  }, []);

  const handleForfeit = useCallback(() => {
    if (finishedRef.current) return;
    const engine = localEngineRef.current;
    const socket = connectSocket();
    const stats = engine ? engine.getSnapshot().stats : EMPTY_STATS;
    engine?.forceGameOver('forfeit');
    socket.emit('game:over', {
      roomCode: match.roomCode,
      reason: 'forfeit',
      stats,
    });
  }, [match.roomCode]);

  const handleVoteRematch = useCallback(() => {
    if (opponentLeft) {
      onReturnToLobby(roomStateRef.current);
      return;
    }
    const socket = connectSocket();
    socket.emit('game:rematch_vote', { roomCode: match.roomCode });
  }, [match.roomCode, onReturnToLobby, opponentLeft]);

  const handleLeaveToMenu = useCallback(() => {
    const socket = connectSocket();
    socket.emit('room:leave', { roomCode: match.roomCode });
    onExitToMenu();
  }, [match.roomCode, onExitToMenu]);

  const toggleMute = useCallback(() => {
    setMuted(soundEngine.toggleMute());
  }, []);

  useEffect(() => {
    const c1 = p1CanvasRef.current;
    const c2 = p2CanvasRef.current;
    if (!c1 || !c2) return;

    finishedRef.current = false;
    cutInTimerRef.current = 0;
    setCutIn(null);
    setMatchEnded(null);
    setRematchVotes([]);
    setOpponentLeft(false);

    // Both players start with the EXACT same server-issued PRNG seed & PvP fixed speed profile!
    const localEngine = new PomGameEngine({
      seed: match.seed,
      initialRows: match.initialRows,
      speedProfile: 'pvp',
    });
    localEngine.start();
    localEngineRef.current = localEngine;

    // Seed an identical initial visual snapshot for remote board until first network frame arrives
    const mirrorInitEngine = new PomGameEngine({
      seed: match.seed,
      initialRows: match.initialRows,
      speedProfile: 'pvp',
    });
    mirrorInitEngine.start();
    oppSnapRef.current = mirrorInitEngine.getSnapshot();

    const cellSize = window.innerWidth >= 1440 ? 35 : 31;

    const p1Renderer = new PomCanvasRenderer(c1, {
      cellSize,
      nextPosition: 'left',
      characterId: meInfo.character,
      cpBeamDirection: 'right',
    });
    const p2Renderer = new PomCanvasRenderer(c2, {
      cellSize,
      nextPosition: 'right',
      characterId: oppInfo.character,
      cpBeamDirection: 'left',
    });
    p1RendererRef.current = p1Renderer;
    p2RendererRef.current = p2Renderer;

    const socket = connectSocket();

    const input = new InputController({
      onMoveLeft: () => {
        if (!finishedRef.current && cutInTimerRef.current <= 0) localEngine.moveLeft();
      },
      onMoveRight: () => {
        if (!finishedRef.current && cutInTimerRef.current <= 0) localEngine.moveRight();
      },
      onSwap: () => {
        if (!finishedRef.current && cutInTimerRef.current <= 0) localEngine.swap();
      },
      onSoftDropChange: (active) => localEngine.setSoftDrop(active),
      onAttack: () => {
        if (!finishedRef.current && cutInTimerRef.current <= 0) localEngine.triggerAttack();
      },
      onDefense: () => {
        if (!finishedRef.current && cutInTimerRef.current <= 0) localEngine.triggerDefense();
      },
    });
    input.attach();
    inputRef.current = input;

    // ---- Incoming Socket Listeners ----
    const onOppState = ({ snapshot }: { playerId: string; snapshot: BoardSnapshot }) => {
      oppSnapRef.current = snapshot;
    };

    const onOppEvent = ({ event }: { playerId: string; event: GameEvent }) => {
      if (oppSnapRef.current) {
        p2Renderer.ingestEvents([event], oppSnapRef.current);
      }

      if (event.type === 'clear' && (event.chain >= 2 || event.spomCount > 0)) {
        soundEngine.playClear(event.chain, event.spomCount > 0);
      } else if (event.type === 'attack_sent') {
        soundEngine.playAttack();
        triggerCutIn('p2', 'attack', event.lines);
        // Immediately slam opponent's S-Craft Attack into our local board!
        if (!finishedRef.current) {
          localEngine.receiveAttack(event.lines);
        }
      } else if (event.type === 'defense_used') {
        soundEngine.playDefense();
        triggerCutIn('p2', 'defense', event.level, event.canceledLines);
      }
    };

    const onMatchEnded = (payload: MatchEndedPayload) => {
      if (finishedRef.current) return;
      finishedRef.current = true;
      input.setEnabled(false);
      setMatchEnded(payload);
      if (payload.reason === 'disconnect') {
        setOpponentLeft(true);
      }
      if (payload.winnerId === myPlayerId) {
        soundEngine.playWin();
      } else {
        soundEngine.playLose();
      }
    };

    const onRoomState = (state: RoomStatePayload) => {
      roomStateRef.current = state;
      setRematchVotes(state.rematchVotes);
      if (state.players.length < 2) {
        setOpponentLeft(true);
      }
    };

    const onMatchStart = (nextMatch: MatchStartPayload) => {
      onNextMatch(nextMatch);
    };

    socket.on('opponent:state', onOppState);
    socket.on('opponent:event', onOppEvent);
    socket.on('match:ended', onMatchEnded);
    socket.on('room:state', onRoomState);
    socket.on('match:start', onMatchStart);

    // ---- Main 60fps Loop ----
    let rafId = 0;
    let lastTime = performance.now();
    let syncTimer = 0;
    let hudTimer = 0;
    let sentGameOver = false;

    const pushStateNow = (snap: BoardSnapshot) => {
      socket.emit('game:sync_state', {
        roomCode: match.roomCode,
        snapshot: snap,
      });
    };

    const loop = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;

      if (!finishedRef.current) {
        if (cutInTimerRef.current > 0) {
          cutInTimerRef.current = Math.max(0, cutInTimerRef.current - dt);
          if (cutInTimerRef.current === 0) setCutIn(null);
          p1Renderer.render(localEngine.getSnapshot(), dt * 0.25);
          if (oppSnapRef.current) p2Renderer.render(oppSnapRef.current, dt * 0.25);
        } else {
          input.update(dt);
          localEngine.update(dt);

          const events = localEngine.drainEvents();
          const s1 = localEngine.getSnapshot();
          let urgentSync = false;

          for (const ev of events) {
            if (ev.type === 'move') soundEngine.playMove();
            else if (ev.type === 'swap') soundEngine.playSwap();
            else if (ev.type === 'lock') {
              soundEngine.playLock();
              urgentSync = true;
              socket.emit('game:event', { roomCode: match.roomCode, event: ev });
            } else if (ev.type === 'clear') {
              soundEngine.playClear(ev.chain, ev.spomCount > 0);
              urgentSync = true;
              socket.emit('game:event', { roomCode: match.roomCode, event: ev });
            } else if (ev.type === 'attack_sent') {
              soundEngine.playAttack();
              triggerCutIn('p1', 'attack', ev.lines);
              urgentSync = true;
              socket.emit('game:event', { roomCode: match.roomCode, event: ev });
            } else if (ev.type === 'defense_used') {
              soundEngine.playDefense();
              triggerCutIn('p1', 'defense', ev.level, ev.canceledLines);
              urgentSync = true;
              socket.emit('game:event', { roomCode: match.roomCode, event: ev });
            } else if (ev.type === 'attack_rise') {
              soundEngine.playRise();
              urgentSync = true;
            } else if (ev.type === 'game_over' && !sentGameOver) {
              sentGameOver = true;
              urgentSync = true;
              socket.emit('game:over', {
                roomCode: match.roomCode,
                reason: ev.reason,
                stats: s1.stats,
              });
            }
          }

          if (events.length > 0) {
            p1Renderer.ingestEvents(events, s1);
          }

          syncTimer += dt;
          if (urgentSync || syncTimer >= SYNC_INTERVAL_SEC) {
            syncTimer = 0;
            pushStateNow(s1);
          }

          p1Renderer.render(s1, dt);
          if (oppSnapRef.current) {
            p2Renderer.render(oppSnapRef.current, dt);
          }

          hudTimer += dt;
          if (hudTimer >= 0.08 || urgentSync) {
            hudTimer = 0;
            const s2 = oppSnapRef.current;
            setHud({
              p1Cp: s1.cp,
              p2Cp: s2?.cp ?? 0,
              p1Pending: s1.pendingLineUp,
              p2Pending: s2?.pendingLineUp ?? 0,
              elapsedSec: s1.stats.elapsedSec,
              fallSpeed: localEngine.getCurrentFallSpeed(),
            });
          }
        }
      } else {
        p1Renderer.render(localEngine.getSnapshot(), 0);
        if (oppSnapRef.current) p2Renderer.render(oppSnapRef.current, 0);
      }

      rafId = requestAnimationFrame(loop);
    };

    pushStateNow(localEngine.getSnapshot());
    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      input.detach();
      socket.off('opponent:state', onOppState);
      socket.off('opponent:event', onOppEvent);
      socket.off('match:ended', onMatchEnded);
      socket.off('room:state', onRoomState);
      socket.off('match:start', onMatchStart);
    };
  }, [match, meInfo.character, oppInfo.character, myPlayerId, onNextMatch, triggerCutIn]);

  const mins = Math.floor(hud.elapsedSec / 60);
  const secs = Math.floor(hud.elapsedSec % 60);
  const timerStr = `${mins}:${secs.toString().padStart(2, '0')}`;

  const iVotedRematch = rematchVotes.includes(myPlayerId);
  const oppVotedRematch = rematchVotes.includes(oppInfo.id);
  const rematchLabel = opponentLeft
    ? '返回联机大厅'
    : iVotedRematch
    ? `等待对手确认再来一局 (${rematchVotes.length}/2)...`
    : oppVotedRematch
    ? '对手请求再来一局！立即开战 (1/2)'
    : '再来一局 (Rematch)';

  const endReasonText = matchEnded
    ? matchEnded.reason === 'disconnect'
      ? '对手已断开连接，本局自动判胜！'
      : matchEnded.reason === 'forfeit'
      ? matchEnded.winnerId === myPlayerId
        ? '对手已认输，你赢得本局对决！'
        : '你已认输，本局结束。'
      : matchEnded.winnerId === myPlayerId
      ? `${meInfo.nickname} 击败了 ${oppInfo.nickname}！（用时 ${timerStr}）`
      : `${oppInfo.nickname} 赢得了本局对决！（用时 ${timerStr}）`
    : undefined;

  return (
    <div className="min-h-screen orbal-backdrop flex flex-col items-center justify-between px-3 py-2.5 gap-2.5">
      <CraftCutIn cutIn={cutIn} />

      {matchEnded && (
        <ResultOverlay
          winner={matchEnded.winnerId === myPlayerId ? 'p1' : 'p2'}
          p1Name={meInfo.nickname}
          p2Name={oppInfo.nickname}
          p1Char={meInfo.character}
          p2Char={oppInfo.character}
          p1Stats={
            matchEnded.statsByPlayer[myPlayerId] ??
            localEngineRef.current?.getSnapshot().stats ??
            EMPTY_STATS
          }
          p2Stats={
            matchEnded.statsByPlayer[oppInfo.id] ??
            oppSnapRef.current?.stats ??
            EMPTY_STATS
          }
          reasonText={endReasonText}
          onRematch={handleVoteRematch}
          onExit={handleLeaveToMenu}
          rematchLabel={rematchLabel}
        />
      )}

      {/* Top Bar */}
      <header className="w-full max-w-[1380px] orbal-panel rounded-xl px-4 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-2.5 h-2.5 rounded-full bg-purple-400 shadow-[0_0_10px_#c084fc]" />
          <span className="font-black text-sm sm:text-base tracking-wider text-cyan-100">
            POM! POM! PARTY!
          </span>
          <span className="px-2 py-0.5 rounded bg-purple-500/20 border border-purple-400/50 text-[11px] font-bold text-purple-200">
            ONLINE PvP · 房间 {match.roomCode} · ROUND {match.round}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-mono text-cyan-300/90 px-2.5 py-1 rounded bg-slate-950/70 border border-cyan-500/30">
            TIME {timerStr} · SPD {hud.fallSpeed.toFixed(2)}x
          </span>
          <button
            type="button"
            onClick={toggleMute}
            className="px-3 py-1 rounded-md text-xs font-semibold bg-slate-900/80 hover:bg-slate-800 border border-slate-600 text-slate-200 transition"
          >
            {muted ? '静音' : '音效'}
          </button>
          <button
            type="button"
            disabled={matchEnded !== null}
            onClick={handleForfeit}
            className="px-3 py-1 rounded-md text-xs font-semibold bg-amber-950/70 hover:bg-amber-900/80 border border-amber-500/50 text-amber-200 transition disabled:opacity-40"
          >
            认输
          </button>
          <button
            type="button"
            onClick={handleLeaveToMenu}
            className="px-3 py-1 rounded-md text-xs font-semibold bg-rose-950/70 hover:bg-rose-900/80 border border-rose-500/50 text-rose-100 transition"
          >
            退出房间
          </button>
        </div>
      </header>

      {/* Dual Split-Screen PvP Arena */}
      <main className="w-full max-w-[1380px] flex flex-col xl:flex-row items-center justify-center gap-3.5 relative">
        {/* Left: Local Player */}
        <div className="orbal-panel rounded-2xl p-2.5 flex flex-col items-center">
          <div className="w-full flex items-center justify-between px-2 mb-1 text-xs">
            <span className="font-black text-cyan-200 tracking-wider">
              {meInfo.nickname} · {CHARACTERS[meInfo.character].name}
            </span>
            <span className="text-[11px] text-emerald-300 font-semibold">YOU</span>
          </div>
          <canvas ref={p1CanvasRef} className="block rounded-lg" />
        </div>

        {/* Center Telemetry Column */}
        <section className="w-full xl:w-[238px] flex flex-col justify-between gap-4 self-stretch py-2">
          <CpGauge
            label={meInfo.nickname}
            cp={hud.p1Cp}
            pendingLineUp={hud.p1Pending}
            compact
            onAttack={handleLocalAttack}
            onDefense={handleLocalDefense}
            disabled={matchEnded !== null}
          />

          <div className="hidden xl:flex flex-col items-center justify-center py-2">
            <div className="w-12 h-12 rounded-full border-2 border-purple-400/70 bg-purple-950/50 flex items-center justify-center shadow-[0_0_20px_rgba(192,132,252,0.35)]">
              <span className="text-sm font-black italic text-purple-200">VS</span>
            </div>
            <span className="text-[10px] font-mono text-slate-400 mt-1.5">
              SEED #{match.seed.toString(16).slice(0, 6).toUpperCase()}
            </span>
          </div>

          <div className="flex flex-col gap-3">
            <CpGauge
              label={oppInfo.nickname}
              cp={hud.p2Cp}
              pendingLineUp={hud.p2Pending}
              compact
            />

            <div className="orbal-cp-box rounded-xl px-3 py-2.5 flex items-center justify-between gap-2">
              <div
                className={`w-11 h-11 rounded-full flex items-center justify-center text-lg font-black tabular-nums border-2 transition-all ${
                  hud.p1Pending > 0
                    ? 'bg-rose-500/30 border-rose-400 text-rose-100 shadow-[0_0_16px_rgba(244,63,94,0.65)] animate-pulse'
                    : 'bg-cyan-950/80 border-cyan-400/60 text-cyan-200'
                }`}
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
              >
                {hud.p2Pending}
              </div>
            </div>
          </div>
        </section>

        {/* Right: Remote Opponent */}
        <div className="orbal-panel rounded-2xl p-2.5 flex flex-col items-center">
          <div className="w-full flex items-center justify-between px-2 mb-1 text-xs">
            <span className="text-[11px] text-purple-300 font-semibold">ONLINE</span>
            <span className="font-black text-purple-200 tracking-wider">
              {oppInfo.nickname} · {CHARACTERS[oppInfo.character].name}
            </span>
          </div>
          <canvas ref={p2CanvasRef} className="block rounded-lg" />
        </div>
      </main>

      <footer className="w-full max-w-[1380px]">
        <KeybindHint />
      </footer>
    </div>
  );
};
