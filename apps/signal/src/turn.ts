import type { IceServer } from '@relay/shared';
import { z } from 'zod';
import type { TurnEnv } from './env';

const TurnResponseSchema = z.object({
  iceServers: z.array(
    z.object({
      urls: z.union([z.string(), z.array(z.string())]),
      username: z.string().optional(),
      credential: z.string().optional(),
    }),
  ),
});

export const STUN_ONLY_ICE_SERVERS: IceServer[] = [
  { urls: 'stun:stun.cloudflare.com:3478' },
];

export async function generateIceServers(env: TurnEnv): Promise<IceServer[]> {
  if (!env.TURN_KEY_ID || !env.TURN_KEY_API_TOKEN) return STUN_ONLY_ICE_SERVERS;

  const response = await fetch(
    `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(env.TURN_KEY_ID)}/credentials/generate-ice-servers`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.TURN_KEY_API_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ttl: 21_600 }),
    },
  );

  if (!response.ok) throw new Error('TURN credentials could not be generated.');
  const payload: unknown = await response.json();
  return TurnResponseSchema.parse(payload).iceServers;
}
