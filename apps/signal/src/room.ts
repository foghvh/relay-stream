import { DurableObject } from 'cloudflare:workers';
import {
  type ClientMessage,
  ClientMessageSchema,
  type IceServer,
  MAX_MESSAGE_BYTES,
  PROTOCOL_VERSION,
  type RoomState,
  type ServerMessage,
  ServerMessageSchema,
} from '@relay/shared';
import type { TurnEnv } from './env';
import {
  genericMissingRoomResponse,
  randomToken,
  sha256Hex,
  timingSafeTextEqual,
} from './limits';
import { generateIceServers, STUN_ONLY_ICE_SERVERS } from './turn';

const ROOM_KEY = 'room';
const HOST_GRACE_MS = 2 * 60 * 1_000;
const HANDSHAKE_MS = 5_000;
const HEARTBEAT_TIMEOUT_MS = 45_000;
const encoder = new TextEncoder();

type PeerAttachment = {
  authenticated: boolean;
  role?: 'host' | 'viewer';
  viewerId?: string;
  name?: string;
  tokenHash?: string;
  approved?: boolean;
  connectedAt: number;
  lastPingAt?: number;
};

type RoomRecord = {
  createdAt: number;
  expiresAt: number;
  hostKeyHash: string;
  closedAt: number | null;
  hostOfflineSince: number | null;
  live: boolean;
  locked: boolean;
  privateMode: boolean;
  askFirst: boolean;
  maxViewers: number;
};

type ViewerSession = {
  viewerId: string;
  approved: boolean;
};

type ErrorCode = Extract<ServerMessage, { type: 'error' }>['code'];

