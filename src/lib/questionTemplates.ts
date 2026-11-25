/**
 * Near-duplicate ("templated") question detection.
 *
 * Many generated questions are identical except for the numbers they use, e.g.
 * "f(x) = 3(2)^x ... f(4) = ?" vs "f(x) = 5(3)^x ... f(2) = ?". We normalise a prompt by
 * stripping LaTeX/markup noise, replacing every number with "#" and collapsing whitespace.
 * Two questions with the same key belong to the same template group.
 */
export function questionTemplateKey(
  promptText: string | null | undefined,
  passageText?: string | null
): string {
  const raw = `${passageText ?? ''} ${promptText ?? ''}`;
  return raw
    .toLowerCase()
    .replace(/\\(?:frac|dfrac|tfrac|sqrt|cdot|times|left|right|text|mathrm)\b/g, ' ')
    .replace(/[$\\{}]/g, ' ')
    // numbers (incl. decimals, thousands separators, negatives) -> #
    .replace(/-?\d[\d,]*(?:\.\d+)?/g, '#')
    // collapse repeated placeholders like "# / #" or "#^#" into a single token sequence
    .replace(/#(\s*[/^.]\s*#)+/g, '#')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 400);
}

/**
 * Re-orders a list of candidate questions so that at most one question from each template group
 * appears before any template repeats. Returns the first `limit` items. Questions whose template
 * group is already in `usedKeys` are pushed to the back.
 */
export function pickDistinctTemplates<T extends { promptText: string; passageText?: string | null }>(
  candidates: T[],
  limit: number,
  usedKeys: Set<string> = new Set()
): T[] {
  const picked: T[] = [];
  const deferred: T[] = [];
  const seen = new Set(usedKeys);
  for (const q of candidates) {
    if (picked.length >= limit) break;
    const key = questionTemplateKey(q.promptText, q.passageText);
    if (seen.has(key)) {
      deferred.push(q);
      continue;
    }
    seen.add(key);
    picked.push(q);
  }
  for (const q of deferred) {
    if (picked.length >= limit) break;
    picked.push(q);
  }
  return picked;
}
