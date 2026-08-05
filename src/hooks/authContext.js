import { createContext, useContext } from 'react';

/**
 * The context object lives in its own module, apart from the provider
 * component.
 *
 * When a file exports both a component and a plain value, React Fast Refresh
 * cannot hot-swap it and re-executes the whole module — which creates a *new*
 * context object while mounted consumers still hold the old one, and every
 * `useContext` starts returning undefined. In practice that shows up as
 * "useAuth must be used inside an AuthProvider" after an unrelated edit.
 */
export const AuthContext = createContext(null);

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside an AuthProvider');
  return context;
}
