import { z } from 'zod';

export const PROTOCOL_VERSION = 1;
export const CODE_ALPHABET = '123456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const CODE_LENGTH = 6;
export const MAX_MESSAGE_BYTES = 64 * 1024;
export const MAX_CHAT_LENGTH = 500;
export const MAX_CHAT_HISTORY = 50;
export const MAX_QUEUE_ITEMS = 50;

export const AVATAR_IDS = [
  'spark',
  'wave',
  'orbit',
  'neon',
  'ember',
  'prism',
  'echo',
  'flora',
  'drift',
  'luna',
] as const;

export type AvatarId = (typeof AVATAR_IDS)[number];
export const AvatarIdSchema = z.enum(AVATAR_IDS);
export const YouTubeIdSchema = z.string().regex(/^[a-zA-Z0-9_-]{11}$/);

const ALLOWED_YT_THUMB_HOSTS = new Set(['i.ytimg.com', 'img.youtube.com']);

export function sanitizeYouTubeThumbnailUrl(
  url: string | undefined,
): string | undefined {
  if (!url) return undefined;
  try {
    const parsed = new URL(url);
    if (
      parsed.protocol === 'https:' &&
      ALLOWED_YT_THUMB_HOSTS.has(parsed.hostname.toLowerCase())
    ) {
      return parsed.href;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export function extractYouTubeVideoId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;

  let parsed: URL;
  try {
    parsed = new URL(
      /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`,
    );
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  let candidate: string | null = null;
  if (host === 'youtu.be') {
    candidate = parsed.pathname.split('/').filter(Boolean)[0] ?? null;
  } else if (
    host === 'youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'music.youtube.com' ||
    host === 'youtube-nocookie.com'
  ) {
    if (parsed.pathname === '/watch') {
      candidate = parsed.searchParams.get('v');
    } else {
      const parts = parsed.pathname.split('/').filter(Boolean);
      if (
        parts.length >= 2 &&
        (parts[0] === 'embed' ||
          parts[0] === 'shorts' ||
          parts[0] === 'live' ||
          parts[0] === 'v')
      ) {
        candidate = parts[1];
      }
    }
  }

  return candidate && /^[a-zA-Z0-9_-]{11}$/.test(candidate) ? candidate : null;
}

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

export const ParticipantSchema = z.object({
  id: z.string(),
  role: z.enum(['host', 'viewer']),
  name: z.string().max(24),
  avatarId: AvatarIdSchema,
  approved: z.boolean(),
});

export const ChatMessageSchema = z.object({
  seq: z.number().int().nonnegative(),
  id: z.string(),
  clientMessageId: z.string().optional(),
  senderId: z.string(),
  senderRole: z.enum(['host', 'viewer']),
  displayName: z.string().max(24),
  avatarId: AvatarIdSchema,
  text: z.string().max(MAX_CHAT_LENGTH),
  serverTime: z.number().int().nonnegative(),
});

export const QueueItemSchema = z.object({
  id: z.string().min(4).max(64),
  kind: z.literal('youtube'),
  videoId: YouTubeIdSchema,
  title: z.string().trim().min(1).max(160),
  channel: z.string().trim().max(80),
  durationSeconds: z.number().int().nonnegative().max(86_400).optional(),
  thumbnailUrl: z.string().max(512).optional(),
  addedById: z.string().max(64),
  addedByName: z.string().max(24),
  addedByAvatarId: AvatarIdSchema,
  addedAt: z.number().int().nonnegative(),
});

export const QueueStateSchema = z.object({
  seq: z.number().int().nonnegative(),
  currentIndex: z.number().int().min(-1),
  items: z.array(QueueItemSchema).max(MAX_QUEUE_ITEMS),
});

export const PlaybackStateSchema = z.object({
  seq: z.number().int().nonnegative(),
  mediaKind: z.enum(['none', 'screen', 'youtube']),
  mediaId: z.string().max(64).nullable(),
  title: z.string().max(160).nullable(),
  channel: z.string().max(80).nullable(),
  paused: z.boolean(),
  position: z.number().nonnegative().max(86_400),
  rate: z.number().min(0.25).max(2),
  serverTime: z.number().int().nonnegative(),
  updatedBy: z.string().max(24),
});

const HelloSchema = z
  .object({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal('hello'),
    role: z.enum(['host', 'viewer']),
    hostKey: z.string().min(32).max(128).optional(),
    name: z.string().trim().max(24).optional(),
    avatarId: AvatarIdSchema.optional(),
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
    type: z.literal('profile-update'),
    name: z.string().trim().max(24).optional(),
    avatarId: AvatarIdSchema,
  }),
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
    type: z.literal('chat-send'),
    clientMessageId: z.string().min(4).max(64),
    text: z.string().trim().min(1).max(MAX_CHAT_LENGTH),
  }),
  z.object({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal('queue-add'),
    videoId: YouTubeIdSchema,
    title: z.string().trim().min(1).max(160),
    channel: z.string().trim().max(80).optional(),
    durationSeconds: z.number().int().nonnegative().max(86_400).optional(),
    thumbnailUrl: z.string().max(512).optional(),
    playNow: z.boolean().optional(),
  }),
  z.object({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal('queue-remove'),
    itemId: z.string().min(4).max(64),
  }),
  z.object({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal('queue-play'),
    itemId: z.string().min(4).max(64),
  }),
  z.object({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal('queue-next'),
    expectedItemId: z.string().max(64).optional(),
  }),
  z.object({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal('queue-clear'),
  }),
  z.object({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal('playback-command'),
    command: z.enum(['play', 'pause', 'seek', 'rate', 'ended']),
    mediaId: z.string().max(64).nullable(),
    position: z.number().nonnegative().max(86_400).optional(),
    rate: z.number().min(0.25).max(2).optional(),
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
  askFirst: z.boolean(),
  participants: z.array(ParticipantSchema),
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
    chatHistory: z.array(ChatMessageSchema).optional(),
    queue: QueueStateSchema.optional(),
    playback: PlaybackStateSchema.optional(),
  }),
  z.object({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal('join-request'),
    viewerId: z.string(),
    name: z.string().max(24),
    avatarId: AvatarIdSchema.optional(),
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
    avatarId: AvatarIdSchema.optional(),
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
    type: z.literal('chat-message'),
    message: ChatMessageSchema,
  }),
  z.object({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal('queue-state'),
    queue: QueueStateSchema,
  }),
  z.object({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal('playback-state'),
    playback: PlaybackStateSchema,
  }),
  z.object({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal('pong'),
    at: z.number().int().nonnegative(),
  }),
  z.object({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal('error'),
    code: ErrorCodeSchema,
  }),
]);

export type ClientMessage = z.infer<typeof ClientMessageSchema>;
export type ServerMessage = z.infer<typeof ServerMessageSchema>;
export type RoomState = z.infer<typeof RoomStateSchema>;
export type IceServer = z.infer<typeof IceServerSchema>;
export type Participant = z.infer<typeof ParticipantSchema>;
export type ChatMessage = z.infer<typeof ChatMessageSchema>;
export type QueueItem = z.infer<typeof QueueItemSchema>;
export type QueueState = z.infer<typeof QueueStateSchema>;
export type PlaybackState = z.infer<typeof PlaybackStateSchema>;
