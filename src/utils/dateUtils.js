/**
 * Dates.
 *
 * ISO `YYYY-MM-DD` is the single internal representation: it is what Postgres
 * stores, what `<input type="date">` produces, and what sorts correctly as a
 * string. DD/MM/YY exists only for display.
 *
 * Everything here treats a date as a calendar day, never an instant. The old
 * code built `new Date(y, m, d)` in local time and then called `toISOString()`,
 * which shifts the day backwards for anyone east of UTC — including all of
 * Australia. Where a Date object is unavoidable it is constructed with
 * `Date.UTC` and read back with the `getUTC*` accessors.
 */

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Is this a well-formed ISO date that exists on the calendar?
 * @param {string} iso
 */
export function isValidIso(iso) {
  const match = ISO_DATE.exec(String(iso ?? ''));
  if (!match) return false;

  const [, year, month, day] = match.map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/**
 * Today, in the viewer's own timezone, as an ISO date.
 * `new Date().toISOString()` would give the wrong day for most of the Sydney
 * working day.
 */
export function todayIso() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

/**
 * Shift an ISO date by a number of days.
 * @param {string} iso
 * @param {number} days
 */
export function addDays(iso, days) {
  const match = ISO_DATE.exec(String(iso ?? ''));
  if (!match) return iso;

  const [, year, month, day] = match.map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(
    date.getUTCDate()
  ).padStart(2, '0')}`;
}

/**
 * ISO -> DD/MM/YY for display.
 * @param {string} iso
 */
export function formatDisplayDate(iso) {
  const match = ISO_DATE.exec(String(iso ?? ''));
  if (!match) return iso ?? '';

  const [, year, month, day] = match;
  return `${day}/${month}/${year.slice(2)}`;
}

/**
 * ISO -> "15 Mar 2024", for PDFs and anywhere DD/MM/YY could be misread.
 * @param {string} iso
 */
export function formatLongDate(iso) {
  const match = ISO_DATE.exec(String(iso ?? ''));
  if (!match) return iso ?? '';

  const months = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
  ];
  const [, year, month, day] = match;
  return `${Number(day)} ${months[Number(month) - 1]} ${year}`;
}

/**
 * Accept what a user might type into a date field and normalise it to ISO.
 * Used for the Excel importer and as a fallback for pasted values; the UI
 * itself uses `<input type="date">`, which already yields ISO.
 *
 * @param {string|number|Date} input
 * @returns {string|null}
 */
export function parseToIso(input) {
  if (input === null || input === undefined || input === '') return null;

  // Excel gives Date objects for date-formatted cells.
  if (input instanceof Date) {
    if (Number.isNaN(input.getTime())) return null;
    // SheetJS/ExcelJS build these in UTC; read them the same way.
    return `${input.getUTCFullYear()}-${String(input.getUTCMonth() + 1).padStart(2, '0')}-${String(
      input.getUTCDate()
    ).padStart(2, '0')}`;
  }

  // ...and serial numbers for plain-number cells. Day 1 is 1900-01-01, with
  // the well-known phantom 1900-02-29 that Excel believes in.
  if (typeof input === 'number') {
    if (!Number.isFinite(input) || input < 1 || input > 100_000) return null;
    const epoch = Date.UTC(1899, 11, 30);
    const date = new Date(epoch + Math.round(input) * 86_400_000);
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(
      date.getUTCDate()
    ).padStart(2, '0')}`;
  }

  const text = String(input).trim();
  if (isValidIso(text)) return text;

  // DD/MM/YY or DD/MM/YYYY, with the same day-first convention as the OCR
  // parser: a second component above 12 can only be a day, so flip.
  const numeric = /^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})$/.exec(text);
  if (numeric) {
    let day = Number(numeric[1]);
    let month = Number(numeric[2]);
    let year = Number(numeric[3]);

    if (month > 12 && day <= 12) [day, month] = [month, day];

    if (year < 100) {
      const currentTwoDigit = new Date().getFullYear() % 100;
      year = year <= currentTwoDigit + 1 ? 2000 + year : 1900 + year;
    }

    const iso = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(
      day
    ).padStart(2, '0')}`;
    return isValidIso(iso) ? iso : null;
  }

  return null;
}

/**
 * Business rule for whether a receipt date is acceptable.
 *
 * Kept separate from `isValidIso` — the old code folded the two together, so a
 * correctly-parsed future date came back as "invalid format", which is not
 * what the user needs to be told.
 *
 * @returns {{ ok: true } | { ok: false, error: string }}
 */
export function validateReceiptDate(iso, { maxAgeDays = 730 } = {}) {
  if (!isValidIso(iso)) {
    return { ok: false, error: 'Choose a valid date' };
  }

  const today = todayIso();
  if (iso > addDays(today, 1)) {
    return { ok: false, error: 'That date is in the future' };
  }
  if (iso < addDays(today, -maxAgeDays)) {
    return {
      ok: false,
      error: `That date is more than ${Math.round(maxAgeDays / 365)} years ago`,
    };
  }
  return { ok: true };
}
