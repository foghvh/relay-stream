import type { Room } from './room';

export interface TurnEnv {
  TURN_KEY_ID?: string;
  TURN_KEY_API_TOKEN?: string;
}

export interface WorkerEnv extends TurnEnv {
  ROOMS: DurableObjectNamespace<Room>;
  HOST_PIN?: string;
  ALLOWED_ORIGINS?: string;
  YOUTUBE_API_KEY?: string;
  PIN_LIMITER: RateLimit;
  CREATE_LIMITER: RateLimit;
  JOIN_LIMITER: RateLimit;
}
