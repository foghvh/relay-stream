import { ArrowLeft, LockKeyhole } from 'lucide-react';
import { useState } from 'react';
import { copy } from '../copy/en';

type HostGateProps = {
  onBack: () => void;
};

export function HostGate({ onBack }: HostGateProps) {
  const [remember, setRemember] = useState(false);

  return (
    <section className="panel form-panel" aria-labelledby="host-title">
      <button className="back-button" type="button" onClick={onBack}>
        <ArrowLeft aria-hidden="true" size={17} /> {copy.common.back}
      </button>
      <div className="form-icon" aria-hidden="true">
        <LockKeyhole size={21} strokeWidth={1.7} />
      </div>
      <p className="eyebrow">{copy.hostGate.eyebrow}</p>
      <h1 id="host-title">{copy.hostGate.title}</h1>
      <p className="panel-description">{copy.hostGate.description}</p>
      <form
        className="stacked-form"
        onSubmit={(event) => event.preventDefault()}
      >
        <label className="field-label" htmlFor="host-pin">
          {copy.hostGate.pinLabel}
        </label>
        <input
          autoComplete="current-password"
          className="text-input pin-input"
          id="host-pin"
          name="pin"
          placeholder={copy.hostGate.pinPlaceholder}
          type="password"
        />
        <label className="check-row">
          <input
            checked={remember}
            onChange={(event) => setRemember(event.target.checked)}
            type="checkbox"
          />
          <span>{copy.hostGate.remember}</span>
        </label>
        <button className="submit-button" type="submit">
          {copy.hostGate.continue}
        </button>
      </form>
    </section>
  );
}
