import type {
  AvatarId,
  ChatMessage,
  ClientMessage,
  PlaybackState,
  QueueState,
  RoomState,
  ServerMessage,
} from '@relay/shared';
import { useCallback, useRef, useState } from 'react';
import type { YouTubeResult } from '../youtube/YouTubeBrowser';

const INITIAL_ROOM_STATE: RoomState = {
  live: false,
  hostOnline: false,
  viewerCount: 0,
  locked: false,
  privateMode: false,
  askFirst: true,
  participants: [],
};

const INITIAL_QUEUE: QueueState = {
  seq: 0,
  currentIndex: -1,
  items: [],
};

const INITIAL_PLAYBACK: PlaybackState = {
  seq: 0,
  mediaKind: 'none',
  mediaId: null,
  title: null,
  channel: null,
  paused: true,
  position: 0,
  rate: 1,
  serverTime: 0,
  updatedBy: '',
};

export function useRoomCollaboration(
  sendSignal: (message: ClientMessage) => void,
) {
  const [roomState, setRoomState] = useState<RoomState>(INITIAL_ROOM_STATE);
  const [queue, setQueue] = useState<QueueState>(INITIAL_QUEUE);
  const [playback, setPlayback] = useState<PlaybackState>(INITIAL_PLAYBACK);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const playbackRef = useRef(playback);
  playbackRef.current = playback;
  const queueRef = useRef(queue);
  queueRef.current = queue;

  const handleCollaborationMessage = useCallback((message: ServerMessage) => {
    if (message.type === 'welcome') {
      setRoomState(message.roomState);
      if (message.chatHistory) setMessages(message.chatHistory);
      if (message.queue) setQueue(message.queue);
      if (message.playback) setPlayback(message.playback);
    } else if (message.type === 'room-state') {
      setRoomState(message.roomState);
    } else if (message.type === 'chat-message') {
      setMessages((current) => {
        if (current.some((item) => item.id === message.message.id)) {
          return current;
        }
        return [...current, message.message].slice(-50);
      });
    } else if (message.type === 'queue-state') {
      setQueue((current) =>
        message.queue.seq >= current.seq ? message.queue : current,
      );
    } else if (message.type === 'playback-state') {
      setPlayback((current) =>
        message.playback.seq >= current.seq ? message.playback : current,
      );
    }
  }, []);

  const resetCollaboration = useCallback(() => {
    setRoomState(INITIAL_ROOM_STATE);
    setQueue(INITIAL_QUEUE);
    setPlayback(INITIAL_PLAYBACK);
    setMessages([]);
  }, []);

  const sendChat = useCallback(
    (text: string) => {
      const trimmed = text.trim().slice(0, 500);
      if (!trimmed) return;
      sendSignal({
        v: 1,
        type: 'chat-send',
        clientMessageId: crypto.randomUUID(),
        text: trimmed,
      });
    },
    [sendSignal],
  );

  const addToQueue = useCallback(
    (item: YouTubeResult, playNow: boolean) => {
      sendSignal({
        v: 1,
        type: 'queue-add',
        videoId: item.videoId,
        title: item.title,
        channel: item.channel,
        durationSeconds: item.durationSeconds,
        thumbnailUrl: item.thumbnailUrl,
        playNow,
      });
    },
    [sendSignal],
  );

  const playQueueItem = useCallback(
    (itemId: string) => {
      sendSignal({ v: 1, type: 'queue-play', itemId });
    },
    [sendSignal],
  );

  const removeQueueItem = useCallback(
    (itemId: string) => {
      sendSignal({ v: 1, type: 'queue-remove', itemId });
    },
    [sendSignal],
  );

  const skipNext = useCallback(() => {
    const q = queueRef.current;
    const expectedItemId =
      q.currentIndex >= 0 ? q.items[q.currentIndex]?.id : undefined;
    sendSignal({ v: 1, type: 'queue-next', expectedItemId });
  }, [sendSignal]);

  const clearQueue = useCallback(() => {
    sendSignal({ v: 1, type: 'queue-clear' });
  }, [sendSignal]);

  const sendPlaybackCommand = useCallback(
    (
      command: 'play' | 'pause' | 'seek' | 'rate' | 'ended',
      position?: number,
      rate?: number,
    ) => {
      const current = playbackRef.current;
      if (current.mediaKind !== 'youtube' || !current.mediaId) return;
      sendSignal({
        v: 1,
        type: 'playback-command',
        command,
        mediaId: current.mediaId,
        position,
        rate,
      });
    },
    [sendSignal],
  );

  const sendProfileUpdate = useCallback(
    (name: string, avatarId: AvatarId) => {
      sendSignal({
        v: 1,
        type: 'profile-update',
        name: name.trim().slice(0, 24) || undefined,
        avatarId,
      });
    },
    [sendSignal],
  );

  return {
    roomState,
    queue,
    playback,
    messages,
    handleCollaborationMessage,
    resetCollaboration,
    sendChat,
    addToQueue,
    playQueueItem,
    removeQueueItem,
    skipNext,
    clearQueue,
    sendPlaybackCommand,
    sendProfileUpdate,
  };
}
