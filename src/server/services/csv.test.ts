import { describe, expect, it } from 'vitest';

import { escapeCsvCell } from '@/server/services/csv';

describe('escapeCsvCell', () => {
  it.each(['=SUM(A1:A2)', '+1+1', '-42', '@SUM(A1:A2)', '  =SUM(A1:A2)'])(
    'neutralizes formula-like cell %s',
    (value) => {
      expect(escapeCsvCell(value)).toContain("'");
      expect(escapeCsvCell(value)).toMatch(/^"/);
    },
  );

  it('keeps ordinary cells intact and escapes quotes', () => {
    expect(escapeCsvCell('Evergreen "Home"')).toBe('"Evergreen ""Home"""');
    expect(escapeCsvCell(3.99)).toBe('"3.99"');
  });
});
