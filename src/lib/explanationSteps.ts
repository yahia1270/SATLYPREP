export interface ExplanationPayload {
  explanation: string;
  explanationSteps: string[];
  totalExplanationSteps: number;
  explanationStepsLocked: boolean;
}

const ABBREVIATIONS = new Set([
  'e.g.',
  'i.e.',
  'vs.',
  'etc.',
  'approx.',
  'fig.',
  'eq.',
  'no.',
  'dr.',
  'mr.',
  'mrs.',
  'ms.',
  'prof.',
  'inc.',
  'ltd.',
  'st.',
  'u.s.',
  'a.m.',
  'p.m.',
]);

function isEscaped(str: string, idx: number): boolean {
  let slashes = 0;
  for (let j = idx - 1; j >= 0 && str[j] === '\\'; j--) slashes++;
  return slashes % 2 === 1;
}

/**
 * Splits text by line boundaries while never breaking inside $$...$$, \[...\], or \begin{...}...\end{...}.
 */
function splitOutsideDisplayMath(text: string, doubleNewlineOnly: boolean): string[] {
  const chunks: string[] = [];
  let start = 0;
  let i = 0;
  let inDollarDisplay = false;
  let inBracketDisplay = false;
  let envDepth = 0;

  while (i < text.length) {
    if (!inBracketDisplay && envDepth === 0 && text.startsWith('$$', i) && !isEscaped(text, i)) {
      inDollarDisplay = !inDollarDisplay;
      i += 2;
      continue;
    }
    if (!inDollarDisplay && envDepth === 0) {
      if (!inBracketDisplay && text.startsWith('\\[', i) && !isEscaped(text, i)) {
        inBracketDisplay = true;
        i += 2;
        continue;
      }
      if (inBracketDisplay && text.startsWith('\\]', i) && !isEscaped(text, i)) {
        inBracketDisplay = false;
        i += 2;
        continue;
      }
    }
    if (!inDollarDisplay && !inBracketDisplay && text.startsWith('\\begin{', i) && !isEscaped(text, i)) {
      envDepth++;
      i += 7;
      continue;
    }
    if (!inDollarDisplay && !inBracketDisplay && envDepth > 0 && text.startsWith('\\end{', i) && !isEscaped(text, i)) {
      envDepth--;
      i += 5;
      continue;
    }

    const inDisplay = inDollarDisplay || inBracketDisplay || envDepth > 0;
    if (!inDisplay && text[i] === '\n') {
      if (doubleNewlineOnly) {
        if (text[i + 1] === '\n') {
          const piece = text.slice(start, i).trim();
          if (piece) chunks.push(piece);
          let j = i + 2;
          while (j < text.length && text[j] === '\n') j++;
          start = j;
          i = j;
          continue;
        }
      } else {
        const piece = text.slice(start, i).trim();
        if (piece) chunks.push(piece);
        start = i + 1;
        i++;
        continue;
      }
    }
    i++;
  }

  const tail = text.slice(start).trim();
  if (tail) chunks.push(tail);
  return chunks;
}

/**
 * Splits prose into sentences while respecting inline/display LaTeX, decimals, parentheses, and abbreviations.
 */
