import {
  normalizeSprInput,
  parseSprValue,
  splitAcceptedAnswers,
} from './studentProducedResponse.ts';

export interface BuildSprHintInput {
  customHint?: string | null;
  promptText?: string | null;
  explanation?: string | null;
  correctChoice?: string | null;
  wrongResponse?: string | null;
}

const EPS = 1e-6;

function parseAcceptedNumericValues(correctChoice: string | null | undefined): {
  tokens: string[];
  values: number[];
} {
  const tokens = splitAcceptedAnswers(correctChoice);
  const tokenSet = new Set<string>();
  const values: number[] = [];

  for (const tok of tokens) {
    tokenSet.add(tok);
    const val = parseSprValue(tok);
    if (Number.isFinite(val)) {
      values.push(val);
      const canonical = String(val);
      tokenSet.add(canonical);
      if (Math.abs(val) > 0 && Math.abs(val) < 1) {
        tokenSet.add(canonical.replace(/^(-?)0\./, '$1.'));
      }
    }
  }

  return { tokens: Array.from(tokenSet), values };
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hasBalancedMathDelimiters(text: string): boolean {
  let dollarCount = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '$' && text[i - 1] !== '\\') {
      dollarCount += 1;
    }
  }
  if (dollarCount % 2 !== 0) return false;
  const openParen = (text.match(/\\\(/g) || []).length;
  const closeParen = (text.match(/\\\)/g) || []).length;
  if (openParen !== closeParen) return false;
  const openBracket = (text.match(/\\\[/g) || []).length;
  const closeBracket = (text.match(/\\\]/g) || []).length;
  return openBracket === closeBracket;
}

/**
 * Checks whether a candidate hint snippet might leak any accepted answer token,
 * including LaTeX fractions (\frac{a}{b}) or numeric equivalents.
 */
function containsAcceptedAnswer(
  snippet: string,
  correctChoice: string | null | undefined
): boolean {
  const { tokens, values } = parseAcceptedNumericValues(correctChoice);
  if (tokens.length === 0 && values.length === 0) return false;

  const trimmed = snippet.trim();
  if (!trimmed) return false;

  // Detect \frac{num}{den} / \dfrac{num}{den} / \tfrac{num}{den}
  const latexFracRe = /\\d?t?frac\{\s*(-?\d+(?:\.\d+)?)\s*\}\{\s*(-?\d+(?:\.\d+)?)\s*\}/g;
  let match: RegExpExecArray | null;
  while ((match = latexFracRe.exec(trimmed)) !== null) {
    const num = Number(match[1]);
    const den = Number(match[2]);
    if (Number.isFinite(num) && Number.isFinite(den) && den !== 0) {
      const fracVal = num / den;
      if (values.some((v) => Math.abs(v - fracVal) < 1e-6)) {
        return true;
      }
    }
  }

  // Detect any numeric or fraction token in plain text (treat trailing sentence "." as punctuation)
  const numTokenRe = /(?:^|[^0-9./-])(-?(?:\d+\/\d+|\d*\.\d+|\d+))(?=$|[^0-9./]|\.(?!\d))/g;
  while ((match = numTokenRe.exec(trimmed)) !== null) {
    const raw = match[1];
    const parsed = parseSprValue(raw);
    if (Number.isFinite(parsed) && values.some((v) => Math.abs(v - parsed) < 1e-7)) {
      return true;
    }
  }

  for (const tok of tokens) {
    const re = new RegExp(`(^|[^0-9./-])${escapeRegex(tok)}($|[^0-9./]|\\.(?!\\d))`);
    if (re.test(trimmed)) return true;
  }

  return false;
}

/**
 * Detects common numeric/grid-in traps on an incorrect student response without ever spoiling
 * the accepted answer.
 */
export function detectSprMistakeHint(
  wrongResponse: string | null | undefined,
  correctChoice: string | null | undefined,
  promptText?: string | null
): string | null {
  const resp = normalizeSprInput(wrongResponse ?? '');
  if (!resp) return null;
  const respVal = parseSprValue(resp);
  if (!Number.isFinite(respVal)) return null;

  const { values } = parseAcceptedNumericValues(correctChoice);
  if (values.length === 0) return null;

  const promptLower = (promptText ?? '').toLowerCase();

  for (const accVal of values) {
    // Sign flip
    if (Math.abs(accVal) > 1e-9 && Math.abs(respVal + accVal) < EPS) {
      return 'Check the sign of your answer — it looks like a positive/negative sign flip. Re-check the order of subtraction or any negative coefficients.';
    }

    // Reciprocal
    if (
      Math.abs(accVal - 1) > 1e-5 &&
      Math.abs(accVal + 1) > 1e-5 &&
      Math.abs(respVal * accVal - 1) < 1e-5
    ) {
      return 'Your value appears to be inverted (a reciprocal). Double-check which quantity goes in the numerator and which goes in the denominator.';
    }

    // Percent / decimal factor of 100 mismatch
    if (Math.abs(accVal) > 1e-9 && Math.abs(respVal - accVal * 100) < 1e-4) {
      return 'You may be off by a factor of 100 — check whether the question asks for a decimal/proportion instead of a percentage.';
    }
    if (Math.abs(accVal) > 1e-9 && Math.abs(respVal * 100 - accVal) < 1e-4) {
      return 'You may be off by a factor of 100 — check whether the question asks for a percentage (or scaled value) instead of a decimal.';
    }

    // Circle radius vs diameter factor of 2
    if (
      /\b(radius|diameter|circle)\b/.test(promptLower) &&
      Math.abs(accVal) > 1e-9 &&
      (Math.abs(respVal - accVal * 2) < EPS || Math.abs(respVal * 2 - accVal) < EPS)
    ) {
      return 'Double-check whether the question asks for the radius or the diameter (remember diameter = 2 × radius).';
    }

    // Non-terminating decimal rounding/truncation trap
    if (resp.includes('.') && !resp.includes('/')) {
      const maxLen = resp.startsWith('-') ? 6 : 5;
      if (resp.length < maxLen && Math.abs(respVal - accVal) <= 0.025) {
        return 'Very close — if your decimal repeats or continues past the box, fill all 5 answer characters (or enter the exact simplified fraction) without rounding early.';
      }
    }
  }

  return null;
}

