import { runInDurableObject } from 'cloudflare:test';
import { env, exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import type { WorkerEnv } from './env';
import { sha256Hex } from './limits';
import type { Room } from './room';

const pagesOrigin = 'https://relay-stream.pages.dev';
const worker = exports as unknown as {
  default: {
    fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
  };
};
const bindings = env as unknown as WorkerEnv;

function nextSocketMessage(
  socket: WebSocket,
): Promise<Record<string, unknown>> {
  return new Promise((resolve) => {
    socket.addEventListener(
      'message',
      (event) =>
        resolve(JSON.parse(String(event.data)) as Record<string, unknown>),
      { once: true },
    );
  });
}

async function nextSocketMessageOfType(
  socket: WebSocket,
  type: string,
): Promise<Record<string, unknown>> {
  let message = await nextSocketMessage(socket);
  while (message.type !== type) message = await nextSocketMessage(socket);
  return message;
}

async function openRoomSocket(stub: DurableObjectStub): Promise<WebSocket> {
  const response = await stub.fetch('https://relay.internal/ws', {
    headers: { Upgrade: 'websocket' },
  });
  if (response.status !== 101) {
    throw new Error(`Expected WebSocket upgrade, got ${response.status}.`);
  }
  const socket = (response as Response & { webSocket?: WebSocket }).webSocket;
  if (!socket)
    throw new Error('The WebSocket upgrade returned no client socket.');
  socket.accept();
  return socket;
}

describe('signal worker', () => {
  it('serves the health endpoint', async () => {
    const response = await worker.default.fetch(
      'https://relay-signal.test/api/health',
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
  });

  it('rejects room creation without an allowed origin and stays closed without its PIN secret', async () => {
    const missingOrigin = await worker.default.fetch(
      'https://relay-signal.test/api/rooms',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: 'not-a-real-pin' }),
      },
    );
    expect(missingOrigin.status).toBe(403);

    const missingSecret = await worker.default.fetch(
      'https://relay-signal.test/api/rooms',
      {
        method: 'POST',
        headers: { Origin: pagesOrigin, 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: 'not-a-real-pin' }),
      },
    );
    expect(missingSecret.status).toBe(503);
    expect(await missingSecret.json()).toEqual({
      error: 'service_not_configured',
    });
  });

  it('enforces the configured failed-PIN rate limit binding', async () => {
    const key = crypto.randomUUID();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      expect((await bindings.PIN_LIMITER.limit({ key })).success).toBe(true);
    }
    expect((await bindings.PIN_LIMITER.limit({ key })).success).toBe(false);
  });

  it('returns the same public error for a missing code and an expired room', async () => {
    const code = '234567';
    const stub = bindings.ROOMS.get(bindings.ROOMS.idFromName(code));
    const initialize = await stub.fetch('https://relay.internal/initialize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        createdAt: Date.now() - 10_000,
        expiresAt: Date.now() - 1,
        hostKeyHash: '0'.repeat(64),
      }),
    });
    expect(initialize.status).toBe(201);
    await runInDurableObject<Room>(stub, async (_instance, state) => {
      await state.storage.put('room', {
        createdAt: Date.now() - 10_000,
        expiresAt: Date.now() - 1,
        hostKeyHash: '0'.repeat(64),
        closedAt: null,
        hostOfflineSince: null,
        live: false,
        locked: false,
        privateMode: true,
        askFirst: true,
        maxViewers: 6,
      });
      const instance = _instance;
      await instance.alarm();
      const room = await state.storage.get<{ closedAt: number | null }>('room');
      if (!room || room.closedAt === null)
        throw new Error('Room expiry alarm did not close the room.');
    });

    const request = (roomCode: string) =>
      worker.default.fetch(
        `https://relay-signal.test/api/rooms/${roomCode}/ws`,
        {
          headers: { Origin: pagesOrigin, Upgrade: 'websocket' },
        },
      );
    const missing = await request('234568');
    const expired = await request(code);
    expect(missing.status).toBe(404);
    expect(expired.status).toBe(404);
    expect(await missing.json()).toEqual({ error: 'bad_code' });
    expect(await expired.json()).toEqual({ error: 'bad_code' });
  });

  it('rejects a host hello when its key does not match the room secret', async () => {
    const code = '345678';
    const stub = bindings.ROOMS.get(bindings.ROOMS.idFromName(code));
    const initialize = await stub.fetch('https://relay.internal/initialize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        createdAt: Date.now(),
        expiresAt: Date.now() + 60 * 60 * 1_000,
        hostKeyHash: await sha256Hex('c'.repeat(32)),
      }),
    });
    expect(initialize.status).toBe(201);

    const upgrade = await stub.fetch('https://relay.internal/ws', {
      headers: { Upgrade: 'websocket' },
    });
    expect(upgrade.status).toBe(101);
    const socket = (upgrade as Response & { webSocket?: WebSocket }).webSocket;
    expect(socket).toBeDefined();
    socket?.accept();
    const message = new Promise<unknown>((resolve) => {
      socket?.addEventListener(
        'message',
        (event) => resolve(JSON.parse(String(event.data))),
        { once: true },
      );
    });
    socket?.send(
      JSON.stringify({
        v: 1,
        type: 'hello',
        role: 'host',
        hostKey: 'x'.repeat(32),
      }),
    );
    expect(await message).toEqual({ v: 1, type: 'error', code: 'denied' });
    socket?.close();
  });

  it('approves a viewer and rejects viewer attempts to send host-only offers', async () => {
    const code = '456789';
    const hostKey = 'h'.repeat(32);
    const stub = bindings.ROOMS.get(bindings.ROOMS.idFromName(code));
    const initialize = await stub.fetch('https://relay.internal/initialize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        createdAt: Date.now(),
        expiresAt: Date.now() + 60 * 60 * 1_000,
        hostKeyHash: await sha256Hex(hostKey),
      }),
    });
    expect(initialize.status).toBe(201);

    const host = await openRoomSocket(stub);
    const hostWelcomePromise = nextSocketMessage(host);
    host.send(JSON.stringify({ v: 1, type: 'hello', role: 'host', hostKey }));
    expect((await hostWelcomePromise).type).toBe('welcome');
    const pongPromise = nextSocketMessageOfType(host, 'pong');
    host.send(JSON.stringify({ v: 1, type: 'ping', at: 123 }));
    expect(await pongPromise).toEqual({ v: 1, type: 'pong', at: 123 });

    const viewer = await openRoomSocket(stub);
    const viewerWelcomePromise = nextSocketMessage(viewer);
    const joinRequestPromise = nextSocketMessageOfType(host, 'join-request');
    viewer.send(
      JSON.stringify({ v: 1, type: 'hello', role: 'viewer', name: 'Guest' }),
    );
    const viewerWelcome = await viewerWelcomePromise;
    const joinRequest = await joinRequestPromise;
    expect(viewerWelcome.type).toBe('welcome');
    expect(joinRequest.type).toBe('join-request');

    const viewerId = String(viewerWelcome.viewerId);
    const joinDecisionPromise = nextSocketMessageOfType(
      viewer,
      'join-decision',
    );
    host.send(
      JSON.stringify({
        v: 1,
        type: 'join-decision',
        viewerId,
        allow: true,
      }),
    );
    expect(await joinDecisionPromise).toMatchObject({
      type: 'join-decision',
      allowed: true,
    });

    const originalViewerId = String(viewerWelcome.viewerId);
    const viewerToken = String(viewerWelcome.viewerToken);
    const viewerLeftPromise = nextSocketMessageOfType(host, 'viewer-left');
    viewer.close();
    await viewerLeftPromise;

    const reconnectedViewer = await openRoomSocket(stub);
    const reconnectWelcomePromise = nextSocketMessage(reconnectedViewer);
    const viewerJoinedPromise = nextSocketMessageOfType(host, 'viewer-joined');
    reconnectedViewer.send(
      JSON.stringify({
        v: 1,
        type: 'hello',
        role: 'viewer',
        name: 'Guest',
        viewerToken,
      }),
    );
    const reconnectWelcome = await reconnectWelcomePromise;
    expect(reconnectWelcome.viewerId).toBe(originalViewerId);
    expect((await viewerJoinedPromise).viewerId).toBe(originalViewerId);

    const viewerErrorPromise = nextSocketMessageOfType(
      reconnectedViewer,
      'error',
    );
    reconnectedViewer.send(
      JSON.stringify({
        v: 1,
        type: 'offer',
        to: 'viewer_abcdefgh',
        sdp: 'test-offer',
      }),
    );
    expect(await viewerErrorPromise).toEqual({
      v: 1,
      type: 'error',
      code: 'bad_message',
    });

    const lockedStatePromise = nextSocketMessageOfType(host, 'room-state');
    host.send(
      JSON.stringify({
        v: 1,
        type: 'room-update',
        live: true,
        locked: true,
        askFirst: true,
        maxViewers: 6,
        privateMode: true,
      }),
    );
    expect((await lockedStatePromise).roomState).toMatchObject({
      locked: true,
    });

    const lockedViewer = await openRoomSocket(stub);
    const lockedErrorPromise = nextSocketMessageOfType(lockedViewer, 'error');
    lockedViewer.send(
      JSON.stringify({ v: 1, type: 'hello', role: 'viewer', name: 'Guest' }),
    );
    expect(await lockedErrorPromise).toEqual({
      v: 1,
      type: 'error',
      code: 'room_locked',
    });

    const endRoomPromise = nextSocketMessageOfType(host, 'error');
    host.send(JSON.stringify({ v: 1, type: 'end-room' }));
    expect(await endRoomPromise).toMatchObject({ code: 'room_closed' });
    const closedRoom = await stub.fetch('https://relay.internal/ws', {
      headers: { Upgrade: 'websocket' },
    });
    expect(closedRoom.status).toBe(404);
    expect(await closedRoom.json()).toEqual({ error: 'bad_code' });
    host.close();
    reconnectedViewer.close();
    lockedViewer.close();
  });

  it('rejects additional viewers when the room reaches its configured capacity', async () => {
    const code = '56789A';
    const hostKey = 'r'.repeat(32);
    const stub = bindings.ROOMS.get(bindings.ROOMS.idFromName(code));
    const initialize = await stub.fetch('https://relay.internal/initialize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        createdAt: Date.now(),
        expiresAt: Date.now() + 60 * 60 * 1_000,
        hostKeyHash: await sha256Hex(hostKey),
      }),
    });
    expect(initialize.status).toBe(201);

    const host = await openRoomSocket(stub);
    const hostWelcome = nextSocketMessage(host);
    host.send(JSON.stringify({ v: 1, type: 'hello', role: 'host', hostKey }));
    await hostWelcome;
    const statePromise = nextSocketMessageOfType(host, 'room-state');
    host.send(
      JSON.stringify({
        v: 1,
        type: 'room-update',
        live: false,
        locked: false,
        askFirst: false,
        maxViewers: 1,
        privateMode: true,
      }),
    );
    await statePromise;

    const firstViewer = await openRoomSocket(stub);
    const firstWelcome = nextSocketMessage(firstViewer);
    firstViewer.send(
      JSON.stringify({ v: 1, type: 'hello', role: 'viewer', name: 'One' }),
    );
    expect((await firstWelcome).type).toBe('welcome');

    const fullViewer = await openRoomSocket(stub);
    const fullError = nextSocketMessageOfType(fullViewer, 'error');
    fullViewer.send(
      JSON.stringify({ v: 1, type: 'hello', role: 'viewer', name: 'Two' }),
    );
    expect(await fullError).toEqual({
      v: 1,
      type: 'error',
      code: 'room_full',
    });
    host.close();
    firstViewer.close();
    fullViewer.close();
  });

  it('lets the host remove a viewer and rejects that viewer token afterward', async () => {
    const code = '6789AB';
    const hostKey = 'k'.repeat(32);
    const stub = bindings.ROOMS.get(bindings.ROOMS.idFromName(code));
    const initialize = await stub.fetch('https://relay.internal/initialize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        createdAt: Date.now(),
        expiresAt: Date.now() + 60 * 60 * 1_000,
        hostKeyHash: await sha256Hex(hostKey),
      }),
    });
    expect(initialize.status).toBe(201);

    const host = await openRoomSocket(stub);
    const hostWelcome = nextSocketMessage(host);
    host.send(JSON.stringify({ v: 1, type: 'hello', role: 'host', hostKey }));
    await hostWelcome;
    const roomState = nextSocketMessageOfType(host, 'room-state');
    host.send(
      JSON.stringify({
        v: 1,
        type: 'room-update',
        live: false,
        locked: false,
        askFirst: false,
        maxViewers: 6,
        privateMode: false,
      }),
    );
    await roomState;

    const viewer = await openRoomSocket(stub);
    const viewerWelcome = nextSocketMessage(viewer);
    viewer.send(
      JSON.stringify({ v: 1, type: 'hello', role: 'viewer', name: 'Guest' }),
    );
    const welcome = await viewerWelcome;
    const viewerId = String(welcome.viewerId);
    const viewerToken = String(welcome.viewerToken);
    const kicked = nextSocketMessageOfType(viewer, 'error');
    host.send(JSON.stringify({ v: 1, type: 'kick', viewerId }));
    expect(await kicked).toEqual({ v: 1, type: 'error', code: 'kicked' });

    const reconnect = await openRoomSocket(stub);
    const reconnectError = nextSocketMessageOfType(reconnect, 'error');
    reconnect.send(
      JSON.stringify({
        v: 1,
        type: 'hello',
        role: 'viewer',
        name: 'Guest',
        viewerToken,
      }),
    );
    expect(await reconnectError).toEqual({
      v: 1,
      type: 'error',
      code: 'kicked',
    });
    host.close();
    viewer.close();
    reconnect.close();
  });

  it('closes a socket after its heartbeat deadline passes', async () => {
    const code = '789AB2';
    const hostKey = 'm'.repeat(32);
    const stub = bindings.ROOMS.get(bindings.ROOMS.idFromName(code));
    const initialize = await stub.fetch('https://relay.internal/initialize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        createdAt: Date.now(),
        expiresAt: Date.now() + 60 * 60 * 1_000,
        hostKeyHash: await sha256Hex(hostKey),
      }),
    });
    expect(initialize.status).toBe(201);

    const host = await openRoomSocket(stub);
    const welcome = nextSocketMessage(host);
    host.send(JSON.stringify({ v: 1, type: 'hello', role: 'host', hostKey }));
    expect((await welcome).type).toBe('welcome');
    const socketClosed = new Promise<CloseEvent>((resolve) => {
      host.addEventListener('close', resolve, { once: true });
    });
    await runInDurableObject<Room>(stub, async (instance, state) => {
      const serverSocket = state.getWebSockets()[0];
      if (!serverSocket)
        throw new Error('Expected an authenticated host socket.');
      const attachment = serverSocket.deserializeAttachment() as {
        lastPingAt: number;
      };
      serverSocket.serializeAttachment({
        ...attachment,
        lastPingAt: Date.now() - 46_000,
      });
      await instance.alarm();
    });
    expect((await socketClosed).code).toBe(4005);
  });

  it('routes ephemeral chat, collaborative queue, synced playback, and cleans up on close', async () => {
    const code = '89AB23';
    const hostKey = 'q'.repeat(32);
    const stub = bindings.ROOMS.get(bindings.ROOMS.idFromName(code));
    const initialize = await stub.fetch('https://relay.internal/initialize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        createdAt: Date.now(),
        expiresAt: Date.now() + 60 * 60 * 1_000,
        hostKeyHash: await sha256Hex(hostKey),
      }),
    });
    expect(initialize.status).toBe(201);

    const host = await openRoomSocket(stub);
    const hostWelcomePromise = nextSocketMessage(host);
    host.send(
      JSON.stringify({
        v: 1,
        type: 'hello',
        role: 'host',
        hostKey,
        name: 'Host',
        avatarId: 'spark',
      }),
    );
    await hostWelcomePromise;
    const updatePromise = nextSocketMessageOfType(host, 'room-state');
    host.send(
      JSON.stringify({
        v: 1,
        type: 'room-update',
        live: false,
        locked: false,
        askFirst: false,
        maxViewers: 6,
        privateMode: false,
      }),
    );
    await updatePromise;

    const viewer = await openRoomSocket(stub);
    const viewerWelcomePromise = nextSocketMessage(viewer);
    viewer.send(
      JSON.stringify({
        v: 1,
        type: 'hello',
        role: 'viewer',
        name: 'Ana',
        avatarId: 'luna',
      }),
    );
    const viewerWelcome = await viewerWelcomePromise;
    expect(viewerWelcome.type).toBe('welcome');

    const hostChatPromise = nextSocketMessageOfType(host, 'chat-message');
    const viewerChatPromise = nextSocketMessageOfType(viewer, 'chat-message');
    viewer.send(
      JSON.stringify({
        v: 1,
        type: 'chat-send',
        clientMessageId: 'cmsg_1',
        text: 'Hola sala',
      }),
    );
    const hostChat = (await hostChatPromise).message as Record<string, unknown>;
    const viewerChat = (await viewerChatPromise).message as Record<
      string,
      unknown
    >;
    expect(hostChat.seq).toBe(1);
    expect(hostChat.displayName).toBe('Ana');
    expect(hostChat.avatarId).toBe('luna');
    expect(viewerChat.text).toBe('Hola sala');

    const queuePromise = nextSocketMessageOfType(host, 'queue-state');
    const playbackPromise = nextSocketMessageOfType(host, 'playback-state');
    viewer.send(
      JSON.stringify({
        v: 1,
        type: 'queue-add',
        videoId: 'dQw4w9WgXcQ',
        title: 'First Clip',
        channel: 'Test Channel',
        durationSeconds: 32,
      }),
    );
    const queueState = (await queuePromise).queue as {
      currentIndex: number;
      items: Array<{ id: string; videoId: string }>;
    };
    expect(queueState.currentIndex).toBe(0);
    expect(queueState.items).toHaveLength(1);
    expect((await playbackPromise).playback).toMatchObject({
      mediaKind: 'youtube',
      mediaId: 'dQw4w9WgXcQ',
      paused: false,
    });

    const pausePromise = nextSocketMessageOfType(viewer, 'playback-state');
    viewer.send(
      JSON.stringify({
        v: 1,
        type: 'playback-command',
        command: 'pause',
        mediaId: 'dQw4w9WgXcQ',
        position: 12.5,
      }),
    );
    expect((await pausePromise).playback).toMatchObject({
      paused: true,
      position: 12.5,
    });

    const endPromise = nextSocketMessageOfType(viewer, 'error');
    host.send(JSON.stringify({ v: 1, type: 'end-room' }));
    expect(await endPromise).toMatchObject({ code: 'room_closed' });

    await runInDurableObject<Room>(stub, async (_instance, state) => {
      expect(await state.storage.get('chat')).toBeUndefined();
      expect(await state.storage.get('queue')).toBeUndefined();
      expect(await state.storage.get('playback')).toBeUndefined();
    });
    host.close();
    viewer.close();
  });

  it('gates YouTube helper endpoints by origin and validates video URLs', async () => {
    const blocked = await worker.default.fetch(
      'https://relay-signal.test/api/youtube/feed',
    );
    expect(blocked.status).toBe(403);

    const unconfiguredFeed = await worker.default.fetch(
      'https://relay-signal.test/api/youtube/feed?category=music',
      { headers: { Origin: pagesOrigin } },
    );
    expect(unconfiguredFeed.status).toBe(200);
    expect(await unconfiguredFeed.json()).toEqual({
      configured: false,
      items: [],
    });

    const badResolve = await worker.default.fetch(
      'https://relay-signal.test/api/youtube/resolve?url=https://evil.example/watch?v=dQw4w9WgXcQ',
      { headers: { Origin: pagesOrigin } },
    );
    expect(badResolve.status).toBe(400);
  });
});
