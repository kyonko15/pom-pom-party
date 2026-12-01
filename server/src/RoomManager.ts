import crypto from 'node:crypto';
import {
  INITIAL_STARTER_ROWS,
  type CharacterId,
  type GameStats,
  type MatchEndedPayload,
  type MatchStartPayload,
  type RoomPlayerInfo,
  type RoomStatePayload,
} from '@pom/shared';

interface InternalRoom {
  roomCode: string;
  hostId: string;
  status: 'waiting' | 'playing' | 'finished';
  round: number;
  players: RoomPlayerInfo[];
  rematchVotes: Set<string>;
  latestStats: Record<string, GameStats>;
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_CODE_LENGTH = 6;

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

function sanitizeNickname(raw: string): string {
  const cleaned = raw.trim().slice(0, 16);
  return cleaned.length > 0 ? cleaned : '导力玩家';
}

export class RoomManager {
  private rooms = new Map<string, InternalRoom>();
  private socketToRoom = new Map<string, string>();

  public getRoomCount(): number {
    return this.rooms.size;
  }

  public getRoomCodeForSocket(socketId: string): string | undefined {
    return this.socketToRoom.get(socketId);
  }

  public createRoom(
    socketId: string,
    nickname: string,
    character: CharacterId
  ): RoomStatePayload {
    // Ensure clean state if socket was already in a previous room
    this.removeSocket(socketId);

    const roomCode = this.generateUniqueCode();
    const player: RoomPlayerInfo = {
      id: socketId,
      nickname: sanitizeNickname(nickname),
      character,
      ready: false,
      connected: true,
    };

    const room: InternalRoom = {
      roomCode,
      hostId: socketId,
      status: 'waiting',
      round: 0,
      players: [player],
      rematchVotes: new Set(),
      latestStats: { [socketId]: { ...EMPTY_STATS } },
    };

    this.rooms.set(roomCode, room);
    this.socketToRoom.set(socketId, roomCode);
    return this.serializeRoom(room);
  }

  public joinRoom(
    rawCode: string,
    socketId: string,
    nickname: string,
    character: CharacterId
  ): { ok: true; roomState: RoomStatePayload } | { ok: false; error: string } {
    const code = rawCode.trim().toUpperCase();
    if (code.length !== ROOM_CODE_LENGTH) {
      return { ok: false, error: '请输入完整的 6 位房间码' };
    }

    const room = this.rooms.get(code);
    if (!room) {
      return { ok: false, error: `未找到房间 ${code}，请确认房间码是否正确` };
    }
    if (room.players.some((p) => p.id === socketId)) {
      return { ok: true, roomState: this.serializeRoom(room) };
    }
    if (room.status === 'playing') {
      return { ok: false, error: '该房间正在对战中，暂时无法加入' };
    }
    if (room.players.length >= 2) {
      return { ok: false, error: '该房间人数已满（2/2）' };
    }

    this.removeSocket(socketId);

    const player: RoomPlayerInfo = {
      id: socketId,
      nickname: sanitizeNickname(nickname),
      character,
      ready: false,
      connected: true,
    };

    room.players.push(player);
    room.status = 'waiting';
    room.rematchVotes.clear();
    room.latestStats[socketId] = { ...EMPTY_STATS };
    this.socketToRoom.set(socketId, code);

    return { ok: true, roomState: this.serializeRoom(room) };
  }

  public updateCharacter(
    socketId: string,
    character: CharacterId
  ): RoomStatePayload | null {
    const room = this.getRoomBySocket(socketId);
    if (!room || room.status === 'playing') return null;
    const player = room.players.find((p) => p.id === socketId);
    if (!player) return null;
    player.character = character;
    return this.serializeRoom(room);
  }

  public setReady(
    socketId: string,
    ready: boolean
  ): { roomState: RoomStatePayload; matchStart?: MatchStartPayload } | null {
    const room = this.getRoomBySocket(socketId);
    if (!room || room.status !== 'waiting') return null;

    const player = room.players.find((p) => p.id === socketId);
    if (!player) return null;
    player.ready = ready;

    if (
      room.players.length === 2 &&
      room.players.every((p) => p.connected && p.ready)
    ) {
      const matchStart = this.startNewRound(room);
      return { roomState: this.serializeRoom(room), matchStart };
    }

    return { roomState: this.serializeRoom(room) };
  }

  public updateLatestStats(socketId: string, stats: GameStats): void {
    const room = this.getRoomBySocket(socketId);
    if (!room || room.status !== 'playing') return;
    room.latestStats[socketId] = { ...stats };
  }

