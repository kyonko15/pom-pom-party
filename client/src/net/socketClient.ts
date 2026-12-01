import type {
  ClientToServerEvents,
  ServerToClientEvents,
} from '@pom/shared';
import { io, type Socket } from 'socket.io-client';

export type PomClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

let sharedSocket: PomClientSocket | null = null;

export function getServerUrl(): string {
  const envUrl = (import.meta as unknown as { env?: Record<string, string> }).env
    ?.VITE_SERVER_URL;
  if (envUrl && envUrl.trim().length > 0) {
    return envUrl.trim();
  }
  if (typeof window !== 'undefined') {
    // In Vite dev mode (port 5173), connect to backend on port 3001;
    // in single-port production / tunnel / cloud deployment, connect directly to same origin!
    if (window.location.port === '5173' || window.location.port === '4173') {
      return `${window.location.protocol}//${window.location.hostname}:3001`;
    }
    return window.location.origin;
  }
  return 'http://localhost:3001';
}

export function getOrCreateSocket(): PomClientSocket {
  if (!sharedSocket) {
    sharedSocket = io(getServerUrl(), {
      autoConnect: false,
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 1000,
    });
  }
  return sharedSocket;
}

export function connectSocket(): PomClientSocket {
  const s = getOrCreateSocket();
  if (!s.connected) {
    s.connect();
  }
  return s;
}
