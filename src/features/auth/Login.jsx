import { useState } from 'react';
import { useAuth } from '../../hooks/authContext';
import './Login.css';

export default function Login() {
  const { login } = useAuth();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitting) return;

    setError('');
    setSubmitting(true);

    const result = await login(identifier, password);

    if (!result.success) {
      setError(result.error || 'Could not sign in');
      setPassword('');
      setSubmitting(false);
      return;
    }
    // On success the auth listener swaps this screen out; leave the button
    // disabled so it can't be pressed again during the transition.
  };

  return (
    <div className="login-container">
      <main className="login-box">
        <div className="login-header">
          <span className="login-logo" aria-hidden="true">
            🚗
          </span>
          <h1>Vivaleisure Parking</h1>
          <p>Receipt scanner</p>
        </div>

        <form onSubmit={handleSubmit} className="login-form" noValidate>
          {error && (
            <div className="error-message" role="alert">
              {error}
            </div>
          )}

          <div className="form-group">
            <label htmlFor="identifier">Username or email</label>
            <input
              type="text"
              id="identifier"
              name="username"
              value={identifier}
              onChange={(event) => setIdentifier(event.target.value)}
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck="false"
              required
              disabled={submitting}
              aria-invalid={Boolean(error)}
            />
          </div>

          <div className="form-group">
            <label htmlFor="password">Password</label>
            <div className="password-field">
              <input
                type={showPassword ? 'text' : 'password'}
                id="password"
                name="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="current-password"
                required
                disabled={submitting}
                aria-invalid={Boolean(error)}
              />
              <button
                type="button"
                className="password-toggle"
                onClick={() => setShowPassword((current) => !current)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                disabled={submitting}
              >
                {showPassword ? '🙈' : '👁️'}
              </button>
            </div>
          </div>

          <button type="submit" className="login-button" disabled={submitting}>
            {submitting ? 'Signing in…' : 'Sign in'}
          </button>
        </form>

        <div className="login-footer">
          <p>Contact an administrator for access or a password reset.</p>
        </div>
      </main>
    </div>
  );
}
