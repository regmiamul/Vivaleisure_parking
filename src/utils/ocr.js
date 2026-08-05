/**
 * Pull a date and an amount out of OCR text.
 *
 * These are pure functions over a string so they can be tested without a
 * camera; see ocr.test.js.
 *
 * A note on what this deliberately does NOT do
 * --------------------------------------------
 * The previous implementation treated a leading 3 or 5 as a misread "$" and
 * stripped it, so a genuine $35.00 receipt was recorded as $5.00 and $52.00
 * became $2.00 — silently, on exactly the amounts parking meters charge most.
 *
 * Guessing at OCR errors on the digits of a money value is not recoverable:
 * nobody reviews a plausible-looking number. Where a currency marker may have
 * been misread we now match it as an optional non-digit prefix (S, §, 5 is
 * never consumed), and anything implausible is surfaced for human review
 * rather than "corrected".
 */
import { MAX_COST_CENTS, MIN_COST_CENTS } from '../lib/money';

const MONTHS = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
};

/**
 * Currency markers OCR commonly produces for "$". Every alternative here is a
 * non-digit, so matching one can never eat part of the amount.
 */
const CURRENCY = '[$S§sЅ]?';

/** Keywords that mark the line holding the amount actually paid, best first. */
const TOTAL_KEYWORDS = [
  { pattern: 'total\\s*paid|amount\\s*paid|paid\\s*amount', weight: 1 },
  { pattern: 'amount\\s*due|balance\\s*due|total\\s*due', weight: 2 },
  { pattern: 'net\\s*total|nett\\s*total', weight: 3 },
  { pattern: 'grand\\s*total|total\\s*inc|total\\s*incl', weight: 4 },
  { pattern: 'gross\\s*total', weight: 5 },
  { pattern: '\\btotal\\b', weight: 6 },
  { pattern: '\\bpaid\\b|\\bpayment\\b', weight: 7 },
  { pattern: '\\bfee\\b|\\bcharge\\b|\\bcost\\b|\\bprice\\b', weight: 8 },
];

/** Amount with a mandatory 2-decimal tail. "12.50", "1,234.50", "12,50". */
const AMOUNT = '(\\d{1,3}(?:,\\d{3})*|\\d+)[.,](\\d{2})';

