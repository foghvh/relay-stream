import { type SyntheticEvent, useEffect, useRef, useState } from 'react';
import './App.css';
import { copy } from './copy/en';
import { roomCodeFromSearch } from './signal/room-invite';
import { Home } from './views/Home';
import { HostRoom } from './views/HostRoom';
import { ViewerRoom } from './views/ViewerRoom';

type Screen = 'home' | 'host' | 'viewer';

function App() {
  const initialRoomCode = roomCodeFromSearch(window.location.search);
  const [screen, setScreen] = useState<Screen>(() =>
    initialRoomCode ? 'viewer' : 'home',
  );
  const [stageMode, setStageMode] = useState<'background' | 'host' | 'viewer'>(
    'background',
  );
  const [videoStatus, setVideoStatus] = useState<string>(copy.test.loading);
  const stageRef = useRef<HTMLVideoElement>(null);
  const raveTest =
    new URLSearchParams(window.location.search).get('rave-test') === '1';
  const raveLiveRequested = new URLSearchParams(window.location.search).has(
    'rave-live',
  );
  const raveLiveUrl = getRaveLiveUrl();
  const displayedVideoStatus =
    raveLiveRequested && !raveLiveUrl
      ? 'Player not loaded: the HLS URL must be public HTTPS and end in .m3u8.'
      : videoStatus;

  useEffect(() => {
    const video = stageRef.current;
    if (!raveLiveUrl || !video) return;

    let disposed = false;
    let destroyPlayer = () => {};
    void import('hls.js').then(({ default: Hls }) => {
      if (disposed) return;
      if (Hls.isSupported()) {
        const hls = new Hls({ lowLatencyMode: true });
        hls.loadSource(raveLiveUrl);
        hls.attachMedia(video);
        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (data.fatal) setVideoStatus(copy.test.loadError);
        });
        destroyPlayer = () => hls.destroy();
      } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = raveLiveUrl;
      } else {
        setVideoStatus(copy.test.loadError);
      }
    });
    return () => {
      disposed = true;
      destroyPlayer();
      video.removeAttribute('src');
      video.load();
    };
  }, [raveLiveUrl]);

  useEffect(() => {
    if (!raveLiveUrl) return;

    document.title = 'Relay Live';
    setMeta('og:url', window.location.href);
    setMeta('og:type', 'video.other');
    setMeta('og:title', 'Relay Live');
    setMeta('og:description', 'Live screen share');
    setMeta('og:video', raveLiveUrl);
    setMeta('og:video:url', raveLiveUrl);
    setMeta('og:video:secure_url', raveLiveUrl);
    setMeta('og:video:type', 'application/vnd.apple.mpegurl');
    setMeta('twitter:card', 'player');
    setMeta('twitter:player', window.location.href);
    setMeta('twitter:player:stream', raveLiveUrl);
    setMeta('twitter:player:stream:content_type', 'application/vnd.apple.mpegurl');

    const structuredData = document.createElement('script');
    structuredData.type = 'application/ld+json';
    structuredData.dataset.relayLiveMetadata = 'true';
    structuredData.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'VideoObject',
      name: 'Relay Live',
      description: 'Live screen share',
      thumbnailUrl: `${window.location.origin}/rave-test-poster.png`,
      contentUrl: raveLiveUrl,
      embedUrl: window.location.href,
      uploadDate: new Date().toISOString(),
    });
    document.head.append(structuredData);

    return () => structuredData.remove();
  }, [raveLiveUrl]);

  function handleLoadedMetadata(event: SyntheticEvent<HTMLVideoElement>) {
    const duration = Number.isFinite(event.currentTarget.duration)
      ? `${event.currentTarget.duration.toFixed(1)} s`
      : copy.test.unknownDuration;
    setVideoStatus(`${copy.test.metadataLoaded} · ${duration}`);
  }

  return (
    <main className="shell">
      <video
        ref={stageRef}
        id="stage"
        className={`stage${raveTest ? ' stage-test' : raveLiveUrl ? ' stage-live' : ` stage-${stageMode}`}`}
        src={raveTest ? '/rave-test-v3.webm' : undefined}
        poster={raveTest ? '/rave-test-poster.png' : undefined}
        preload={raveTest || raveLiveUrl ? 'metadata' : 'none'}
        autoPlay={raveTest || Boolean(raveLiveUrl)}
        loop
        muted={raveTest}
        playsInline
        controls={raveTest || Boolean(raveLiveUrl)}
        onLoadedMetadata={handleLoadedMetadata}
        onError={() => setVideoStatus(copy.test.loadError)}
        aria-label={copy.test.videoLabel}
      />

      {raveTest || raveLiveUrl || raveLiveRequested ? (
        <section className="test-overlay" aria-live="polite">
          <p className="eyebrow">{copy.appName}</p>
          <h1>{raveLiveUrl ? 'Relay Live' : copy.test.title}</h1>
          <p className="description">
            {raveLiveRequested && !raveLiveUrl
              ? 'The live link is invalid. Use an internet-reachable HTTPS HLS .m3u8 URL.'
              : raveLiveUrl
                ? 'Live screen share'
                : copy.test.description}
          </p>
          <p className="status">
            <span className="live-dot" /> {displayedVideoStatus}
          </p>
        </section>
      ) : (
        <div className="app-layer">
          {screen === 'home' && (
            <Home
              onHost={() => setScreen('host')}
              onWatch={() => setScreen('viewer')}
            />
          )}
          {screen === 'host' && (
            <HostRoom
              onBack={() => setScreen('home')}
              onStageModeChange={setStageMode}
              stageRef={stageRef}
            />
          )}
          {screen === 'viewer' && (
            <ViewerRoom
              onBack={() => setScreen('home')}
              onStageModeChange={setStageMode}
              stageRef={stageRef}
              initialRoomCode={initialRoomCode}
            />
          )}
        </div>
      )}
    </main>
  );
}

function getRaveLiveUrl(): string | null {
  const candidate = new URLSearchParams(window.location.search).get('rave-live');
  if (!candidate) return null;
  try {
    const url = new URL(candidate);
    if (url.protocol !== 'https:' || !url.pathname.toLowerCase().endsWith('.m3u8'))
      return null;
    return url.href;
  } catch {
    return null;
  }
}

function setMeta(property: string, content: string) {
  let element = document.head.querySelector<HTMLMetaElement>(
    `meta[property="${property}"], meta[name="${property}"]`,
  );
  if (!element) {
    element = document.createElement('meta');
    element.setAttribute(property.startsWith('og:') ? 'property' : 'name', property);
    document.head.append(element);
  }
  element.content = content;
}

export default App;
