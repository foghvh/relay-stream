import { ArrowLeft, Link2 } from 'lucide-react';
import { useState } from 'react';
import { copy } from '../copy/en';

type ViewerJoinProps = {
  onBack: () => void;
};

const CODE_SLOTS = ['one', 'two', 'three', 'four', 'five', 'six'] as const;

export function ViewerJoin({ onBack }: ViewerJoinProps) {
  const [code, setCode] = useState('');

  function updateCode(value: string) {
    setCode(
      value
        .replace(/[^a-z0-9]/gi, '')
        .toUpperCase()
        .slice(0, 6),
    );
  }

  return (
    <section className="panel form-panel" aria-labelledby="viewer-title">
      <button className="back-button" type="button" onClick={onBack}>
        <ArrowLeft aria-hidden="true" size={17} /> {copy.common.back}
      </button>
      <div className="form-icon" aria-hidden="true">
        <Link2 size={21} strokeWidth={1.7} />
      </div>
      <p className="eyebrow">{copy.viewerJoin.eyebrow}</p>
      <h1 id="viewer-title">{copy.viewerJoin.title}</h1>
      <p className="panel-description">{copy.viewerJoin.description}</p>
      <form
        className="stacked-form"
        onSubmit={(event) => event.preventDefault()}
      >
        <label className="field-label" htmlFor="room-code">
          {copy.viewerJoin.codeLabel}
        </label>
        <div className="code-entry">
          {CODE_SLOTS.map((slot, index) => (
            <span
              aria-hidden="true"
              className={`code-cell${index === 2 ? ' code-cell-gap' : ''}`}
              key={slot}
            >
              {code[index] ?? ''}
            </span>
          ))}
          <input
            autoCapitalize="characters"
            autoComplete="off"
            className="code-input"
            id="room-code"
            inputMode="text"
            maxLength={12}
            onChange={(event) => updateCode(event.target.value)}
            placeholder={copy.viewerJoin.codePlaceholder}
            spellCheck={false}
            value={code}
          />
        </div>
        <p className="field-hint">{copy.viewerJoin.codeHint}</p>
        <label className="field-label" htmlFor="viewer-name">
          {copy.viewerJoin.nameLabel}
        </label>
        <input
          autoComplete="nickname"
          className="text-input"
          id="viewer-name"
          maxLength={24}
          name="name"
          placeholder={copy.viewerJoin.namePlaceholder}
          type="text"
        />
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
