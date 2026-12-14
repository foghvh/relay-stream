import { describe, expect, it } from 'vitest';
import {
  ClientMessageSchema,
  CODE_ALPHABET,
  extractYouTubeVideoId,
  generateRoomCode,
  isRoomCode,
  MAX_CHAT_LENGTH,
  normalizeRoomCode,
  sanitizeYouTubeThumbnailUrl,
} from './index';

describe('shared protocol', () => {
  it('normalizes formatted room codes and rejects excluded characters', () => {
    expect(normalizeRoomCode('abC-12 3')).toBe('ABC123');
    expect(normalizeRoomCode('o0il')).toBe('');
  });

  it('generates six unbiased-alphabet room code characters', () => {
    const first = generateRoomCode((length) => new Uint8Array(length).fill(0));
    const last = generateRoomCode((length) => new Uint8Array(length).fill(31));
    expect(first).toBe('111111');
    expect(last).toBe('ZZZZZZ');
    expect(last).toHaveLength(6);
    expect(isRoomCode(last)).toBe(true);
    expect(CODE_ALPHABET).toHaveLength(32);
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
        avatarId: 'spark',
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

  it('extracts valid YouTube video IDs and rejects invalid URLs or thumbnails', () => {
    expect(extractYouTubeVideoId('dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(
      extractYouTubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10'),
    ).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeVideoId('https://youtu.be/dQw4w9WgXcQ?si=abc')).toBe(
      'dQw4w9WgXcQ',
    );
    expect(
      extractYouTubeVideoId('https://www.youtube.com/shorts/dQw4w9WgXcQ'),
    ).toBe('dQw4w9WgXcQ');
    expect(
      extractYouTubeVideoId('https://evil.example/watch?v=dQw4w9WgXcQ'),
    ).toBeNull();
    expect(extractYouTubeVideoId('not a video url')).toBeNull();

    expect(
      sanitizeYouTubeThumbnailUrl(
        'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
      ),
    ).toBe('https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg');
    expect(
      sanitizeYouTubeThumbnailUrl('https://evil.example/thumb.jpg'),
    ).toBeUndefined();
  });

  it('validates chat, queue, and playback messages with bounded sizes', () => {
    expect(
      ClientMessageSchema.safeParse({
        v: 1,
        type: 'chat-send',
        clientMessageId: 'msg_1234',
        text: '   ',
      }).success,
    ).toBe(false);
    expect(
      ClientMessageSchema.safeParse({
        v: 1,
        type: 'chat-send',
        clientMessageId: 'msg_1234',
        text: 'a'.repeat(MAX_CHAT_LENGTH + 1),
      }).success,
    ).toBe(false);
    expect(
      ClientMessageSchema.safeParse({
        v: 1,
        type: 'queue-add',
        videoId: 'dQw4w9WgXcQ',
        title: 'Test clip',
        playNow: true,
      }).success,
    ).toBe(true);
    expect(
      ClientMessageSchema.safeParse({
        v: 1,
        type: 'playback-command',
        command: 'seek',
        mediaId: 'dQw4w9WgXcQ',
        position: 42.5,
      }).success,
    ).toBe(true);
  });
});
