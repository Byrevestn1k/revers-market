import { describe, expect, it } from 'vitest';
import { categoryCsv, csvCell } from './category-csv.js';

describe('category CSV', () => {
  it('quotes delimiters, quotes, line breaks and dangerous spreadsheet formulas', () => {
    expect(csvCell('a,"b"\nc')).toBe('"a,""b""\nc"');
    for (const value of ['=1+1', ' +SUM(A1)', '@test', '-1', '\t=2']) expect(csvCell(value)).toBe(`"'${value}"`);
    expect(csvCell(null)).toBe('""');
    expect(csvCell(-5)).toBe('"-5"');
    const csv = categoryCsv([{ category: '=1+1', products: 2, requests: 1, unanswered: 1, answered: 0, withDeal: 0, sellers: 1, responseRate: 0, dealRate: 0 }]);
    expect(csv).toContain('"\'=1+1","2","1"');
  });
});
