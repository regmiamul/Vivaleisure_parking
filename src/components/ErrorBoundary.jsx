/**
 * Catches render-time crashes.
 *
 * Without this, a throw anywhere in the tree — an OCR failure, a malformed row
 * from the database — unmounts everything and leaves a blank white page with no
 * way back except a manual reload.
 */
import { Component } from 'react';
import { logger } from '../lib/logger';
import './ErrorBoundary.css';

export default class ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    logger.error('Render failed', error);
    logger.debug('Component stack', info?.componentStack);
  }

  handleReset = () => {
    this.setState({ error: null });
  };

  handleReload = () => {
    window.location.reload();
  };

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    return (
      <div className="error-boundary" role="alert">
        <div className="error-boundary-card">
          <div className="error-boundary-icon" aria-hidden="true">
            ⚠️
          </div>
          <h1>Something went wrong</h1>
          <p>
            The app hit an unexpected error. Your saved receipts are safe — nothing
            is lost by reloading.
          </p>

          {import.meta.env.DEV && (
            <pre className="error-boundary-detail">{String(error?.stack ?? error)}</pre>
          )}

          <div className="error-boundary-actions">
            <button type="button" className="btn btn-primary" onClick={this.handleReload}>
              Reload the app
            </button>
            <button type="button" className="btn btn-secondary" onClick={this.handleReset}>
              Try again
            </button>
          </div>
        </div>
      </div>
    );
  }
}
