import { env, exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import type { WorkerEnv } from './env';
import { sha256Hex } from './limits';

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

    const viewerErrorPromise = nextSocketMessageOfType(viewer, 'error');
    viewer.send(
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
    viewer.close();
    lockedViewer.close();
  });
});
