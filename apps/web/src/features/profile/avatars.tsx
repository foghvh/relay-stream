import { AVATAR_IDS, type AvatarId, normalizeRoomCode } from '@relay/shared';

export type AvatarPreset = {
  id: AvatarId;
  label: string;
  bg: string;
  accent: string;
  glyph: string;
};

export const AVATAR_PRESETS: Record<AvatarId, AvatarPreset> = {
  spark: {
    id: 'spark',
    label: 'Spark',
    bg: '#262138',
    accent: '#f59e0b',
    glyph: '✦',
  },
  wave: {
    id: 'wave',
    label: 'Wave',
    bg: '#162b38',
    accent: '#38bdf8',
    glyph: '≈',
  },
  orbit: {
    id: 'orbit',
    label: 'Orbit',
    bg: '#1e293b',
    accent: '#a78bfa',
    glyph: '◎',
  },
  neon: {
    id: 'neon',
    label: 'Neon',
    bg: '#132a24',
    accent: '#34d399',
    glyph: '◈',
  },
  ember: {
    id: 'ember',
    label: 'Ember',
    bg: '#331b1b',
    accent: '#fb7185',
    glyph: '▲',
  },
  prism: {
    id: 'prism',
    label: 'Prism',
    bg: '#2b2233',
    accent: '#f472b6',
    glyph: '◆',
  },
  echo: {
    id: 'echo',
    label: 'Echo',
    bg: '#1c2432',
    accent: '#60a5fa',
    glyph: '◉',
  },
  flora: {
    id: 'flora',
    label: 'Flora',
    bg: '#192a1e',
    accent: '#4ade80',
    glyph: '✿',
  },
  drift: {
    id: 'drift',
    label: 'Drift',
    bg: '#28231c',
    accent: '#fbbf24',
    glyph: '◐',
  },
  luna: {
    id: 'luna',
    label: 'Luna',
    bg: '#1f1e33',
    accent: '#c084fc',
    glyph: '☾',
  },
};

export type GuestProfile = {
  displayName: string;
  avatarId: AvatarId;
};

const PROFILE_PREFIX = 'relay:guest-profile:v1:';

function profileKey(roomCode: string): string {
  const normalized = normalizeRoomCode(roomCode) || 'DEFAULT';
  return `${PROFILE_PREFIX}${normalized}`;
}

export function loadGuestProfile(roomCode: string): GuestProfile {
  try {
    const raw = localStorage.getItem(profileKey(roomCode));
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<GuestProfile>;
      const avatarId =
        parsed.avatarId && AVATAR_IDS.includes(parsed.avatarId)
          ? parsed.avatarId
          : 'wave';
      const displayName =
        typeof parsed.displayName === 'string'
          ? parsed.displayName.slice(0, 24)
          : '';
      return { displayName, avatarId };
    }
  } catch {
    /* ignore invalid storage */
  }
  const legacyName = localStorage.getItem('relay:viewerName') ?? '';
  return {
    displayName: legacyName.slice(0, 24),
    avatarId: 'wave',
  };
}

export function saveGuestProfile(
  roomCode: string,
  profile: GuestProfile,
): GuestProfile {
  const clean: GuestProfile = {
    displayName: profile.displayName.trim().slice(0, 24),
    avatarId: AVATAR_IDS.includes(profile.avatarId) ? profile.avatarId : 'wave',
  };
  try {
    localStorage.setItem(profileKey(roomCode), JSON.stringify(clean));
  } catch {
    /* storage full or blocked */
  }
  return clean;
}

export function clearGuestProfile(roomCode: string): void {
  try {
    localStorage.removeItem(profileKey(roomCode));
  } catch {
    /* ignore */
  }
}

export function AvatarBadge({
  avatarId,
  name,
  size = 32,
  showCrown = false,
}: {
  avatarId: AvatarId;
  name?: string;
  size?: number;
  showCrown?: boolean;
}) {
  const preset = AVATAR_PRESETS[avatarId] ?? AVATAR_PRESETS.wave;
  const initial = name?.trim()[0]?.toUpperCase();
  return (
    <span
      className="relative inline-flex shrink-0 items-center justify-center rounded-full font-semibold select-none border border-white/15"
      style={{
        width: size,
        height: size,
        backgroundColor: preset.bg,
        color: preset.accent,
        fontSize: Math.max(11, Math.round(size * 0.44)),
      }}
      aria-hidden="true"
    >
      {initial || preset.glyph}
      {showCrown && (
        <span
          className="absolute -top-1.5 -right-1 text-[10px] leading-none text-amber-300 drop-shadow"
          title="Host"
        >
          ♛
        </span>
      )}
    </span>
  );
}

export function AvatarPicker({
  value,
  onChange,
}: {
  value: AvatarId;
  onChange: (id: AvatarId) => void;
}) {
  return (
    <fieldset
      className="grid grid-cols-5 gap-2 border-0 p-0"
      aria-label="Avatar"
    >
      {AVATAR_IDS.map((id) => {
        const preset = AVATAR_PRESETS[id];
        const selected = value === id;
        return (
          <button
            key={id}
            type="button"
            aria-pressed={selected}
            aria-label={preset.label}
            onClick={() => onChange(id)}
            className={`flex h-11 items-center justify-center rounded-xl border transition-transform active:scale-95 ${
              selected
                ? 'border-white bg-white/15 ring-2 ring-white/40'
                : 'border-white/10 bg-white/5 hover:bg-white/10'
            }`}
          >
            <AvatarBadge avatarId={id} size={28} />
          </button>
        );
      })}
    </fieldset>
  );
}
