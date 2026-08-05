/**
 * Money handling.
 *
 * Amounts live as integer cents everywhere except at the UI edge. The previous
 * version passed around a mix of "$5.00" strings and 5 floats, which forced
 * defensive `typeof` checks at every use site and made totals drift.
 *
 * parseAmount / formatCents are the only two conversions; nothing else should
 * be doing arithmetic on dollars.
 */

/** Largest amount we will accept for a single parking receipt, in cents. */
export const MAX_COST_CENTS = 100_000; // $1,000.00
export const MIN_COST_CENTS = 1; // $0.01

/**
 * Parse user or OCR input into integer cents.
 *
 * Accepts "$12.34", "12.34", "12", " 1,234.50 ", 12.34 and 1234 (already-cents
 * values are NOT assumed — a bare number is read as dollars).
 *
 * @param {string|number|null|undefined} input
 * @returns {number|null} cents, or null when the input isn't a usable amount
 */
export function parseAmount(input) {
  if (input === null || input === undefined || input === '') return null;

  if (typeof input === 'number') {
    if (!Number.isFinite(input)) return null;
    return roundToCents(input);
  }

  const cleaned = String(input)
    .replace(/[$\s,]/g, '')
    .trim();

  if (!cleaned || !/^-?\d*\.?\d+$/.test(cleaned)) return null;

  const dollars = Number.parseFloat(cleaned);
  if (!Number.isFinite(dollars)) return null;

  return roundToCents(dollars);
}

/**
 * Multiplying by 100 in binary floating point is not exact: 24.99 * 100 gives
 * 2498.9999999999995, which truncates to the wrong cent. Round instead.
 */
function roundToCents(dollars) {
  return Math.round((dollars + Number.EPSILON) * 100);
}

/**
 * Parse and range-check in one step.
 *
 * @returns {{ cents: number } | { error: string }}
 */
export function parseCostOrError(input) {
  const cents = parseAmount(input);

  if (cents === null) {
    return { error: 'Enter an amount like 12.50' };
  }
  if (cents < MIN_COST_CENTS) {
    return { error: 'Amount must be greater than zero' };
  }
  if (cents > MAX_COST_CENTS) {
    return { error: `Amount looks too large (max ${formatCents(MAX_COST_CENTS)})` };
  }
  return { cents };
}

/**
 * Render cents for display.
 *
 * @param {number|null|undefined} cents
 * @param {{ symbol?: boolean }} [options]
 */
export function formatCents(cents, { symbol = true } = {}) {
  if (typeof cents !== 'number' || !Number.isFinite(cents)) {
    return symbol ? '$0.00' : '0.00';
  }
  const value = (cents / 100).toFixed(2);
  return symbol ? `$${value}` : value;
}

/** Cents as a plain number of dollars, for spreadsheet cells. */
export function centsToDollars(cents) {
  if (typeof cents !== 'number' || !Number.isFinite(cents)) return 0;
  return cents / 100;
}

/** Sum a list of records by their cost, in cents. */
export function sumCents(items, pick = (item) => item.costCents) {
  return items.reduce((total, item) => {
    const cents = pick(item);
    return total + (Number.isFinite(cents) ? cents : 0);
  }, 0);
}
