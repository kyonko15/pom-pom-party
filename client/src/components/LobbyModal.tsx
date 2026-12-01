import {
  CHARACTERS,
  CHARACTER_LIST,
  type CharacterId,
  type MatchStartPayload,
  type RoomStatePayload,
} from '@pom/shared';
import React, { useEffect, useState } from 'react';
import { connectSocket, getServerUrl } from '../net/socketClient';
import { CharacterAvatarCanvas } from './CharacterAvatarCanvas';

interface LobbyModalProps {
  initialCharacter: CharacterId;
  initialRoomState: RoomStatePayload | null;
  onSelectCharacter: (id: CharacterId) => void;
  onRoomStateChange: (state: RoomStatePayload | null) => void;
  onMatchStart: (match: MatchStartPayload, myPlayerId: string) => void;
  onBackToMenu: () => void;
}

const NICKNAME_STORAGE_KEY = 'pom_party_nickname';

export const LobbyModal: React.FC<LobbyModalProps> = ({
  initialCharacter,
  initialRoomState,
  onSelectCharacter,
  onRoomStateChange,
  onMatchStart,
  onBackToMenu,
}) => {
  const [nickname, setNickname] = useState(() => {
    try {
      return localStorage.getItem(NICKNAME_STORAGE_KEY) || '导力战士';
    } catch {
      return '导力战士';
    }
  });
  const [character, setCharacter] = useState<CharacterId>(initialCharacter);
  const [joinCode, setJoinCode] = useState('');
  const [connected, setConnected] = useState(false);
  const [mySocketId, setMySocketId] = useState<string>('');
  const [roomState, setRoomState] = useState<RoomStatePayload | null>(initialRoomState);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(NICKNAME_STORAGE_KEY, nickname);
    } catch {
      // ignore storage errors
    }
  }, [nickname]);

  useEffect(() => {
    const socket = connectSocket();

    const onConnect = () => {
      setConnected(true);
      setMySocketId(socket.id ?? '');
      setErrorMsg(null);
    };
    const onDisconnect = () => {
      setConnected(false);
      setRoomState(null);
      onRoomStateChange(null);
    };
    const onConnectError = () => {
      setConnected(false);
    };
    const onRoomUpdate = (nextState: RoomStatePayload) => {
      setRoomState(nextState);
      onRoomStateChange(nextState);
    };
    const onMatch = (payload: MatchStartPayload) => {
      onMatchStart(payload, socket.id ?? '');
    };
    const onRoomError = ({ message }: { message: string }) => {
      setErrorMsg(message);
    };

    if (socket.connected) {
      setConnected(true);
      setMySocketId(socket.id ?? '');
    }

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('connect_error', onConnectError);
    socket.on('room:state', onRoomUpdate);
    socket.on('match:start', onMatch);
    socket.on('room:error', onRoomError);

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('connect_error', onConnectError);
      socket.off('room:state', onRoomUpdate);
      socket.off('match:start', onMatch);
      socket.off('room:error', onRoomError);
    };
  }, [onMatchStart, onRoomStateChange]);

  const handleCharacterPick = (nextChar: CharacterId) => {
    setCharacter(nextChar);
    onSelectCharacter(nextChar);
    if (roomState) {
      const socket = connectSocket();
      socket.emit('room:update_character', {
        roomCode: roomState.roomCode,
        character: nextChar,
      });
    }
  };

  const handleCreateRoom = () => {
    if (!connected || busy) return;
    setBusy(true);
    setErrorMsg(null);
    const socket = connectSocket();
    socket.emit('room:create', { nickname, character }, (res) => {
      setBusy(false);
      if (!res.ok || !res.roomState) {
        setErrorMsg(res.error ?? '创建房间失败');
        return;
      }
      setMySocketId(res.playerId ?? socket.id ?? '');
      setRoomState(res.roomState);
      onRoomStateChange(res.roomState);
    });
  };

  const handleJoinRoom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!connected || busy) return;
    const code = joinCode.trim().toUpperCase();
    if (code.length !== 6) {
      setErrorMsg('请输入完整的 6 位房间码');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    const socket = connectSocket();
    socket.emit('room:join', { roomCode: code, nickname, character }, (res) => {
      setBusy(false);
      if (!res.ok || !res.roomState) {
        setErrorMsg(res.error ?? '加入房间失败');
        return;
      }
      setMySocketId(res.playerId ?? socket.id ?? '');
      setRoomState(res.roomState);
      onRoomStateChange(res.roomState);
    });
  };

  const handleLeaveRoom = () => {
    if (!roomState) return;
    const socket = connectSocket();
    socket.emit('room:leave', { roomCode: roomState.roomCode });
    setRoomState(null);
    onRoomStateChange(null);
    setErrorMsg(null);
  };

  const handleToggleReady = () => {
    if (!roomState) return;
    const me = roomState.players.find((p) => p.id === mySocketId);
    if (!me) return;
    const socket = connectSocket();
    socket.emit('room:set_ready', {
      roomCode: roomState.roomCode,
      ready: !me.ready,
    });
  };

  const handleCopyCode = async () => {
    if (!roomState) return;
    try {
      await navigator.clipboard.writeText(roomState.roomCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // clipboard unavailable
    }
  };

  const handleBack = () => {
    if (roomState) {
      handleLeaveRoom();
    }
    onBackToMenu();
  };

  const myPlayer = roomState?.players.find((p) => p.id === mySocketId);
  const opponentPlayer = roomState?.players.find((p) => p.id !== mySocketId);

  return (
    <div className="min-h-screen orbal-backdrop flex flex-col items-center justify-center px-4 py-6">
      <div className="w-full max-w-3xl orbal-panel rounded-2xl p-6 border-2 border-cyan-400/50 shadow-[0_0_40px_rgba(14,165,233,0.22)]">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-5 border-b border-cyan-500/25">
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-xl sm:text-2xl font-black tracking-wider text-cyan-100">
                导力联机对战大厅（PvP）
              </h1>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border flex items-center gap-1.5 ${
                  connected
                    ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                    : 'bg-rose-500/20 border-rose-400/60 text-rose-200'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    connected ? 'bg-emerald-400 animate-pulse' : 'bg-rose-400'
                  }`}
                />
                {connected ? '服务器已连接' : '未连接服务器'}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-1">
              6 位房间码匹配 · 服务端统一 PRNG 种子确保掉落完全一致 · 联机固定平滑加速
            </p>
          </div>

          <button
            type="button"
            onClick={handleBack}
            className="px-3.5 py-1.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-cyan-500/40 text-cyan-100 text-xs font-bold transition"
          >
            ← 返回主菜单
          </button>
        </div>

        {!connected && (
          <div className="mb-4 rounded-xl bg-amber-950/60 border border-amber-400/50 px-4 py-3 text-xs text-amber-200 leading-relaxed">
            正在尝试连接联机服务端（<code className="text-amber-100">{getServerUrl()}</code>）。如果本地尚未启动后端，请在终端运行{' '}
            <code className="px-1.5 py-0.5 rounded bg-slate-950 text-cyan-200">
              npm run dev
            </code>{' '}
            一键启动前后端！
          </div>
        )}

        {errorMsg && (
          <div className="mb-4 rounded-xl bg-rose-950/70 border border-rose-400/60 px-4 py-2.5 text-xs font-semibold text-rose-200">
            {errorMsg}
          </div>
        )}

        {/* Pre-Room View: Nickname + Character + Create/Join */}
        {!roomState ? (
          <div className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Nickname */}
              <div className="bg-slate-950/60 border border-cyan-500/25 rounded-xl p-4">
                <label className="block text-xs font-bold tracking-wider uppercase text-cyan-300 mb-2">
                  玩家昵称
                </label>
                <input
                  type="text"
                  maxLength={16}
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  placeholder="输入你的昵称..."
                  className="w-full px-3.5 py-2.5 rounded-lg bg-slate-900 border border-cyan-500/40 focus:border-cyan-300 focus:outline-none text-sm font-bold text-white"
                />
                <p className="text-[11px] text-slate-400 mt-2">
                  将显示在房间卡片、对手战场与结算面板中。
                </p>
              </div>

              {/* Character Picker */}
              <div className="bg-slate-950/60 border border-cyan-500/25 rounded-xl p-4">
                <div className="text-xs font-bold tracking-wider uppercase text-cyan-300 mb-2">
                  参战角色立绘
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {CHARACTER_LIST.map((ch) => (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => handleCharacterPick(ch.id)}
                      className={`px-2 py-1.5 rounded-lg text-xs font-bold border transition ${
                        character === ch.id
                          ? 'bg-cyan-500/25 border-cyan-300 text-cyan-100'
                          : 'bg-slate-900/70 border-slate-700 text-slate-300 hover:border-cyan-500/40'
                      }`}
                    >
                      {ch.name}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Create vs Join Actions */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Create Room */}
              <div className="orbal-cp-box rounded-xl p-5 flex flex-col justify-between gap-4">
                <div>
                  <h2 className="text-base font-black text-cyan-100 mb-1">
                    创建对战房间
                  </h2>
                  <p className="text-xs text-slate-300/85 leading-relaxed">
                    生成专属 6 位房间码，将房间码发给好友即可立刻联机开战。
                  </p>
                </div>
                <button
                  type="button"
                  disabled={!connected || busy}
                  onClick={handleCreateRoom}
                  className={`w-full py-2.5 rounded-lg font-black text-sm tracking-wider transition ${
                    connected && !busy
                      ? 'bg-gradient-to-r from-cyan-400 to-sky-400 hover:from-cyan-300 hover:to-sky-300 text-slate-950 shadow-[0_0_18px_rgba(56,189,248,0.45)] cursor-pointer'
                      : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                  }`}
                >
                  {busy ? '创建中...' : '创建房间（生成 6 位码）'}
                </button>
              </div>

              {/* Join Room */}
              <form
                onSubmit={handleJoinRoom}
                className="orbal-cp-box rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div>
                  <h2 className="text-base font-black text-purple-200 mb-1">
                    加入好友房间
                  </h2>
                  <p className="text-xs text-slate-300/85 mb-3">
                    输入房主提供的 6 位大写房间码：
                  </p>
                  <input
                    type="text"
                    maxLength={6}
                    value={joinCode}
                    onChange={(e) =>
                      setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
                    }
                    placeholder="例如：K7M9QX"
                    className="w-full px-3.5 py-2 rounded-lg bg-slate-950/90 border border-purple-400/50 focus:border-purple-300 focus:outline-none text-center font-mono text-lg font-black tracking-[0.25em] text-purple-100 uppercase"
                  />
                </div>
                <button
                  type="submit"
                  disabled={!connected || busy || joinCode.length !== 6}
                  className={`w-full py-2.5 rounded-lg font-black text-sm tracking-wider transition ${
                    connected && !busy && joinCode.length === 6
                      ? 'bg-gradient-to-r from-purple-400 to-fuchsia-400 hover:from-purple-300 hover:to-fuchsia-300 text-slate-950 shadow-[0_0_18px_rgba(192,132,252,0.45)] cursor-pointer'
                      : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                  }`}
                >
                  加入房间
                </button>
              </form>
            </div>
          </div>
        ) : (
          /* Inside Room Waiting View */
          <div className="space-y-5">
            {/* Big Glowing Room Code Banner */}
            <div className="orbal-cp-box rounded-xl px-5 py-4 flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-[11px] font-bold tracking-widest uppercase text-cyan-300/85">
                  ROOM CODE · 房间码
                </div>
                <div className="text-3xl sm:text-4xl font-mono font-black tracking-[0.28em] text-white drop-shadow-[0_0_12px_rgba(103,232,249,0.75)] mt-0.5">
                  {roomState.roomCode}
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="px-4 py-2 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-300/60 text-cyan-100 text-xs font-bold transition"
                >
                  {copied ? '✓ 已复制房间码' : '复制房间码'}
                </button>
                <button
                  type="button"
                  onClick={handleLeaveRoom}
                  className="px-4 py-2 rounded-lg bg-rose-950/70 hover:bg-rose-900/80 border border-rose-500/50 text-rose-100 text-xs font-bold transition"
                >
                  离开房间
                </button>
              </div>
            </div>

            {/* 2 Player Slots */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <RoomPlayerCard
                player={myPlayer}
                isSelf
                isHost={myPlayer?.id === roomState.hostId}
                emptyLabel=""
              />
              <RoomPlayerCard
                player={opponentPlayer}
                isSelf={false}
                isHost={opponentPlayer?.id === roomState.hostId}
                emptyLabel="等待对手输入房间码加入..."
              />
            </div>

            {/* Character quick-swap inside room */}
            <div className="bg-slate-950/55 border border-cyan-500/20 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-cyan-300">
                切换己方角色：
              </span>
              <div className="flex flex-wrap gap-1.5">
                {CHARACTER_LIST.map((ch) => (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => handleCharacterPick(ch.id)}
                    className={`px-2.5 py-1 rounded text-xs font-bold border transition ${
                      character === ch.id
                        ? 'bg-cyan-500/25 border-cyan-300 text-cyan-100'
                        : 'bg-slate-900/70 border-slate-700 text-slate-300 hover:border-cyan-500/40'
                    }`}
                  >
                    {ch.name}
                  </button>
                ))}
              </div>
            </div>

            {/* Ready Toggle */}
            <div className="flex flex-col items-center gap-2 pt-1">
              <button
                type="button"
                disabled={!myPlayer}
                onClick={handleToggleReady}
                className={`w-full sm:w-72 py-3 rounded-xl font-black text-base tracking-widest uppercase transition ${
                  myPlayer?.ready
                    ? 'bg-amber-400/20 hover:bg-amber-400/30 border-2 border-amber-300 text-amber-200'
                    : 'bg-gradient-to-r from-emerald-400 to-cyan-400 hover:from-emerald-300 hover:to-cyan-300 text-slate-950 shadow-[0_0_24px_rgba(52,211,153,0.45)]'
                }`}
              >
                {myPlayer?.ready ? '✓ 已准备（点击取消）' : '准备就绪 READY'}
              </button>
              <p className="text-xs text-slate-400">
                {roomState.players.length < 2
                  ? '等待第 2 位玩家加入后，双方点击「准备就绪」即可同步开战！'
                  : '双方均点击「准备就绪」后，服务端将下发相同随机种子立刻开局！'}
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

const RoomPlayerCard: React.FC<{
  player?: RoomStatePayload['players'][number];
  isSelf: boolean;
  isHost: boolean;
  emptyLabel: string;
}> = ({ player, isSelf, isHost, emptyLabel }) => {
  if (!player) {
    return (
      <div className="rounded-xl p-5 border border-dashed border-cyan-500/35 bg-slate-950/45 flex flex-col items-center justify-center text-center min-h-[124px]">
        <div className="w-8 h-8 rounded-full border-2 border-cyan-400/50 border-t-transparent animate-spin mb-2.5" />
        <span className="text-xs font-semibold text-slate-400">{emptyLabel}</span>
      </div>
    );
  }

  const ch = CHARACTERS[player.character];
  return (
    <div
      className={`rounded-xl p-4 border flex items-center justify-between gap-3 ${
        player.ready
          ? 'bg-emerald-950/35 border-emerald-400/70 shadow-[0_0_16px_rgba(52,211,153,0.2)]'
          : 'bg-slate-950/60 border-cyan-500/35'
      }`}
    >
      <div className="flex items-center gap-3 min-w-0">
        <CharacterAvatarCanvas characterId={player.character} size={56} />
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="font-black text-base text-white truncate">
              {player.nickname}
            </span>
            {isSelf && (
              <span className="px-1.5 py-0.5 rounded bg-cyan-500/25 text-cyan-200 text-[10px] font-bold">
                你
              </span>
            )}
            {isHost && (
              <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-bold">
                房主
              </span>
            )}
          </div>
          <div className="text-xs text-cyan-300/80 mt-0.5">
            {ch.name} · {ch.title}
          </div>
        </div>
      </div>

      <span
        className={`px-2.5 py-1 rounded-full text-xs font-black shrink-0 border ${
          player.ready
            ? 'bg-emerald-400/20 border-emerald-300 text-emerald-200'
            : 'bg-slate-800/80 border-slate-600 text-slate-400'
        }`}
      >
        {player.ready ? 'READY' : '等待中'}
      </span>
    </div>
  );
};
