import {
  type ClientMessage,
  type IceServer,
  normalizeRoomCode,
  type ServerMessage,
} from '@relay/shared';
import {
  ArrowLeft,
  Copy,
  Eye,
  EyeOff,
  LockKeyhole,
  MonitorUp,
  Square,
} from 'lucide-react';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { appConfig } from '../config/app.config';
import { copy } from '../copy/en';
import { hasTurnServer } from '../rtc/ice';
import { RtcHost } from '../rtc/RtcHost';
import { WhipPublisher } from '../rtc/WhipPublisher';
import { SignalClient, SignalError } from '../signal/client';

type HostRoomProps = {
  onBack: () => void;
  stageRef: { current: HTMLVideoElement | null };
  onStageModeChange: (mode: 'background' | 'host' | 'viewer') => void;
};

type Guest = { id: string; name: string; status: 'pending' | 'connected' };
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
  const [screen, setScreen] = useState<'gate' | 'setup' | 'live'>('gate');
  const [pin, setPin] = useState(
    () => localStorage.getItem('relay:hostPin') ?? '',
  );
  const [showPin, setShowPin] = useState(false);
  const [remember, setRemember] = useState(false);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [connected, setConnected] = useState(false);
  const [privateMode, setPrivateMode] = useState(true);
  const [askFirst, setAskFirst] = useState(true);
  const [maxViewers, setMaxViewers] = useState(6);
  const [quality, setQuality] = useState<QualityPreset>('balanced');
  const [locked, setLocked] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [muted, setMuted] = useState(false);
  const [hasAudio, setHasAudio] = useState(true);
  const [publishHls, setPublishHls] = useState(false);
  const [whipBaseUrl, setWhipBaseUrl] = useState(
    () => localStorage.getItem('relay:whipBaseUrl') ?? 'http://127.0.0.1:8889',
  );
  const [hlsBaseUrl, setHlsBaseUrl] = useState(
    () => localStorage.getItem('relay:hlsBaseUrl') ?? '',
  );
  const [hlsUrl, setHlsUrl] = useState('');
  const [hlsError, setHlsError] = useState('');
  const [guests, setGuests] = useState<Guest[]>([]);
  const [iceServers, setIceServers] = useState<IceServer[]>([]);
  const turnAvailable = hasTurnServer(iceServers);
  const signalRef = useRef<SignalClient | null>(null);
  const rtcRef = useRef<RtcHost | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const whipRef = useRef<WhipPublisher | null>(null);
  const guestIdsRef = useRef(new Set<string>());
  const settingsRef = useRef({ locked, askFirst, privateMode, maxViewers });
  settingsRef.current = { locked, askFirst, privateMode, maxViewers };

  useEffect(() => {
    onStageModeChange(screen === 'live' ? 'host' : 'background');
  }, [onStageModeChange, screen]);

  useEffect(
    () => () => {
      signalRef.current?.close();
      rtcRef.current?.close();
      whipRef.current?.close();
      streamRef.current?.getTracks().forEach((track) => {
        track.stop();
      });
      if (stageRef.current) stageRef.current.srcObject = null;
    },
    [stageRef],
  );

  function addGuest(id: string, name: string, guestStatus: Guest['status']) {
    guestIdsRef.current.add(id);
    setGuests((current) => {
      const existing = current.find((guest) => guest.id === id);
      if (existing)
        return current.map((guest) =>
          guest.id === id ? { ...guest, name, status: guestStatus } : guest,
        );
      return [...current, { id, name, status: guestStatus }];
    });
  }

  function handleServerMessage(message: ServerMessage) {
    if (message.type === 'welcome') {
      setIceServers(message.iceServers);
      setConnected(true);
      const settings = settingsRef.current;
      signalRef.current?.send({
        v: 1,
        type: 'room-update',
        live: Boolean(streamRef.current),
        locked: settings.locked,
        askFirst: settings.askFirst,
        maxViewers: settings.maxViewers,
        privateMode: settings.privateMode,
      });
    } else if (message.type === 'join-request') {
      addGuest(message.viewerId, message.name, 'pending');
    } else if (message.type === 'viewer-joined') {
      addGuest(message.viewerId, message.name, 'connected');
      if (streamRef.current) void rtcRef.current?.addViewer(message.viewerId);
    } else if (message.type === 'viewer-left') {
      rtcRef.current?.removeViewer(message.viewerId);
      guestIdsRef.current.delete(message.viewerId);
      setGuests((current) =>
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
      });
      signal.onMessage(handleServerMessage);
      signal.onStatus(setConnected);
      signalRef.current = signal;
      await signal.connect();
      setScreen('setup');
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

  function sendRoomUpdate(live: boolean, nextLocked = locked) {
    signalRef.current?.send({
      v: 1,
      type: 'room-update',
      live,
      locked: nextLocked,
      askFirst,
      maxViewers,
      privateMode,
    });
  }

  async function shareScreen() {
    setError('');
    try {
      const stream = await requestScreenStream();
      streamRef.current = stream;
      setHasAudio(stream.getAudioTracks().length > 0);
      setHidden(false);
      setMuted(false);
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
      setScreen('live');
      sendRoomUpdate(true);
      for (const viewerId of guestIdsRef.current)
        void rtcRef.current.addViewer(viewerId);
      if (publishHls) {
        setHlsError('');
        try {
          const hlsBase = hlsBaseUrl.trim().replace(/\/$/, '');
          const parsedHlsBase = new URL(hlsBase);
          if (parsedHlsBase.protocol !== 'https:') {
            setHlsError(copy.hostRoom.hlsNeedsHttps);
            return;
          }
          const path = crypto.randomUUID().replaceAll('-', '');
          whipRef.current = await WhipPublisher.start(
            whipBaseUrl.trim(),
            path,
            stream,
          );
          // Route Rave through Relay's own page, which embeds the HLS manifest
          // as a video element and exposes standard video metadata.
          const manifestUrl = `${hlsBase}/${path}/index.m3u8`;
          const ravePage = new URL(window.location.origin);
          ravePage.searchParams.set('rave-live', manifestUrl);
          setHlsUrl(ravePage.href);
          localStorage.setItem('relay:whipBaseUrl', whipBaseUrl.trim());
          localStorage.setItem('relay:hlsBaseUrl', hlsBase);
        } catch (caught) {
          const detail = caught instanceof Error ? ` ${caught.message}` : '';
          setHlsError(`${copy.hostRoom.hlsPublishFailed}${detail}`);
        }
      }
    } catch (caught) {
      void caught;
      setError(copy.errors.capture_failed);
    }
  }

  function stopSharing() {
    rtcRef.current?.close();
    rtcRef.current = null;
    whipRef.current?.close();
    whipRef.current = null;
    setHlsUrl('');
    setHlsError('');
    streamRef.current?.getTracks().forEach((track) => {
      track.stop();
    });
    streamRef.current = null;
    if (stageRef.current) stageRef.current.srcObject = null;
    sendRoomUpdate(false);
    setScreen('setup');
  }

  async function changeSource() {
    try {
      const nextStream = await requestScreenStream();
      const previousStream = streamRef.current;
      const videoTrack = nextStream.getVideoTracks()[0];
      if (videoTrack) videoTrack.onended = stopSharing;
      await rtcRef.current?.replaceStream(nextStream);
      await whipRef.current?.replaceStream(nextStream);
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
      /* socket has already closed */
    }
    signalRef.current?.close();
    signalRef.current = null;
    sessionStorage.removeItem(`relay:hostKey:${code}`);
    onBack();
  }

  function toggleHidden() {
    const next = !hidden;
    streamRef.current?.getTracks().forEach((track) => {
      track.enabled = !next;
    });
    setHidden(next);
  }

  function toggleMuted() {
    const next = !muted;
    streamRef.current?.getAudioTracks().forEach((track) => {
      track.enabled = !next;
    });
    setMuted(next);
  }

  function changeQuality(value: string) {
    if (!(value in appConfig.qualityPresets)) return;
    const next = value as QualityPreset;
    setQuality(next);
    void rtcRef.current?.setPreset(
      appConfig.qualityPresets[next].maxBitrate,
      appConfig.qualityPresets[next].maxFramerate,
    );
  }

  async function copyCode() {
    await navigator.clipboard.writeText(code);
    setStatus(copy.hostRoom.copied);
  }

  async function copyInvite() {
    const invite = new URL('/', window.location.origin);
    invite.searchParams.set('code', code);
    await navigator.clipboard.writeText(invite.href);
    setStatus(copy.hostRoom.inviteCopied);
  }

  async function copyHlsUrl() {
    if (!hlsUrl) return;
    await navigator.clipboard.writeText(hlsUrl);
    setStatus(copy.hostRoom.hlsCopied);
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

  if (screen === 'setup') {
    return (
      <section
        className="panel form-panel room-panel"
        aria-labelledby="host-setup-title"
      >
        <button className="back-button" type="button" onClick={endRoom}>
          <ArrowLeft aria-hidden="true" size={17} /> {copy.common.back}
        </button>
        <p className="eyebrow">{copy.hostRoom.setupEyebrow}</p>
        <h1 id="host-setup-title">{copy.hostRoom.roomReady}</h1>
        <p className="room-code-display">
          <span aria-hidden="true">
            {code.slice(0, 3)}–{code.slice(3)}
          </span>
          <span className="sr-only">
            {code.slice(0, 3)} {code.slice(3)}
          </span>
        </p>
        <button
          className="secondary-button"
          type="button"
          onClick={() => void copyCode()}
        >
          <Copy size={16} /> {copy.hostRoom.copyCode}
        </button>
        <button
          className="secondary-button"
          type="button"
          onClick={() => void copyInvite()}
        >
          <Copy size={16} /> {copy.hostRoom.copyInvite}
        </button>
        <p className="connection-status">
          {connected ? copy.hostRoom.connected : copy.hostRoom.reconnecting}
        </p>
        <div className="settings-stack">
          <label className="check-row">
            <input
              checked={privateMode}
              onChange={(event) => setPrivateMode(event.target.checked)}
              type="checkbox"
            />
            <span>{copy.hostRoom.privateMode}</span>
          </label>
          <p className="field-hint">
            {privateMode && !turnAvailable
              ? copy.hostRoom.turnNeeded
              : copy.hostRoom.privateHint}
          </p>
          <label className="check-row">
            <input
              checked={publishHls}
              onChange={(event) => setPublishHls(event.target.checked)}
              type="checkbox"
            />
            <span>{copy.hostRoom.publishHls}</span>
          </label>
          {publishHls && (
            <>
              <p className="field-hint">{copy.hostRoom.hlsHint}</p>
              <label className="field-label" htmlFor="whip-base-url">
                {copy.hostRoom.whipUrl}
              </label>
              <input
                autoCapitalize="none"
                autoCorrect="off"
                className="text-input"
                id="whip-base-url"
                inputMode="url"
                spellCheck={false}
                value={whipBaseUrl}
                onChange={(event) => setWhipBaseUrl(event.target.value)}
              />
              <label className="field-label" htmlFor="hls-base-url">
                {copy.hostRoom.hlsUrl}
              </label>
              <input
                autoCapitalize="none"
                autoCorrect="off"
                className="text-input"
                id="hls-base-url"
                inputMode="url"
                placeholder="https://stream.example.com"
                spellCheck={false}
                value={hlsBaseUrl}
                onChange={(event) => setHlsBaseUrl(event.target.value)}
              />
            </>
          )}
          <label className="check-row">
            <input
              checked={askFirst}
              onChange={(event) => setAskFirst(event.target.checked)}
              type="checkbox"
            />
            <span>{copy.hostRoom.askFirst}</span>
          </label>
          <label className="field-label" htmlFor="max-viewers">
            {copy.hostRoom.maxViewers}
          </label>
          <select
            className="text-input"
            id="max-viewers"
            value={maxViewers}
            onChange={(event) => setMaxViewers(Number(event.target.value))}
          >
            {[1, 2, 3, 4, 5, 6].map((count) => (
              <option key={count} value={count}>
                {count}
              </option>
            ))}
          </select>
          <label className="field-label" htmlFor="stream-quality">
            {copy.hostRoom.quality}
          </label>
          <select
            className="text-input"
            id="stream-quality"
            value={quality}
            onChange={(event) => changeQuality(event.target.value)}
          >
            {(Object.keys(appConfig.qualityPresets) as QualityPreset[]).map(
              (preset) => (
                <option key={preset} value={preset}>
                  {copy.hostRoom.qualityPresets[preset]}
                </option>
              ),
            )}
          </select>
        </div>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <button
          className="submit-button"
          disabled={
            (privateMode && !turnAvailable) ||
            (publishHls && (!whipBaseUrl.trim() || !hlsBaseUrl.trim()))
          }
          type="button"
          onClick={() => void shareScreen()}
        >
          <MonitorUp size={17} /> {copy.hostRoom.shareScreen}
        </button>
        {status && (
          <p className="field-hint" aria-live="polite">
            {status}
          </p>
        )}
      </section>
    );
  }

  return (
    <section
      className="panel form-panel room-panel"
      aria-labelledby="host-live-title"
    >
      <p className="eyebrow">
        <span className="live-dot" /> {copy.hostRoom.liveEyebrow}
      </p>
      <h1 id="host-live-title">
        {code.slice(0, 3)}–{code.slice(3)}
      </h1>
      <p className="connection-status">
        {connected ? copy.hostRoom.connected : copy.hostRoom.reconnecting}
      </p>
      {!hasAudio && (
        <p className="form-warning" role="status">
          {copy.hostRoom.noAudio}
        </p>
      )}
      {hlsUrl && (
        <div className="settings-stack">
          <p className="field-hint">{copy.hostRoom.hlsReady}</p>
          <input className="text-input" readOnly value={hlsUrl} />
          <button
            className="secondary-button"
            type="button"
            onClick={() => void copyHlsUrl()}
          >
            <Copy size={16} /> {copy.hostRoom.copyHlsUrl}
          </button>
        </div>
      )}
      {publishHls && hlsError && (
        <p className="form-warning" role="status">
          {hlsError}
        </p>
      )}
      <div className="guest-list" aria-live="polite">
        {guests.map((guest) => (
          <div className="guest-row" key={guest.id}>
            <span>
              {guest.name} ·{' '}
              {guest.status === 'pending'
                ? copy.hostRoom.waitingApproval
                : copy.hostRoom.watching}
            </span>
            {guest.status === 'pending' && (
              <button
                className="small-button"
                type="button"
                onClick={() =>
                  signalRef.current?.send({
                    v: 1,
                    type: 'join-decision',
                    viewerId: guest.id,
                    allow: true,
                  })
                }
              >
                {copy.hostRoom.allow}
              </button>
            )}
            <button
              className="small-button"
              type="button"
              onClick={() =>
                signalRef.current?.send({
                  v: 1,
                  type: 'kick',
                  viewerId: guest.id,
                })
              }
            >
              {copy.hostRoom.kick}
            </button>
          </div>
        ))}
        {guests.length === 0 && (
          <p className="field-hint">{copy.hostRoom.noGuests}</p>
        )}
      </div>
      <div className="control-grid">
        <button
          className="secondary-button"
          type="button"
          onClick={() => void changeSource()}
        >
          {copy.hostRoom.changeSource}
        </button>
        <button
          className="secondary-button"
          type="button"
          onClick={toggleHidden}
        >
          {hidden ? copy.hostRoom.showScreen : copy.hostRoom.hideScreen}
        </button>
        <button
          className="secondary-button"
          type="button"
          disabled={!hasAudio}
          onClick={toggleMuted}
        >
          {muted ? copy.hostRoom.unmuteAudio : copy.hostRoom.muteAudio}
        </button>
        <button
          className="secondary-button"
          type="button"
          onClick={() => {
            const next = !locked;
            setLocked(next);
            sendRoomUpdate(true, next);
          }}
        >
          <LockKeyhole size={15} />{' '}
          {locked ? copy.hostRoom.unlockRoom : copy.hostRoom.lockRoom}
        </button>
        <button
          className="secondary-button"
          type="button"
          onClick={stopSharing}
        >
          <Square size={15} /> {copy.hostRoom.stopSharing}
        </button>
      </div>
      <button className="danger-button" type="button" onClick={endRoom}>
        {copy.hostRoom.endRoom}
      </button>
    </section>
  );
}
