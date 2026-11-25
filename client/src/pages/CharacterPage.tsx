/**
 * Character creator: pick skin tone, hair, outfit, colours and an accessory.
 *
 * Everything here comes from the option lists in shared/src/character.ts, so a new
 * option added there (with its art) shows up here automatically.
 */
import { useState } from 'react';
import {
  ACCESSORIES,
  CLOTHING_COLORS,
  HAIR_COLORS,
  HAIR_STYLES,
  OUTFITS,
  SKIN_TONES,
  randomAppearance,
  type CharacterAppearance,
  type ColorOption,
  type PublicUser,
  type StyleOption,
} from '@fgn/shared';
import { ApiRequestError, api } from '../api';
import { Character } from '../components/Character';
import './character-page.css';
import './forms.css';

interface Props {
  user: PublicUser;
  onSaved: (user: PublicUser) => void;
}

type Field = Exclude<keyof CharacterAppearance, 'v'>;

export function CharacterPage({ user, onSaved }: Props) {
  const [look, setLook] = useState<CharacterAppearance>(user.appearance);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** Bumped on every change so the preview gives a little celebratory hop. */
  const [changeCount, setChangeCount] = useState(0);

  const set = (field: Field, value: string) => {
    setLook((current) => ({ ...current, [field]: value }));
    setChangeCount((n) => n + 1);
  };

  const surprise = () => {
    setLook(randomAppearance(Math.floor(Math.random() * 1e9)));
    setChangeCount((n) => n + 1);
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      onSaved(await api.saveAppearance(look));
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Could not save. Try again.');
      setBusy(false);
    }
  };

  return (
    <div className="character-page">
      <section className="character-preview" aria-label="Preview of your character">
        <div key={changeCount} className="character-preview-figure">
          <Character
            appearance={look}
            animation={changeCount === 0 ? 'wave' : 'celebrate'}
            height={170}
          />
        </div>
        <div className="name-tag big">{user.nickname}</div>
      </section>

      <section className="character-options">
        <h1 className="form-title">Make your character</h1>
        <p className="field-hint">You can change this any time from the lobby.</p>

        <ColorPicker
          title="Skin tone"
          options={SKIN_TONES}
          value={look.skinTone}
          onPick={(v) => set('skinTone', v)}
        />
        <StylePicker
          title="Hair"
          options={HAIR_STYLES}
          value={look.hairStyle}
          preview={(id) => ({ ...look, hairStyle: id })}
          onPick={(v) => set('hairStyle', v)}
        />
        {look.hairStyle !== 'bald' && (
          <ColorPicker
            title="Hair colour"
            options={HAIR_COLORS}
            value={look.hairColor}
            onPick={(v) => set('hairColor', v)}
          />
        )}
        <StylePicker
          title="Outfit"
          options={OUTFITS}
          value={look.outfit}
          preview={(id) => ({ ...look, outfit: id })}
          onPick={(v) => set('outfit', v)}
        />
        <ColorPicker
          title="Outfit colour"
          options={CLOTHING_COLORS}
          value={look.outfitColor}
          onPick={(v) => set('outfitColor', v)}
        />
        <ColorPicker
          title="Second colour"
          options={CLOTHING_COLORS}
          value={look.accentColor}
          onPick={(v) => set('accentColor', v)}
        />
        <StylePicker
          title="Accessory"
          options={ACCESSORIES}
          value={look.accessory}
          preview={(id) => ({ ...look, accessory: id })}
          onPick={(v) => set('accessory', v)}
        />

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        <div className="character-actions">
          <button type="button" className="btn btn-ghost" onClick={surprise}>
            🎲 Surprise me
          </button>
          <button type="button" className="btn btn-primary btn-big" onClick={save} disabled={busy}>
            {busy ? 'Saving…' : 'Save and go to the fire'}
          </button>
        </div>
      </section>
    </div>
  );
}

/** Colour swatches. The chosen colour's NAME is always shown too (colour-blind friendly). */
function ColorPicker({
  title,
  options,
  value,
  onPick,
}: {
  title: string;
  options: readonly ColorOption[];
  value: string;
  onPick: (id: string) => void;
}) {
  const chosen = options.find((o) => o.id === value);
  return (
    <fieldset className="picker">
      <legend>
        {title} <span className="picker-chosen">· {chosen?.label}</span>
      </legend>
      <div className="swatches" role="radiogroup" aria-label={title}>
        {options.map((option) => (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={option.id === value}
            aria-label={option.label}
            title={option.label}
            className={`swatch${option.id === value ? ' is-selected' : ''}`}
            style={{ background: option.hex }}
            onClick={() => onPick(option.id)}
          />
        ))}
      </div>
    </fieldset>
  );
}

/** Style tiles, each showing a small preview of YOUR character with that option. */
function StylePicker({
  title,
  options,
  value,
  preview,
  onPick,
}: {
  title: string;
  options: readonly StyleOption[];
  value: string;
  preview: (id: string) => CharacterAppearance;
  onPick: (id: string) => void;
}) {
  return (
    <fieldset className="picker">
      <legend>{title}</legend>
      <div className="tiles" role="radiogroup" aria-label={title}>
        {options.map((option) => (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={option.id === value}
            className={`tile${option.id === value ? ' is-selected' : ''}`}
            onClick={() => onPick(option.id)}
          >
            <Character appearance={preview(option.id)} height={56} />
            <span>{option.label}</span>
          </button>
        ))}
      </div>
    </fieldset>
  );
}
