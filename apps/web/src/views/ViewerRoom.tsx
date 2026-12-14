import {
  type AvatarId,
  type ClientMessage,
  isRoomCode,
  normalizeRoomCode,
  type ServerMessage,
} from '@relay/shared';
import { ArrowLeft } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { appConfig } from '../config/app.config';
import { copy } from '../copy/en';
import {
  AvatarPicker,
  clearGuestProfile,
  loadGuestProfile,
  saveGuestProfile,
} from '../features/profile/avatars';
import { RoomWorkspace } from '../features/room/RoomWorkspace';
import { useRoomCollaboration } from '../features/room/useRoomCollaboration';
import { RtcViewer } from '../rtc/RtcViewer';
import { SignalClient, SignalError } from '../signal/client';

type ViewerRoomProps = {
  onBack: () => void;
  stageRef: { current: HTMLVideoElement | null };
  onStageModeChange: (mode: 'background' | 'host' | 'viewer') => void;
  initialRoomCode?: string | null;
};

type RoomStageMode = 'join' | 'waiting' | 'watch';

export function ViewerRoom({
  onBack,
  stageRef,
  onStageModeChange,
  initialRoomCode,
}: ViewerRoomProps) {
  const initialProfile = loadGuestProfile(initialRoomCode ?? '');
  const [stage, setStage] = useState<RoomStageMode>('join');
  const [code, setCode] = useState(() => initialRoomCode ?? '');
  const [name, setName] = useState(initialProfile.displayName);
  const [avatarId, setAvatarId] = useState<AvatarId>(initialProfile.avatarId);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [connected, setConnected] = useState(false);
  const [dataSaver, setDataSaver] = useState(false);
  const [myId, setMyId] = useState('viewer');

  const signalRef = useRef<SignalClient | null>(null);
  const rtcRef = useRef<RtcViewer | null>(null);
  const roomCodeRef = useRef('');
  const inviteJoinedRef = useRef(false);
  const joinRoomRef = useRef<
    | ((
        roomCode: string,
        viewerName: string,
        viewerAvatar: AvatarId,
      ) => Promise<void>)
    | null
  >(null);

  const sendSignal = useCallback((message: ClientMessage) => {
    signalRef.current?.send(message);
  }, []);

  const {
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
  } = useRoomCollaboration(sendSignal);

  useEffect(() => {
    onStageModeChange(
      stage === 'watch' && playback.mediaKind === 'screen'
        ? 'viewer'
        : 'background',
    );
  }, [onStageModeChange, playback.mediaKind, stage]);

  const showStream = useCallback(
    (stream: MediaStream) => {
      if (!stageRef.current) return;
      stageRef.current.srcObject = stream;
      stageRef.current.muted = true;
      void stageRef.current
        .play()
        .catch(() => setStatus(copy.viewerRoom.tapToPlay));
      setStage('watch');
    },
    [stageRef],
  );

  function handleServerMessage(message: ServerMessage) {
    handleCollaborationMessage(message);
    if (message.type === 'welcome') {
      setMyId(message.viewerId);
      const token = message.viewerToken;
      if (token) {
        sessionStorage.setItem(
          `relay:viewerToken:${roomCodeRef.current}`,
          token,
        );
        signalRef.current?.setViewerToken(token);
      }
      rtcRef.current?.close();
      rtcRef.current = new RtcViewer(
        message.iceServers,
        message.roomState.privateMode ? 'relay' : 'all',
        (outbound) => signalRef.current?.send(outbound as ClientMessage),
        showStream,
        (state) => {
          if (state === 'connected') setStatus(copy.viewerRoom.live);
          else if (state === 'failed') {
            setStatus(copy.viewerRoom.reconnecting);
            signalRef.current?.send({ v: 1, type: 'refresh' });
          }
        },
      );
      if (
        !message.roomState.askFirst ||
        message.roomState.participants.some((p) => p.id === message.viewerId)
      ) {
        setStage('watch');
      }
      setStatus(
        message.roomState.hostOnline
          ? copy.viewerRoom.waitingForHost
          : copy.viewerRoom.hostOffline,
      );
    } else if (message.type === 'join-request') {
      setStage('waiting');
      setStatus(copy.viewerRoom.waitingApproval);
    } else if (message.type === 'join-decision') {
      if (message.allowed) {
        setStage('watch');
        setStatus(copy.viewerRoom.connecting);
      }
    } else if (message.type === 'offer') {
      void rtcRef.current
        ?.receiveOffer(message.sdp)
        .catch(() => setError(copy.errors.connection_failed));
      setStatus(copy.viewerRoom.connecting);
    } else if (message.type === 'ice') {
      if (message.from !== 'host')
        void rtcRef.current?.receiveCandidate(message.candidate);
    } else if (message.type === 'room-state') {
      rtcRef.current?.setPrivateMode(message.roomState.privateMode);
      setStage((current) =>
        current === 'waiting' &&
        message.roomState.participants.some((p) => p.id === myId)
          ? 'watch'
          : current,
      );
      setStatus(
        message.roomState.hostOnline
          ? copy.viewerRoom.waitingForHost
          : copy.viewerRoom.hostOffline,
      );
    } else if (message.type === 'error') {
      setError(copy.errors[message.code]);
      if (
        message.code === 'denied' ||
        message.code === 'kicked' ||
        message.code === 'room_closed'
      ) {
        rtcRef.current?.close();
        setStage('join');
      }
    }
  }

  async function joinRoom(
    roomCode: string,
    viewerName: string,
    viewerAvatar: AvatarId,
  ) {
    const normalized = normalizeRoomCode(roomCode);
    if (!isRoomCode(normalized)) {
      setError(copy.errors.bad_code);
      return;
    }
    setError('');
    setCode(normalized);
    roomCodeRef.current = normalized;
    const saved = saveGuestProfile(normalized, {
      displayName: viewerName,
      avatarId: viewerAvatar,
    });
    if (saved.displayName) {
      localStorage.setItem('relay:viewerName', saved.displayName);
    }
    const viewerToken =
      sessionStorage.getItem(`relay:viewerToken:${normalized}`) ?? undefined;
    const signal = new SignalClient(appConfig.signalUrl, normalized, {
      role: 'viewer',
      name: saved.displayName || undefined,
      avatarId: saved.avatarId,
      viewerToken,
    });
    signal.onMessage(handleServerMessage);
    signal.onStatus(setConnected);
    signalRef.current = signal;
    try {
      const welcome = await signal.connect();
      const isApproved =
        !welcome.roomState.askFirst ||
        welcome.roomState.participants.some((p) => p.id === welcome.viewerId);
      setStage(isApproved ? 'watch' : 'waiting');
      setStatus(
        isApproved
          ? copy.viewerRoom.waitingForStream
          : copy.viewerRoom.waitingApproval,
      );
    } catch (caught) {
      setError(
        caught instanceof SignalError
          ? (copy.errors[caught.code as keyof typeof copy.errors] ??
              copy.errors.connection_failed)
          : copy.errors.connection_failed,
      );
      signal.close();
      signalRef.current = null;
    }
  }

  joinRoomRef.current = joinRoom;

  useEffect(() => {
    if (!initialRoomCode || inviteJoinedRef.current) return;
    inviteJoinedRef.current = true;
    const saved = loadGuestProfile(initialRoomCode);
    setCode(initialRoomCode);
    setName(saved.displayName);
    setAvatarId(saved.avatarId);
    void joinRoomRef.current?.(
      initialRoomCode,
      saved.displayName,
      saved.avatarId,
    );
  }, [initialRoomCode]);

  useEffect(
    () => () => {
      signalRef.current?.close();
      rtcRef.current?.close();
      if (stageRef.current) stageRef.current.srcObject = null;
    },
    [stageRef],
  );

  function handleCodeChange(raw: string) {
    const normalized = normalizeRoomCode(raw);
    setCode(normalized);
    if (isRoomCode(normalized)) {
      const saved = loadGuestProfile(normalized);
      if (saved.displayName) setName(saved.displayName);
      setAvatarId(saved.avatarId);
    }
  }

  const refreshStream = useCallback(() => {
    setStatus(copy.viewerRoom.reconnecting);
    signalRef.current?.send({ v: 1, type: 'refresh' });
  }, []);

  function toggleDataSaver() {
    const next = !dataSaver;
    setDataSaver(next);
    signalRef.current?.send({
      v: 1,
      type: 'quality',
      level: next ? 'saver' : 'normal',
    });
  }

  function leaveRoom() {
    signalRef.current?.close();
    rtcRef.current?.close();
    signalRef.current = null;
    rtcRef.current = null;
    if (stageRef.current) stageRef.current.srcObject = null;
    resetCollaboration();
    setStage('join');
    setCode('');
    setError('');
    setStatus('');
  }

  if (stage === 'join') {
    return (
      <section className="panel form-panel" aria-labelledby="viewer-title">
        <button className="back-button" type="button" onClick={onBack}>
          <ArrowLeft aria-hidden="true" size={17} /> {copy.common.back}
        </button>
        <p className="eyebrow">{copy.viewerJoin.eyebrow}</p>
        <h1 id="viewer-title">{copy.viewerJoin.title}</h1>
        <p className="panel-description">{copy.viewerJoin.description}</p>
        <form
          className="stacked-form"
          onSubmit={(event) => {
            event.preventDefault();
            void joinRoom(code, name, avatarId);
          }}
        >
          <label className="field-label" htmlFor="room-code">
            {copy.viewerJoin.codeLabel}
          </label>
          <input
            autoCapitalize="characters"
            autoComplete="off"
            className="text-input room-code-input"
            id="room-code"
            inputMode="text"
            maxLength={12}
            onChange={(event) => handleCodeChange(event.target.value)}
            placeholder={copy.viewerJoin.codePlaceholder}
            spellCheck={false}
            value={code}
          />
          <p className="field-hint">{copy.viewerJoin.codeHint}</p>
          <label className="field-label" htmlFor="viewer-name">
            {copy.viewerJoin.nameLabel}
          </label>
          <input
            autoComplete="nickname"
            className="text-input"
            id="viewer-name"
            maxLength={24}
            onChange={(event) => setName(event.target.value)}
            placeholder={copy.viewerJoin.namePlaceholder}
            value={name}
          />
          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between">
              <span className="field-label m-0">
                {copy.viewerJoin.avatarLabel}
              </span>
              {isRoomCode(code) && (
                <button
                  type="button"
                  onClick={() => {
                    clearGuestProfile(code);
                    setName('');
                    setAvatarId('wave');
                  }}
                  className="text-xs text-zinc-400 underline hover:text-white"
                >
                  {copy.viewerJoin.clearProfile}
                </button>
              )}
            </div>
            <AvatarPicker value={avatarId} onChange={setAvatarId} />
          </div>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <button
            className="submit-button"
            disabled={code.length !== 6}
            type="submit"
          >
            {copy.viewerJoin.join}
          </button>
        </form>
      </section>
    );
  }

  if (stage === 'waiting') {
    return (
      <section className="panel form-panel" aria-labelledby="waiting-title">
        <button className="back-button" type="button" onClick={leaveRoom}>
          <ArrowLeft aria-hidden="true" size={17} /> {copy.common.back}
        </button>
        <p className="eyebrow">
          {copy.viewerRoom.eyebrow} · {code.slice(0, 3)}–{code.slice(3)}
        </p>
        <h1 id="waiting-title">
          {error ? copy.viewerRoom.cannotJoin : copy.viewerRoom.waitingTitle}
        </h1>
        <p className="panel-description">{error || status}</p>
        <div className="mt-6 flex items-center gap-2 text-xs text-zinc-400">
          <span
            className={`h-2.5 w-2.5 rounded-full ${
              connected ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'
            }`}
          />
          <span>
            {connected ? copy.hostRoom.connected : copy.hostRoom.reconnecting}
          </span>
        </div>
      </section>
    );
  }

  return (
    <RoomWorkspace
      code={code}
      isHost={false}
      connected={connected}
      statusText={status}
      errorText={error}
      stageRef={stageRef}
      roomState={roomState}
      playback={playback}
      queue={queue}
      messages={messages}
      myId={myId}
      myName={name || 'Guest'}
      myAvatarId={avatarId}
      pendingGuests={[]}
      dataSaver={dataSaver}
      onToggleDataSaver={toggleDataSaver}
      onRefreshStream={refreshStream}
      onSendChat={sendChat}
      onAddToQueue={addToQueue}
      onPlayQueueItem={playQueueItem}
      onRemoveQueueItem={removeQueueItem}
      onSkipNext={skipNext}
      onClearQueue={clearQueue}
      onPlaybackCommand={sendPlaybackCommand}
      onUpdateProfile={(nextName, nextAvatar) => {
        const clean = saveGuestProfile(code, {
          displayName: nextName,
          avatarId: nextAvatar,
        });
        setName(clean.displayName);
        setAvatarId(clean.avatarId);
        sendProfileUpdate(clean.displayName || 'Guest', clean.avatarId);
      }}
      onLeaveOrEnd={leaveRoom}
    />
  );
}