export class Room extends DurableObject<TurnEnv> {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (request.method === 'POST' && url.pathname.endsWith('/initialize')) {
      return this.initialize(request);
    }
    if (request.method === 'GET' && url.pathname.endsWith('/ws')) {
      return this.acceptSocket(request);
    }
    return new Response('Not found.', { status: 404 });
  }

  async webSocketMessage(
    socket: WebSocket,
    rawMessage: string | ArrayBuffer,
  ): Promise<void> {
    const byteLength =
      typeof rawMessage === 'string'
        ? encoder.encode(rawMessage).byteLength
        : rawMessage.byteLength;
    if (byteLength > MAX_MESSAGE_BYTES || typeof rawMessage !== 'string') {
      await this.reject(socket, 'bad_message');
      return;
    }

    let json: unknown;
    try {
      json = JSON.parse(rawMessage);
    } catch {
      await this.reject(socket, 'bad_message');
      return;
    }

    const parsed = ClientMessageSchema.safeParse(json);
    if (!parsed.success) {
      await this.reject(socket, 'bad_message');
      return;
    }

    const peer = this.readAttachment(socket);
    if (!peer?.authenticated) {
      if (parsed.data.type !== 'hello') {
        await this.reject(socket, 'bad_message');
        return;
      }
      await this.handleHello(socket, parsed.data);
      return;
    }

    if (parsed.data.type === 'hello') {
      await this.reject(socket, 'bad_message');
      return;
    }
    await this.handleAuthenticatedMessage(socket, peer, parsed.data);
  }

  async webSocketClose(socket: WebSocket): Promise<void> {
    await this.handleDisconnect(socket);
  }

  async webSocketError(socket: WebSocket): Promise<void> {
    await this.handleDisconnect(socket);
  }

  async alarm(): Promise<void> {
    let room = await this.getRoom();
    if (!room || room.closedAt !== null) return;
    const now = Date.now();
    for (const peer of this.getPeers()) {
      if (
        !peer.attachment.authenticated &&
        peer.attachment.connectedAt + HANDSHAKE_MS <= now
      ) {
        this.close(peer.socket, 1008, 'Handshake timeout.');
      } else if (
        peer.attachment.authenticated &&
        (peer.attachment.lastPingAt ?? peer.attachment.connectedAt) +
          HEARTBEAT_TIMEOUT_MS <=
          now
      ) {
        this.close(peer.socket, 4005, 'Heartbeat timeout.');
      }
    }
    room = (await this.getRoom()) ?? room;
    const hostGoneAt =
      room.hostOfflineSince === null
        ? null
        : room.hostOfflineSince + HOST_GRACE_MS;
    const expired = now >= room.expiresAt;
    const hostGraceExpired = hostGoneAt !== null && now >= hostGoneAt;

    if (expired || hostGraceExpired) {
      room.closedAt = now;
      await this.saveRoom(room);
      const code = hostGraceExpired && !expired ? 'host_gone' : 'room_closed';
      for (const socket of this.ctx.getWebSockets()) {
        this.send(socket, { v: PROTOCOL_VERSION, type: 'error', code });
        this.close(socket, 4000, code);
      }
      const kickedTokens = await this.ctx.storage.list({ prefix: 'kicked:' });
      if (kickedTokens.size > 0)
        await this.ctx.storage.delete([...kickedTokens.keys()]);
      return;
    }

    await this.scheduleAlarm(room);
  }

  private async initialize(request: Request): Promise<Response> {
    return this.ctx.blockConcurrencyWhile(async () => {
      let payload: unknown;
      try {
        payload = await request.json();
      } catch {
        return new Response('Invalid initialization.', { status: 400 });
      }
      if (!payload || typeof payload !== 'object')
        return new Response('Invalid initialization.', { status: 400 });
      const body = payload as Record<string, unknown>;
      if (
        typeof body.hostKeyHash !== 'string' ||
        !/^[a-f0-9]{64}$/.test(body.hostKeyHash) ||
        typeof body.createdAt !== 'number' ||
        typeof body.expiresAt !== 'number'
      )
        return new Response('Invalid initialization.', { status: 400 });

      const existing = await this.getRoom();
      if (existing) return new Response(null, { status: 409 });
      const room: RoomRecord = {
        createdAt: body.createdAt,
        expiresAt: body.expiresAt,
        hostKeyHash: body.hostKeyHash,
        closedAt: null,
        hostOfflineSince: null,
        live: false,
        locked: false,
        privateMode: true,
        askFirst: true,
        maxViewers: 6,
      };
      await this.saveRoom(room);
      await this.scheduleAlarm(room);
      return new Response(null, { status: 201 });
    });
  }

  private async acceptSocket(request: Request): Promise<Response> {
    const room = await this.getRoom();
    if (!room || room.closedAt !== null || Date.now() >= room.expiresAt) {
      return genericMissingRoomResponse();
    }
    const upgrade = request.headers.get('Upgrade')?.toLowerCase();
    if (upgrade !== 'websocket')
      return new Response('WebSocket upgrade required.', { status: 426 });

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    server.serializeAttachment({
      authenticated: false,
      connectedAt: Date.now(),
    } satisfies PeerAttachment);
    this.ctx.acceptWebSocket(server);
    await this.scheduleAlarm(room);
    return new Response(null, { status: 101, webSocket: client });
  }

  private async handleHello(
    socket: WebSocket,
    message: Extract<ClientMessage, { type: 'hello' }>,
  ): Promise<void> {
    const room = await this.getRoom();
    if (!room || room.closedAt !== null || Date.now() >= room.expiresAt) {
      await this.reject(socket, 'bad_code');
      return;
    }

    if (message.role === 'host') {
      const candidateHash = await sha256Hex(message.hostKey ?? '');
      if (!timingSafeTextEqual(candidateHash, room.hostKeyHash)) {
        await this.reject(socket, 'denied');
        return;
      }
      for (const peer of this.getPeers()) {
        if (peer.socket !== socket && peer.attachment.role === 'host')
          this.close(peer.socket, 4001, 'Host reconnected.');
      }
      this.attach(socket, {
        authenticated: true,
        role: 'host',
        viewerId: 'host',
        connectedAt: Date.now(),
        lastPingAt: Date.now(),
      });
      room.hostOfflineSince = null;
      await this.saveRoom(room);
      await this.scheduleAlarm(room);
      let iceServers: IceServer[] = [];
      try {
        iceServers = await generateIceServers(this.env);
      } catch {
        iceServers = STUN_ONLY_ICE_SERVERS;
      }
      this.send(socket, {
        v: PROTOCOL_VERSION,
        type: 'welcome',
        viewerId: 'host',
        iceServers,
        roomState: await this.roomState(room),
      });
      await this.broadcastRoomState(room);
      for (const peer of this.getPeers()) {
        if (
          peer.attachment.role === 'viewer' &&
          peer.attachment.approved === false
        ) {
          this.send(socket, {
            v: PROTOCOL_VERSION,
            type: 'join-request',
            viewerId: peer.attachment.viewerId ?? '',
            name: peer.attachment.name ?? 'Guest',
          });
        }
      }
      return;
    }

    const priorTokenHash = message.viewerToken
      ? await sha256Hex(message.viewerToken)
      : undefined;
    if (
      priorTokenHash &&
      (await this.ctx.storage.get<boolean>(`kicked:${priorTokenHash}`))
    ) {
      await this.reject(socket, 'kicked');
      return;
    }
    const priorSession = priorTokenHash
      ? await this.ctx.storage.get<ViewerSession>(`viewer:${priorTokenHash}`)
      : undefined;
    const viewerId = priorSession?.viewerId ?? `viewer_${randomToken(8)}`;
    const sessions = this.getPeers().filter(
      (peer) => peer.attachment.role === 'viewer',
    );
    const reconnecting = sessions.some(
      (peer) => peer.attachment.viewerId === viewerId,
    );
    if (room.locked) {
      await this.reject(socket, 'room_locked');
      return;
    }
    const activeViewerCount = sessions.filter(
      (peer) => peer.attachment.viewerId !== viewerId,
    ).length;
    if (!reconnecting && activeViewerCount >= room.maxViewers) {
      await this.reject(socket, 'room_full');
      return;
    }

    for (const peer of sessions) {
      if (peer.attachment.viewerId === viewerId && peer.socket !== socket)
        this.close(peer.socket, 4001, 'Viewer reconnected.');
    }
    const viewerToken = priorSession
      ? (message.viewerToken ?? randomToken())
      : randomToken();
    const tokenHash = await sha256Hex(viewerToken);
    const approved = priorSession?.approved ?? !room.askFirst;
    const name = message.name?.trim().slice(0, 24) || 'Guest';
    this.attach(socket, {
      authenticated: true,
      role: 'viewer',
      viewerId,
      name,
      tokenHash,
      approved,
      connectedAt: Date.now(),
      lastPingAt: Date.now(),
    });
    await this.ctx.storage.put<ViewerSession>(`viewer:${tokenHash}`, {
      viewerId,
      approved,
    });
    await this.scheduleAlarm(room);

    let iceServers: IceServer[] = [];
    try {
      iceServers = await generateIceServers(this.env);
    } catch {
      iceServers = STUN_ONLY_ICE_SERVERS;
    }
    this.send(socket, {
      v: PROTOCOL_VERSION,
      type: 'welcome',
      viewerId,
      viewerToken,
      iceServers,
      roomState: await this.roomState(room),
    });

    const host = this.getPeers().find(
      (peer) => peer.attachment.role === 'host',
    );
    if (approved) {
      if (host)
        this.send(host.socket, {
          v: PROTOCOL_VERSION,
          type: 'viewer-joined',
          viewerId,
          name,
        });
    } else if (host) {
      this.send(host.socket, {
        v: PROTOCOL_VERSION,
        type: 'join-request',
        viewerId,
        name,
      });
    }
    await this.broadcastRoomState(room);
  }

  private async handleAuthenticatedMessage(
    socket: WebSocket,
    peer: PeerAttachment,
    message: Exclude<ClientMessage, { type: 'hello' }>,
  ): Promise<void> {
    const room = await this.getRoom();
    if (!room || room.closedAt !== null) {
      await this.reject(socket, 'room_closed');
      return;
    }
    const host = peer.role === 'host';
    const viewerId = peer.viewerId ?? '';
    const hostSocket = this.getPeers().find(
      (candidate) => candidate.attachment.role === 'host',
    )?.socket;

    if (!host && peer.approved === false && message.type !== 'ping') {
      await this.reject(socket, 'denied');
      return;
    }

    if (message.type === 'ping') {
      this.attach(socket, { ...peer, lastPingAt: Date.now() });
      this.send(socket, { v: PROTOCOL_VERSION, type: 'pong', at: message.at });
      await this.scheduleAlarm(room);
      return;
    }
    if (host && message.type === 'room-update') {
      room.live = message.live;
      room.locked = message.locked;
      room.askFirst = message.askFirst;
      room.maxViewers = message.maxViewers;
      room.privateMode = message.privateMode;
      await this.saveRoom(room);
      await this.broadcastRoomState(room);
      return;
    }
    if (host && message.type === 'join-decision') {
      const viewer = this.getPeers().find(
        (candidate) =>
          candidate.attachment.role === 'viewer' &&
          candidate.attachment.viewerId === message.viewerId,
      );
      if (viewer?.attachment.approved !== false) return;
      const tokenHash = viewer.attachment.tokenHash;
      if (tokenHash)
        await this.ctx.storage.put<ViewerSession>(`viewer:${tokenHash}`, {
          viewerId: message.viewerId,
          approved: message.allow,
        });
      this.attach(viewer.socket, {
        ...viewer.attachment,
        approved: message.allow,
      });
      this.send(viewer.socket, {
        v: PROTOCOL_VERSION,
        type: 'join-decision',
        allowed: message.allow,
      });
      if (message.allow) {
        this.send(viewer.socket, {
          v: PROTOCOL_VERSION,
          type: 'room-state',
          roomState: await this.roomState(room),
        });
        this.send(socket, {
          v: PROTOCOL_VERSION,
          type: 'viewer-joined',
          viewerId: message.viewerId,
          name: viewer.attachment.name ?? 'Guest',
        });
      } else {
        this.send(viewer.socket, {
          v: PROTOCOL_VERSION,
          type: 'error',
          code: 'denied',
        });
        this.close(viewer.socket, 4003, 'Access denied.');
      }
      await this.broadcastRoomState(room);
      return;
    }
    if (host && message.type === 'offer') {
      const viewer = this.getPeers().find(
        (candidate) =>
          candidate.attachment.role === 'viewer' &&
          candidate.attachment.viewerId === message.to &&
          candidate.attachment.approved,
      );
      if (viewer)
        this.send(viewer.socket, {
          v: PROTOCOL_VERSION,
          type: 'offer',
          sdp: message.sdp,
        });
      return;
    }
    if (!host && message.type === 'answer') {
      if (hostSocket)
        this.send(hostSocket, {
          v: PROTOCOL_VERSION,
          type: 'answer',
          from: viewerId,
          sdp: message.sdp,
        });
      return;
    }
    if (message.type === 'ice') {
      if (host && message.to) {
        const viewer = this.getPeers().find(
          (candidate) =>
            candidate.attachment.role === 'viewer' &&
            candidate.attachment.viewerId === message.to &&
            candidate.attachment.approved,
        );
        if (viewer)
          this.send(viewer.socket, {
            v: PROTOCOL_VERSION,
            type: 'ice',
            from: 'host',
            candidate: message.candidate,
          });
      } else if (!host && !message.to && hostSocket) {
        this.send(hostSocket, {
          v: PROTOCOL_VERSION,
          type: 'ice',
          from: viewerId,
          candidate: message.candidate,
        });
      } else {
        await this.reject(socket, 'bad_message');
      }
      return;
    }
    if (!host && message.type === 'refresh') {
      if (hostSocket)
        this.send(hostSocket, {
          v: PROTOCOL_VERSION,
          type: 'refresh',
          viewerId,
        });
      return;
    }
    if (!host && message.type === 'quality') {
      if (hostSocket)
        this.send(hostSocket, {
          v: PROTOCOL_VERSION,
          type: 'quality',
          viewerId,
          level: message.level,
        });
      return;
    }
    if (host && message.type === 'kick') {
      const viewer = this.getPeers().find(
        (candidate) =>
          candidate.attachment.role === 'viewer' &&
          candidate.attachment.viewerId === message.viewerId,
      );
      if (viewer) {
        if (viewer.attachment.tokenHash) {
          await this.ctx.storage.delete(
            `viewer:${viewer.attachment.tokenHash}`,
          );
          await this.ctx.storage.put(
            `kicked:${viewer.attachment.tokenHash}`,
            true,
          );
        }
        this.send(viewer.socket, {
          v: PROTOCOL_VERSION,
          type: 'error',
          code: 'kicked',
        });
        this.close(viewer.socket, 4004, 'Removed by host.');
      }
      return;
    }
    if (host && message.type === 'end-room') {
      room.closedAt = Date.now();
      await this.saveRoom(room);
      for (const item of this.ctx.getWebSockets()) {
        this.send(item, {
          v: PROTOCOL_VERSION,
          type: 'error',
          code: 'room_closed',
        });
        this.close(item, 4000, 'Room closed.');
      }
      return;
    }

    await this.reject(socket, 'bad_message');
  }

  private async handleDisconnect(socket: WebSocket): Promise<void> {
    const attachment = this.readAttachment(socket);
    if (!attachment?.authenticated || !attachment.role) return;
    const room = await this.getRoom();
    if (!room || room.closedAt !== null) return;

    const otherPeers = this.getPeers().filter((peer) => peer.socket !== socket);
    if (attachment.role === 'host') {
      if (!otherPeers.some((peer) => peer.attachment.role === 'host')) {
        room.hostOfflineSince = Date.now();
        await this.saveRoom(room);
        await this.scheduleAlarm(room);
      }
    } else if (
      !otherPeers.some(
        (peer) =>
          peer.attachment.role === 'viewer' &&
          peer.attachment.viewerId === attachment.viewerId,
      )
    ) {
      const host = otherPeers.find((peer) => peer.attachment.role === 'host');
      if (host && attachment.viewerId) {
        this.send(host.socket, {
          v: PROTOCOL_VERSION,
          type: 'viewer-left',
          viewerId: attachment.viewerId,
          name: attachment.name ?? 'Guest',
        });
      }
    }
    await this.broadcastRoomState(room);
  }

  private async reject(socket: WebSocket, code: ErrorCode): Promise<void> {
    this.send(socket, { v: PROTOCOL_VERSION, type: 'error', code });
    this.close(socket, 1008, code);
  }

  private send(socket: WebSocket, message: ServerMessage): void {
    const checked = ServerMessageSchema.safeParse(message);
    if (!checked.success || socket.readyState !== WebSocket.OPEN) return;
    try {
      socket.send(JSON.stringify(checked.data));
    } catch {
      this.close(socket, 1011, 'Send failed.');
    }
  }

  private close(socket: WebSocket, code: number, reason: string): void {
    if (socket.readyState !== WebSocket.OPEN) return;
    try {
      socket.close(code, reason.slice(0, 100));
    } catch {
      socket.close();
    }
  }

  private attach(socket: WebSocket, attachment: PeerAttachment): void {
    socket.serializeAttachment(attachment);
  }

  private readAttachment(socket: WebSocket): PeerAttachment | null {
    return socket.deserializeAttachment() as PeerAttachment | null;
  }

  private getPeers(): Array<{ socket: WebSocket; attachment: PeerAttachment }> {
    return this.ctx.getWebSockets().flatMap((socket) => {
      if (socket.readyState !== WebSocket.OPEN) return [];
      const attachment = this.readAttachment(socket);
      return attachment ? [{ socket, attachment }] : [];
    });
  }

  private async roomState(room: RoomRecord): Promise<RoomState> {
    const peers = this.getPeers();
    return {
      live: room.live,
      hostOnline: peers.some((peer) => peer.attachment.role === 'host'),
      viewerCount: peers.filter((peer) => peer.attachment.role === 'viewer')
        .length,
      locked: room.locked,
      privateMode: room.privateMode,
    };
  }

  private async broadcastRoomState(room: RoomRecord): Promise<void> {
    const roomState = await this.roomState(room);
    for (const socket of this.ctx.getWebSockets()) {
      this.send(socket, { v: PROTOCOL_VERSION, type: 'room-state', roomState });
    }
  }

  private async getRoom(): Promise<RoomRecord | undefined> {
    return this.ctx.storage.get<RoomRecord>(ROOM_KEY);
  }

  private async saveRoom(room: RoomRecord): Promise<void> {
    await this.ctx.storage.put<RoomRecord>(ROOM_KEY, room);
  }

  private async scheduleAlarm(room: RoomRecord): Promise<void> {
    const deadlines = [room.expiresAt];
    if (room.hostOfflineSince !== null) {
      deadlines.push(room.hostOfflineSince + HOST_GRACE_MS);
    }
    for (const peer of this.getPeers()) {
      if (!peer.attachment.authenticated) {
        deadlines.push(peer.attachment.connectedAt + HANDSHAKE_MS);
      } else {
        deadlines.push(
          (peer.attachment.lastPingAt ?? peer.attachment.connectedAt) +
            HEARTBEAT_TIMEOUT_MS,
        );
      }
    }
    await this.ctx.storage.setAlarm(Math.min(...deadlines));
  }
}