function stripLeadingStepLabel(text: string): string {
  return text.replace(/^(?:step\s*\d+\s*[:.)-]?\s*|hint\s*[:.)-]?\s*)/i, '').trim();
}

function stripConclusionTail(sentence: string): string {
  const cleaned = sentence
    .replace(
      /(?:,\s*(?:so|therefore|thus|which\s+gives|giving|yielding)\b.*|\s+(?:to\s+get|to\s+find|which\s+yields|which\s+gives)\b.*)$/i,
      ''
    )
    .trim();
  if (!cleaned) return '';
  return /[.!?]$/.test(cleaned) ? cleaned : `${cleaned}.`;
}

/**
 * Extracts a safe first-step/method clue from an existing explanation without leaking any
 * accepted answer.
 */
export function extractSafeMethodClue(
  explanation: string | null | undefined,
  correctChoice: string | null | undefined
): string | null {
  const raw = (explanation ?? '').trim();
  if (!raw) return null;

  // Split by newlines or sentence breaks cleanly while trying not to break inside decimals (e.g. 3.5)
  const rawSegments = raw
    .split(/\r?\n+|(?<=[.!?])\s+(?=[A-Z0-9\\$(])/)
    .map((s) => stripLeadingStepLabel(s))
    .filter((s) => s.length >= 12);

  for (const seg of rawSegments) {
    if (
      /\b(?:correct answer|final answer|answer is|correct choice|accepted answer)\b/i.test(seg)
    ) {
      continue;
    }

    if (!containsAcceptedAnswer(seg, correctChoice) && hasBalancedMathDelimiters(seg)) {
      return seg.length > 220 ? `${seg.slice(0, 217).trimEnd()}...` : seg;
    }

    // Try stripping the concluding clause (e.g., "Divide both sides of 2x = 1 by 2 to get x = 1/2.")
    const stripped = stripConclusionTail(seg);
    if (
      stripped.length >= 16 &&
      stripped !== seg &&
      !containsAcceptedAnswer(stripped, correctChoice) &&
      hasBalancedMathDelimiters(stripped)
    ) {
      return stripped.length > 220 ? `${stripped.slice(0, 217).trimEnd()}...` : stripped;
    }
  }

  return null;
}

function buildTopicNudgeFromPrompt(promptText: string | null | undefined): string {
  const p = (promptText ?? '').toLowerCase();
  if (/\b(system|equations)\b/.test(p)) {
    return 'Try elimination or substitution to combine the equations, and double-check which variable or expression the question asks for.';
  }
  if (/\b(slope|y-intercept|x-intercept|parallel|perpendicular|line)\b/.test(p)) {
    return 'Write the linear equation in slope-intercept form ($y = mx + b$) or use the slope formula between two points, then solve for the target quantity.';
  }
  if (/\b(quadratic|parabola|vertex|minimum|maximum|discriminant|roots?|solutions?)\b/.test(p)) {
    return 'Check whether factoring, completing the square, the vertex formula ($x = -b/(2a)$), or the discriminant gives the quantity asked for.';
  }
  if (/\b(percent|percentage|discount|increase|decrease|tax|tip)\b/.test(p)) {
    return 'Convert percentages to decimals carefully and double-check which value is the starting base (denominator).';
  }
  if (/\b(triangle|angle|area|perimeter|volume|circle|radius|diameter|arc|radian)\b/.test(p)) {
    return 'Sketch or label the geometric relationships first, write down the relevant formula, and check whether the question asks for a radius, diameter, angle, or total.';
  }
  if (/\b(mean|median|average|range|probability|ratio|proportion)\b/.test(p)) {
    return 'Track the total count and target subset carefully (for averages, remember $\\text{sum} = \\text{mean} \\times \\text{count}$).';
  }
  return 'Set up an equation from the given relationships and solve step by step. Remember SAT grid-in answers cannot include commas, units, or mixed numbers.';
}

/**
 * Produces a non-spoiling hint for a student-produced response question.
 * Prioritizes an admin-authored custom hint, adds specific numeric/format trap diagnostics
 * when a wrong response was entered, and falls back to a safe method clue from the explanation.
 */
export function buildSprHint({
  customHint,
  promptText,
  explanation,
  correctChoice,
  wrongResponse,
}: BuildSprHintInput): string {
  const trimmedCustom = (customHint ?? '').trim();
  const mistakeHint = detectSprMistakeHint(wrongResponse, correctChoice, promptText);

  if (trimmedCustom) {
    if (mistakeHint) {
      return `${mistakeHint} ${trimmedCustom}`;
    }
    return trimmedCustom;
  }

  const methodClue = extractSafeMethodClue(explanation, correctChoice);
  if (mistakeHint) {
    return methodClue ? `${mistakeHint} Hint: ${methodClue}` : mistakeHint;
  }

  if (methodClue) {
    return methodClue;
  }

  return buildTopicNudgeFromPrompt(promptText);
}
