import type {
  AvatarId,
  ChatMessage,
  PlaybackState,
  QueueState,
  RoomState,
} from '@relay/shared';
import {
  Check,
  Copy,
  Expand,
  Eye,
  EyeOff,
  Globe,
  Heart,
  ListVideo,
  Lock,
  MonitorUp,
  RefreshCw,
  Search,
  Send,
  Settings,
  Share2,
  ShieldCheck,
  SkipForward,
  Smile,
  Square,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  type FormEvent,
  type KeyboardEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { appConfig } from '../../config/app.config';
import { copy } from '../../copy/en';
import { RoomStage } from '../player/RoomStage';
import { AvatarBadge, AvatarPicker } from '../profile/avatars';
import { YouTubeBrowser, type YouTubeResult } from '../youtube/YouTubeBrowser';

export type PendingGuest = {
  id: string;
  name: string;
  avatarId?: AvatarId;
};

type QualityPreset = keyof typeof appConfig.qualityPresets;

type RoomWorkspaceProps = {
  code: string;
  isHost: boolean;
  connected: boolean;
  statusText: string;
  errorText: string;
  stageRef: { current: HTMLVideoElement | null };
  roomState: RoomState;
  playback: PlaybackState;
  queue: QueueState;
  messages: ChatMessage[];
  myId: string;
  myName: string;
  myAvatarId: AvatarId;
  pendingGuests: PendingGuest[];
  // Host-specific settings & screen share controls
  hasAudio?: boolean;
  screenSharing?: boolean;
  quality?: QualityPreset;
  turnAvailable?: boolean;
  onShareScreen?: () => void;
  onStopSharing?: () => void;
  onChangeSource?: () => void;
  onChangeQuality?: (preset: QualityPreset) => void;
  onUpdateRoomSettings?: (patch: {
    locked?: boolean;
    askFirst?: boolean;
    privateMode?: boolean;
  }) => void;
  onApproveGuest?: (viewerId: string, allow: boolean) => void;
  onKickGuest?: (viewerId: string) => void;
  // Viewer-specific controls
  dataSaver?: boolean;
  onToggleDataSaver?: () => void;
  onRefreshStream?: () => void;
  // Shared collaborative actions
  onSendChat: (text: string) => void;
  onAddToQueue: (item: YouTubeResult, playNow: boolean) => void;
  onPlayQueueItem: (itemId: string) => void;
  onRemoveQueueItem: (itemId: string) => void;
  onSkipNext: () => void;
  onClearQueue: () => void;
  onPlaybackCommand: (
    command: 'play' | 'pause' | 'seek' | 'rate' | 'ended',
    position?: number,
    rate?: number,
  ) => void;
  onUpdateProfile: (name: string, avatarId: AvatarId) => void;
  onLeaveOrEnd: () => void;
};

export function RoomWorkspace({
  code,
  isHost,
  connected,
  statusText,
  errorText,
  stageRef,
  roomState,
  playback,
  queue,
  messages,
  myId,
  myName,
  myAvatarId,
  pendingGuests,
  hasAudio = true,
  screenSharing = false,
  quality = 'balanced',
  turnAvailable = false,
  onShareScreen,
  onStopSharing,
  onChangeSource,
  onChangeQuality,
  onUpdateRoomSettings,
  onApproveGuest,
  onKickGuest,
  dataSaver = false,
  onToggleDataSaver,
  onRefreshStream,
  onSendChat,
  onAddToQueue,
  onPlayQueueItem,
  onRemoveQueueItem,
  onSkipNext,
  onClearQueue,
  onPlaybackCommand,
  onUpdateProfile,
  onLeaveOrEnd,
}: RoomWorkspaceProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const [browserOpen, setBrowserOpen] = useState(false);
  const [browserTab, setBrowserTab] = useState<'browse' | 'queue'>('browse');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [participantsOpen, setParticipantsOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [reactionsOpen, setReactionsOpen] = useState(false);
  const [hidePlayer, setHidePlayer] = useState(false);
  const [muted, setMuted] = useState(!isHost);
  const [volume, setVolume] = useState(0.9);
  const [chatInput, setChatInput] = useState('');
  const [copiedNotice, setCopiedNotice] = useState(false);
  const [draftName, setDraftName] = useState(myName);
  const [draftAvatar, setDraftAvatar] = useState<AvatarId>(myAvatarId);

  useEffect(() => {
    setDraftName(myName);
    setDraftAvatar(myAvatarId);
  }, [myAvatarId, myName]);

  useEffect(() => {
    if (stageRef.current) {
      stageRef.current.muted = isHost ? true : muted;
      stageRef.current.volume = volume;
    }
  }, [isHost, muted, stageRef, volume]);

  useEffect(() => {
    if (messages.length > 0) {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages]);

  const inviteUrl = useMemo(() => {
    const url = new URL('/', window.location.origin);
    url.searchParams.set('code', code);
    return url.href;
  }, [code]);

  const shortInvite = `${window.location.host}/?code=${code}`;
  const activeQueueItem =
    queue.currentIndex >= 0 ? queue.items[queue.currentIndex] : undefined;
  const ambientThumb =
    playback.mediaKind === 'youtube' && playback.mediaId
      ? (activeQueueItem?.thumbnailUrl ??
        `https://i.ytimg.com/vi/${playback.mediaId}/hqdefault.jpg`)
      : undefined;

  const hasNext =
    queue.items.length > 0 && queue.currentIndex + 1 < queue.items.length;

  async function copyInvite() {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopiedNotice(true);
      window.setTimeout(() => setCopiedNotice(false), 1800);
    } catch {
      /* ignore clipboard error */
    }
  }

  async function shareInvite() {
    if (navigator.share) {
      try {
        await navigator.share({
          title: `${copy.appName} · ${code}`,
          url: inviteUrl,
        });
        return;
      } catch {
        /* fallback to copy */
      }
    }
    await copyInvite();
  }

  async function toggleFullscreen() {
    const target = containerRef.current ?? stageRef.current;
    if (!target) return;
    if (document.fullscreenElement) await document.exitFullscreen();
    else await target.requestFullscreen().catch(() => undefined);
  }

  function submitChat(event?: FormEvent) {
    event?.preventDefault();
    const trimmed = chatInput.trim();
    if (!trimmed) return;
    onSendChat(trimmed);
    setChatInput('');
  }

  function handleChatKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      submitChat();
    }
  }

  function openBrowser(tab: 'browse' | 'queue') {
    setBrowserTab(tab);
    setBrowserOpen((open) => !(open && browserTab === tab));
  }

  const totalCount = roomState.participants.length;
  const pendingCount = pendingGuests.length;

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 z-20 flex flex-col overflow-hidden bg-[#0a0909] text-white"
      data-ui="room-workspace"
    >
      {/* Ambient blurred backdrop derived from current video thumbnail */}
      <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
        {ambientThumb && (
          <img
            src={ambientThumb}
            alt=""
            className="h-full w-full scale-125 object-cover opacity-35 blur-3xl saturate-150 transition-opacity duration-500"
          />
        )}
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 22% 18%, rgba(120, 74, 58, 0.32), transparent 55%), linear-gradient(180deg, rgba(10,10,11,0.72) 0%, rgba(12,11,11,0.88) 100%)',
          }}
        />
      </div>

      {/* Top Rave-style header bar */}
      <header
        className="flex shrink-0 items-center justify-between gap-2 border-b border-white/10 bg-black/55 px-3 py-2 backdrop-blur-xl"
        style={{ paddingTop: 'max(0.5rem, env(safe-area-inset-top))' }}
        data-ui="room-header"
      >
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onLeaveOrEnd}
            className="inline-flex h-10 w-10 items-center justify-center rounded-full text-white hover:bg-white/10"
            aria-label={isHost ? copy.hostRoom.endRoom : copy.viewerRoom.leave}
            title={isHost ? copy.hostRoom.endRoom : copy.viewerRoom.leave}
          >
            <X size={20} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setProfileOpen(true)}
            className="inline-flex h-10 items-center gap-2 rounded-full bg-white/5 pr-2.5 pl-1 hover:bg-white/15"
            aria-label={copy.room.profileTitle}
          >
            <AvatarBadge
              avatarId={myAvatarId}
              name={myName}
              size={30}
              showCrown={isHost}
            />
            <span className="hidden max-w-24 truncate text-xs font-medium sm:inline">
              {myName || (isHost ? 'Host' : 'Guest')}
            </span>
          </button>
          <button
            type="button"
            onClick={() => openBrowser('browse')}
            className={`inline-flex h-10 w-10 items-center justify-center rounded-full transition ${
              browserOpen && browserTab === 'browse'
                ? 'bg-white text-black'
                : 'text-white hover:bg-white/10'
            }`}
            aria-label={copy.room.browseTab}
            title={copy.room.browseTab}
          >
            <Search size={18} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-full text-white hover:bg-white/10"
            aria-label={copy.room.settings}
          >
            <Settings size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-base font-extrabold tracking-tight text-white">
            {appConfig.appName}
          </span>
          <span
            className={`h-2 w-2 rounded-full ${
              connected ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'
            }`}
            title={connected ? 'Connected' : 'Reconnecting'}
          />
        </div>

        <div className="flex items-center gap-1.5">
          {isHost &&
            (screenSharing ? (
              <button
                type="button"
                onClick={onStopSharing}
                className="inline-flex h-10 items-center gap-1.5 rounded-full bg-red-500/20 px-3 text-xs font-semibold text-red-200 hover:bg-red-500/30"
              >
                <Square size={13} aria-hidden="true" />
                <span className="hidden sm:inline">{copy.room.stopScreen}</span>
              </button>
            ) : (
              onShareScreen && (
                <button
                  type="button"
                  onClick={onShareScreen}
                  disabled={roomState.privateMode && !turnAvailable}
                  className="inline-flex h-10 items-center gap-1.5 rounded-full bg-white/10 px-3 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-40"
                  title={copy.room.shareScreen}
                >
                  <MonitorUp size={15} aria-hidden="true" />
                  <span className="hidden sm:inline">
                    {copy.room.shareScreen}
                  </span>
                </button>
              )
            ))}

          <button
            type="button"
            onClick={() => openBrowser('queue')}
            className={`relative inline-flex h-10 items-center gap-1 rounded-full px-2.5 text-xs font-semibold transition ${
              browserOpen && browserTab === 'queue'
                ? 'bg-white text-black'
                : 'text-white hover:bg-white/10'
            }`}
            aria-label={copy.room.queueTab}
          >
            <ListVideo size={18} aria-hidden="true" />
            {queue.items.length > 0 && <span>{queue.items.length}</span>}
          </button>

          <button
            type="button"
            onClick={() => setParticipantsOpen(true)}
            className="relative inline-flex h-10 items-center gap-1 rounded-full px-2.5 text-xs font-semibold text-white hover:bg-white/10"
            aria-label={copy.room.participants}
          >
            <Users size={18} aria-hidden="true" />
            <span>{totalCount}</span>
            {pendingCount > 0 && (
              <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-amber-400" />
            )}
          </button>

          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            className="hidden h-10 w-10 items-center justify-center rounded-full text-white hover:bg-white/10 sm:inline-flex"
            aria-label={copy.viewerRoom.fullscreen}
          >
            <Expand size={17} aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* Alerts / status strip */}
      {(errorText || (isHost && screenSharing && !hasAudio)) && (
        <div className="shrink-0 border-b border-white/10 bg-amber-500/15 px-4 py-1.5 text-center text-xs text-amber-100">
          {errorText || copy.hostRoom.noAudio}
        </div>
      )}

      {/* Main body: Mobile stacked (Stage pinned top + Chat below) / Desktop 2-col or 3-col */}
      <div className="relative flex min-h-0 flex-1 flex-col lg:grid lg:grid-cols-12">
        {/* Desktop 3-pane Left: YouTube Browser & Queue Drawer */}
        {browserOpen && (
          <div className="absolute inset-0 z-30 flex flex-col lg:static lg:z-auto lg:col-span-5 lg:min-h-0 lg:border-r lg:border-white/10">
            <YouTubeBrowser
              queue={queue}
              initialTab={browserTab}
              onAddToQueue={(item, playNow) => {
                onAddToQueue(item, playNow);
                if (playNow && window.innerWidth < 1024) setBrowserOpen(false);
              }}
              onPlayQueueItem={(itemId) => {
                onPlayQueueItem(itemId);
                if (window.innerWidth < 1024) setBrowserOpen(false);
              }}
              onRemoveQueueItem={onRemoveQueueItem}
              onSkipNext={onSkipNext}
              onClearQueue={onClearQueue}
              onClose={() => setBrowserOpen(false)}
            />
          </div>
        )}

        {/* Center / Left Stage Column */}
        <section
          className={`flex shrink-0 flex-col justify-center lg:min-h-0 lg:p-4 ${
            browserOpen ? 'lg:col-span-4' : 'lg:col-span-8'
          }`}
          data-ui="stage-column"
        >
          {/* Desktop header above stage (Screenshot 5 & 6) */}
          {playback.mediaKind !== 'none' && !hidePlayer && (
            <div className="mb-2.5 hidden items-center justify-between gap-3 px-1 lg:flex">
              <div className="flex min-w-0 items-center gap-2.5">
                <AvatarBadge
                  avatarId={activeQueueItem?.addedByAvatarId ?? 'spark'}
                  name={playback.channel ?? 'Relay'}
                  size={36}
                />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-white">
                    {playback.title}
                  </p>
                  <p className="truncate text-xs text-zinc-400">
                    {playback.channel} •{' '}
                    {playback.mediaKind === 'youtube'
                      ? copy.room.youTubeSource
                      : copy.room.screenSource}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => onSendChat('❤️')}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full text-zinc-200 hover:bg-white/10"
                  aria-label="Send heart reaction"
                >
                  <Heart size={18} aria-hidden="true" />
                </button>
                {hasNext && (
                  <button
                    type="button"
                    onClick={onSkipNext}
                    className="inline-flex h-10 w-10 items-center justify-center rounded-full text-zinc-200 hover:bg-white/10"
                    aria-label={copy.room.skipNext}
                  >
                    <SkipForward size={18} aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          )}

          <RoomStage
            playback={playback}
            stageRef={stageRef}
            isHost={isHost}
            hidePlayer={hidePlayer}
            muted={isHost ? true : muted}
            volume={volume}
            hasNextInQueue={hasNext}
            compact={browserOpen}
            onToggleMute={() => setMuted((m) => !m)}
            onVolumeChange={(next) => {
              setVolume(next);
              if (next > 0 && muted) setMuted(false);
            }}
            onPlaybackCommand={onPlaybackCommand}
            onSkipNext={onSkipNext}
            onReaction={(emoji) => onSendChat(emoji)}
            onOpenSettings={() => setSettingsOpen(true)}
            onOpenYouTube={() => openBrowser('browse')}
            onShareScreen={onShareScreen}
            onRefreshStream={onRefreshStream}
            onToggleFullscreen={() => void toggleFullscreen()}
          />
        </section>

        {/* Right / Bottom Social Room Feed & Chat */}
        <aside
          className={`flex min-h-0 flex-1 flex-col border-t border-white/10 bg-black/25 backdrop-blur-md lg:border-t-0 lg:border-l lg:border-white/10 ${
            browserOpen ? 'lg:col-span-3' : 'lg:col-span-4'
          }`}
          data-ui="room-chat-sidebar"
        >
          {/* Scrollable feed: room cards + chat messages */}
          <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3 space-y-3">
            {/* Invite link strip */}
            <div className="flex items-center justify-between gap-2 rounded-xl bg-white/5 px-3 py-2 text-xs">
              <button
                type="button"
                onClick={() => void copyInvite()}
                className="flex min-w-0 items-center gap-2 text-left text-zinc-200 hover:text-white"
              >
                <Share2
                  size={14}
                  className="shrink-0 text-zinc-400"
                  aria-hidden="true"
                />
                <span className="truncate">
                  {copy.room.inviteLink}{' '}
                  <span className="text-sky-400 underline">{shortInvite}</span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => void copyInvite()}
                className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-white/10 px-2.5 text-[11px] font-semibold text-white hover:bg-white/20"
              >
                {copiedNotice ? (
                  <>
                    <Check size={12} aria-hidden="true" />{' '}
                    {copy.room.inviteCopied}
                  </>
                ) : (
                  <>
                    <Copy size={12} aria-hidden="true" /> {copy.room.copyInvite}
                  </>
                )}
              </button>
            </div>

            {/* Room privacy selector (matching Rave's "Who should be able to join this room?") */}
            <div className="rounded-xl bg-white/5 p-3 space-y-2">
              <p className="text-xs font-medium text-zinc-300">
                <span className="font-bold text-white">
                  {appConfig.appName}
                </span>{' '}
                {copy.room.privacyHeading}
              </p>
              <div className="grid grid-cols-4 gap-1.5">
                <button
                  type="button"
                  disabled={!isHost}
                  onClick={() =>
                    onUpdateRoomSettings?.({ locked: false, askFirst: false })
                  }
                  className={`flex flex-col items-center justify-center gap-1 rounded-lg py-2 text-[10px] font-semibold uppercase tracking-wide transition ${
                    !roomState.locked && !roomState.askFirst
                      ? 'bg-white text-black'
                      : 'bg-white/5 text-zinc-300 hover:bg-white/10 disabled:opacity-60'
                  }`}
                >
                  <Globe size={15} aria-hidden="true" />
                  {copy.room.privacyOpen}
                </button>
                <button
                  type="button"
                  disabled={!isHost}
                  onClick={() =>
                    onUpdateRoomSettings?.({ locked: false, askFirst: true })
                  }
                  className={`flex flex-col items-center justify-center gap-1 rounded-lg py-2 text-[10px] font-semibold uppercase tracking-wide transition ${
                    !roomState.locked && roomState.askFirst
                      ? 'bg-white text-black'
                      : 'bg-white/5 text-zinc-300 hover:bg-white/10 disabled:opacity-60'
                  }`}
                >
                  <UserCheck size={15} aria-hidden="true" />
                  {copy.room.privacyAsk}
                </button>
                <button
                  type="button"
                  disabled={!isHost}
                  onClick={() => onUpdateRoomSettings?.({ locked: true })}
                  className={`flex flex-col items-center justify-center gap-1 rounded-lg py-2 text-[10px] font-semibold uppercase tracking-wide transition ${
                    roomState.locked
                      ? 'bg-white text-black'
                      : 'bg-white/5 text-zinc-300 hover:bg-white/10 disabled:opacity-60'
                  }`}
                >
                  <Lock size={15} aria-hidden="true" />
                  {copy.room.privacyLocked}
                </button>
                <button
                  type="button"
                  disabled={!isHost || !turnAvailable}
                  onClick={() =>
                    onUpdateRoomSettings?.({
                      privateMode: !roomState.privateMode,
                    })
                  }
                  className={`flex flex-col items-center justify-center gap-1 rounded-lg py-2 text-[10px] font-semibold uppercase tracking-wide transition ${
                    roomState.privateMode
                      ? 'bg-emerald-400 text-black'
                      : 'bg-white/5 text-zinc-300 hover:bg-white/10 disabled:opacity-45'
                  }`}
                  title={
                    turnAvailable
                      ? copy.hostRoom.privateHint
                      : copy.hostRoom.turnNeeded
                  }
                >
                  <ShieldCheck size={15} aria-hidden="true" />
                  TURN
                </button>
              </div>
            </div>

            {/* Now playing summary strip (Screenshot 1 & 3) */}
            {playback.mediaKind !== 'none' && (
              <div className="flex items-center justify-between gap-2 rounded-xl bg-white/5 px-3 py-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <AvatarBadge
                    avatarId={activeQueueItem?.addedByAvatarId ?? 'spark'}
                    name={playback.channel ?? 'Relay'}
                    size={30}
                  />
                  <div className="min-w-0">
                    <p className="truncate text-xs text-zinc-300">
                      {copy.room.nowPlaying}{' '}
                      <strong className="font-semibold text-white">
                        {playback.title}
                      </strong>
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onSendChat('❤️')}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-full text-zinc-300 hover:bg-white/10 hover:text-white"
                    aria-label="Send heart reaction"
                  >
                    <Heart size={15} aria-hidden="true" />
                  </button>
                  {hasNext && (
                    <button
                      type="button"
                      onClick={onSkipNext}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full text-zinc-300 hover:bg-white/10 hover:text-white"
                      aria-label={copy.room.skipNext}
                    >
                      <SkipForward size={15} aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Invite friends bar */}
            <button
              type="button"
              onClick={() => void shareInvite()}
              className="flex w-full items-center justify-between rounded-xl bg-white/5 px-3 py-2 text-left text-xs text-zinc-200 hover:bg-white/10"
            >
              <span>
                <strong className="font-bold text-white">
                  {appConfig.appName}
                </strong>{' '}
                {copy.room.inviteFriends}
              </span>
              <Share2 size={14} className="text-zinc-400" aria-hidden="true" />
            </button>

            {/* Status info when waiting for stream */}
            {statusText && playback.mediaKind === 'none' && (
              <p className="text-center text-xs text-zinc-400">{statusText}</p>
            )}

            {/* Chat message list */}
            <div className="space-y-2.5 pt-1" aria-live="polite">
              {messages.map((msg) => {
                const mine = msg.senderId === myId;
                return (
                  <div
                    key={msg.id}
                    className={`flex items-start gap-2 ${
                      mine ? 'flex-row-reverse text-right' : ''
                    }`}
                  >
                    <AvatarBadge
                      avatarId={msg.avatarId}
                      name={msg.displayName}
                      size={28}
                      showCrown={msg.senderRole === 'host'}
                    />
                    <div
                      className={`max-w-[80%] rounded-2xl px-3 py-1.5 text-sm leading-snug break-words ${
                        mine
                          ? 'bg-white/20 text-white'
                          : 'bg-white/10 text-zinc-100'
                      }`}
                    >
                      <p className="text-[11px] font-semibold text-zinc-300">
                        {msg.displayName}
                      </p>
                      <p className="whitespace-pre-wrap">{msg.text}</p>
                    </div>
                  </div>
                );
              })}
              <div ref={chatEndRef} />
            </div>
          </div>

          {/* Quick reaction tray */}
          {reactionsOpen && (
            <div className="flex items-center justify-between gap-1 border-t border-white/10 bg-black/50 px-3 py-1.5">
              <div className="flex items-center gap-1">
                {copy.room.quickReactions.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => {
                      onSendChat(emoji);
                      setReactionsOpen(false);
                    }}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-full text-lg hover:bg-white/15"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  setReactionsOpen(false);
                  setProfileOpen(true);
                }}
                className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-white/20"
              >
                {copy.room.profileTitle}
              </button>
            </div>
          )}

          {/* Bottom composer (matching Screenshot 1 & 3) */}
          <form
            onSubmit={submitChat}
            className="flex shrink-0 items-center gap-2 border-t border-white/10 bg-black/45 px-3 py-2"
            style={{
              paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))',
            }}
          >
            <button
              type="button"
              onClick={() => setReactionsOpen((open) => !open)}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-black shadow transition hover:bg-zinc-200"
              aria-label="Reactions and profile"
            >
              <Smile size={20} aria-hidden="true" />
            </button>
            <textarea
              rows={1}
              maxLength={500}
              value={chatInput}
              onChange={(event) => setChatInput(event.target.value)}
              onKeyDown={handleChatKeyDown}
              placeholder={copy.room.chatPlaceholder}
              aria-label={copy.room.chatPlaceholder}
              className="max-h-24 min-h-11 flex-1 resize-none rounded-2xl border border-white/15 bg-white/10 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-400 focus:border-white/40 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!chatInput.trim()}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25 disabled:opacity-40"
              aria-label={copy.room.send}
            >
              <Send size={17} aria-hidden="true" />
            </button>
          </form>
        </aside>
      </div>

      {/* Settings Bottom Sheet (matching Screenshot 2) */}
      {settingsOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={copy.room.settings}
          className="fixed inset-0 z-40 flex items-end justify-center sm:items-center"
          data-ui="settings-sheet"
        >
          <button
            type="button"
            aria-label={copy.room.close}
            onClick={() => setSettingsOpen(false)}
            className="fixed inset-0 bg-black/60 backdrop-blur-sm"
          />
          <div
            className="relative z-10 w-full max-w-md rounded-t-3xl border border-white/15 bg-[#1b1716]/95 p-5 text-white shadow-2xl sm:rounded-3xl"
            style={{
              paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))',
            }}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/30 sm:hidden" />
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold">{copy.room.settings}</h2>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-full hover:bg-white/10"
                aria-label={copy.room.close}
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-1.5">
              <button
                type="button"
                onClick={() => {
                  setHidePlayer((h) => !h);
                  setSettingsOpen(false);
                }}
                className="flex min-h-12 w-full items-center justify-between rounded-xl px-3 hover:bg-white/10"
              >
                <span className="flex items-center gap-3 text-sm font-medium">
                  {hidePlayer ? (
                    <Eye size={18} aria-hidden="true" />
                  ) : (
                    <EyeOff size={18} aria-hidden="true" />
                  )}
                  {hidePlayer ? copy.room.showPlayer : copy.room.hidePlayer}
                </span>
              </button>

              {!isHost && onToggleDataSaver && (
                <button
                  type="button"
                  onClick={onToggleDataSaver}
                  className="flex min-h-12 w-full items-center justify-between rounded-xl px-3 hover:bg-white/10"
                >
                  <span className="text-sm font-medium">
                    {copy.room.streamQuality}
                  </span>
                  <span className="text-xs text-zinc-300">
                    {dataSaver ? 'On (40%)' : 'Auto'}
                  </span>
                </button>
              )}

              {!isHost && onRefreshStream && (
                <button
                  type="button"
                  onClick={() => {
                    onRefreshStream();
                    setSettingsOpen(false);
                  }}
                  className="flex min-h-12 w-full items-center justify-between rounded-xl px-3 hover:bg-white/10"
                >
                  <span className="flex items-center gap-3 text-sm font-medium">
                    <RefreshCw size={17} aria-hidden="true" />
                    {copy.room.refreshStream}
                  </span>
                </button>
              )}

              {isHost && onChangeQuality && (
                <div className="flex min-h-12 items-center justify-between rounded-xl px-3">
                  <span className="text-sm font-medium">
                    {copy.hostRoom.quality}
                  </span>
                  <select
                    value={quality}
                    onChange={(event) =>
                      onChangeQuality(event.target.value as QualityPreset)
                    }
                    className="rounded-lg border border-white/15 bg-black/50 px-2.5 py-1.5 text-xs text-white"
                  >
                    {(
                      Object.keys(appConfig.qualityPresets) as QualityPreset[]
                    ).map((preset) => (
                      <option key={preset} value={preset}>
                        {copy.hostRoom.qualityPresets[preset]}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {isHost && screenSharing && onChangeSource && (
                <button
                  type="button"
                  onClick={() => {
                    onChangeSource();
                    setSettingsOpen(false);
                  }}
                  className="flex min-h-12 w-full items-center justify-between rounded-xl px-3 hover:bg-white/10"
                >
                  <span className="flex items-center gap-3 text-sm font-medium">
                    <MonitorUp size={17} aria-hidden="true" />
                    {copy.room.changeSource}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={onLeaveOrEnd}
                className="mt-2 flex min-h-12 w-full items-center justify-center rounded-xl bg-red-500/20 text-sm font-semibold text-red-200 hover:bg-red-500/30"
              >
                {isHost ? copy.hostRoom.endRoom : copy.viewerRoom.leave}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Participants & Approval Sheet */}
      {participantsOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={copy.room.participants}
          className="fixed inset-0 z-40 flex items-end justify-center sm:items-center"
          data-ui="participants-sheet"
        >
          <button
            type="button"
            aria-label={copy.room.close}
            onClick={() => setParticipantsOpen(false)}
            className="fixed inset-0 bg-black/60 backdrop-blur-sm"
          />
          <div
            className="relative z-10 w-full max-w-md rounded-t-3xl border border-white/15 bg-[#181718]/95 p-5 text-white shadow-2xl sm:rounded-3xl"
            style={{
              paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))',
            }}
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold">
                {copy.room.participants} ({totalCount})
              </h2>
              <button
                type="button"
                onClick={() => setParticipantsOpen(false)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-full hover:bg-white/10"
                aria-label={copy.room.close}
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            {isHost && pendingGuests.length > 0 && (
              <div className="mb-4 space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                  {copy.hostRoom.waitingApproval}
                </p>
                {pendingGuests.map((guest) => (
                  <div
                    key={guest.id}
                    className="flex items-center justify-between gap-2 rounded-xl bg-amber-500/10 p-2.5"
                  >
                    <div className="flex items-center gap-2.5">
                      <AvatarBadge
                        avatarId={guest.avatarId ?? 'wave'}
                        name={guest.name}
                        size={30}
                      />
                      <span className="text-sm font-medium">{guest.name}</span>
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => onApproveGuest?.(guest.id, true)}
                        className="rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-black hover:bg-zinc-200"
                      >
                        {copy.hostRoom.allow}
                      </button>
                      <button
                        type="button"
                        onClick={() => onApproveGuest?.(guest.id, false)}
                        className="rounded-lg bg-white/10 px-3 py-1.5 text-xs text-white hover:bg-white/20"
                      >
                        Deny
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="max-h-72 space-y-2 overflow-y-auto">
              {roomState.participants.map((person) => (
                <div
                  key={person.id}
                  className="flex items-center justify-between gap-2 rounded-xl bg-white/5 p-2.5"
                >
                  <div className="flex items-center gap-2.5">
                    <AvatarBadge
                      avatarId={person.avatarId}
                      name={person.name}
                      size={32}
                      showCrown={person.role === 'host'}
                    />
                    <div>
                      <p className="text-sm font-medium">{person.name}</p>
                      <p className="text-[11px] text-zinc-400">
                        {person.role === 'host'
                          ? copy.room.hostBadge
                          : copy.hostRoom.watching}
                      </p>
                    </div>
                  </div>
                  {isHost && person.role === 'viewer' && onKickGuest && (
                    <button
                      type="button"
                      onClick={() => onKickGuest(person.id)}
                      className="rounded-lg bg-white/10 px-2.5 py-1 text-xs text-red-200 hover:bg-red-500/20"
                    >
                      {copy.hostRoom.kick}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Profile / Avatar Editor Sheet */}
      {profileOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={copy.room.profileTitle}
          className="fixed inset-0 z-40 flex items-end justify-center sm:items-center"
          data-ui="profile-sheet"
        >
          <button
            type="button"
            aria-label={copy.room.close}
            onClick={() => setProfileOpen(false)}
            className="fixed inset-0 bg-black/60 backdrop-blur-sm"
          />
          <form
            className="relative z-10 w-full max-w-md space-y-4 rounded-t-3xl border border-white/15 bg-[#181718]/95 p-5 text-white shadow-2xl sm:rounded-3xl"
            style={{
              paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))',
            }}
            onSubmit={(event) => {
              event.preventDefault();
              onUpdateProfile(draftName, draftAvatar);
              setProfileOpen(false);
            }}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">{copy.room.profileTitle}</h2>
              <button
                type="button"
                onClick={() => setProfileOpen(false)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-full hover:bg-white/10"
                aria-label={copy.room.close}
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor="room-profile-name"
                className="text-xs font-medium text-zinc-300"
              >
                {copy.viewerJoin.nameLabel}
              </label>
              <input
                id="room-profile-name"
                type="text"
                maxLength={24}
                value={draftName}
                onChange={(event) => setDraftName(event.target.value)}
                placeholder={copy.viewerJoin.namePlaceholder}
                className="h-11 w-full rounded-xl border border-white/15 bg-white/5 px-3 text-sm text-white focus:border-white/40 focus:outline-none"
              />
            </div>
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-zinc-300">
                {copy.viewerJoin.avatarLabel}
              </p>
              <AvatarPicker value={draftAvatar} onChange={setDraftAvatar} />
            </div>
            <button
              type="submit"
              className="h-11 w-full rounded-xl bg-white text-sm font-semibold text-black hover:bg-zinc-200"
            >
              {copy.room.saveProfile}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
