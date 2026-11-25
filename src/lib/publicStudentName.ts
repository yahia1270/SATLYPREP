/**
 * Public score posts show at most a first name and last initial ("Ahmed H."), never a full name.
 * Returns an error message, or null when the name is acceptable.
 */
export function checkPublicStudentName(raw: string): string | null {
  const name = raw.trim();
  if (!name) return null; // a generic label is used
  const words = name.split(/\s+/);
  if (words.length > 2) {
    return 'Use only a first name and last initial (e.g. "Ahmed H.") — never the student’s full name.';
  }
  if (words.length === 2 && words[1].replace(/\./g, '').length > 1) {
    return 'Shorten the last name to an initial (e.g. "Ahmed H.") so the full name isn’t published.';
  }
  return null;
}
