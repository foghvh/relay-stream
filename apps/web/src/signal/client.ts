import {
  type AvatarId,
  type ClientMessage,
  ClientMessageSchema,
  normalizeRoomCode,
  type ServerMessage,
  ServerMessageSchema,
} from '@relay/shared';

export type SignalRole = 'host' | 'viewer';

export type SignalHello = {
  role: SignalRole;
  hostKey?: string;
  name?: string;
  avatarId?: AvatarId;
  viewerToken?: string;
};

export class SignalError extends Error {
  readonly code: string;

  constructor(code: string) {
    super(code);
    this.name = 'SignalError';
    this.code = code;
  }
}

export class SignalClient {
  private readonly baseUrl: string;
  private readonly code: string;
  private hello: SignalHello;
  private socket: WebSocket | null = null;
  private manualClose = false;
  private reconnectTimer: number | null = null;
  private heartbeatTimer: number | null = null;
  private lastPongAt = 0;
  private reconnectAttempt = 0;
  private readonly listeners = new Set<(message: ServerMessage) => void>();
  private readonly statusListeners = new Set<(connected: boolean) => void>();

  constructor(baseUrl: string, code: string, hello: SignalHello) {
    this.baseUrl = baseUrl;
    this.code = code;
    this.hello = hello;
  }

  async connect(): Promise<ServerMessage & { type: 'welcome' }> {
    this.manualClose = false;
    return this.openSocket(true);
  }

  onMessage(listener: (message: ServerMessage) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  onStatus(listener: (connected: boolean) => void): () => void {
    this.statusListeners.add(listener);
    return () => this.statusListeners.delete(listener);
  }

  setViewerToken(viewerToken: string): void {
    if (this.hello.role === 'viewer')
      this.hello = { ...this.hello, viewerToken };
  }

  send(message: ClientMessage): void {
    const parsed = ClientMessageSchema.parse(message);
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      return;
    }
    this.socket.send(JSON.stringify(parsed));
  }

  close(): void {
    this.manualClose = true;
    if (this.reconnectTimer !== null) window.clearTimeout(this.reconnectTimer);
    this.clearHeartbeat();
    this.reconnectTimer = null;
    this.socket?.close(1000, 'Leaving room.');
    this.socket = null;
  }

  private openSocket(
    initial: boolean,
  ): Promise<ServerMessage & { type: 'welcome' }> {
    return new Promise((resolve, reject) => {
      const code = normalizeRoomCode(this.code);
      const url = new URL(`/api/rooms/${code}/ws`, this.baseUrl);
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
      const socket = new WebSocket(url);
      this.socket = socket;
      let settled = false;

      socket.addEventListener('open', () => {
        this.reconnectAttempt = 0;
        this.lastPongAt = Date.now();
        for (const listener of this.statusListeners) listener(true);
        socket.send(JSON.stringify({ v: 1, type: 'hello', ...this.hello }));
        this.startHeartbeat(socket);
      });

      socket.addEventListener('message', (event) => {
        let json: unknown;
        try {
          json = JSON.parse(String(event.data));
        } catch {
          return;
        }
        const parsed = ServerMessageSchema.safeParse(json);
        if (!parsed.success) return;
        const message = parsed.data;
        if (message.type === 'pong') this.lastPongAt = Date.now();
        for (const listener of this.listeners) listener(message);
        if (message.type === 'error' && !settled) {
          settled = true;
          reject(new SignalError(message.code));
          this.close();
          return;
        }
        if (message.type === 'welcome' && !settled) {
          settled = true;
          resolve(message);
        }
      });

      socket.addEventListener('close', () => {
        this.clearHeartbeat();
        for (const listener of this.statusListeners) listener(false);
        if (!settled && initial) {
          settled = true;
          reject(new Error('The signaling connection closed before welcome.'));
        }
        if (!this.manualClose) this.scheduleReconnect();
      });

      socket.addEventListener('error', () => {
        if (!settled && initial) {
          settled = true;
          reject(new Error('Could not connect to the signaling service.'));
        }
      });
    });
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer !== null || this.manualClose) return;
    const base = Math.min(8_000, 500 * 2 ** this.reconnectAttempt);
    const jitter = Math.floor(Math.random() * Math.max(1, base * 0.3));
    this.reconnectAttempt += 1;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      void this.openSocket(false).catch(() => this.scheduleReconnect());
    }, base + jitter);
  }

  private startHeartbeat(socket: WebSocket): void {
    this.clearHeartbeat();
    this.heartbeatTimer = window.setInterval(() => {
      if (socket.readyState !== WebSocket.OPEN) return;
      if (Date.now() - this.lastPongAt > 45_000) {
        socket.close(4005, 'Heartbeat timeout.');
        return;
      }
      socket.send(JSON.stringify({ v: 1, type: 'ping', at: Date.now() }));
    }, 20_000);
  }

  private clearHeartbeat(): void {
    if (this.heartbeatTimer !== null) window.clearInterval(this.heartbeatTimer);
    this.heartbeatTimer = null;
  }
}
