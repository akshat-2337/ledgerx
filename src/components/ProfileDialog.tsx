import { useId, useRef, useState, type FormEvent } from 'react';
import { Avatar } from './Avatar';
import { Icon } from './Icon';
import { Modal } from './Modal';
import { useToast } from './Toast';
import { AVATAR_PRESETS } from '../lib/avatars';
import { validateDisplayName } from '../lib/validation';
import { useStore } from '../state/store';

interface Props {
  onClose: () => void;
  fallbackFocus?: () => HTMLElement | null;
}

export function ProfileDialog({ onClose, fallbackFocus }: Props) {
  const { settings, updateSettings } = useStore();
  const toast = useToast();
  const baseId = useId();
  const [name, setName] = useState(settings.displayName);
  const [avatar, setAvatar] = useState<string | null>(settings.avatarPreset);
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const nameRef = useRef<HTMLInputElement>(null);

  const submit = async (e: FormEvent, close: () => void) => {
    e.preventDefault();
    if (busyRef.current) return;
    const problem = validateDisplayName(name);
    setError(problem);
    if (problem) {
      nameRef.current?.focus();
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setFormError(null);
    const res = await updateSettings({ displayName: name.trim(), avatarPreset: avatar });
    busyRef.current = false;
    setBusy(false);
    if (!res.ok) {
      setFormError(res.error);
      return;
    }
    toast.show('Your profile was updated.');
    close();
  };

  const nameId = `${baseId}-name`;
  const errId = `${baseId}-name-err`;

  return (
    <Modal title="Edit profile" onClose={onClose} busy={busy} size="sm" fallbackFocus={fallbackFocus}>
      {(close) => (
        <form onSubmit={(e) => submit(e, close)} noValidate className="tx-form">
          <div className="profile-preview">
            <Avatar name={name || settings.displayName} preset={avatar} size={64} />
            <p className="help">Stored only in this browser. No email or password is needed.</p>
          </div>

          <div className="field">
            <label htmlFor={nameId} className="field-label">
              Display name
            </label>
            <input
              id={nameId}
              ref={nameRef}
              data-autofocus
              className="input"
              type="text"
              autoComplete="off"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError(null);
              }}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? errId : undefined}
            />
            {error && (
              <p id={errId} className="field-error">
                <Icon name="alert" size={16} /> {error}
              </p>
            )}
          </div>

          <fieldset className="field choice-group">
            <legend className="field-label">Avatar</legend>
            <div className="avatar-grid">
              <label className="avatar-choice">
                <input type="radio" name={`${baseId}-avatar`} checked={avatar === null} onChange={() => setAvatar(null)} />
                <span className="avatar-face">
                  <Avatar name={name || settings.displayName} preset={null} size={44} />
                  <span>Initials</span>
                </span>
              </label>
              {AVATAR_PRESETS.map((p) => (
                <label key={p.id} className="avatar-choice">
                  <input
                    type="radio"
                    name={`${baseId}-avatar`}
                    checked={avatar === p.id}
                    onChange={() => setAvatar(p.id)}
                  />
                  <span className="avatar-face">
                    <Avatar name={name} preset={p.id} size={44} />
                    <span>{p.label}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          {formError && (
            <p className="form-error" role="alert">
              <Icon name="alert" size={18} /> {formError}
            </p>
          )}

          <div className="modal-actions">
            <button type="button" className="btn btn-secondary" onClick={close} disabled={busy}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? 'Saving…' : 'Save profile'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
