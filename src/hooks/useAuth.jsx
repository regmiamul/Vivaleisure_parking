/**
 * Session state.
 *
 * The signed-in profile comes from the database on every load and is refreshed
 * whenever Supabase reports an auth change. `isAdmin` here decides what to
 * render only — the database re-checks permission on every request, so a user
 * who forces this to true just sees controls that fail.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import authService from '../services/authService';
import { AuthContext } from './authContext';

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    authService
      .getCurrentUser()
      .then((profile) => {
        if (active) setUser(profile);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    const unsubscribe = authService.onAuthStateChange((profile) => {
      if (!active) return;
      setUser(profile);
      setLoading(false);
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const login = useCallback(async (identifier, password) => {
    const result = await authService.login(identifier, password);
    if (result.success) setUser(result.user);
    return result;
  }, []);

  const logout = useCallback(async () => {
    await authService.logout();
    setUser(null);
  }, []);

  const refresh = useCallback(async () => {
    setUser(await authService.getCurrentUser());
  }, []);

  const value = useMemo(
    () => ({
      user,
      loading,
      login,
      logout,
      refresh,
      isAdmin: user?.role === 'admin',
    }),
    [user, loading, login, logout, refresh]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
