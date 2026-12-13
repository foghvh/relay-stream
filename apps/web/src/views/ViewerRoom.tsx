import {
  type ClientMessage,
  type IceServer,
  isRoomCode,
  normalizeRoomCode,
  type ServerMessage,
} from '@relay/shared';
import { ArrowLeft, Expand, RefreshCw, Volume2, VolumeX } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { appConfig } from '../config/app.config';
import { copy } from '../copy/en';
import { hasTurnServer } from '../rtc/ice';
import { RtcViewer } from '../rtc/RtcViewer';
import { SignalClient, SignalError } from '../signal/client';

type ViewerRoomProps = {
  onBack: () => void;
  stageRef: { current: HTMLVideoElement | null };
  onStageModeChange: (mode: 'background' | 'host' | 'viewer') => void;
  initialRoomCode?: string | null;
};

type RoomStage = 'join' | 'waiting' | 'watch';

export function ViewerRoom({
  onBack,
  stageRef,
  onStageModeChange,
  initialRoomCode,
}: ViewerRoomProps) {
  const [stage, setStage] = useState<RoomStage>('join');
  const [code, setCode] = useState('');
  const [name, setName] = useState(
    localStorage.getItem('relay:viewerName') ?? '',
  );
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [connected, setConnected] = useState(false);
  const [muted, setMuted] = useState(true);
  const [dataSaver, setDataSaver] = useState(false);
  const [iceServers, setIceServers] = useState<IceServer[]>([]);
  const [privateMode, setPrivateMode] = useState(true);
  const signalRef = useRef<SignalClient | null>(null);
  const rtcRef = useRef<RtcViewer | null>(null);
  const roomCodeRef = useRef('');
  const inviteJoinedRef = useRef(false);
  const joinRoomRef = useRef<
    ((roomCode: string, viewerName: string) => Promise<void>) | null
  >(null);
  const roomContainerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    onStageModeChange(stage === 'watch' ? 'viewer' : 'background');
  }, [onStageModeChange, stage]);

  const showStream = useCallback(
    (stream: MediaStream) => {
      if (!stageRef.current) return;
      stageRef.current.srcObject = stream;
      stageRef.current.muted = muted;
      void stageRef.current
        .play()
        .catch(() => setStatus(copy.viewerRoom.tapToPlay));
      setStage('watch');
    },
    [muted, stageRef],
  );

  function handleServerMessage(message: ServerMessage) {
    if (message.type === 'welcome') {
      setIceServers(message.iceServers);
      setPrivateMode(message.roomState.privateMode);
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
      setStatus(
        message.roomState.hostOnline
          ? copy.viewerRoom.waitingForHost
          : copy.viewerRoom.hostOffline,
      );
    } else if (message.type === 'join-request') {
      setStage('waiting');
      setStatus(copy.viewerRoom.waitingApproval);
    } else if (message.type === 'join-decision') {
      if (message.allowed) setStatus(copy.viewerRoom.connecting);
    } else if (message.type === 'offer') {
      void rtcRef.current
        ?.receiveOffer(message.sdp)
        .catch(() => setError(copy.errors.connection_failed));
      setStatus(copy.viewerRoom.connecting);
    } else if (message.type === 'ice') {
      if (message.from !== 'host')
        void rtcRef.current?.receiveCandidate(message.candidate);
    } else if (message.type === 'room-state') {
      setPrivateMode(message.roomState.privateMode);
      rtcRef.current?.setPrivateMode(message.roomState.privateMode);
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

  async function joinRoom(roomCode: string, viewerName: string) {
    const normalized = normalizeRoomCode(roomCode);
    if (!isRoomCode(normalized)) {
      setError(copy.errors.bad_code);
      return;
    }
    setError('');
    setCode(normalized);
    roomCodeRef.current = normalized;
    if (viewerName.trim())
      localStorage.setItem('relay:viewerName', viewerName.trim().slice(0, 24));
    const viewerToken =
      sessionStorage.getItem(`relay:viewerToken:${normalized}`) ?? undefined;
    const signal = new SignalClient(appConfig.signalUrl, normalized, {
      role: 'viewer',
      name: viewerName.trim().slice(0, 24) || undefined,
      viewerToken,
    });
    signal.onMessage(handleServerMessage);
    signal.onStatus(setConnected);
    signalRef.current = signal;
    try {
      await signal.connect();
      setStage('waiting');
      setStatus(copy.viewerRoom.waitingForStream);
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
    setCode(initialRoomCode);
    void joinRoomRef.current?.(initialRoomCode, name);
  }, [initialRoomCode, name]);

  useEffect(
    () => () => {
      signalRef.current?.close();
      rtcRef.current?.close();
      if (stageRef.current) stageRef.current.srcObject = null;
    },
    [stageRef],
  );

  const refreshStream = useCallback(() => {
    setStatus(copy.viewerRoom.reconnecting);
    signalRef.current?.send({ v: 1, type: 'refresh' });
  }, []);

  const toggleMute = useCallback(() => {
    const next = !muted;
    setMuted(next);
    if (stageRef.current) stageRef.current.muted = next;
  }, [muted, stageRef]);

  const toggleFullscreen = useCallback(async () => {
    const element = roomContainerRef.current ?? stageRef.current;
    if (!element) return;
    if (document.fullscreenElement) await document.exitFullscreen();
    else
      await element
        .requestFullscreen()
        .catch(() => stageRef.current?.requestFullscreen());
  }, [stageRef]);

  useEffect(() => {
    if (stage !== 'watch') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLTextAreaElement
      )
        return;
      const key = event.key.toLowerCase();
      if (key === 'm') toggleMute();
      if (key === 'f') void toggleFullscreen();
      if (key === 'r') refreshStream();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [refreshStream, stage, toggleFullscreen, toggleMute]);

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
            void joinRoom(code, name);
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
            onChange={(event) => setCode(normalizeRoomCode(event.target.value))}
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

  return (
    <section
      className="viewer-room"
      ref={roomContainerRef}
      aria-label={copy.viewerRoom.title}
    >
      <div className="viewer-status" aria-live="polite">
        <span className={`status-dot${connected ? ' is-on' : ''}`} />
        <span>
          {error ||
            status ||
            (stage === 'waiting'
              ? copy.viewerRoom.waitingForStream
              : copy.viewerRoom.live)}
        </span>
        <span className="viewer-code">
          {code.slice(0, 3)}–{code.slice(3)}
        </span>
      </div>
      {stage === 'waiting' && (
        <div className="viewer-waiting">
          <p className="eyebrow">{copy.viewerRoom.eyebrow}</p>
          <h1>
            {error ? copy.viewerRoom.cannotJoin : copy.viewerRoom.waitingTitle}
          </h1>
          <p>{error || status}</p>
        </div>
      )}
      <div className="viewer-controls">
        <button
          className="viewer-control"
          type="button"
          onClick={toggleMute}
          aria-label={muted ? copy.viewerRoom.unmute : copy.viewerRoom.mute}
        >
          {muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
        </button>
        <button
          className="viewer-control"
          type="button"
          onClick={toggleDataSaver}
          aria-pressed={dataSaver}
        >
          {dataSaver ? copy.viewerRoom.dataSaverOn : copy.viewerRoom.dataSaver}
        </button>
        <button
          className="viewer-control"
          type="button"
          onClick={refreshStream}
          aria-label={copy.viewerRoom.refresh}
        >
          <RefreshCw size={16} />
        </button>
        <button
          className="viewer-control"
          type="button"
          onClick={() => void toggleFullscreen()}
          aria-label={copy.viewerRoom.fullscreen}
        >
          <Expand size={16} />
        </button>
        <button
          className="viewer-control viewer-leave"
          type="button"
          onClick={leaveRoom}
        >
          {copy.viewerRoom.leave}
        </button>
      </div>
      {error && (
        <button className="viewer-back" type="button" onClick={leaveRoom}>
          {copy.common.back}
        </button>
      )}
      <span className="sr-only">
        {privateMode
          ? hasTurnServer(iceServers)
            ? copy.viewerRoom.privateConnected
            : copy.viewerRoom.directFallback
          : copy.viewerRoom.directConnected}
      </span>
    </section>
  );
}
