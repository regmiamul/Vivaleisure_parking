/**
 * Authentication, on Supabase Auth.
 *
 * What changed and why
 * --------------------
 * The previous implementation hashed and compared bcrypt passwords in the
 * browser, then wrote `{id, email, name, role}` into localStorage and treated
 * that as the session. Two consequences:
 *
 *   - verifying a password client-side means shipping the hash to the client,
 *     and `select('*')` on the users table handed out every hash to anyone
 *     holding the anon key;
 *   - `role` lived in localStorage, so editing one value in DevTools granted
 *     admin, and every `isAdmin()` check in the app agreed.
 *
 * Now the server verifies the password and issues a JWT. `role` is read from
 * the profiles table, which RLS protects and a trigger stops users editing.
 * `isAdmin()` here only decides what to *render*; the database re-checks on
 * every query, so a tampered client sees buttons that do nothing.
 */
import supabase, { TABLES } from '../lib/supabase';
import { toProfile, toUserSummary } from '../lib/mappers';
import { logger, toUserMessage } from '../lib/logger';

class AuthService {
  /**
   * Sign in with a username or an email address.
   *
   * The password is checked by the `login` Edge Function, not here: it holds
   * the username -> email mapping (so failed attempts reveal nothing about
   * which accounts exist) and enforces the per-account lockout. It returns a
   * normal Supabase session, which we install with setSession(); every request
   * after this point goes straight to PostgREST as usual.
   *
   * @param {string} usernameOrEmail
   * @param {string} password
   */
  async login(usernameOrEmail, password) {
    try {
      const identifier = String(usernameOrEmail || '').trim();
      if (!identifier || !password) {
        return { success: false, error: 'Enter your username and password' };
      }

      const { data, error } = await supabase.functions.invoke('login', {
        body: { identifier, password },
      });

      if (error) {
        // The function's own reply carries the useful message — a wrong
        // password, or a lockout with how long is left.
        let message = null;
        try {
          const responseBody = await error.context?.json?.();
          if (responseBody?.error) message = responseBody.error;
        } catch {
          /* no JSON body — it never reached the function */
        }

        if (!message) {
          // Never report an unreachable server as a bad password: that sends
          // someone off to reset a password that was correct all along.
          message = isNetworkError(error)
            ? 'Cannot reach the server. Check your connection and try again.'
            : 'Sign-in is unavailable right now. Please try again shortly.';
          logger.error('Login request failed before reaching the server', error);
        }

        return { success: false, error: message };
      }
      if (data?.error) return { success: false, error: data.error };
      if (!data?.session) {
        return { success: false, error: 'Incorrect username or password.' };
      }

      const { data: sessionData, error: sessionError } =
        await supabase.auth.setSession({
          access_token: data.session.access_token,
          refresh_token: data.session.refresh_token,
        });
      if (sessionError) return { success: false, error: toUserMessage(sessionError) };

      const profile = await this.getProfile(sessionData.user.id);
      if (!profile) {
        await supabase.auth.signOut();
        return {
          success: false,
          error: 'This account has no profile. Contact an administrator.',
        };
      }
      if (!profile.isActive) {
        await supabase.auth.signOut();
        return { success: false, error: 'This account has been deactivated.' };
      }

      // Best effort — a failure here must not block the login.
      supabase.rpc('record_login').then(({ error: rpcError }) => {
        if (rpcError) logger.debug('record_login failed', rpcError);
      });

      return { success: true, user: profile };
    } catch (error) {
      logger.error('Login failed', error);
      return { success: false, error: toUserMessage(error) };
    }
  }

  async logout() {
    const { error } = await supabase.auth.signOut();
    if (error) logger.warn('Sign out failed', error);
    return { success: !error };
  }

  /** The current session's profile, or null. Hits the network. */
  async getCurrentUser() {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session?.user) return null;

