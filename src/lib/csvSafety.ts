/**
 * Spreadsheet apps run a cell that starts with = + @ (or a tab / carriage return) as a formula.
 * A student could type such text into a survey answer or their name and have it run when an
 * admin opens the export. Papa.unparse puts a ' in front of any cell matching this pattern.
 * A plain negative number like -5 is left alone.
 */
export const CSV_FORMULA_PATTERN = /^[=+@\t\r]|^-(?![\d.]+$)/;

export function neutralizeCsvFormula(value: string): string {
  return CSV_FORMULA_PATTERN.test(value) ? `'${value}` : value;
}