  public recordGameOver(
    loserId: string,
    reason: 'center_top_out' | 'forfeit',
    loserStats: GameStats
  ): { roomState: RoomStatePayload; ended: MatchEndedPayload } | null {
    const room = this.getRoomBySocket(loserId);
    if (!room || room.status !== 'playing') return null;

    room.latestStats[loserId] = { ...loserStats };
    const opponent = room.players.find((p) => p.id !== loserId);
    if (!opponent) return null;

    room.status = 'finished';
    room.rematchVotes.clear();
    for (const p of room.players) {
      p.ready = false;
    }

    const ended: MatchEndedPayload = {
      roomCode: room.roomCode,
      winnerId: opponent.id,
      loserId,
      reason,
      statsByPlayer: {
        [opponent.id]: room.latestStats[opponent.id] ?? { ...EMPTY_STATS },
        [loserId]: room.latestStats[loserId] ?? { ...EMPTY_STATS },
      },
    };

    return { roomState: this.serializeRoom(room), ended };
  }

  public voteRematch(
    socketId: string
  ): { roomState: RoomStatePayload; matchStart?: MatchStartPayload } | null {
    const room = this.getRoomBySocket(socketId);
    if (!room || room.status !== 'finished') return null;
    if (room.players.length < 2) return null;

    room.rematchVotes.add(socketId);

    if (room.players.every((p) => p.connected && room.rematchVotes.has(p.id))) {
      const matchStart = this.startNewRound(room);
      return { roomState: this.serializeRoom(room), matchStart };
    }

    return { roomState: this.serializeRoom(room) };
  }

  public removeSocket(socketId: string): {
    roomCode: string;
    ended?: MatchEndedPayload;
    remainingRoomState?: RoomStatePayload;
  } | null {
    const roomCode = this.socketToRoom.get(socketId);
    if (!roomCode) return null;
    this.socketToRoom.delete(socketId);

    const room = this.rooms.get(roomCode);
    if (!room) return null;

    let ended: MatchEndedPayload | undefined;
    const remaining = room.players.filter((p) => p.id !== socketId);

    // If disconnecting mid-match, immediately award forfeit victory to remaining player!
    if (room.status === 'playing' && remaining.length === 1) {
      const winner = remaining[0];
      ended = {
        roomCode,
        winnerId: winner.id,
        loserId: socketId,
        reason: 'disconnect',
        statsByPlayer: {
          [winner.id]: room.latestStats[winner.id] ?? { ...EMPTY_STATS },
          [socketId]: room.latestStats[socketId] ?? { ...EMPTY_STATS },
        },
      };
    }

    if (remaining.length === 0) {
      this.rooms.delete(roomCode);
      return { roomCode, ended };
    }

    room.players = remaining;
    room.hostId = remaining[0].id;
    room.status = 'waiting';
    room.rematchVotes.clear();
    remaining[0].ready = false;

    return {
      roomCode,
      ended,
      remainingRoomState: this.serializeRoom(room),
    };
  }

  private getRoomBySocket(socketId: string): InternalRoom | undefined {
    const code = this.socketToRoom.get(socketId);
    return code ? this.rooms.get(code) : undefined;
  }

  private startNewRound(room: InternalRoom): MatchStartPayload {
    room.status = 'playing';
    room.round += 1;
    room.rematchVotes.clear();
    for (const p of room.players) {
      room.latestStats[p.id] = { ...EMPTY_STATS };
    }

    // Cryptographically random 32-bit shared PRNG seed so both players receive identical drops!
    const seed = crypto.randomInt(1, 0x7fffffff);

    return {
      roomCode: room.roomCode,
      seed,
      initialRows: INITIAL_STARTER_ROWS,
      round: room.round,
      players: room.players.map((p) => ({ ...p })),
    };
  }

  private serializeRoom(room: InternalRoom): RoomStatePayload {
    return {
      roomCode: room.roomCode,
      hostId: room.hostId,
      status: room.status,
      players: room.players.map((p) => ({ ...p })),
      rematchVotes: Array.from(room.rematchVotes),
    };
  }

  private generateUniqueCode(): string {
    for (let attempt = 0; attempt < 50; attempt++) {
      let code = '';
      for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
        code += CODE_ALPHABET[crypto.randomInt(0, CODE_ALPHABET.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
    return crypto.randomBytes(3).toString('hex').toUpperCase();
  }
}
