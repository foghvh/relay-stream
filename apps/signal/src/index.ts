import { generateRoomCode, isRoomCode } from '@relay/shared';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { z } from 'zod';
import type { WorkerEnv } from './env';
import {
  genericMissingRoomResponse,
  getRateLimitKey,
  isAllowedOrigin,
  randomToken,
  sha256Hex,
  timingSafeTextEqual,
} from './limits';
import { Room } from './room';
import {
  fetchYouTubeFeed,
  resolveYouTubeVideo,
  searchYouTubeVideos,
} from './youtube';

const app = new Hono<{ Bindings: WorkerEnv }>();
const CreateRoomSchema = z.object({ pin: z.string().min(8).max(128) });
const MAX_REQUEST_BYTES = 4_096;
const ROOM_TTL_MS = 8 * 60 * 60 * 1_000;

app.use(
  '/api/*',
  cors({
    origin: (origin, context) =>
      isAllowedOrigin(origin, context.env.ALLOWED_ORIGINS) ? origin : '',
    allowMethods: ['GET', 'POST', 'OPTIONS'],
    allowHeaders: ['Content-Type'],
    maxAge: 600,
  }),
);

app.get('/api/health', (context) => context.json({ ok: true }));

app.post('/api/rooms', async (context) => {
  if (
    !isAllowedOrigin(
      context.req.header('Origin') ?? null,
      context.env.ALLOWED_ORIGINS,
    )
  ) {
    return context.json({ error: 'origin_not_allowed' }, 403);
  }
  if (!context.env.HOST_PIN)
    return context.json({ error: 'service_not_configured' }, 503);

  const contentLength = Number(context.req.header('Content-Length') ?? 0);
  if (contentLength > MAX_REQUEST_BYTES)
    return context.json({ error: 'bad_message' }, 413);

  const bodyText = await context.req.text();
  if (new TextEncoder().encode(bodyText).length > MAX_REQUEST_BYTES) {
    return context.json({ error: 'bad_message' }, 413);
  }

  let body: unknown;
  try {
    body = JSON.parse(bodyText);
  } catch {
    return context.json({ error: 'bad_message' }, 400);
  }
  const parsed = CreateRoomSchema.safeParse(body);
  if (!parsed.success) return context.json({ error: 'bad_message' }, 400);

  if (!timingSafeTextEqual(parsed.data.pin, context.env.HOST_PIN)) {
    const attempt = await context.env.PIN_LIMITER.limit({
      key: getRateLimitKey(context.req.raw),
    });
    return attempt.success
      ? context.json({ error: 'bad_pin' }, 401)
      : context.json({ error: 'rate_limited' }, 429);
  }

  const createLimit = await context.env.CREATE_LIMITER.limit({
    key: getRateLimitKey(context.req.raw),
  });
  if (!createLimit.success) return context.json({ error: 'rate_limited' }, 429);

  const hostKey = randomToken();
  const hostKeyHash = await sha256Hex(hostKey);
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const code = generateRoomCode();
    const roomId = context.env.ROOMS.idFromName(code);
    const room = context.env.ROOMS.get(roomId);
    const response = await room.fetch('https://relay.internal/initialize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        hostKeyHash,
        createdAt: Date.now(),
        expiresAt: Date.now() + ROOM_TTL_MS,
      }),
    });
    if (response.status === 201) return context.json({ code, hostKey }, 201);
    if (response.status !== 409)
      return context.json({ error: 'service_unavailable' }, 503);
  }
  return context.json({ error: 'service_unavailable' }, 503);
});

app.get('/api/rooms/:code/ws', async (context) => {
  if (
    !isAllowedOrigin(
      context.req.header('Origin') ?? null,
      context.env.ALLOWED_ORIGINS,
    )
  ) {
    return context.json({ error: 'origin_not_allowed' }, 403);
  }
  if (context.req.header('Upgrade')?.toLowerCase() !== 'websocket') {
    return context.text('WebSocket upgrade required.', 426);
  }

  const key = getRateLimitKey(context.req.raw);
  const joinLimit = await context.env.JOIN_LIMITER.limit({ key });
  if (!joinLimit.success) return context.json({ error: 'rate_limited' }, 429);

  const code = (context.req.param('code') ?? '').toUpperCase();
  if (!isRoomCode(code)) return genericMissingRoomResponse();
  const roomId = context.env.ROOMS.idFromName(code);
  return context.env.ROOMS.get(roomId).fetch(context.req.raw);
});

app.get('/api/youtube/feed', async (context) => {
  if (
    !isAllowedOrigin(
      context.req.header('Origin') ?? null,
      context.env.ALLOWED_ORIGINS,
    )
  ) {
    return context.json({ error: 'origin_not_allowed' }, 403);
  }
  const category = context.req.query('category') ?? 'all';
  const result = await fetchYouTubeFeed(category, context.env.YOUTUBE_API_KEY);
  return context.json(result);
});

app.get('/api/youtube/search', async (context) => {
  if (
    !isAllowedOrigin(
      context.req.header('Origin') ?? null,
      context.env.ALLOWED_ORIGINS,
    )
  ) {
    return context.json({ error: 'origin_not_allowed' }, 403);
  }
  const limit = await context.env.JOIN_LIMITER.limit({
    key: getRateLimitKey(context.req.raw),
  });
  if (!limit.success) return context.json({ error: 'rate_limited' }, 429);

  const q = context.req.query('q') ?? '';
  const result = await searchYouTubeVideos(q, context.env.YOUTUBE_API_KEY);
  return context.json(result);
});

app.get('/api/youtube/resolve', async (context) => {
  if (
    !isAllowedOrigin(
      context.req.header('Origin') ?? null,
      context.env.ALLOWED_ORIGINS,
    )
  ) {
    return context.json({ error: 'origin_not_allowed' }, 403);
  }
  const input = context.req.query('url') ?? '';
  const item = await resolveYouTubeVideo(input, context.env.YOUTUBE_API_KEY);
  if (!item) return context.json({ error: 'bad_video_url' }, 400);
  return context.json({ item });
});

app.notFound((context) => context.json({ error: 'not_found' }, 404));
app.onError((error, context) => {
  void error;
  return context.json({ error: 'internal_error' }, 500);
});

export { Room };
export default app;
