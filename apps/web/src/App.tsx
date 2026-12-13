import './App.css';
import { useState, type SyntheticEvent } from 'react';

function App() {
  const [videoStatus, setVideoStatus] = useState('Loading video metadata…');

  function handleLoadedMetadata(event: SyntheticEvent<HTMLVideoElement>) {
    const duration = Number.isFinite(event.currentTarget.duration)
      ? `${event.currentTarget.duration.toFixed(1)} s`
      : 'unknown duration';
    setVideoStatus(`Video metadata loaded · ${duration}`);
  }

  return (
    <main className="shell">
      <video
        id="stage"
        className="stage"
        src="/rave-test-v3.webm"
        poster="/rave-test-poster.png"
        preload="metadata"
        autoPlay
        loop
        muted
        playsInline
        controls
        onLoadedMetadata={handleLoadedMetadata}
        onError={() => setVideoStatus('Unable to load video metadata')}
        aria-label="Relay Rave compatibility test video"
      />
      <section className="overlay" aria-live="polite">
        <p className="eyebrow">RELAY</p>
        <h1>Rave player test</h1>
        <p className="description">
          The moving pattern is a standard VP8 video file with a public URL.
        </p>
        <p className="status">
          <span className="live-dot" /> {videoStatus}
        </p>
      </section>
    </main>
  );
}

export default App;
