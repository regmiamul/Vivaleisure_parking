/**
 * Accounts are identified by username. Supabase Auth needs an email to attach a
 * password to, so one is synthesised on the reserved `.invalid` TLD (RFC 2606)
 * for anyone without a real mailbox.
 *
 * Those addresses are an implementation detail and should never be shown as if
 * they were contact details — hence isInternalEmail().
 */
export const INTERNAL_EMAIL_DOMAIN = 'parking.invalid';

/** True when this address is a synthetic key rather than a real mailbox. */
export function isInternalEmail(email) {
  return String(email ?? '').toLowerCase().endsWith(`@${INTERNAL_EMAIL_DOMAIN}`);
}

/** The email to display, or null when there is nothing worth showing. */
export function displayEmail(email) {
  return isInternalEmail(email) ? null : (email || null);
}

/** Same rule the admin-users function enforces server-side. */
export const USERNAME_PATTERN = /^[a-z0-9](?:[a-z0-9._-]{1,30}[a-z0-9])$/;

export function validateUsername(username) {
  const value = String(username ?? '').toLowerCase().trim();
  if (!value) return 'A username is required';
  if (!USERNAME_PATTERN.test(value)) {
    return 'Use 3–32 characters: lowercase letters, digits, dot, dash or underscore';
  }
  return null;
}
