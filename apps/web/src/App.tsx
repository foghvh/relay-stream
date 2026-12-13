import { useEffect, useRef, useState } from 'react';
import './App.css';

function App() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isRaveTest, setIsRaveTest] = useState(false);

  useEffect(() => {
    const testMode =
      new URLSearchParams(window.location.search).get('rave-test') === '1';
    setIsRaveTest(testMode);
    document.title = testMode ? 'Relay — Rave player test' : 'Relay';

    if (!testMode || !videoRef.current) return;

    const canvas = document.createElement('canvas');
    canvas.width = 1280;
    canvas.height = 720;
    const context = canvas.getContext('2d');
    if (!context) return;

    const stream = canvas.captureStream(30);
    const video = videoRef.current;
    video.srcObject = stream;
    void video.play().catch(() => undefined);

    let frame = 0;
    let animationId = 0;
    const render = (timestamp: number) => {
      const seconds = timestamp / 1000;
      context.fillStyle = '#090909';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.fillStyle = '#f5f5f5';
      context.font = '600 54px system-ui, sans-serif';
      context.fillText('Relay player test', 76, 120);
      context.fillStyle = '#a3a3a3';
      context.font = '28px system-ui, sans-serif';
      context.fillText(new Date().toLocaleTimeString('en-US'), 78, 174);

      const barWidth = 78;
      const gap = 18;
      for (let index = 0; index < 12; index += 1) {
        const pulse = (Math.sin(seconds * 2 + index * 0.55) + 1) / 2;
        const height = 90 + pulse * 260;
        context.fillStyle = index % 3 === 0 ? '#f5f5f5' : '#5b5b5b';
        context.fillRect(
          78 + index * (barWidth + gap),
          570 - height,
          barWidth,
          height,
        );
      }

      context.strokeStyle = '#3b3b3b';
      context.lineWidth = 2;
      context.strokeRect(52, 48, canvas.width - 104, canvas.height - 96);
      frame += 1;
      context.fillStyle = '#a3a3a3';
      context.font = '20px system-ui, sans-serif';
      context.fillText(`Frame ${frame}`, 80, 654);
      animationId = window.requestAnimationFrame(render);
    };
    animationId = window.requestAnimationFrame(render);

    return () => {
      window.cancelAnimationFrame(animationId);
      stream.getTracks().forEach((track) => {
        track.stop();
      });
      video.srcObject = null;
    };
  }, []);

  return (
    <main className="shell">
      <video
        id="stage"
        ref={videoRef}
        className="stage"
        autoPlay
        muted
        playsInline
        aria-label="Relay video stage"
      />
      <section className="overlay" aria-live="polite">
        <p className="eyebrow">RELAY</p>
        {isRaveTest ? (
          <>
            <h1>Rave player test</h1>
            <p className="description">
              A moving test pattern should appear in the video player above.
            </p>
            <p className="status">
              <span className="live-dot" /> Test stream running
            </p>
          </>
        ) : (
          <>
            <h1>Private screen sharing</h1>
            <p className="description">
              Relay is being prepared for a Rave compatibility test.
            </p>
            <a className="primary-action" href="/?rave-test=1">
              Open the Rave test
            </a>
          </>
        )}
      </section>
    </main>
  );
}

export default App;
