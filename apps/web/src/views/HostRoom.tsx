import {
  type AvatarId,
  type ClientMessage,
  type IceServer,
  normalizeRoomCode,
  type ServerMessage,
} from '@relay/shared';
import { ArrowLeft, Eye, EyeOff } from 'lucide-react';
import {
  type FormEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { appConfig } from '../config/app.config';
import { copy } from '../copy/en';
import {
  loadGuestProfile,
  saveGuestProfile,
} from '../features/profile/avatars';
import {
  type PendingGuest,
  RoomWorkspace,
} from '../features/room/RoomWorkspace';
import { useRoomCollaboration } from '../features/room/useRoomCollaboration';
import { hasTurnServer } from '../rtc/ice';
import { RtcHost } from '../rtc/RtcHost';
import { SignalClient, SignalError } from '../signal/client';

type HostRoomProps = {
  onBack: () => void;
  stageRef: { current: HTMLVideoElement | null };
  onStageModeChange: (mode: 'background' | 'host' | 'viewer') => void;
};

type QualityPreset = keyof typeof appConfig.qualityPresets;

function requestScreenStream(): Promise<MediaStream> {
  return navigator.mediaDevices.getDisplayMedia({
    video: {
      frameRate: { ideal: 30, max: 60 },
      width: { ideal: 1920 },
      height: { ideal: 1080 },
    },
    audio: {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    },
    systemAudio: 'include',
    surfaceSwitching: 'include',
    selfBrowserSurface: 'exclude',
    suppressLocalAudioPlayback: true,
  } as DisplayMediaStreamOptions);
}

export function HostRoom({
  onBack,
  stageRef,
  onStageModeChange,
}: HostRoomProps) {
  const initialHostProfile = loadGuestProfile('HOST');
  const [screen, setScreen] = useState<'gate' | 'room'>('gate');
  const [pin, setPin] = useState(
    () => localStorage.getItem('relay:hostPin') ?? '',
  );
  const [showPin, setShowPin] = useState(false);
  const [remember, setRemember] = useState(false);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [connected, setConnected] = useState(false);
  const [privateMode, setPrivateMode] = useState(false);
  const [askFirst, setAskFirst] = useState(true);
  const [maxViewers] = useState(6);
  const [locked, setLocked] = useState(false);
  const [quality, setQuality] = useState<QualityPreset>('balanced');
  const [screenSharing, setScreenSharing] = useState(false);
  const [hasAudio, setHasAudio] = useState(true);
  const [pendingGuests, setPendingGuests] = useState<PendingGuest[]>([]);
  const [iceServers, setIceServers] = useState<IceServer[]>([]);
  const [myName, setMyName] = useState(
    initialHostProfile.displayName || 'Host',
  );
  const [myAvatarId, setMyAvatarId] = useState<AvatarId>(
    initialHostProfile.avatarId || 'spark',
  );

  const turnAvailable = hasTurnServer(iceServers);
  const signalRef = useRef<SignalClient | null>(null);
  const rtcRef = useRef<RtcHost | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const approvedGuestIdsRef = useRef(new Set<string>());
  const settingsRef = useRef({ locked, askFirst, privateMode, maxViewers });
  settingsRef.current = { locked, askFirst, privateMode, maxViewers };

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
    onStageModeChange(screenSharing ? 'viewer' : 'background');
  }, [onStageModeChange, screenSharing]);

  useEffect(
    () => () => {
      signalRef.current?.close();
      rtcRef.current?.close();
      streamRef.current?.getTracks().forEach((track) => {
        track.stop();
      });
      if (stageRef.current) stageRef.current.srcObject = null;
    },
    [stageRef],
  );

  function handleServerMessage(message: ServerMessage) {
    handleCollaborationMessage(message);
    if (message.type === 'welcome') {
      setIceServers(message.iceServers);
      setConnected(true);
      const turnReady = hasTurnServer(message.iceServers);
      const nextPrivate = turnReady ? settingsRef.current.privateMode : false;
      setPrivateMode(nextPrivate);
      signalRef.current?.send({
        v: 1,
        type: 'room-update',
        live: Boolean(streamRef.current),
        locked: settingsRef.current.locked,
        askFirst: settingsRef.current.askFirst,
        maxViewers: settingsRef.current.maxViewers,
        privateMode: nextPrivate,
      });
    } else if (message.type === 'join-request') {
      setPendingGuests((current) => {
        if (current.some((guest) => guest.id === message.viewerId)) {
          return current;
        }
        return [
          ...current,
          {
            id: message.viewerId,
            name: message.name,
            avatarId: message.avatarId,
          },
        ];
      });
    } else if (message.type === 'viewer-joined') {
      approvedGuestIdsRef.current.add(message.viewerId);
      setPendingGuests((current) =>
        current.filter((guest) => guest.id !== message.viewerId),
      );
      if (streamRef.current) void rtcRef.current?.addViewer(message.viewerId);
    } else if (message.type === 'viewer-left') {
      rtcRef.current?.removeViewer(message.viewerId);
      approvedGuestIdsRef.current.delete(message.viewerId);
      setPendingGuests((current) =>
        current.filter((guest) => guest.id !== message.viewerId),
      );
    } else if (message.type === 'answer') {
      void rtcRef.current?.receiveAnswer(message.from, message.sdp);
    } else if (message.type === 'ice') {
      if (message.from !== 'host')
        void rtcRef.current?.receiveCandidate(message.from, message.candidate);
    } else if (message.type === 'refresh') {
      if (streamRef.current) void rtcRef.current?.addViewer(message.viewerId);
    } else if (message.type === 'quality') {
      void rtcRef.current?.setQuality(
        message.viewerId,
        message.level === 'saver',
      );
    } else if (message.type === 'error') {
      setError(copy.errors[message.code]);
    } else if (message.type === 'room-state') {
      setLocked(message.roomState.locked);
      setAskFirst(message.roomState.askFirst);
      setPrivateMode(message.roomState.privateMode);
    }
  }

  async function handleCreateRoom(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const response = await fetch(new URL('/api/rooms', appConfig.signalUrl), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin }),
      });
      const body = (await response.json()) as {
        code?: string;
        hostKey?: string;
        error?: string;
      };
      if (!response.ok || !body.code || !body.hostKey) {
        setError(
          body.error === 'bad_pin'
            ? copy.errors.bad_pin
            : body.error === 'rate_limited'
              ? copy.errors.rate_limited
              : body.error === 'service_not_configured'
                ? copy.errors.service_not_configured
                : copy.errors.service_unavailable,
        );
        return;
      }
      const roomCode = normalizeRoomCode(body.code);
      setCode(roomCode);
      sessionStorage.setItem(`relay:hostKey:${roomCode}`, body.hostKey);
      if (remember) localStorage.setItem('relay:hostPin', pin);
      const signal = new SignalClient(appConfig.signalUrl, roomCode, {
        role: 'host',
        hostKey: body.hostKey,
        name: myName,
        avatarId: myAvatarId,
      });
      signal.onMessage(handleServerMessage);
      signal.onStatus(setConnected);
      signalRef.current = signal;
      await signal.connect();
      setScreen('room');
    } catch (caught) {
      setError(
        caught instanceof SignalError
          ? (copy.errors[caught.code as keyof typeof copy.errors] ??
              copy.errors.service_unavailable)
          : copy.errors.connection_failed,
      );
    } finally {
      setBusy(false);
    }
  }

  function sendRoomUpdate(
    live: boolean,
    patch?: { locked?: boolean; askFirst?: boolean; privateMode?: boolean },
  ) {
    const nextLocked = patch?.locked ?? locked;
    const nextAskFirst = patch?.askFirst ?? askFirst;
    const nextPrivateMode = patch?.privateMode ?? privateMode;
    setLocked(nextLocked);
    setAskFirst(nextAskFirst);
    setPrivateMode(nextPrivateMode);
    signalRef.current?.send({
      v: 1,
      type: 'room-update',
      live,
      locked: nextLocked,
      askFirst: nextAskFirst,
      maxViewers,
      privateMode: nextPrivateMode,
    });
  }

  async function shareScreen() {
    setError('');
    try {
      const stream = await requestScreenStream();
      streamRef.current = stream;
      setHasAudio(stream.getAudioTracks().length > 0);
      if (stageRef.current) {
        stageRef.current.srcObject = stream;
        stageRef.current.muted = true;
        void stageRef.current.play().catch(() => undefined);
      }
      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack) videoTrack.onended = stopSharing;
      rtcRef.current = new RtcHost(
        stream,
        iceServers,
        privateMode ? 'relay' : 'all',
        (message) => {
          signalRef.current?.send(message as ClientMessage);
        },
        appConfig.qualityPresets[quality].maxBitrate,
        appConfig.qualityPresets[quality].maxFramerate,
      );
      setScreenSharing(true);
      sendRoomUpdate(true);
      for (const viewerId of approvedGuestIdsRef.current) {
        void rtcRef.current.addViewer(viewerId);
      }
    } catch {
      setError(copy.errors.capture_failed);
    }
  }

  function stopSharing() {
    rtcRef.current?.close();
    rtcRef.current = null;
    streamRef.current?.getTracks().forEach((track) => {
      track.stop();
    });
    streamRef.current = null;
    if (stageRef.current) stageRef.current.srcObject = null;
    setScreenSharing(false);
    sendRoomUpdate(false);
  }

  async function changeSource() {
    try {
      const nextStream = await requestScreenStream();
      const previousStream = streamRef.current;
      const videoTrack = nextStream.getVideoTracks()[0];
      if (videoTrack) videoTrack.onended = stopSharing;
      await rtcRef.current?.replaceStream(nextStream);
      streamRef.current = nextStream;
      setHasAudio(nextStream.getAudioTracks().length > 0);
      if (stageRef.current) {
        stageRef.current.srcObject = nextStream;
        void stageRef.current.play().catch(() => undefined);
      }
      previousStream?.getTracks().forEach((track) => {
        track.onended = null;
        track.stop();
      });
    } catch {
      setError(copy.errors.capture_failed);
    }
  }

  function endRoom() {
    try {
      signalRef.current?.send({ v: 1, type: 'end-room' });
    } catch {
      /* socket already closed */
    }
    rtcRef.current?.close();
    rtcRef.current = null;
    streamRef.current?.getTracks().forEach((track) => {
      track.stop();
    });
    streamRef.current = null;
    signalRef.current?.close();
    signalRef.current = null;
    if (stageRef.current) stageRef.current.srcObject = null;
    resetCollaboration();
    sessionStorage.removeItem(`relay:hostKey:${code}`);
    onBack();
  }

  function changeQuality(next: QualityPreset) {
    setQuality(next);
    void rtcRef.current?.setPreset(
      appConfig.qualityPresets[next].maxBitrate,
      appConfig.qualityPresets[next].maxFramerate,
    );
  }

  if (screen === 'gate') {
    return (
      <section className="panel form-panel" aria-labelledby="host-title">
        <button className="back-button" type="button" onClick={onBack}>
          <ArrowLeft aria-hidden="true" size={17} /> {copy.common.back}
        </button>
        <p className="eyebrow">{copy.hostGate.eyebrow}</p>
        <h1 id="host-title">{copy.hostGate.title}</h1>
        <p className="panel-description">{copy.hostGate.description}</p>
        <form className="stacked-form" onSubmit={handleCreateRoom}>
          <label className="field-label" htmlFor="host-pin">
            {copy.hostGate.pinLabel}
          </label>
          <div className="pin-field">
            <input
              autoComplete="current-password"
              className="text-input pin-input"
              id="host-pin"
              name="pin"
              placeholder={copy.hostGate.pinPlaceholder}
              type={showPin ? 'text' : 'password'}
              minLength={8}
              maxLength={128}
              value={pin}
              onChange={(event) => setPin(event.target.value)}
              required
            />
            <button
              aria-label={
                showPin ? copy.hostGate.hidePin : copy.hostGate.showPin
              }
              className="pin-reveal-button"
              onClick={() => setShowPin((visible) => !visible)}
              title={showPin ? copy.hostGate.hidePin : copy.hostGate.showPin}
              type="button"
            >
              {showPin ? (
                <EyeOff aria-hidden="true" size={18} />
              ) : (
                <Eye aria-hidden="true" size={18} />
              )}
            </button>
          </div>
          <p className="field-hint">{copy.hostGate.pinHint}</p>
          <label className="check-row">
            <input
              checked={remember}
              onChange={(event) => setRemember(event.target.checked)}
              type="checkbox"
            />
            <span>{copy.hostGate.remember}</span>
          </label>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <button
            className="submit-button"
            disabled={busy || pin.length < 8}
            type="submit"
          >
            {busy ? copy.hostRoom.creating : copy.hostGate.continue}
          </button>
        </form>
      </section>
    );
  }

  return (
    <RoomWorkspace
      code={code}
      isHost
      connected={connected}
      statusText=""
      errorText={error}
      stageRef={stageRef}
      roomState={roomState}
      playback={playback}
      queue={queue}
      messages={messages}
      myId="host"
      myName={myName}
      myAvatarId={myAvatarId}
      pendingGuests={pendingGuests}
      hasAudio={hasAudio}
      screenSharing={screenSharing}
      quality={quality}
      turnAvailable={turnAvailable}
      onShareScreen={() => void shareScreen()}
      onStopSharing={stopSharing}
      onChangeSource={() => void changeSource()}
      onChangeQuality={changeQuality}
      onUpdateRoomSettings={(patch) => sendRoomUpdate(screenSharing, patch)}
      onApproveGuest={(viewerId, allow) => {
        signalRef.current?.send({
          v: 1,
          type: 'join-decision',
          viewerId,
          allow,
        });
        setPendingGuests((current) =>
          current.filter((guest) => guest.id !== viewerId),
        );
      }}
      onKickGuest={(viewerId) => {
        signalRef.current?.send({ v: 1, type: 'kick', viewerId });
      }}
      onSendChat={sendChat}
      onAddToQueue={addToQueue}
      onPlayQueueItem={playQueueItem}
      onRemoveQueueItem={removeQueueItem}
      onSkipNext={skipNext}
      onClearQueue={clearQueue}
      onPlaybackCommand={sendPlaybackCommand}
      onUpdateProfile={(nextName, nextAvatar) => {
        const clean = saveGuestProfile('HOST', {
          displayName: nextName || 'Host',
          avatarId: nextAvatar,
        });
        setMyName(clean.displayName || 'Host');
        setMyAvatarId(clean.avatarId);
        sendProfileUpdate(clean.displayName || 'Host', clean.avatarId);
      }}
      onLeaveOrEnd={endRoom}
    />
  );
}
