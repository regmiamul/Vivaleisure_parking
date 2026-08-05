import { describe, it, expect } from 'vitest';
import { extractCost, extractDate, parseReceipt } from './ocr';

describe('extractCost', () => {
  // The regression this whole module exists for. The previous implementation
  // treated a leading 3 or 5 as a misread "$" and removed it.
  describe('does not strip leading digits from real amounts', () => {
    const cases = [
      ['Total paid $35.00', 3500],
      ['Total paid $52.00', 5200],
      ['TOTAL $30.50', 3050],
      ['Total: $55.00', 5500],
      ['Amount paid $5.00', 500],
      ['Total $3.20', 320],
      ['TOTAL PAID 35.00', 3500],
      ['Total $530.00', 53000],
    ];

    it.each(cases)('%s -> %i cents', (text, expected) => {
      expect(extractCost(text).cents).toBe(expected);
    });
  });

  it('prefers "total paid" over other amounts on the receipt', () => {
    const receipt = [
      'CITY PARKING',
      'Entry 09:15',
      'Exit  11:47',
      'Rate         $4.50/hr',
      'Subtotal     $9.00',
      'GST          $0.90',
      'Total paid   $9.90',
    ].join('\n');

    const result = extractCost(receipt);
    expect(result.cents).toBe(990);
    expect(result.confidence).toBe('high');
  });

  it('prefers a labelled total over a larger unlabelled number', () => {
    const receipt = ['Receipt No 4500.00', 'Total $12.00'].join('\n');
    expect(extractCost(receipt).cents).toBe(1200);
  });

  it('ignores clock times', () => {
    const receipt = ['Entry 09:15', 'Exit 11:47', 'Total $6.00'].join('\n');
    expect(extractCost(receipt).cents).toBe(600);
  });

  it('does not read a date as an amount', () => {
    expect(extractCost('Issued 15/03.24').cents).toBeNull();
  });

  it('skips identifier lines that contain decimal numbers', () => {
    const receipt = ['ABN 12.345.678', 'Bay 14.02', 'Total $8.00'].join('\n');
    expect(extractCost(receipt).cents).toBe(800);
  });

  it('handles comma thousands separators', () => {
    // A thousands separator implies >= $1,000, and $1,000.00 is the ceiling for
    // a single parking receipt, so this is the only in-range case.
    expect(extractCost('Total $1,000.00').cents).toBe(100_000);
  });

  it('parses an above-ceiling comma amount, then rejects it as implausible', () => {
    const result = extractCost('Total $1,234.50');
    expect(result.cents).toBeNull();
    expect(result.reason).toBe('no-plausible-amount');
    // The digits were read correctly; it is the range check that refused it.
    expect(result.candidates).toContainEqual(
      expect.objectContaining({ cents: 123_450 })
    );
  });

  it('handles a comma used as the decimal separator', () => {
    expect(extractCost('Total 12,50').cents).toBe(1250);
  });

  it('accepts common OCR misreads of the dollar sign without losing digits', () => {
    expect(extractCost('Total S35.00').cents).toBe(3500);
    expect(extractCost('Total §35.00').cents).toBe(3500);
  });

  it('rejects amounts beyond a plausible parking fee', () => {
    const result = extractCost('Total $99999.00');
    expect(result.cents).toBeNull();
    expect(result.reason).toBe('no-plausible-amount');
  });

  it('reports low confidence for a bare number with no context', () => {
    const result = extractCost('some text 7.50 more text');
    expect(result.cents).toBe(750);
    expect(result.confidence).toBe('low');
  });

  it('drops to medium when two different totals are found', () => {
    const result = extractCost('Total $5.00\nTotal $9.00');
    expect(result.confidence).toBe('medium');
  });

  it('returns null rather than guessing on empty input', () => {
    expect(extractCost('').cents).toBeNull();
    expect(extractCost(null).cents).toBeNull();
    expect(extractCost(undefined).cents).toBeNull();
  });

  it('takes the later total when a receipt repeats the same figure', () => {
    const receipt = ['Total 9.90', 'Thank you', 'Total paid 9.90'].join('\n');
    expect(extractCost(receipt).cents).toBe(990);
  });
});