/** Contexts where a number that looks like money is not money. */
const NOT_MONEY_CONTEXT =
  /(abn|acn|gst\s*no|tax\s*inv|invoice\s*(no|#)|receipt\s*(no|#)|ticket\s*(no|#)|space|bay|rego|plate|phone|tel|ph\b|card|acct|account)/i;

function normalise(text) {
  return String(text ?? '')
    .replace(/[^\x20-\x7E\n]/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

/** "1,234" + "50" -> 123450 cents */
function toCents(wholePart, fractionPart) {
  const whole = Number.parseInt(wholePart.replace(/,/g, ''), 10);
  const fraction = Number.parseInt(fractionPart, 10);
  if (!Number.isFinite(whole) || !Number.isFinite(fraction)) return null;
  return whole * 100 + fraction;
}

/**
 * Reject matches that are part of a longer number, a time, or a date. Without
 * this, "12:30 15/03/24" happily yields $30.15.
 */
function isStandaloneAmount(text, matchIndex, matchLength) {
  const before = text.slice(Math.max(0, matchIndex - 1), matchIndex);
  const after = text.slice(matchIndex + matchLength, matchIndex + matchLength + 1);

  if (/\d/.test(before) || /\d/.test(after)) return false;
  // A ":" either side means it's a clock time; "/" or "-" means it's a date.
  if (/[:/-]/.test(before) || /[:/]/.test(after)) return false;
  return true;
}

/**
 * Find the amount paid.
 *
 * @param {string} rawText
 * @returns {{
 *   cents: number|null,
 *   confidence: 'high'|'medium'|'low',
 *   reason: string,
 *   candidates: Array<{cents: number, context: string}>
 * }}
 */
export function extractCost(rawText) {
  const text = normalise(rawText);
  if (!text) {
    return { cents: null, confidence: 'low', reason: 'no-text', candidates: [] };
  }

  const lines = text.split('\n');
  const candidates = [];

  // --- Pass 1: an amount on a line that names itself as the total -----------
  lines.forEach((line, lineIndex) => {
    if (NOT_MONEY_CONTEXT.test(line)) return;

    for (const { pattern, weight } of TOTAL_KEYWORDS) {
      const regex = new RegExp(
        `(?:${pattern})[^\\d\\n]{0,15}${CURRENCY}\\s*${AMOUNT}`,
        'i'
      );
      const match = line.match(regex);
      if (!match) continue;

      const cents = toCents(match[1], match[2]);
      if (cents === null) continue;

      candidates.push({
        cents,
        weight,
        // Totals sit at the bottom of a receipt; later lines win ties.
        lineIndex,
        context: line.trim().slice(0, 60),
        source: 'keyword',
      });
      break; // best keyword on this line is enough
    }
  });

  // --- Pass 2: an amount with an explicit currency marker -------------------
  if (candidates.length === 0) {
    lines.forEach((line, lineIndex) => {
      if (NOT_MONEY_CONTEXT.test(line)) return;

      const regex = new RegExp(`([$§])\\s*${AMOUNT}`, 'g');
      for (const match of line.matchAll(regex)) {
        if (!isStandaloneAmount(line, match.index, match[0].length)) continue;
        const cents = toCents(match[2], match[3]);
        if (cents === null) continue;
        candidates.push({
          cents,
          weight: 20,
          lineIndex,
          context: line.trim().slice(0, 60),
          source: 'currency-symbol',
        });
      }
    });
  }

  // --- Pass 3: any bare decimal amount --------------------------------------
  if (candidates.length === 0) {
    lines.forEach((line, lineIndex) => {
      if (NOT_MONEY_CONTEXT.test(line)) return;

      const regex = new RegExp(AMOUNT, 'g');
      for (const match of line.matchAll(regex)) {
        if (!isStandaloneAmount(line, match.index, match[0].length)) continue;
        const cents = toCents(match[1], match[2]);
        if (cents === null) continue;
        candidates.push({
          cents,
          weight: 30,
          lineIndex,
          context: line.trim().slice(0, 60),
          source: 'bare-amount',
        });
      }
    });
  }

  const plausible = candidates.filter(
    (c) => c.cents >= MIN_COST_CENTS && c.cents <= MAX_COST_CENTS
  );

  if (plausible.length === 0) {
    // Something numeric was found but it was out of range — worth telling the
    // user, because "no amount found" and "amount looks wrong" need different
    // fixes from them.
    const outOfRange = candidates.length > 0;
    return {
      cents: null,
      confidence: 'low',
      reason: outOfRange ? 'no-plausible-amount' : 'no-amount-found',
      candidates: candidates.map((c) => ({ cents: c.cents, context: c.context })),
    };
  }

  plausible.sort((a, b) => {
    if (a.weight !== b.weight) return a.weight - b.weight;
    if (a.lineIndex !== b.lineIndex) return b.lineIndex - a.lineIndex;
    return b.cents - a.cents;
  });

  const best = plausible[0];

  // If several distinct amounts tie on weight, the pick is a coin flip —
  // say so rather than pretending it's certain.
  const distinctAtBestWeight = new Set(
    plausible.filter((c) => c.weight === best.weight).map((c) => c.cents)
  );

  let confidence;
  if (best.source === 'keyword') {
    confidence = distinctAtBestWeight.size === 1 ? 'high' : 'medium';
  } else if (best.source === 'currency-symbol') {
    confidence = distinctAtBestWeight.size === 1 ? 'medium' : 'low';
  } else {
    confidence = 'low';
  }

  return {
    cents: best.cents,
    confidence,
    reason: best.source,
    candidates: plausible.map((c) => ({ cents: c.cents, context: c.context })),
  };
}

/**
 * Build an ISO date string, validating the calendar (rejects 31/02).
 * @returns {string|null} YYYY-MM-DD
 */
function toIsoDate(day, month, year) {
  if (!(month >= 1 && month <= 12)) return null;
  if (!(day >= 1 && day <= 31)) return null;

  let fullYear = year;
  if (fullYear < 100) {
    // A parking receipt is never 70 years old; a two-digit year above the
    // current one + 1 is a past century.
    const currentTwoDigit = new Date().getFullYear() % 100;
    fullYear = fullYear <= currentTwoDigit + 1 ? 2000 + fullYear : 1900 + fullYear;
  }
  if (fullYear < 1990 || fullYear > 2100) return null;

  const date = new Date(Date.UTC(fullYear, month - 1, day));
  if (
    date.getUTCFullYear() !== fullYear ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  return `${String(fullYear).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Find the date on the receipt.
 *
 * Numeric dates are read as DD/MM/YY (Australian convention) unless the digits
 * prove otherwise: a first component above 12 is unambiguously a day, a second
 * component above 12 is unambiguously a month in the US order. Genuinely
 * ambiguous dates (both parts <= 12) are flagged so the UI can ask.
 *
 * @param {string} rawText
 * @returns {{
 *   iso: string|null,
 *   confidence: 'high'|'medium'|'low',
 *   ambiguous: boolean,
 *   reason: string
 * }}
 */
export function extractDate(rawText) {
  const text = normalise(rawText);
  if (!text) {
    return { iso: null, confidence: 'low', ambiguous: false, reason: 'no-text' };
  }

  const results = [];

  // --- ISO, unambiguous ------------------------------------------------------
  for (const match of text.matchAll(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/g)) {
    const iso = toIsoDate(+match[3], +match[2], +match[1]);
    if (iso) results.push({ iso, weight: 1, ambiguous: false, source: 'iso' });
  }

  // --- Textual month: "15 Mar 2024", "Mar 15 2024", "15-MAR-24" -------------
  const monthNames = Object.keys(MONTHS).join('|');
  for (const match of text.matchAll(
    new RegExp(`\\b(\\d{1,2})[\\s\\-.]*(${monthNames})[a-z]*[\\s\\-.,]*(\\d{2,4})\\b`, 'gi')
  )) {
    const iso = toIsoDate(+match[1], MONTHS[match[2].toLowerCase()], +match[3]);
    if (iso) results.push({ iso, weight: 2, ambiguous: false, source: 'day-month-name' });
  }
  for (const match of text.matchAll(
    new RegExp(`\\b(${monthNames})[a-z]*[\\s\\-.]*(\\d{1,2})[\\s\\-.,]*(\\d{2,4})\\b`, 'gi')
  )) {
    const iso = toIsoDate(+match[2], MONTHS[match[1].toLowerCase()], +match[3]);
    if (iso) results.push({ iso, weight: 2, ambiguous: false, source: 'month-name-day' });
  }

  // --- Numeric, with a label ("Date: 15/03/24") ------------------------------
  const numericPattern = '(\\d{1,2})[/\\-.](\\d{1,2})[/\\-.](\\d{2,4})';
  const labelled = new RegExp(
    `(?:date|issued|entry|entered|exit|exited|transaction|trans|purchased|paid)` +
      `[^\\d\\n]{0,10}${numericPattern}`,
    'gi'
  );
  for (const match of text.matchAll(labelled)) {
    const parsed = parseNumericDate(+match[1], +match[2], +match[3]);
    if (parsed) results.push({ ...parsed, weight: 3, source: 'labelled-numeric' });
  }

  // --- Numeric, bare ---------------------------------------------------------
  for (const match of text.matchAll(new RegExp(`\\b${numericPattern}\\b`, 'g'))) {
    const parsed = parseNumericDate(+match[1], +match[2], +match[3]);
    if (parsed) results.push({ ...parsed, weight: 4, source: 'bare-numeric' });
  }

  if (results.length === 0) {
    return { iso: null, confidence: 'low', ambiguous: false, reason: 'no-date-found' };
  }

  results.sort((a, b) => a.weight - b.weight);
  const best = results[0];

  const distinctAtBestWeight = new Set(
    results.filter((r) => r.weight === best.weight).map((r) => r.iso)
  );

  let confidence = best.weight <= 2 ? 'high' : best.weight === 3 ? 'medium' : 'low';
  if (distinctAtBestWeight.size > 1) confidence = 'low';
  if (best.ambiguous && confidence === 'high') confidence = 'medium';

  return {
    iso: best.iso,
    confidence,
    ambiguous: Boolean(best.ambiguous),
    reason: best.source,
  };
}

function parseNumericDate(first, second, year) {
  // Second component above 12 can only be a day, so the order must be MM/DD.
  if (second > 12 && first <= 12) {
    const iso = toIsoDate(second, first, year);
    return iso ? { iso, ambiguous: false } : null;
  }

  // Default to DD/MM. When both are <= 12 the reading is a convention, not a
  // fact — flag it so the review UI can highlight the field.
  const iso = toIsoDate(first, second, year);
  if (!iso) return null;
  return { iso, ambiguous: first <= 12 && second <= 12 && first !== second };
}

/**
 * Combine both extractors into the shape the scan flow wants.
 *
 * `needsReview` is true whenever a human should look before this is saved. The
 * old code only checked for outright failures, so a low-confidence guess went
 * straight in.
 */
export function parseReceipt(rawText, ocrConfidence = 0) {
  const date = extractDate(rawText);
  const cost = extractCost(rawText);

  const needsReview =
    date.iso === null ||
    cost.cents === null ||
    date.confidence === 'low' ||
    cost.confidence === 'low' ||
    date.ambiguous ||
    ocrConfidence < 60;

  const notes = [];
  if (date.iso === null) notes.push('No date found');
  else if (date.ambiguous) notes.push('Date could be DD/MM or MM/DD — please confirm');
  else if (date.confidence === 'low') notes.push('Date is a guess — please confirm');

  if (cost.cents === null) {
    notes.push(
      cost.reason === 'no-plausible-amount'
        ? 'An amount was found but it looks out of range'
        : 'No amount found'
    );
  } else if (cost.confidence === 'low') {
    notes.push('Amount is a guess — please confirm');
  }

  if (ocrConfidence > 0 && ocrConfidence < 60) {
    notes.push('The photo scanned poorly — check both fields');
  }

  return {
    dateIso: date.iso,
    costCents: cost.cents,
    needsReview,
    notes,
    detail: { date, cost, ocrConfidence },
  };
}
