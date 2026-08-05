import { describe, it, expect } from 'vitest';
import {
  parseAmount,
  parseCostOrError,
  formatCents,
  centsToDollars,
  sumCents,
  MAX_COST_CENTS,
} from './money';

describe('parseAmount', () => {
  it('parses plain and prefixed amounts', () => {
    expect(parseAmount('12.34')).toBe(1234);
    expect(parseAmount('$12.34')).toBe(1234);
    expect(parseAmount('  $12.34  ')).toBe(1234);
    expect(parseAmount('12')).toBe(1200);
    expect(parseAmount('0.05')).toBe(5);
  });

  it('parses numbers as dollars, not cents', () => {
    expect(parseAmount(12.34)).toBe(1234);
    expect(parseAmount(5)).toBe(500);
  });

  it('strips thousands separators', () => {
    expect(parseAmount('1,234.50')).toBe(123450);
  });

  // 24.99 * 100 is 2498.9999999999995 in binary floating point; truncating
  // there loses a cent on every such value.
  it('rounds rather than truncates', () => {
    expect(parseAmount('24.99')).toBe(2499);
    expect(parseAmount(24.99)).toBe(2499);
    expect(parseAmount('8.29')).toBe(829);
    expect(parseAmount('1.005')).toBe(101);
  });

  it('returns null for values that are not amounts', () => {
    expect(parseAmount('')).toBeNull();
    expect(parseAmount(null)).toBeNull();
    expect(parseAmount(undefined)).toBeNull();
    expect(parseAmount('abc')).toBeNull();
    expect(parseAmount('12.34.56')).toBeNull();
    expect(parseAmount(Number.NaN)).toBeNull();
    expect(parseAmount(Number.POSITIVE_INFINITY)).toBeNull();
  });
});

describe('parseCostOrError', () => {
  it('accepts a normal amount', () => {
    expect(parseCostOrError('12.50')).toEqual({ cents: 1250 });
  });

  it('rejects zero and negatives', () => {
    expect(parseCostOrError('0').error).toMatch(/greater than zero/i);
    expect(parseCostOrError('-5').error).toMatch(/greater than zero/i);
  });

  it('rejects implausibly large amounts', () => {
    expect(parseCostOrError('5000').error).toMatch(/too large/i);
  });

  it('accepts exactly the ceiling', () => {
    expect(parseCostOrError('1000.00')).toEqual({ cents: MAX_COST_CENTS });
  });

  it('explains unparseable input', () => {
    expect(parseCostOrError('abc').error).toMatch(/12\.50/);
  });
});

describe('formatCents', () => {
  it('renders two decimal places', () => {
    expect(formatCents(1234)).toBe('$12.34');
    expect(formatCents(500)).toBe('$5.00');
    expect(formatCents(5)).toBe('$0.05');
    expect(formatCents(0)).toBe('$0.00');
  });

  it('can omit the symbol', () => {
    expect(formatCents(1234, { symbol: false })).toBe('12.34');
  });

  it('degrades safely on bad input', () => {
    expect(formatCents(null)).toBe('$0.00');
    expect(formatCents(undefined)).toBe('$0.00');
    expect(formatCents(Number.NaN)).toBe('$0.00');
  });
});

describe('centsToDollars', () => {
  it('converts for spreadsheet cells', () => {
    expect(centsToDollars(1234)).toBe(12.34);
    expect(centsToDollars(0)).toBe(0);
    expect(centsToDollars(null)).toBe(0);
  });
});

describe('sumCents', () => {
  it('totals a list without floating point drift', () => {
    // 0.1 + 0.2 in dollars is 0.30000000000000004; in cents it is exact.
    const items = Array.from({ length: 100 }, () => ({ costCents: 10 }));
    expect(sumCents(items)).toBe(1000);
  });

  it('ignores missing values', () => {
    expect(sumCents([{ costCents: 100 }, {}, { costCents: null }])).toBe(100);
  });

  it('accepts a custom accessor', () => {
    expect(sumCents([{ total: 250 }], (item) => item.total)).toBe(250);
  });

  it('returns zero for an empty list', () => {
    expect(sumCents([])).toBe(0);
  });
});