describe('extractDate', () => {
  it('reads DD/MM/YY as day first', () => {
    expect(extractDate('Date: 15/03/24').iso).toBe('2024-03-15');
  });

  it('reads an unambiguous day above 12 correctly', () => {
    expect(extractDate('25/12/23').iso).toBe('2023-12-25');
  });

  it('flips to MM/DD when the second component cannot be a month', () => {
    expect(extractDate('03/25/24').iso).toBe('2024-03-25');
  });

  it('flags a genuinely ambiguous date', () => {
    const result = extractDate('05/03/24');
    expect(result.iso).toBe('2024-03-05');
    expect(result.ambiguous).toBe(true);
  });

  it('does not flag as ambiguous when both parts are equal', () => {
    expect(extractDate('05/05/24').ambiguous).toBe(false);
  });

  it('parses ISO dates', () => {
    expect(extractDate('2024-03-15').iso).toBe('2024-03-15');
  });

  it('parses textual months in either order', () => {
    expect(extractDate('15 Mar 2024').iso).toBe('2024-03-15');
    expect(extractDate('Mar 15 2024').iso).toBe('2024-03-15');
    expect(extractDate('15-MAR-24').iso).toBe('2024-03-15');
    expect(extractDate('15 September 2024').iso).toBe('2024-09-15');
  });

  it('rejects impossible calendar dates', () => {
    expect(extractDate('31/02/24').iso).toBeNull();
    expect(extractDate('32/01/24').iso).toBeNull();
    expect(extractDate('15/13/24').iso).toBeNull();
  });

  it('prefers a labelled date over a bare one', () => {
    const receipt = ['Printed 01/01/20', 'Transaction date: 15/03/24'].join('\n');
    expect(extractDate(receipt).iso).toBe('2024-03-15');
  });

  it('separates the date from a trailing time', () => {
    expect(extractDate('15/03/24 14:32:11').iso).toBe('2024-03-15');
  });

  it('resolves two-digit years into the current century', () => {
    expect(extractDate('15/03/24').iso).toBe('2024-03-15');
    expect(extractDate('15/03/99').iso).toBe('1999-03-15');
  });

  it('returns null when there is no date', () => {
    expect(extractDate('CITY PARKING\nThank you').iso).toBeNull();
    expect(extractDate('').iso).toBeNull();
  });
});

describe('parseReceipt', () => {
  const goodReceipt = [
    'SECURE PARKING',
    'Transaction date: 15/03/24',
    'Entry 09:15  Exit 11:47',
    'Total paid $9.90',
  ].join('\n');

  it('accepts a clean receipt without review', () => {
    const result = parseReceipt(goodReceipt, 88);
    expect(result.dateIso).toBe('2024-03-15');
    expect(result.costCents).toBe(990);
    expect(result.needsReview).toBe(false);
    expect(result.notes).toEqual([]);
  });

  it('flags for review when the OCR confidence is poor', () => {
    const result = parseReceipt(goodReceipt, 40);
    expect(result.needsReview).toBe(true);
    expect(result.notes.join(' ')).toMatch(/scanned poorly/i);
  });

  it('flags for review when the date is ambiguous', () => {
    const result = parseReceipt('Date 05/03/24\nTotal paid $9.90', 90);
    expect(result.needsReview).toBe(true);
    expect(result.notes.join(' ')).toMatch(/DD\/MM or MM\/DD/);
  });

  it('flags for review when nothing was found', () => {
    const result = parseReceipt('completely unreadable', 90);
    expect(result.needsReview).toBe(true);
    expect(result.dateIso).toBeNull();
    expect(result.costCents).toBeNull();
    expect(result.notes).toHaveLength(2);
  });

  it('distinguishes an out-of-range amount from a missing one', () => {
    const result = parseReceipt('Date 15/03/24\nTotal $99999.00', 90);
    expect(result.notes.join(' ')).toMatch(/out of range/i);
  });
});
