import './App.css';

function App() {
  return (
    <main className="shell">
      <video
        id="stage"
        className="stage"
        src="/rave-test-v3.webm?v=20261213-metadata"
        autoPlay
        loop
        muted
        playsInline
        controls
        aria-label="Relay Rave compatibility test video"
      />
      <section className="overlay" aria-live="polite">
        <p className="eyebrow">RELAY</p>
        <h1>Rave player test</h1>
        <p className="description">
          The moving pattern is a standard VP8 video file with a public URL.
        </p>
        <p className="status">
          <span className="live-dot" /> WebM video ready
        </p>
      </section>
    </main>
  );
}

export default App;
