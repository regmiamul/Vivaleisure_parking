import { createContext, useContext } from 'react';

/**
 * Kept apart from the provider component for the same reason as authContext:
 * a module exporting both a component and a plain value cannot be hot-swapped
 * by Fast Refresh, so an edit re-creates the context and every mounted
 * consumer starts seeing undefined.
 */
export const ToastContext = createContext(null);

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast must be used inside a ToastProvider');
  return context;
}
