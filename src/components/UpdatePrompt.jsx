import { useEffect, useRef } from 'react';
import { registerSW } from 'virtual:pwa-register';
import { useToast } from './toastContext';
import { logger } from '../lib/logger';

/**
 * Tells the user when a new build is available and reloads into it.
 *
 * Without this, the service worker serves its precache on the first visit after
 * a deploy, so people keep using the previous version for one page load with no
 * indication anything is stale. That bit us during setup: a password rule was
 * changed and deployed, and the browser kept showing the old limit — which
 * reads as "the fix didn't work" rather than "you're on an old copy".
 *
 * `registerType: 'prompt'` means the new worker waits instead of swapping
 * itself in silently, so the reload happens at a moment the user chose rather
 * than mid-task.
 */
const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000;

export default function UpdatePrompt() {
  const toast = useToast();
  // The toast helpers are recreated per render; a ref keeps the effect from
  // re-running and registering the worker more than once.
  const toastRef = useRef(toast);
  toastRef.current = toast;

  useEffect(() => {
    let updateSW;

    try {
      updateSW = registerSW({
        onNeedRefresh() {
          toastRef.current.info('A new version is available.', {
            duration: 0, // an action toast stays until it is dealt with
            action: {
              label: 'Reload',
              onClick: () => updateSW?.(true),
            },
          });
        },
        onRegisteredSW(swUrl, registration) {
          if (!registration) return;
          // Long-lived tabs would otherwise never notice a deploy.
          setInterval(() => {
            registration.update().catch(() => {});
          }, UPDATE_CHECK_INTERVAL_MS);
        },
        onRegisterError(error) {
          logger.warn('Service worker registration failed', error);
        },
      });
    } catch (error) {
      // No service worker support, or the virtual module is unavailable in a
      // test environment. The app works fine without offline caching.
      logger.debug('Service worker not registered', error);
    }
  }, []);

  return null;
}