function splitSentencesMathAware(text: string): string[] {
  const sentences: string[] = [];
  let start = 0;
  let i = 0;
  let inDollarDisplay = false;
  let inInlineDollar = false;
  let inBracketDisplay = false;
  let inParenInline = false;
  let envDepth = 0;
  let parenDepth = 0;

  while (i < text.length) {
    if (!inInlineDollar && !inBracketDisplay && !inParenInline && envDepth === 0 && text.startsWith('$$', i) && !isEscaped(text, i)) {
      inDollarDisplay = !inDollarDisplay;
      i += 2;
      continue;
    }
    if (!inDollarDisplay && !inBracketDisplay && !inParenInline && envDepth === 0 && text[i] === '$' && !isEscaped(text, i)) {
      inInlineDollar = !inInlineDollar;
      i++;
      continue;
    }
    if (!inDollarDisplay && !inInlineDollar && !inParenInline && envDepth === 0) {
      if (!inBracketDisplay && text.startsWith('\\[', i) && !isEscaped(text, i)) {
        inBracketDisplay = true;
        i += 2;
        continue;
      }
      if (inBracketDisplay && text.startsWith('\\]', i) && !isEscaped(text, i)) {
        inBracketDisplay = false;
        i += 2;
        continue;
      }
    }
    if (!inDollarDisplay && !inInlineDollar && !inBracketDisplay && envDepth === 0) {
      if (!inParenInline && text.startsWith('\\(', i) && !isEscaped(text, i)) {
        inParenInline = true;
        i += 2;
        continue;
      }
      if (inParenInline && text.startsWith('\\)', i) && !isEscaped(text, i)) {
        inParenInline = false;
        i += 2;
        continue;
      }
    }
    if (!inDollarDisplay && !inInlineDollar && !inBracketDisplay && !inParenInline) {
      if (text.startsWith('\\begin{', i) && !isEscaped(text, i)) {
        envDepth++;
        i += 7;
        continue;
      }
      if (envDepth > 0 && text.startsWith('\\end{', i) && !isEscaped(text, i)) {
        envDepth--;
        i += 5;
        continue;
      }
    }

    const inMath = inDollarDisplay || inInlineDollar || inBracketDisplay || inParenInline || envDepth > 0;
    if (!inMath) {
      if (text[i] === '(') parenDepth++;
      else if (text[i] === ')' && parenDepth > 0) parenDepth--;

      if (parenDepth === 0 && (text[i] === '.' || text[i] === '!' || text[i] === '?')) {
        // Ignore decimals like 3.14
        if (text[i] === '.' && i > 0 && /\d/.test(text[i - 1]) && i + 1 < text.length && /\d/.test(text[i + 1])) {
          i++;
          continue;
        }
        // Ignore ellipses
        if (text[i] === '.' && (text[i + 1] === '.' || (i > 0 && text[i - 1] === '.'))) {
          i++;
          continue;
        }
        // Ignore common abbreviations
        if (text[i] === '.') {
          const prefixWindow = text.slice(Math.max(0, i - 10), i + 1).toLowerCase();
          const matchedAbbr = Array.from(ABBREVIATIONS).some((abbr) => prefixWindow.endsWith(abbr));
          if (matchedAbbr) {
            i++;
            continue;
          }
        }

        const rest = text.slice(i + 1);
        const wsMatch = rest.match(/^(\s+)(?=[A-Z0-9"“'(\\$\\[])/);
        if (wsMatch) {
          const piece = text.slice(start, i + 1).trim();
          if (piece) sentences.push(piece);
          start = i + 1 + wsMatch[1].length;
          i = start;
          continue;
        }
      }
    }
    i++;
  }

  const tail = text.slice(start).trim();
  if (tail) sentences.push(tail);
  return sentences;
}

/**
 * Splits a single long sentence at semicolon boundaries outside math mode if clauses are substantial.
 */
function splitSemicolonsMathAware(text: string): string[] {
  const parts: string[] = [];
  let start = 0;
  let i = 0;
  let inDollar = false;
  let inBracket = false;
  let inParen = false;
  let parenDepth = 0;

  while (i < text.length) {
    if (text[i] === '$' && !isEscaped(text, i)) {
      if (text.startsWith('$$', i)) {
        inDollar = !inDollar;
        i += 2;
        continue;
      }
      inDollar = !inDollar;
      i++;
      continue;
    }
    if (text.startsWith('\\[', i) && !isEscaped(text, i)) {
      inBracket = true;
      i += 2;
      continue;
    }
    if (inBracket && text.startsWith('\\]', i) && !isEscaped(text, i)) {
      inBracket = false;
      i += 2;
      continue;
    }
    if (text.startsWith('\\(', i) && !isEscaped(text, i)) {
      inParen = true;
      i += 2;
      continue;
    }
    if (inParen && text.startsWith('\\)', i) && !isEscaped(text, i)) {
      inParen = false;
      i += 2;
      continue;
    }

    if (!inDollar && !inBracket && !inParen) {
      if (text[i] === '(') parenDepth++;
      else if (text[i] === ')' && parenDepth > 0) parenDepth--;
      else if (parenDepth === 0 && text[i] === ';' && /\s/.test(text[i + 1] || '')) {
        const piece = text.slice(start, i).trim();
        if (piece) parts.push(piece);
        start = i + 1;
      }
    }
    i++;
  }

  const tail = text.slice(start).trim();
  if (tail) parts.push(tail);
  return parts;
}

function groupStepsToCap(steps: string[], maxSteps = 5): string[] {
  if (steps.length <= maxSteps) return steps;
  const grouped: string[] = [];
  const perGroup = Math.ceil(steps.length / maxSteps);
  for (let i = 0; i < steps.length; i += perGroup) {
    grouped.push(steps.slice(i, i + perGroup).join(' '));
  }
  return grouped;
}

/**
 * A step that does nothing ("Divide by 1", "Subtract 0", "Multiply both sides by $1$", "Add 0").
 * Template-generated explanations sometimes include these; they add noise and no information.
 */
const NUM = (n: string) => `\\$?\\s*${n}\\s*\\$?`;
const LEAD = '^\\s*(?:(?:then|next|now|finally)[,\\s]+)?';
const TAIL = '\\s*[.:;!]?\\s*$';
/** "Divide by 1", "Multiply both sides of the equation by $1$." */
const NO_OP_SCALE_RE = new RegExp(
  `${LEAD}(?:divide|multiply)(?:\\s+both\\s+sides)?(?:\\s+of\\s+the\\s+equation)?\\s+by\\s*${NUM('1')}${TAIL}`,
  'i'
);
/** "Subtract 0", "Add $0$ to both sides." */
const NO_OP_SHIFT_RE = new RegExp(
  `${LEAD}(?:subtract|add)\\s*${NUM('0')}(?:\\s+(?:from|to)\\s+both\\s+sides)?${TAIL}`,
  'i'
);

export function isNoOpExplanationStep(step: string): boolean {
  const plain = step
    .replace(/\*\*/g, '')
    .replace(/^\s*step\s*\d+\s*[:.\-–—]\s*/i, '')
    .trim();
  return NO_OP_SCALE_RE.test(plain) || NO_OP_SHIFT_RE.test(plain);
}

/** Removes whole sentences/lines that are no-op steps from an explanation before saving. */
export function stripNoOpExplanationSteps(text: string): string {
  return text
    .split('\n')
    .map((line) =>
      line
        .split(/(?<=[.!?])\s+(?=[A-Z])/)
        .filter((sentence) => !isNoOpExplanationStep(sentence))
        .join(' ')
    )
    .filter((line, idx, arr) => line.trim() !== '' || (idx > 0 && arr[idx - 1].trim() !== ''))
    .join('\n')
    .trim();
}

export function parseExplanationSteps(raw: string | null | undefined): string[] {
  const steps = parseExplanationStepsRaw(raw);
  const meaningful = steps.filter((step) => !isNoOpExplanationStep(step));
  return meaningful.length > 0 ? meaningful : steps;
}

function parseExplanationStepsRaw(raw: string | null | undefined): string[] {
  const normalized = (raw || '').replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  // 1. Explicit "Step N:" / "**Step N**:" / "### Step N" markers
  const stepMarkerRe = /(?:^|\n)\s*(?:#{1,4}\s*)?(?:\*\*)?Step\s+\d+(?:\*\*)?\s*(?:[:.\-–—]|(?=\n))\s*/gi;
  const stepMatches = Array.from(normalized.matchAll(stepMarkerRe));
  if (stepMatches.length >= 2) {
    const steps: string[] = [];
    const firstIdx = stepMatches[0].index ?? 0;
    const preamble = normalized.slice(0, firstIdx).trim();
    for (let idx = 0; idx < stepMatches.length; idx++) {
      const m = stepMatches[idx];
      const bodyStart = (m.index ?? 0) + m[0].length;
      const bodyEnd = idx + 1 < stepMatches.length ? (stepMatches[idx + 1].index ?? normalized.length) : normalized.length;
      let body = normalized.slice(bodyStart, bodyEnd).trim();
      if (idx === 0 && preamble) {
        body = `${preamble}\n\n${body}`;
      }
      if (body) steps.push(body);
    }
    if (steps.length >= 2) return steps;
  }

  // 2. Explicit numbered list items ("1. ...", "2. ..." or "1) ...", "2) ...") at start of lines
  const numberedRe = /(?:^|\n)\s*(\d+)[.)]\s+/g;
  const numMatches = Array.from(normalized.matchAll(numberedRe));
  if (numMatches.length >= 2 && Number(numMatches[0][1]) === 1) {
    const steps: string[] = [];
    const firstIdx = numMatches[0].index ?? 0;
    const preamble = normalized.slice(0, firstIdx).trim();
    for (let idx = 0; idx < numMatches.length; idx++) {
      const m = numMatches[idx];
      const bodyStart = (m.index ?? 0) + m[0].length;
      const bodyEnd = idx + 1 < numMatches.length ? (numMatches[idx + 1].index ?? normalized.length) : normalized.length;
      let body = normalized.slice(bodyStart, bodyEnd).trim();
      if (idx === 0 && preamble) {
        body = `${preamble}\n\n${body}`;
      }
      if (body) steps.push(body);
    }
    if (steps.length >= 2) return steps;
  }

  // 3. Multi-paragraph (blank line) or multi-line splitting outside display math
  const paragraphs = splitOutsideDisplayMath(normalized, true);
  if (paragraphs.length >= 2) {
    return paragraphs;
  }
  const lines = splitOutsideDisplayMath(normalized, false);
  if (lines.length >= 2) {
    return lines;
  }

  // 4. Sentence-based step splitting outside math mode
  const sentences = splitSentencesMathAware(normalized);
  if (sentences.length >= 2) {
    return groupStepsToCap(sentences, 5);
  }

  // 5. Fallback semicolon splitting for single long sentences
  if (normalized.length > 80) {
    const clauses = splitSemicolonsMathAware(normalized);
    if (clauses.length >= 2 && clauses.every((c) => c.length >= 20)) {
      return clauses;
    }
  }

  return [normalized];
}

export function formatExplanationPayload(
  raw: string | null | undefined,
  canViewAllSteps: boolean
): ExplanationPayload {
  const steps = parseExplanationSteps(raw);
  if (steps.length === 0) {
    return {
      explanation: '',
      explanationSteps: [],
      totalExplanationSteps: 0,
      explanationStepsLocked: false,
    };
  }

  const locked = steps.length > 1 && !canViewAllSteps;
  if (locked) {
    return {
      explanation: steps[0],
      explanationSteps: [steps[0]],
      totalExplanationSteps: steps.length,
      explanationStepsLocked: true,
    };
  }

  return {
    explanation: (raw || '').trim() || steps.join('\n\n'),
    explanationSteps: steps,
    totalExplanationSteps: steps.length,
    explanationStepsLocked: false,
  };
}
