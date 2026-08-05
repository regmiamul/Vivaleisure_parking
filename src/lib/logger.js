/**
 * Logging that stays quiet in production.
 *
 * The previous version logged user ids, storage URLs and full OCR text to the
 * browser console on every scan and every reimbursement query. Anything that
 * might carry user data goes through debug(), which is compiled out of the
 * production build.
 */
const isDev = import.meta.env.DEV;

export const logger = {
  /** Development only — safe place for ids, URLs, OCR text. */
  debug(...args) {
    if (isDev) console.debug('[parking]', ...args);
  },

  warn(...args) {
    console.warn('[parking]', ...args);
  },

  /**
   * Always logged. Pass an Error, not interpolated user data — the message is
   * what ends up in an error reporter.
   */
  error(message, error) {
    console.error(`[parking] ${message}`, error ?? '');
  },
};

/**
 * Turn an unknown thrown value into a message safe to show a user.
 *
 * Supabase surfaces Postgres errors verbatim, which can include column names
 * and constraint definitions. Known constraints get a human sentence; anything
 * unrecognised falls back to a generic message with the detail logged instead.
 */
export function toUserMessage(error, fallback = 'Something went wrong. Please try again.') {
  if (!error) return fallback;

  const raw = typeof error === 'string' ? error : (error.message ?? '');

  const friendly = [
    [/duplicate key value.*profiles_username_key/i, 'That username is already taken.'],
    [/duplicate key/i, 'That record already exists.'],
    [/row-level security|violates row-level security/i,
      'You do not have permission to do that.'],
    [/No pending tickets between/i,
      'No pending receipts fall inside that date range.'],
    [/last active admin/i, 'There must always be at least one active admin.'],
    [/read-only|managed by the reimbursement workflow/i,
      'That receipt is part of a finalized reimbursement and cannot be changed.'],
    [/Invalid login credentials/i, 'Incorrect username or password.'],
    [/Email not confirmed/i, 'This account has not been confirmed yet.'],
    [/Failed to fetch|NetworkError|network request failed/i,
      'Cannot reach the server. Check your connection.'],
  ];

  for (const [pattern, message] of friendly) {
    if (pattern.test(raw)) return message;
  }

  if (isDev && raw) return raw;

  logger.error('Unmapped error surfaced to user', error);
  return fallback;
}
