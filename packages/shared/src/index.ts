import { z } from 'zod';

export const PROTOCOL_VERSION = 1;
export const CODE_ALPHABET = '123456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const CODE_LENGTH = 6;
export const MAX_MESSAGE_BYTES = 64 * 1024;

export function normalizeRoomCode(input: string): string {
  const alphabet = new Set(CODE_ALPHABET);
  return input
    .toUpperCase()
    .replace(/[\s-]/g, '')
    .split('')
    .filter((character) => alphabet.has(character))
    .slice(0, CODE_LENGTH)
    .join('');
}

export function isRoomCode(input: string): boolean {
  return (
    input.length === CODE_LENGTH &&
    [...input].every((character) => CODE_ALPHABET.includes(character))
  );
}

export function generateRoomCode(
  random: (length: number) => Uint8Array = defaultRandom,
): string {
  const cutoff = 256 - (256 % CODE_ALPHABET.length);
  let result = '';
  while (result.length < CODE_LENGTH) {
    for (const byte of random(CODE_LENGTH)) {
      if (byte < cutoff) result += CODE_ALPHABET[byte % CODE_ALPHABET.length];
      if (result.length === CODE_LENGTH) break;
    }
  }
  return result;
}

function defaultRandom(length: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(length));
}

const SdpSchema = z.string().min(1).max(60_000);
const IceCandidateSchema = z.object({
  candidate: z.string().max(4_096),
  sdpMid: z.string().max(256).nullable().optional(),
  sdpMLineIndex: z.number().int().nonnegative().nullable().optional(),
  usernameFragment: z.string().max(256).nullable().optional(),
});

const HelloSchema = z
  .object({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal('hello'),
    role: z.enum(['host', 'viewer']),
    hostKey: z.string().min(32).max(128).optional(),
    name: z.string().trim().max(24).optional(),
    viewerToken: z.string().min(32).max(128).optional(),
  })
  .superRefine((message, context) => {
    if (message.role === 'host' && !message.hostKey) {
      context.addIssue({
        code: 'custom',
        path: ['hostKey'],
        message: 'Host key is required.',
      });
    }
    if (message.role === 'viewer' && message.hostKey) {
      context.addIssue({
        code: 'custom',
        path: ['hostKey'],
        message: 'Viewer cannot send a host key.',
      });
    }
  });

export const ClientMessageSchema = z.discriminatedUnion('type', [
  HelloSchema,
  z.object({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal('join-decision'),
    viewerId: z.string().min(8).max(64),
    allow: z.boolean(),
  }),
  z.object({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal('offer'),
    to: z.string().min(8).max(64),
    sdp: SdpSchema,
  }),
  z.object({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal('answer'),
    sdp: SdpSchema,
  }),
  z.object({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal('ice'),
    to: z.string().min(8).max(64).optional(),
    candidate: IceCandidateSchema,
  }),
  z.object({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal('refresh'),
  }),
  z.object({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal('quality'),
    level: z.enum(['normal', 'saver']),
  }),
  z.object({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal('room-update'),
    live: z.boolean(),
    locked: z.boolean(),
    askFirst: z.boolean(),
    maxViewers: z.number().int().min(1).max(6),
    privateMode: z.boolean(),
  }),
  z.object({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal('kick'),
    viewerId: z.string().min(8).max(64),
  }),
  z.object({ v: z.literal(PROTOCOL_VERSION), type: z.literal('end-room') }),
  z.object({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal('ping'),
    at: z.number().int().nonnegative(),
  }),
]);

export const RoomStateSchema = z.object({
  live: z.boolean(),
  hostOnline: z.boolean(),
  viewerCount: z.number().int().nonnegative(),
  locked: z.boolean(),
  privateMode: z.boolean(),
});

export const IceServerSchema = z.object({
  urls: z.union([z.string(), z.array(z.string())]),
  username: z.string().optional(),
  credential: z.string().optional(),
});

export const ServerMessageSchema = z.discriminatedUnion('type', [
  z.object({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal('welcome'),
    viewerId: z.string(),
    viewerToken: z.string().optional(),
    iceServers: z.array(IceServerSchema),
    roomState: RoomStateSchema,
  }),
  z.object({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal('join-request'),
    viewerId: z.string(),
    name: z.string().max(24),
  }),
  z.object({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal('join-decision'),
    allowed: z.boolean(),
  }),
  z.object({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal('viewer-joined'),
    viewerId: z.string(),
    name: z.string().max(24),
  }),
  z.object({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal('viewer-left'),
    viewerId: z.string(),
    name: z.string().max(24),
  }),
  z.object({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal('offer'),
    sdp: SdpSchema,
  }),
  z.object({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal('answer'),
    from: z.string(),
    sdp: SdpSchema,
  }),
  z.object({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal('ice'),
    from: z.string(),
    candidate: IceCandidateSchema,
  }),
  z.object({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal('refresh'),
    viewerId: z.string(),
  }),
  z.object({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal('quality'),
    viewerId: z.string(),
    level: z.enum(['normal', 'saver']),
  }),
  z.object({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal('room-state'),
    roomState: RoomStateSchema,
  }),
  z.object({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal('pong'),
    at: z.number().int().nonnegative(),
  }),
  z.object({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal('error'),
    code: z.enum([
      'bad_code',
      'room_full',
      'room_locked',
      'denied',
      'kicked',
      'host_gone',
      'room_closed',
      'rate_limited',
      'bad_message',
    ]),
  }),
]);

export type ClientMessage = z.infer<typeof ClientMessageSchema>;
export type ServerMessage = z.infer<typeof ServerMessageSchema>;
export type RoomState = z.infer<typeof RoomStateSchema>;
export type IceServer = z.infer<typeof IceServerSchema>;

export const ErrorCodeSchema = z.enum([
  'bad_code',
  'room_full',
  'room_locked',
  'denied',
  'kicked',
  'host_gone',
  'room_closed',
  'rate_limited',
  'bad_message',
]);
