import { type SyntheticEvent, useState } from 'react';
import './App.css';
import { copy } from './copy/en';
import { Home } from './views/Home';
import { HostGate } from './views/HostGate';
import { ViewerJoin } from './views/ViewerJoin';

type Screen = 'home' | 'host' | 'viewer';

function App() {
  const [screen, setScreen] = useState<Screen>('home');
  const [videoStatus, setVideoStatus] = useState<string>(copy.test.loading);
  const raveTest =
    new URLSearchParams(window.location.search).get('rave-test') === '1';

  function handleLoadedMetadata(event: SyntheticEvent<HTMLVideoElement>) {
    const duration = Number.isFinite(event.currentTarget.duration)
      ? `${event.currentTarget.duration.toFixed(1)} s`
      : copy.test.unknownDuration;
    setVideoStatus(`${copy.test.metadataLoaded} · ${duration}`);
  }

  return (
    <main className="shell">
      <video
        id="stage"
        className={`stage${raveTest ? ' stage-test' : ' stage-background'}`}
        src="/rave-test-v3.webm"
        poster="/rave-test-poster.png"
        preload="metadata"
        autoPlay
        loop
        muted
        playsInline
        controls={raveTest}
        onLoadedMetadata={handleLoadedMetadata}
        onError={() => setVideoStatus(copy.test.loadError)}
        aria-label={copy.test.videoLabel}
      />

      {raveTest ? (
        <section className="test-overlay" aria-live="polite">
          <p className="eyebrow">{copy.appName}</p>
          <h1>{copy.test.title}</h1>
          <p className="description">{copy.test.description}</p>
          <p className="status">
            <span className="live-dot" /> {videoStatus}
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
          {screen === 'host' && <HostGate onBack={() => setScreen('home')} />}
          {screen === 'viewer' && (
            <ViewerJoin onBack={() => setScreen('home')} />
          )}
        </div>
      )}
    </main>
  );
}

export default App;
