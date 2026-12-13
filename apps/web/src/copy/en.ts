// All user-facing English copy belongs in this module.
export const copy = {
  appName: 'Relay',
  common: { back: 'Back' },
  home: {
    title: 'Watch together.',
    description: 'Share a screen or join a room with friends.',
    host: 'Host',
    hostDescription: 'Share your screen with friends',
    watch: 'Watch',
    watchDescription: 'Join a room with a code',
    footnote: 'Private rooms. No accounts.',
  },
  hostGate: {
    eyebrow: 'HOST ACCESS',
    title: 'Enter your PIN.',
    description: 'Use the host PIN set for this Relay room.',
    pinLabel: 'Host PIN',
    pinPlaceholder: 'Enter PIN',
    remember: 'Remember on this device',
    continue: 'Continue',
  },
  viewerJoin: {
    eyebrow: 'JOIN A ROOM',
    title: 'Enter the room code.',
    description: 'Ask the host for their six-character code.',
    codeLabel: 'Room code',
    codePlaceholder: 'ABC123',
    codeHint: 'Letters and numbers. Dashes are optional.',
    nameLabel: 'Your name (optional)',
    namePlaceholder: 'Name shown to the host',
    join: 'Join room',
  },
  test: {
    title: 'Rave player test',
    description:
      'The moving pattern is a standard VP8 video file with a public URL.',
    videoLabel: 'Relay Rave compatibility test video',
    loading: 'Loading video metadata…',
    metadataLoaded: 'Video metadata loaded',
    unknownDuration: 'unknown duration',
    loadError: 'Unable to load video metadata',
  },
} as const;
