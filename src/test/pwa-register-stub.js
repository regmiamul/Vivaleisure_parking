/**
 * Stand-in for `virtual:pwa-register` under vitest.
 *
 * The virtual module is created by vite-plugin-pwa during a real build and does
 * not exist when tests run, so importing it would fail to resolve. Returning a
 * no-op keeps UpdatePrompt importable in tests without a service worker.
 */
export function registerSW() {
  return async () => {};
}
