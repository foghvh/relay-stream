import type { PlaybackState } from '@relay/shared';
import { useEffect, useRef } from 'react';

type YTPlayerInstance = {
  destroy(): void;
  loadVideoById(options: { videoId: string; startSeconds?: number }): void;
  cueVideoById(options: { videoId: string; startSeconds?: number }): void;
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  setPlaybackRate(rate: number): void;
  mute(): void;
  unMute(): void;
  setVolume(volume: number): void;
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
};

declare global {
  interface Window {
    YT?: {
      Player: new (
        element: HTMLElement,
        options: {
          videoId: string;
          host?: string;
          playerVars?: Record<string, string | number>;
          events?: {
            onReady?: () => void;
            onStateChange?: (event: { data: number }) => void;
          };
        },
      ) => YTPlayerInstance;
      PlayerState: {
        ENDED: 0;
        PLAYING: 1;
        PAUSED: 2;
        BUFFERING: 3;
      };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

let apiPromise: Promise<void> | null = null;

function loadYouTubeIframeApi(): Promise<void> {
  if (window.YT?.Player) return Promise.resolve();
  if (apiPromise) return apiPromise;
  apiPromise = new Promise((resolve) => {
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      previous?.();
      resolve();
    };
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.async = true;
    document.head.appendChild(script);
  });
  return apiPromise;
}

export function expectedPlaybackPosition(playback: PlaybackState): number {
  if (playback.paused) return playback.position;
  const elapsed = Math.max(
    0,
    ((Date.now() - playback.serverTime) / 1000) * playback.rate,
  );
  return playback.position + elapsed;
}

type YouTubeStageProps = {
  playback: PlaybackState;
  muted: boolean;
  volume: number;
  onProgress: (currentTime: number, duration: number) => void;
  onEnded: (videoId: string) => void;
};

export function YouTubeStage({
  playback,
  muted,
  volume,
  onProgress,
  onEnded,
}: YouTubeStageProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const readyRef = useRef(false);
  const loadedVideoIdRef = useRef<string | null>(null);
  const endedSentForSeqRef = useRef<number>(-1);
  const playbackRef = useRef(playback);
  playbackRef.current = playback;
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const volumeRef = useRef(volume);
  volumeRef.current = volume;
  const onEndedRef = useRef(onEnded);
  onEndedRef.current = onEnded;

  useEffect(() => {
    let cancelled = false;
    const videoId = playback.mediaId;
    if (!videoId || !containerRef.current) return;

    const applyPlaybackState = (
      player: YTPlayerInstance,
      state: PlaybackState,
    ) => {
      if (!state.mediaId) return;
      const targetPos = expectedPlaybackPosition(state);
      if (loadedVideoIdRef.current !== state.mediaId) {
        loadedVideoIdRef.current = state.mediaId;
        if (state.paused) {
          player.cueVideoById({
            videoId: state.mediaId,
            startSeconds: targetPos,
          });
        } else {
          player.loadVideoById({
            videoId: state.mediaId,
            startSeconds: targetPos,
          });
        }
      }
      player.setPlaybackRate(state.rate);
      const current = player.getCurrentTime();
      if (Number.isFinite(current) && Math.abs(current - targetPos) > 1.3) {
        player.seekTo(targetPos, true);
      }
      const ytState = player.getPlayerState();
      if (state.paused && ytState === 1) {
        player.pauseVideo();
      } else if (!state.paused && ytState !== 1 && ytState !== 3) {
        player.playVideo();
      }
    };

    void loadYouTubeIframeApi().then(() => {
      if (cancelled || !containerRef.current || !window.YT?.Player) return;
      if (playerRef.current) return;
      const mountNode = document.createElement('div');
      containerRef.current.innerHTML = '';
      containerRef.current.appendChild(mountNode);
      loadedVideoIdRef.current = videoId;

      playerRef.current = new window.YT.Player(mountNode, {
        videoId,
        host: 'https://www.youtube-nocookie.com',
        playerVars: {
          autoplay: playbackRef.current.paused ? 0 : 1,
          controls: 0,
          disablekb: 1,
          fs: 0,
          modestbranding: 1,
          playsinline: 1,
          rel: 0,
          origin: window.location.origin,
        },
        events: {
          onReady: () => {
            readyRef.current = true;
            const player = playerRef.current;
            if (!player) return;
            if (mutedRef.current) player.mute();
            else {
              player.unMute();
              player.setVolume(Math.round(volumeRef.current * 100));
            }
            applyPlaybackState(player, playbackRef.current);
          },
          onStateChange: (event) => {
            if (event.data === 0) {
              const current = playbackRef.current;
              if (
                current.mediaKind === 'youtube' &&
                current.mediaId &&
                endedSentForSeqRef.current !== current.seq
              ) {
                endedSentForSeqRef.current = current.seq;
                onEndedRef.current(current.mediaId);
              }
            }
          },
        },
      });
    });

    return () => {
      cancelled = true;
    };
  }, [playback.mediaId]);

  useEffect(() => {
    const player = playerRef.current;
    if (
      !player ||
      !readyRef.current ||
      playback.mediaKind !== 'youtube' ||
      !playback.mediaId
    )
      return;
    const targetPos = expectedPlaybackPosition(playback);
    if (loadedVideoIdRef.current !== playback.mediaId) {
      loadedVideoIdRef.current = playback.mediaId;
      if (playback.paused) {
        player.cueVideoById({
          videoId: playback.mediaId,
          startSeconds: targetPos,
        });
      } else {
        player.loadVideoById({
          videoId: playback.mediaId,
          startSeconds: targetPos,
        });
      }
    }
    player.setPlaybackRate(playback.rate);
    const current = player.getCurrentTime();
    if (Number.isFinite(current) && Math.abs(current - targetPos) > 1.3) {
      player.seekTo(targetPos, true);
    }
    const ytState = player.getPlayerState();
    if (playback.paused && ytState === 1) {
      player.pauseVideo();
    } else if (!playback.paused && ytState !== 1 && ytState !== 3) {
      player.playVideo();
    }
  }, [playback]);

  useEffect(() => {
    const player = playerRef.current;
    if (!player || !readyRef.current) return;
    if (muted) player.mute();
    else {
      player.unMute();
      player.setVolume(Math.round(volume * 100));
    }
  }, [muted, volume]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const player = playerRef.current;
      if (!player || !readyRef.current) return;
      const current = player.getCurrentTime();
      const duration = player.getDuration();
      if (Number.isFinite(current) && Number.isFinite(duration)) {
        onProgress(current, duration);
      }
    }, 500);
    return () => window.clearInterval(timer);
  }, [onProgress]);

  useEffect(
    () => () => {
      readyRef.current = false;
      playerRef.current?.destroy();
      playerRef.current = null;
    },
    [],
  );

  return (
    <div
      ref={containerRef}
      className="h-full w-full pointer-events-none [&>iframe]:h-full [&>iframe]:w-full [&>iframe]:border-0"
      data-ui="youtube-iframe-host"
    />
  );
}
