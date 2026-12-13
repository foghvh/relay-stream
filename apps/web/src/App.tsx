import { type SyntheticEvent, useRef, useState } from 'react';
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
        className={`stage${raveTest ? ' stage-test' : ` stage-${stageMode}`}`}
        src={raveTest ? '/rave-test-v3.webm' : undefined}
        poster={raveTest ? '/rave-test-poster.png' : undefined}
        preload={raveTest ? 'metadata' : 'none'}
        autoPlay={raveTest}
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

export default App;
