import type {
  ClientToServerEvents,
  ServerToClientEvents,
} from '@pom/shared';
import type { Server, Socket } from 'socket.io';
import type { RoomManager } from './RoomManager.js';

type TypedIO = Server<ClientToServerEvents, ServerToClientEvents>;
type TypedSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

export function registerSocketHandlers(io: TypedIO, rooms: RoomManager): void {
  io.on('connection', (socket: TypedSocket) => {
    socket.on('room:create', ({ nickname, character }, ack) => {
      const prevCode = rooms.getRoomCodeForSocket(socket.id);
      if (prevCode) {
        socket.leave(prevCode);
      }

      const roomState = rooms.createRoom(socket.id, nickname, character);
      socket.join(roomState.roomCode);
      ack({ ok: true, roomState, playerId: socket.id });
      io.to(roomState.roomCode).emit('room:state', roomState);
    });

    socket.on('room:join', ({ roomCode, nickname, character }, ack) => {
      const prevCode = rooms.getRoomCodeForSocket(socket.id);
      if (prevCode) {
        socket.leave(prevCode);
      }

      const res = rooms.joinRoom(roomCode, socket.id, nickname, character);
      if (!res.ok) {
        ack({ ok: false, error: res.error });
        return;
      }

      socket.join(res.roomState.roomCode);
      ack({ ok: true, roomState: res.roomState, playerId: socket.id });
      io.to(res.roomState.roomCode).emit('room:state', res.roomState);
    });

    socket.on('room:update_character', ({ character }) => {
      const updated = rooms.updateCharacter(socket.id, character);
      if (updated) {
        io.to(updated.roomCode).emit('room:state', updated);
      }
    });

    socket.on('room:set_ready', ({ ready }) => {
      const result = rooms.setReady(socket.id, ready);
      if (!result) return;
      io.to(result.roomState.roomCode).emit('room:state', result.roomState);
      if (result.matchStart) {
        io.to(result.roomState.roomCode).emit('match:start', result.matchStart);
      }
    });

    socket.on('game:sync_state', ({ roomCode, snapshot }) => {
      const actualRoom = rooms.getRoomCodeForSocket(socket.id);
      if (!actualRoom || actualRoom !== roomCode) return;

      rooms.updateLatestStats(socket.id, snapshot.stats);
      socket.to(actualRoom).emit('opponent:state', {
        playerId: socket.id,
        snapshot,
      });
    });

    socket.on('game:event', ({ roomCode, event }) => {
      const actualRoom = rooms.getRoomCodeForSocket(socket.id);
      if (!actualRoom || actualRoom !== roomCode) return;

      socket.to(actualRoom).emit('opponent:event', {
        playerId: socket.id,
        event,
      });
    });

    socket.on('game:over', ({ roomCode, reason, stats }) => {
      const actualRoom = rooms.getRoomCodeForSocket(socket.id);
      if (!actualRoom || actualRoom !== roomCode) return;

      const result = rooms.recordGameOver(socket.id, reason, stats);
      if (!result) return;

      io.to(actualRoom).emit('match:ended', result.ended);
      io.to(actualRoom).emit('room:state', result.roomState);
    });

    socket.on('game:rematch_vote', ({ roomCode }) => {
      const actualRoom = rooms.getRoomCodeForSocket(socket.id);
      if (!actualRoom || actualRoom !== roomCode) return;

      const result = rooms.voteRematch(socket.id);
      if (!result) return;

      io.to(actualRoom).emit('room:state', result.roomState);
      if (result.matchStart) {
        io.to(actualRoom).emit('match:start', result.matchStart);
      }
    });

    const handleLeaveOrDisconnect = () => {
      const removed = rooms.removeSocket(socket.id);
      if (!removed) return;

      socket.leave(removed.roomCode);

      if (removed.ended) {
        io.to(removed.roomCode).emit('match:ended', removed.ended);
      }
      if (removed.remainingRoomState) {
        io.to(removed.roomCode).emit('room:state', removed.remainingRoomState);
      }
    };

    socket.on('room:leave', handleLeaveOrDisconnect);
    socket.on('disconnect', handleLeaveOrDisconnect);
  });
}
