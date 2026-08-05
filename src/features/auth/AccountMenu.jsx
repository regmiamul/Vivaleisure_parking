import { useEffect, useRef, useState } from 'react';
import Modal from '../../components/Modal';
import { useToast } from '../../components/toastContext';
import { useAuth } from '../../hooks/authContext';
import { displayEmail } from '../../lib/identity';
import authService, {
  MIN_PASSWORD_LENGTH,
  validatePasswordStrength,
} from '../../services/authService';
import './AccountMenu.css';

export default function AccountMenu({ user }) {
  const { logout } = useAuth();
  const toast = useToast();

  const [open, setOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const menuRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;

    const onPointerDown = (event) => {
      if (!menuRef.current?.contains(event.target)) setOpen(false);
    };
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setOpen(false);
    };

    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const handleChangePassword = async (event) => {
    event.preventDefault();
    if (saving) return;

    const problem = validatePasswordStrength(password);
    if (problem) {
      setError(problem);
      return;
    }
    if (password !== confirmPassword) {
      setError('The two passwords do not match.');
      return;
    }

    setError('');
    setSaving(true);
    const result = await authService.changePassword(password);
    setSaving(false);

    if (!result.success) {
      setError(result.error);
      return;
    }

    toast.success('Password changed.');
    setPasswordOpen(false);
    setPassword('');
    setConfirmPassword('');
  };

  return (
    <div className="account-menu" ref={menuRef}>
      <button
        type="button"
        className="account-trigger"
        onClick={() => setOpen((current) => !current)}
        aria-expanded={open}
        aria-haspopup="menu"
      >
        <span className="account-name">{user.name}</span>
        <span className={`user-badge ${user.role}`}>{user.role}</span>
        <span aria-hidden="true">▾</span>
      </button>

      {open && (
        <div className="account-dropdown" role="menu">
          <p className="account-detail">
            {displayEmail(user.email) ?? `@${user.username}`}
          </p>

          <button
            type="button"
            role="menuitem"
            className="account-item"
            onClick={() => {
              setOpen(false);
              setError('');
              setPasswordOpen(true);
            }}
          >
            Change password
          </button>

          <button
            type="button"
            role="menuitem"
            className="account-item account-item-danger"
            onClick={() => {
              setOpen(false);
              void logout();
            }}
          >
            Sign out
          </button>
        </div>
      )}

      <Modal
        open={passwordOpen}
        onClose={() => setPasswordOpen(false)}
        title="Change your password"
        size="small"
        dismissible={!saving}
        footer={
          <>
            <button
              type="submit"
              form="change-password-form"
              className="btn btn-primary"
              disabled={saving}
            >
              {saving ? 'Saving…' : 'Change it'}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setPasswordOpen(false)}
              disabled={saving}
            >
              Cancel
            </button>
          </>
        }
      >
        <form id="change-password-form" onSubmit={handleChangePassword} noValidate>
          {error && (
            <div className="error-message" role="alert">
              {error}
            </div>
          )}

          <div className="form-group">
            <label className="form-label" htmlFor="new-password">
              New password
            </label>
            <input
              id="new-password"
              type="password"
              className="form-input"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="new-password"
              required
              data-autofocus
            />
            <p className="form-hint">
              At least {MIN_PASSWORD_LENGTH} characters, with upper case, lower case and a
              digit.
            </p>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="confirm-password">
              Confirm it
            </label>
            <input
              id="confirm-password"
              type="password"
              className="form-input"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              autoComplete="new-password"
              required
            />
          </div>
        </form>
      </Modal>
    </div>
  );
}
