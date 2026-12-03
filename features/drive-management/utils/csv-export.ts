const FORMULA_PREFIX_PATTERN = /^[\s]*[=+\-@\t\r]/;

/**
 * Escapes a single CSV value per RFC 4180 and prevents spreadsheet formula injection
 * (`=`, `+`, `-`, `@`, tab, carriage return — including leading whitespace).
 */
export function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return '""';
  let str = String(value);

  if (FORMULA_PREFIX_PATTERN.test(str)) {
    str = `'${str}`;
  }

  const escaped = str.replaceAll('"', '""');
  return `"${escaped}"`;
}

export function buildCsvDocument(
  headers: string[],
  rows: Array<Array<string | number | boolean | null | undefined>>
): string {
  const headerLine = headers.map(escapeCsvCell).join(',');
  const dataLines = rows.map((row) => row.map(escapeCsvCell).join(','));
  return [headerLine, ...dataLines].join('\r\n');
}
