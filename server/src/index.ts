import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  ClientToServerEvents,
  ServerToClientEvents,
} from '@pom/shared';
import cors from 'cors';
import express from 'express';
import { Server } from 'socket.io';
import { RoomManager } from './RoomManager.js';
import { registerSocketHandlers } from './socketHandlers.js';

export interface PomServerInstance {
  app: express.Express;
  httpServer: http.Server;
  io: Server<ClientToServerEvents, ServerToClientEvents>;
  rooms: RoomManager;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLIENT_DIST_DIR = path.resolve(__dirname, '../../client/dist');

export function createPomServer(): PomServerInstance {
  const app = express();
  app.use(cors({ origin: true, credentials: true }));
  app.use(express.json());

  const rooms = new RoomManager();

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'pom-pom-party-server',
      activeRooms: rooms.getRoomCount(),
      timestamp: Date.now(),
    });
  });

  // Single-port production/friend-play mode: serve built client/dist automatically if present!
  if (fs.existsSync(CLIENT_DIST_DIR)) {
    app.use(express.static(CLIENT_DIST_DIR));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/socket.io')) {
        next();
        return;
      }
      res.sendFile(path.join(CLIENT_DIST_DIR, 'index.html'));
    });
  }

  const httpServer = http.createServer(app);
  const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
    cors: {
      origin: true,
      methods: ['GET', 'POST'],
      credentials: true,
    },
  });

  registerSocketHandlers(io, rooms);

  return { app, httpServer, io, rooms };
}

// Only start listening when executed directly as the server entry point
const isMain =
  process.argv[1] &&
  (process.argv[1].endsWith('index.ts') || process.argv[1].endsWith('index.js'));

if (isMain) {
  const PORT = Number(process.env.PORT ?? 3001);
  const { httpServer } = createPomServer();
  httpServer.listen(PORT, '0.0.0.0', () => {
    const hasDist = fs.existsSync(CLIENT_DIST_DIR);
    console.log(
      `[Pom! Pom! Party! Server] Listening on http://localhost:${PORT} (Socket.io ready${
        hasDist ? ' + serving client/dist on single port!' : ''
      })`
    );
  });
}
