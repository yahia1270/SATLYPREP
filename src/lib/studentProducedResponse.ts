/**
 * Digital SAT "student-produced response" (grid-in) support, shared by client and server.
 *
 * Storage: for questions with questionType === 'student_produced_response', every accepted
 * answer is stored in `questions.correct_choice`, separated by "|" (e.g. "1/2|0.5"). There are no
 * answer_choices rows. Equivalent forms (".5", "0.5", "1/2", "2/4") are accepted automatically,
 * so admins usually only need to enter one form.
 *
 * Entry rules (mirroring the official grid-in directions):
 *  - Up to 5 characters for a positive answer, up to 6 for a negative one (the "-" counts).
 *  - Digits, at most one ".", at most one "/", and an optional leading "-".
 *  - No mixed numbers ("3 1/2" must be entered as 7/2 or 3.5), no commas, %, $ or units.
 *  - A decimal that doesn't fit may be truncated or rounded, but must use all available space
 *    (e.g. 2/3 → .6666, .6667, 0.666 or 0.667 — but not .66 or 0.67).
 */

export const SPR_QUESTION_TYPE = 'student_produced_response';
export const SPR_ANSWER_SEPARATOR = '|';

export function isSprQuestionType(questionType: string | null | undefined): boolean {
  return questionType === SPR_QUESTION_TYPE;
}

export function normalizeSprInput(raw: string): string {
  return String(raw ?? '')
    .trim()
    .replace(/[−‒–—]/g, '-') // unicode minus/dashes → "-"
    .replace(/\s+/g, '');
}

export interface SprValidation {
  ok: boolean;
  error?: string;
}

/** Validates what a student typed, using SAT grid-in entry rules. */
export function validateSprResponse(raw: string): SprValidation {
  const v = normalizeSprInput(raw);
  if (!v) return { ok: false, error: 'Enter an answer.' };
  if (/[,%$]/.test(v)) return { ok: false, error: 'Don’t use commas, %, $ or units.' };
  if (!/^-?(\d+(\.\d*)?|\.\d+|\d+\/\d+)$/.test(v)) {
    return {
      ok: false,
      error: 'Use digits with an optional "-", one decimal point or one fraction bar (e.g. 3.5 or 7/2).',
    };
  }
  if ((v.match(/\//g) || []).length > 1 || (v.match(/\./g) || []).length > 1) {
    return { ok: false, error: 'Use only one decimal point or fraction bar.' };
  }
  const maxLen = v.startsWith('-') ? 6 : 5;
  if (v.length > maxLen) {
    return {
      ok: false,
      error: `Answers can be at most ${maxLen} characters${v.startsWith('-') ? ' including the minus sign' : ''}.`,
    };
  }
  if (!/\d/.test(v)) return { ok: false, error: 'Enter a number.' };
  if (v.includes('/')) {
    const [, den] = v.replace('-', '').split('/');
    if (Number(den) === 0) return { ok: false, error: 'The denominator can’t be zero.' };
  }
  return { ok: true };
}

/** Parses a grid-in value to a number (NaN if invalid). */
export function parseSprValue(raw: string): number {
  const v = normalizeSprInput(raw);
  if (!v) return NaN;
  if (v.includes('/')) {
    const neg = v.startsWith('-');
    const [n, d] = v.replace(/^-/, '').split('/');
    const num = Number(n);
    const den = Number(d);
    if (!Number.isFinite(num) || !Number.isFinite(den) || den === 0) return NaN;
    return (neg ? -1 : 1) * (num / den);
  }
  if (!/^-?\d*\.?\d*$/.test(v) || v === '-' || v === '.' || v === '-.') return NaN;
  return Number(v);
}

export function splitAcceptedAnswers(stored: string | null | undefined): string[] {
  return String(stored ?? '')
    .split(SPR_ANSWER_SEPARATOR)
    .map((a) => normalizeSprInput(a))
    .filter(Boolean);
}

export function joinAcceptedAnswers(answers: string[]): string {
  return answers
    .map((a) => normalizeSprInput(a))
    .filter(Boolean)
    .join(SPR_ANSWER_SEPARATOR);
}

/** Human-readable list of accepted answers ("1/2 or 0.5"). */
export function formatAcceptedAnswers(stored: string | null | undefined): string {
  return splitAcceptedAnswers(stored).join(' or ');
}

const EPS = 1e-9;

function truncateTo(value: number, places: number): number {
  const f = 10 ** places;
  return Math.trunc(value * f) / f;
}
function roundTo(value: number, places: number): number {
  const f = 10 ** places;
  return Math.round(value * f) / f;
}

/**
 * True if the student's response matches any accepted answer, counting equivalent forms.
 * A decimal response to a non-terminating value is accepted when it fills all available space
 * and equals the truncated or rounded value.
 */
export function isSprResponseCorrect(response: string, acceptedStored: string | null | undefined): boolean {
  if (!validateSprResponse(response).ok) return false;
  const resp = normalizeSprInput(response);
  const respVal = parseSprValue(resp);
  if (!Number.isFinite(respVal)) return false;

  for (const accepted of splitAcceptedAnswers(acceptedStored)) {
    if (accepted === resp) return true;
    const accVal = parseSprValue(accepted);
    if (!Number.isFinite(accVal)) continue;
    if (Math.abs(accVal - respVal) < EPS) return true;

    // Truncated/rounded decimals are accepted only when they fill the answer space.
    if (resp.includes('.') && !resp.includes('/')) {
      const maxLen = resp.startsWith('-') ? 6 : 5;
      if (resp.length === maxLen) {
        const places = resp.length - resp.indexOf('.') - 1;
        if (
          Math.abs(truncateTo(accVal, places) - respVal) < EPS ||
          Math.abs(roundTo(accVal, places) - respVal) < EPS
        ) {
          return true;
        }
      }
    }
  }
  return false;
}

/**
 * Grades any question. Multiple-choice compares the letter; grid-in uses SAT equivalence rules.
 */
export function isQuestionResponseCorrect(
  question: { questionType?: string | null; correctChoice: string },
  response: string | null | undefined
): boolean {
  if (response === null || response === undefined || response === '') return false;
  if (isSprQuestionType(question.questionType)) {
    return isSprResponseCorrect(response, question.correctChoice);
  }
  return question.correctChoice === response;
}

/** Validates the accepted answers an admin enters (each must be a valid grid-in entry). */
export function validateAcceptedAnswers(answers: string[]): SprValidation {
  const clean = answers.map((a) => normalizeSprInput(a)).filter(Boolean);
  if (clean.length === 0) return { ok: false, error: 'Add at least one accepted answer.' };
  for (const a of clean) {
    const v = validateSprResponse(a);
    if (!v.ok) return { ok: false, error: `Accepted answer "${a}": ${v.error}` };
  }
  return { ok: true };
}

/** zod-friendly check for a submitted response: an A–D letter or a grid-in entry. */
export function isPlausibleSubmittedResponse(value: string): boolean {
  if (/^[ABCD]$/.test(value)) return true;
  return validateSprResponse(value).ok;
}
