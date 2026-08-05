/**
 * Toasts, replacing the ~15 `alert()` calls the app used for every success and
 * failure. `alert()` blocks the main thread, can't be styled, and inside the
 * bulk-upload loop it fired once per bad row.
 *
 * Messages are announced to screen readers via a live region.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ToastContext } from './toastContext';
import './Toast.css';

const DEFAULT_DURATION = { success: 4000, info: 5000, error: 8000 };

let nextId = 0;

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const timers = useRef(new Map());

  const dismiss = useCallback((id) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
    const timer = timers.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timers.current.delete(id);
    }
  }, []);

  const show = useCallback(
    (message, { type = 'info', duration, action } = {}) => {
      if (!message) return null;

      const id = ++nextId;
      const ms = duration ?? DEFAULT_DURATION[type] ?? 5000;

      setToasts((current) => {
        // Collapse an identical message rather than stacking duplicates —
        // a failing loop would otherwise paper the screen.
        const existing = current.find((t) => t.message === message && t.type === type);
        if (existing) {
          return current.map((t) =>
            t.id === existing.id ? { ...t, repeat: (t.repeat ?? 1) + 1 } : t
          );
        }
        return [...current, { id, message, type, action, repeat: 1 }];
      });

      if (ms > 0 && !action) {
        timers.current.set(
          id,
          setTimeout(() => dismiss(id), ms)
        );
      }
      return id;
    },
    [dismiss]
  );

  useEffect(() => {
    const pending = timers.current;
    return () => {
      pending.forEach(clearTimeout);
      pending.clear();
    };
  }, []);

  const value = useMemo(
    () => ({
      show,
      dismiss,
      success: (message, options) => show(message, { ...options, type: 'success' }),
      error: (message, options) => show(message, { ...options, type: 'error' }),
      info: (message, options) => show(message, { ...options, type: 'info' }),
    }),
    [show, dismiss]
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      {/*
        The visible toasts are themselves the live regions — errors interrupt,
        everything else waits for a pause. Rendering the text a second time in a
        hidden region would get it announced twice.
      */}
      <div className="toast-region" role="region" aria-label="Notifications">
        {['error', 'other'].map((group) => (
          <div
            key={group}
            aria-live={group === 'error' ? 'assertive' : 'polite'}
            aria-relevant="additions"
            className="toast-group"
          >
            {toasts
              .filter((toast) =>
                group === 'error' ? toast.type === 'error' : toast.type !== 'error'
              )
              .map((toast) => (
                <div key={toast.id} className={`toast toast-${toast.type}`}>
                  <span className="toast-icon" aria-hidden="true">
                    {toast.type === 'success' ? '✓' : toast.type === 'error' ? '!' : 'i'}
                  </span>
                  <span className="toast-message">
                    {toast.message}
                    {toast.repeat > 1 && (
                      <span className="toast-repeat"> ×{toast.repeat}</span>
                    )}
                  </span>
                  {toast.action && (
                    <button
                      type="button"
                      className="toast-action"
                      onClick={() => {
                        toast.action.onClick();
                        dismiss(toast.id);
                      }}
                    >
                      {toast.action.label}
                    </button>
                  )}
                  <button
                    type="button"
                    className="toast-close"
                    onClick={() => dismiss(toast.id)}
                    aria-label={`Dismiss: ${toast.message}`}
                  >
                    ×
                  </button>
                </div>
              ))}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
