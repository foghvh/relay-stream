import { describe, expect, it } from 'vitest';
import {
  ClientMessageSchema,
  CODE_ALPHABET,
  generateRoomCode,
  isRoomCode,
  normalizeRoomCode,
} from './index';

describe('shared protocol', () => {
  it('normalizes formatted room codes and rejects excluded characters', () => {
    expect(normalizeRoomCode('abC-12 3')).toBe('ABC23');
    expect(normalizeRoomCode('o0il')).toBe('');
  });

  it('generates six unbiased-alphabet room code characters', () => {
    const code = generateRoomCode((length) => new Uint8Array(length).fill(31));
    expect(code).toBe('222222');
    expect(code).toHaveLength(6);
    expect(isRoomCode(code)).toBe(true);
    expect(CODE_ALPHABET).toHaveLength(31);
  });

  it('validates hello role requirements and rejects malformed signaling', () => {
    expect(
      ClientMessageSchema.safeParse({ v: 1, type: 'hello', role: 'host' })
        .success,
    ).toBe(false);
    expect(
      ClientMessageSchema.safeParse({
        v: 1,
        type: 'hello',
        role: 'host',
        hostKey: 'a'.repeat(32),
      }).success,
    ).toBe(true);
    expect(
      ClientMessageSchema.safeParse({
        v: 1,
        type: 'offer',
        to: 'viewer_123',
        sdp: '',
      }).success,
    ).toBe(false);
  });
});
