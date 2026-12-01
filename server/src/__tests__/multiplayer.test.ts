import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import {
  PomGameEngine,
  type ClientToServerEvents,
  type MatchEndedPayload,
  type MatchStartPayload,
  type RoomActionResult,
  type ServerToClientEvents,
} from '@pom/shared';
import { io as createClient, type Socket } from 'socket.io-client';
import { createPomServer } from '../index.js';

type TestSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

function waitForEvent<K extends keyof ServerToClientEvents>(
  socket: TestSocket,
  event: K,
  timeoutMs = 5000
): Promise<Parameters<ServerToClientEvents[K]>[0]> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timeout waiting for socket event "${String(event)}"`));
    }, timeoutMs);
    (socket as Socket).once(event as string, (payload: Parameters<ServerToClientEvents[K]>[0]) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

async function run(): Promise<void> {
  console.log('Running Pom! Pom! Party! Live Socket.io Multiplayer Integration Tests...\n');

  const { httpServer, io, rooms } = createPomServer();
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const port = (httpServer.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  let host: TestSocket | null = null;
  let guest: TestSocket | null = null;

  try {
    // 1. Health endpoint
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const healthJson = (await healthRes.json()) as { ok: boolean; activeRooms: number };
    assert.equal(healthJson.ok, true);
    console.log('  [PASS] Express /api/health endpoint responds 200 OK');

    // Connect two real Socket.io clients
    host = createClient(baseUrl, { transports: ['websocket'] });
    guest = createClient(baseUrl, { transports: ['websocket'] });
    await Promise.all([
      new Promise<void>((res) => host!.once('connect', res)),
      new Promise<void>((res) => guest!.once('connect', res)),
    ]);

    // 2. Host creates 6-char room; invalid code rejected; Guest joins cleanly
    const createRes = await new Promise<RoomActionResult>((resolve) => {
      host!.emit('room:create', { nickname: '黎恩房主', character: 'rean' }, resolve);
    });
    assert.equal(createRes.ok, true);
    assert.ok(createRes.roomState);
    const roomCode = createRes.roomState.roomCode;
    assert.equal(roomCode.length, 6);

    const badJoin = await new Promise<RoomActionResult>((resolve) => {
      guest!.emit(
        'room:join',
        { roomCode: 'ZZZZZZ', nickname: '缇欧', character: 'tio' },
        resolve
      );
    });
    assert.equal(badJoin.ok, false);

    const joinRes = await new Promise<RoomActionResult>((resolve) => {
      guest!.emit(
        'room:join',
        { roomCode, nickname: '缇欧客机', character: 'tio' },
        resolve
      );
    });
    assert.equal(joinRes.ok, true);
    assert.equal(joinRes.roomState?.players.length, 2);
    console.log(`  [PASS] 6-char room creation (${roomCode}), invalid code rejection, and guest join`);

    // 3. Both set Ready -> server broadcasts identical PRNG seed in match:start!
    const hostStartP = waitForEvent(host, 'match:start');
    const guestStartP = waitForEvent(guest, 'match:start');
    host.emit('room:set_ready', { roomCode, ready: true });
    guest.emit('room:set_ready', { roomCode, ready: true });

    const [hostStart, guestStart] = (await Promise.all([
      hostStartP,
      guestStartP,
    ])) as [MatchStartPayload, MatchStartPayload];

    assert.equal(hostStart.seed, guestStart.seed);
    assert.equal(hostStart.round, 1);

    const hostEngine = new PomGameEngine({
      seed: hostStart.seed,
      initialRows: hostStart.initialRows,
      skipStartIntro: true,
      speedProfile: 'pvp',
    });
    const guestEngine = new PomGameEngine({
      seed: guestStart.seed,
      initialRows: guestStart.initialRows,
      skipStartIntro: true,
      speedProfile: 'pvp',
    });
    hostEngine.start();
    guestEngine.start();
    assert.deepEqual(
      hostEngine.getSnapshot().nextQueue,
      guestEngine.getSnapshot().nextQueue
    );
    console.log('  [PASS] Ready handshake issues identical PRNG seed & 100% synced NEXT queues');

    // 4. Real-time board sync + instant S-Craft Attack relay
    const oppStateP = waitForEvent(guest, 'opponent:state');
    const oppEventP = waitForEvent(guest, 'opponent:event');

    hostEngine.addDebugCp(320);
    const lines = hostEngine.triggerAttack();
    assert.equal(lines, 3);
    const hostEvents = hostEngine.drainEvents();
    const attackEvent = hostEvents.find((e) => e.type === 'attack_sent')!;
    assert.ok(attackEvent);

    host.emit('game:sync_state', { roomCode, snapshot: hostEngine.getSnapshot() });
    host.emit('game:event', { roomCode, event: attackEvent });

    const [receivedState, receivedEvent] = await Promise.all([oppStateP, oppEventP]);
    assert.equal(receivedState.playerId, host.id);
    assert.equal(receivedEvent.event.type, 'attack_sent');
    if (receivedEvent.event.type === 'attack_sent') {
      guestEngine.receiveAttack(receivedEvent.event.lines);
      assert.equal(guestEngine.getPhase(), 'RISING');
      assert.equal(guestEngine.getSnapshot().risingRowsCount, 3);
    }
    console.log('  [PASS] Real-time board snapshot sync & instant S-Craft Attack relay verified');

    // 5. Game Over settlement -> BOTH clients receive match:ended with exact winnerId
    const hostEndP = waitForEvent(host, 'match:ended');
    const guestEndP = waitForEvent(guest, 'match:ended');
    guest.emit('game:over', {
      roomCode,
      reason: 'center_top_out',
      stats: guestEngine.getSnapshot().stats,
    });
    const [hostEnd, guestEnd] = (await Promise.all([hostEndP, guestEndP])) as [
      MatchEndedPayload,
      MatchEndedPayload
    ];
    assert.equal(hostEnd.winnerId, host.id);
    assert.equal(guestEnd.loserId, guest.id);
    assert.equal(hostEnd.reason, 'center_top_out');
    console.log('  [PASS] Game-over settlement broadcasts authoritative winner & stats');

    // 6. Two-player Rematch vote -> starts Round 2 with brand-new shared seed
    const r2HostP = waitForEvent(host, 'match:start');
    const r2GuestP = waitForEvent(guest, 'match:start');
    host.emit('game:rematch_vote', { roomCode });
    guest.emit('game:rematch_vote', { roomCode });
    const [r2Host, r2Guest] = (await Promise.all([r2HostP, r2GuestP])) as [
      MatchStartPayload,
      MatchStartPayload
    ];
    assert.equal(r2Host.round, 2);
    assert.equal(r2Host.seed, r2Guest.seed);
    assert.notEqual(r2Host.seed, hostStart.seed);
    console.log('  [PASS] Rematch voting launches Round 2 with fresh shared PRNG seed');

    // 7. Disconnect mid-match -> Host immediately wins by disconnect forfeit
    const dcEndP = waitForEvent(host, 'match:ended');
    guest.disconnect();
    const dcEnd = (await dcEndP) as MatchEndedPayload;
    assert.equal(dcEnd.reason, 'disconnect');
    assert.equal(dcEnd.winnerId, host.id);
    console.log('  [PASS] Mid-match disconnect immediately awards forfeit victory to remaining player');

    host.disconnect();
    await new Promise((r) => setTimeout(r, 100));
    assert.equal(rooms.getRoomCount(), 0);
    console.log('  [PASS] Empty room automatically cleaned up after all players leave');

    console.log('\nAll multiplayer integration tests passed!\n');
  } finally {
    host?.disconnect();
    guest?.disconnect();
    io.close();
    httpServer.close();
  }
}

run().catch((err) => {
  console.error('\nMultiplayer test failed:', err);
  process.exit(1);
});
