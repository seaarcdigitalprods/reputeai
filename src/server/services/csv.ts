/**
 * Quotes a CSV cell and neutralizes spreadsheet formulas, including formulas
 * hidden behind leading whitespace.
 */
export function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = String(value ?? '');
  const firstNonWhitespace = raw.search(/\S/);
  const safe =
    firstNonWhitespace >= 0 &&
    ['=', '+', '-', '@'].includes(raw[firstNonWhitespace] ?? '')
      ? `${raw.slice(0, firstNonWhitespace)}'${raw.slice(firstNonWhitespace)}`
      : raw;
  return `"${safe.replaceAll('"', '""')}"`;
}
