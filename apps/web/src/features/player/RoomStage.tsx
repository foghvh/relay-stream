import type { PlaybackState } from '@relay/shared';
import {
  Expand,
  Heart,
  MonitorUp,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Search,
  Settings,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  type ChangeEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { copy } from '../../copy/en';
import { AvatarBadge } from '../profile/avatars';
import { expectedPlaybackPosition, YouTubeStage } from './YouTubeStage';

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

const SPEED_OPTIONS = [1, 1.25, 1.5, 2, 0.75] as const;

type RoomStageProps = {
  playback: PlaybackState;
  stageRef: { current: HTMLVideoElement | null };
  isHost: boolean;
  hidePlayer: boolean;
  muted: boolean;
  volume: number;
  hasNextInQueue: boolean;
  compact?: boolean;
  onToggleMute: () => void;
  onVolumeChange: (volume: number) => void;
  onPlaybackCommand: (
    command: 'play' | 'pause' | 'seek' | 'rate' | 'ended',
    position?: number,
    rate?: number,
  ) => void;
  onSkipNext: () => void;
  onReaction: (emoji: string) => void;
  onOpenSettings: () => void;
  onOpenYouTube: () => void;
  onShareScreen?: () => void;
  onRefreshStream?: () => void;
  onToggleFullscreen: () => void;
};

export function RoomStage({
  playback,
  stageRef,
  isHost,
  hidePlayer,
  muted,
  volume,
  hasNextInQueue,
  compact = false,
  onToggleMute,
  onVolumeChange,
  onPlaybackCommand,
  onSkipNext,
  onReaction,
  onOpenSettings,
  onOpenYouTube,
  onShareScreen,
  onRefreshStream,
  onToggleFullscreen,
}: RoomStageProps) {
  const slotRef = useRef<HTMLDivElement | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [progress, setProgress] = useState({ current: 0, duration: 0 });
  const [heartPop, setHeartPop] = useState(false);

  const scheduleAutoHide = useCallback(() => {
    if (hideTimerRef.current !== null)
      window.clearTimeout(hideTimerRef.current);
    setControlsVisible(true);
    if (!playback.paused && playback.mediaKind !== 'none') {
      hideTimerRef.current = window.setTimeout(() => {
        setControlsVisible(false);
      }, 3600);
    }
  }, [playback.mediaKind, playback.paused]);

  useEffect(() => {
    scheduleAutoHide();
    return () => {
      if (hideTimerRef.current !== null)
        window.clearTimeout(hideTimerRef.current);
    };
  }, [scheduleAutoHide]);

  useEffect(() => {
    const slot = slotRef.current;
    if (!slot) return;
    slot.addEventListener('pointermove', scheduleAutoHide);
    return () => slot.removeEventListener('pointermove', scheduleAutoHide);
  }, [scheduleAutoHide]);

  // Keep the single persistent <video id="stage"> aligned with this slot when P2P screen share is active.
  useEffect(() => {
    const video = stageRef.current;
    const slot = slotRef.current;
    if (!video || !slot) return;

    const syncRect = () => {
      if (playback.mediaKind !== 'screen' || hidePlayer) {
        video.style.opacity = '0';
        video.style.pointerEvents = 'none';
        video.style.left = '0px';
        video.style.top = '0px';
        video.style.right = 'auto';
        video.style.bottom = 'auto';
        video.style.width = '1px';
        video.style.height = '1px';
        return;
      }
      const rect = slot.getBoundingClientRect();
      video.style.opacity = '1';
      video.style.pointerEvents = 'none';
      video.style.left = `${Math.round(rect.left)}px`;
      video.style.top = `${Math.round(rect.top)}px`;
      video.style.right = 'auto';
      video.style.bottom = 'auto';
      video.style.width = `${Math.round(rect.width)}px`;
      video.style.height = `${Math.round(rect.height)}px`;
      video.style.zIndex = '1';
    };

    syncRect();
    const observer = new ResizeObserver(syncRect);
    observer.observe(slot);
    window.addEventListener('resize', syncRect);
    window.addEventListener('scroll', syncRect, true);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', syncRect);
      window.removeEventListener('scroll', syncRect, true);
      video.style.cssText = '';
    };
  }, [hidePlayer, playback.mediaKind, stageRef]);

  const handleProgress = useCallback((current: number, duration: number) => {
    setProgress({ current, duration });
  }, []);

  const handleYouTubeEnded = useCallback(() => {
    onPlaybackCommand('ended');
  }, [onPlaybackCommand]);

  const handleSeek = (event: ChangeEvent<HTMLInputElement>) => {
    const nextPos = Number(event.target.value);
    setProgress((prev) => ({ ...prev, current: nextPos }));
    onPlaybackCommand('seek', nextPos);
  };

  const skipDelta = (delta: number) => {
    const base = progress.current || expectedPlaybackPosition(playback);
    const max = progress.duration > 0 ? progress.duration : 86_400;
    const target = Math.max(0, Math.min(max, base + delta));
    onPlaybackCommand('seek', target);
  };

  const cycleRate = () => {
    const idx = SPEED_OPTIONS.indexOf(
      playback.rate as (typeof SPEED_OPTIONS)[number],
    );
    const nextRate = SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
    onPlaybackCommand('rate', undefined, nextRate);
  };

  const triggerHeart = () => {
    setHeartPop(true);
    window.setTimeout(() => setHeartPop(false), 320);
    onReaction('❤️');
  };

  if (hidePlayer) {
    return null;
  }

  const isYouTube =
    playback.mediaKind === 'youtube' && Boolean(playback.mediaId);
  const isScreen = playback.mediaKind === 'screen';
  const duration = Math.max(progress.duration, 0);
  const currentTime = isYouTube ? progress.current : 0;

  return (
    <div
      ref={slotRef}
      className={`relative w-full overflow-hidden bg-black select-none ${
        compact ? 'aspect-video rounded-xl' : 'aspect-video md:rounded-2xl'
      } border border-white/10 shadow-2xl`}
      data-ui="room-stage"
    >
      {playback.mediaKind !== 'none' && (
        <button
          type="button"
          className="absolute inset-0 z-0 cursor-default bg-transparent"
          aria-label="Toggle player controls"
          onClick={() => {
            if (controlsVisible && !playback.paused) {
              setControlsVisible(false);
            } else {
              scheduleAutoHide();
            }
          }}
        />
      )}

      {isYouTube && (
        <YouTubeStage
          playback={playback}
          muted={muted}
          volume={volume}
          onProgress={handleProgress}
          onEnded={handleYouTubeEnded}
        />
      )}

      {playback.mediaKind === 'none' && (
        <div
          className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-gradient-to-b from-zinc-900/95 to-black/95 p-6 text-center"
          data-ui="stage-idle"
        >
          <p className="text-base font-semibold text-white">
            {copy.room.idleTitle}
          </p>
          <p className="max-w-sm text-sm text-zinc-400">
            {copy.room.idleSubtitle}
          </p>
          <div className="mt-1 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                onOpenYouTube();
              }}
              className="inline-flex min-h-11 items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-semibold text-black transition hover:bg-zinc-200"
            >
              <Search size={16} aria-hidden="true" />
              {copy.room.browseTab}
            </button>
            {isHost && onShareScreen && (
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  onShareScreen();
                }}
                className="inline-flex min-h-11 items-center gap-2 rounded-full border border-white/20 bg-white/10 px-4 py-2 text-sm font-medium text-white transition hover:bg-white/20"
              >
                <MonitorUp size={16} aria-hidden="true" />
                {copy.room.shareScreen}
              </button>
            )}
          </div>
        </div>
      )}

      {playback.mediaKind !== 'none' && (
        <div
          className={`absolute inset-0 z-10 flex flex-col justify-between bg-gradient-to-b from-black/65 via-black/10 to-black/80 p-3 transition-opacity duration-200 ${
            controlsVisible
              ? 'opacity-100'
              : 'pointer-events-none opacity-0 focus-within:pointer-events-auto focus-within:opacity-100'
          }`}
          data-ui="stage-controls"
        >
          {/* Top bar: 1x + heart + skip (left) | settings (right) */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 rounded-full bg-black/55 px-2 py-1 backdrop-blur-md">
              {isYouTube && (
                <button
                  type="button"
                  onClick={cycleRate}
                  className="min-h-9 min-w-9 rounded-full px-2 text-xs font-semibold text-white hover:bg-white/15"
                  aria-label={copy.room.playbackSpeed}
                >
                  {playback.rate}x
                </button>
              )}
              {isScreen && (
                <span className="inline-flex items-center gap-1.5 px-2 text-xs font-semibold tracking-wide text-red-400">
                  <span className="h-2 w-2 rounded-full bg-red-500 animate-pulse" />
                  {copy.room.liveBadge}
                </span>
              )}
              <button
                type="button"
                onClick={triggerHeart}
                className={`inline-flex h-9 w-9 items-center justify-center rounded-full text-white transition-transform hover:bg-white/15 ${
                  heartPop ? 'scale-125 text-rose-400' : ''
                }`}
                aria-label="Send heart reaction"
              >
                <Heart size={16} aria-hidden="true" />
              </button>
              {hasNextInQueue && (
                <button
                  type="button"
                  onClick={onSkipNext}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full text-white hover:bg-white/15"
                  aria-label={copy.room.skipNext}
                >
                  <SkipForward size={16} aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1 rounded-full bg-black/55 px-1.5 py-1 backdrop-blur-md">
              {isScreen && !isHost && onRefreshStream && (
                <button
                  type="button"
                  onClick={onRefreshStream}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full text-white hover:bg-white/15"
                  aria-label={copy.room.refreshStream}
                >
                  <RefreshCw size={15} aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                onClick={onOpenSettings}
                className="inline-flex h-9 w-9 items-center justify-center rounded-full text-white hover:bg-white/15"
                aria-label={copy.room.settings}
              >
                <Settings size={16} aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Center transport buttons (10s back | Play/Pause | 10s forward) */}
          {!compact && (
            <div className="flex items-center justify-center gap-5">
              {isYouTube && (
                <button
                  type="button"
                  onClick={() => skipDelta(-10)}
                  className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-md transition hover:bg-black/75"
                  aria-label="Rewind 10 seconds"
                >
                  <RotateCcw size={20} aria-hidden="true" />
                </button>
              )}
              {isYouTube ? (
                <button
                  type="button"
                  onClick={() =>
                    onPlaybackCommand(
                      playback.paused ? 'play' : 'pause',
                      currentTime,
                    )
                  }
                  className="inline-flex h-16 w-16 items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-md transition hover:scale-105 hover:bg-black/80"
                  aria-label={playback.paused ? 'Play video' : 'Pause video'}
                >
                  {playback.paused ? (
                    <Play
                      size={28}
                      className="translate-x-0.5"
                      aria-hidden="true"
                    />
                  ) : (
                    <Pause size={28} aria-hidden="true" />
                  )}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onToggleMute}
                  className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-md transition hover:bg-black/80"
                  aria-label={
                    muted ? copy.viewerRoom.unmute : copy.viewerRoom.mute
                  }
                >
                  {muted ? (
                    <VolumeX size={24} aria-hidden="true" />
                  ) : (
                    <Volume2 size={24} aria-hidden="true" />
                  )}
                </button>
              )}
              {isYouTube && (
                <button
                  type="button"
                  onClick={() => skipDelta(10)}
                  className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-md transition hover:bg-black/75"
                  aria-label="Forward 10 seconds"
                >
                  <RotateCw size={20} aria-hidden="true" />
                </button>
              )}
            </div>
          )}

          {/* Bottom bar: media info + scrubber + volume + fullscreen */}
          <div className="flex flex-col gap-1.5">
            {!compact && (
              <div className="flex items-center gap-2 rounded-xl bg-black/50 px-2.5 py-1.5 backdrop-blur-md">
                <AvatarBadge
                  avatarId="spark"
                  name={playback.channel ?? 'Relay'}
                  size={28}
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-white">
                    {playback.title ?? copy.room.idleTitle}
                  </p>
                  <p className="truncate text-[11px] text-zinc-300">
                    {playback.channel ?? 'Relay'} •{' '}
                    {isYouTube
                      ? copy.room.youTubeSource
                      : copy.room.screenSource}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onToggleMute}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full text-white hover:bg-white/15"
                  aria-label={
                    muted ? copy.viewerRoom.unmute : copy.viewerRoom.mute
                  }
                >
                  {muted ? (
                    <VolumeX size={16} aria-hidden="true" />
                  ) : (
                    <Volume2 size={16} aria-hidden="true" />
                  )}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={muted ? 0 : volume}
                  onChange={(event) =>
                    onVolumeChange(Number(event.target.value))
                  }
                  aria-label="Volume"
                  className="hidden w-16 accent-white sm:block"
                />
                <button
                  type="button"
                  onClick={onToggleFullscreen}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full text-white hover:bg-white/15"
                  aria-label={copy.viewerRoom.fullscreen}
                >
                  <Expand size={16} aria-hidden="true" />
                </button>
              </div>
            )}

            {isYouTube && (
              <div className="flex items-center gap-2 px-1 text-[11px] font-medium tabular-nums text-white">
                <span>{formatTime(currentTime)}</span>
                <input
                  type="range"
                  min={0}
                  max={duration || 100}
                  step={1}
                  value={Math.min(currentTime, duration || 100)}
                  onChange={handleSeek}
                  aria-label="Seek video timeline"
                  className="h-1 flex-1 cursor-pointer accent-white"
                />
                <span>{formatTime(duration)}</span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
