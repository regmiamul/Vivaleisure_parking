import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  isValidIso,
  todayIso,
  addDays,
  formatDisplayDate,
  formatLongDate,
  parseToIso,
  validateReceiptDate,
} from './dateUtils';

describe('isValidIso', () => {
  it('accepts real calendar dates', () => {
    expect(isValidIso('2024-03-15')).toBe(true);
    expect(isValidIso('2024-02-29')).toBe(true); // leap year
  });

  it('rejects dates that do not exist', () => {
    expect(isValidIso('2023-02-29')).toBe(false);
    expect(isValidIso('2024-02-31')).toBe(false);
    expect(isValidIso('2024-13-01')).toBe(false);
  });

  it('rejects anything that is not strict ISO', () => {
    expect(isValidIso('15/03/24')).toBe(false);
    expect(isValidIso('2024-3-5')).toBe(false);
    expect(isValidIso('')).toBe(false);
    expect(isValidIso(null)).toBe(false);
  });
});

describe('todayIso', () => {
  afterEach(() => vi.useRealTimers());

  // The regression: toISOString() on a local Date gives the previous day for
  // any timezone ahead of UTC, which is the whole Australian working day.
  it('uses the local calendar day, not UTC', () => {
    vi.useFakeTimers();
    // 6 Aug 2026 09:00 in Sydney is still 5 Aug in UTC.
    vi.setSystemTime(new Date('2026-08-05T23:00:00Z'));

    const localDay = new Date().getDate();
    const [, , dayPart] = todayIso().split('-');
    expect(Number(dayPart)).toBe(localDay);
  });
});

describe('addDays', () => {
  it('moves forwards and backwards', () => {
    expect(addDays('2024-03-15', 1)).toBe('2024-03-16');
    expect(addDays('2024-03-15', -1)).toBe('2024-03-14');
  });

  it('crosses month and year boundaries', () => {
    expect(addDays('2024-03-31', 1)).toBe('2024-04-01');
    expect(addDays('2024-12-31', 1)).toBe('2025-01-01');
    expect(addDays('2024-01-01', -1)).toBe('2023-12-31');
  });

  it('handles leap days', () => {
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29');
    expect(addDays('2023-02-28', 1)).toBe('2023-03-01');
  });

  it('is not disturbed by daylight saving transitions', () => {
    // Australian DST ends on the first Sunday of April.
    expect(addDays('2024-04-06', 1)).toBe('2024-04-07');
    expect(addDays('2024-04-07', 1)).toBe('2024-04-08');
  });
});

describe('formatting', () => {
  it('renders DD/MM/YY', () => {
    expect(formatDisplayDate('2024-03-15')).toBe('15/03/24');
    expect(formatDisplayDate('2024-12-01')).toBe('01/12/24');
  });

  it('renders an unambiguous long form', () => {
    expect(formatLongDate('2024-03-15')).toBe('15 Mar 2024');
    expect(formatLongDate('2024-01-01')).toBe('1 Jan 2024');
  });

  it('passes through anything it cannot parse', () => {
    expect(formatDisplayDate('rubbish')).toBe('rubbish');
    expect(formatDisplayDate(null)).toBe('');
  });
});

describe('parseToIso', () => {
  it('passes ISO through unchanged', () => {
    expect(parseToIso('2024-03-15')).toBe('2024-03-15');
  });

  it('reads DD/MM/YY day-first', () => {
    expect(parseToIso('15/03/24')).toBe('2024-03-15');
    expect(parseToIso('15-03-2024')).toBe('2024-03-15');
  });

  it('flips when the second component cannot be a month', () => {
    expect(parseToIso('03/25/24')).toBe('2024-03-25');
  });

  it('converts Excel Date cells', () => {
    expect(parseToIso(new Date(Date.UTC(2024, 2, 15)))).toBe('2024-03-15');
  });

  it('converts Excel serial numbers', () => {
    // 45366 is 15 March 2024 in Excel's 1900 date system.
    expect(parseToIso(45366)).toBe('2024-03-15');
  });

  it('returns null for junk', () => {
    expect(parseToIso('not a date')).toBeNull();
    expect(parseToIso('')).toBeNull();
    expect(parseToIso(null)).toBeNull();
    expect(parseToIso('31/02/24')).toBeNull();
  });
});

describe('validateReceiptDate', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2024-06-15T10:00:00'));
  });
  afterEach(() => vi.useRealTimers());

  it('accepts today and recent past dates', () => {
    expect(validateReceiptDate('2024-06-15').ok).toBe(true);
    expect(validateReceiptDate('2024-01-01').ok).toBe(true);
  });

  it('allows one day of slack for timezone drift', () => {
    expect(validateReceiptDate('2024-06-16').ok).toBe(true);
  });

  it('rejects dates further in the future', () => {
    const result = validateReceiptDate('2024-06-20');
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/future/i);
  });

  it('rejects dates beyond the age limit', () => {
    const result = validateReceiptDate('2020-01-01');
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/years ago/i);
  });

  // Format problems and business-rule problems produce different messages, so
  // the user is told what to actually fix.
  it('separates a bad format from a bad date', () => {
    expect(validateReceiptDate('nonsense').error).toMatch(/valid date/i);
    expect(validateReceiptDate('2030-01-01').error).toMatch(/future/i);
  });
});