    const profile = await this.getProfile(session.user.id);
    if (profile && !profile.isActive) {
      await supabase.auth.signOut();
      return null;
    }
    return profile;
  }

  async getProfile(userId) {
    const { data, error } = await supabase
      .from(TABLES.PROFILES)
      .select('id, email, name, username, role, is_active, created_at, last_login')
      .eq('id', userId)
      .maybeSingle();

    if (error) {
      logger.error('Could not load profile', error);
      return null;
    }
    return toProfile(data);
  }

  /**
   * Subscribe to sign-in/sign-out. Returns an unsubscribe function.
   * @param {(profile: object|null) => void} callback
   */
  onAuthStateChange(callback) {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (event === 'SIGNED_OUT' || !session?.user) {
        callback(null);
        return;
      }
      // TOKEN_REFRESHED fires often; only the identity matters here.
      if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION' || event === 'USER_UPDATED') {
        callback(await this.getProfile(session.user.id));
      }
    });

    return () => subscription.unsubscribe();
  }

  /** Change your own password. Supabase requires a live session. */
  async changePassword(newPassword) {
    const problem = validatePasswordStrength(newPassword);
    if (problem) return { success: false, error: problem };

    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) return { success: false, error: toUserMessage(error) };
    return { success: true };
  }

  // ---------------------------------------------------------------------------
  // Admin operations.
  //
  // These call the admin-users Edge Function, which holds the service_role key
  // and re-checks that the caller is an admin. Creating an auth user cannot be
  // done from the browser, and should not be.
  // ---------------------------------------------------------------------------

  async #callAdminFunction(action, payload = {}) {
    const { data, error } = await supabase.functions.invoke('admin-users', {
      body: { action, ...payload },
    });

    if (error) {
      // Edge Function errors carry the useful message in the response body.
      let message = error.message;
      try {
        const body = await error.context?.json?.();
        if (body?.error) message = body.error;
      } catch {
        /* keep the transport-level message */
      }
      return { success: false, error: toUserMessage(message) };
    }
    if (data?.error) return { success: false, error: toUserMessage(data.error) };

    return { success: true, data };
  }

  async listUsers() {
    const { data, error } = await supabase.rpc('admin_user_summary');
    if (error) return { success: false, error: toUserMessage(error) };

    return { success: true, users: (data ?? []).map(toUserSummary) };
  }

  async createUser({ email, name, username, password, role }) {
    const problem = validatePasswordStrength(password);
    if (problem) return { success: false, error: problem };

    const result = await this.#callAdminFunction('create', {
      email,
      name,
      username,
      password,
      role,
    });
    if (!result.success) return result;
    return { success: true, user: toProfile(result.data.profile) };
  }

  async deleteUser(userId) {
    return this.#callAdminFunction('delete', { userId });
  }

  async setUserActive(userId, isActive) {
    return this.#callAdminFunction('set_active', { userId, isActive });
  }

  async setUserRole(userId, role) {
    return this.#callAdminFunction('set_role', { userId, role });
  }

  async setUserPassword(userId, password) {
    const problem = validatePasswordStrength(password);
    if (problem) return { success: false, error: problem };
    return this.#callAdminFunction('set_password', { userId, password });
  }
}

/** Did the request fail before it reached the server? */
function isNetworkError(error) {
  const text = `${error?.name ?? ''} ${error?.message ?? ''}`;
  return /FunctionsFetchError|Failed to fetch|NetworkError|network request failed|ECONNREFUSED|TypeError/i.test(
    text
  );
}

export const MIN_PASSWORD_LENGTH = 12;

/**
 * Mirrors the check in the Edge Function so the user gets told before a round
 * trip. The server-side copy is the one that matters.
 *
 * @returns {string|null} an error message, or null if the password is fine
 */
export function validatePasswordStrength(password) {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters`;
  }
  if (!/[a-z]/.test(password)) return 'Password needs a lowercase letter';
  if (!/[A-Z]/.test(password)) return 'Password needs an uppercase letter';
  if (!/\d/.test(password)) return 'Password needs a digit';
  return null;
}

export default new AuthService();
