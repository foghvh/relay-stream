import { MonitorUp, UsersRound } from 'lucide-react';
import { appConfig } from '../config/app.config';
import { copy } from '../copy/en';

type HomeProps = {
  onHost: () => void;
  onWatch: () => void;
};

export function Home({ onHost, onWatch }: HomeProps) {
  return (
    <section className="panel home-panel" aria-labelledby="home-title">
      <div className="brand-mark" aria-hidden="true">
        R
      </div>
      <p className="eyebrow">{appConfig.appName}</p>
      <h1 id="home-title">{copy.home.title}</h1>
      <p className="panel-description">{copy.home.description}</p>
      <div className="home-actions">
        <button
          className="choice-card choice-card-primary"
          onClick={onHost}
          type="button"
        >
          <MonitorUp aria-hidden="true" size={22} strokeWidth={1.7} />
          <span className="choice-copy">
            <strong>{copy.home.host}</strong>
            <span>{copy.home.hostDescription}</span>
          </span>
          <span className="choice-arrow" aria-hidden="true">
            ↗
          </span>
        </button>
        <button className="choice-card" onClick={onWatch} type="button">
          <UsersRound aria-hidden="true" size={22} strokeWidth={1.7} />
          <span className="choice-copy">
            <strong>{copy.home.watch}</strong>
            <span>{copy.home.watchDescription}</span>
          </span>
          <span className="choice-arrow" aria-hidden="true">
            ↗
          </span>
        </button>
      </div>
      <p className="home-footnote">{copy.home.footnote}</p>
    </section>
  );
}
