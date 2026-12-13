import { isRoomCode, normalizeRoomCode } from '@relay/shared';

export function roomCodeFromSearch(search: string): string | null {
  const params = new URLSearchParams(search);
  const raw = params.get('code') ?? params.get('room') ?? params.get('');
  if (!raw) return null;

  const candidates = raw.toLowerCase().startsWith('code')
    ? [raw.slice(4)]
    : [raw];
  for (const candidate of candidates) {
    const normalized = normalizeRoomCode(candidate);
    if (isRoomCode(normalized)) return normalized;
  }
  return null;
}
