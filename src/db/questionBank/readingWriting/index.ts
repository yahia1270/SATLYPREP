import { DIGITAL_SAT_CURRICULUM } from '../../curriculum.ts';
import { crossTextConnections, textStructureAndPurpose, wordsInContext } from './craftAndStructure.ts';
import { rhetoricalSynthesis, transitions } from './expressionOfIdeas.ts';
import { centralIdeasAndDetails, commandOfEvidence, inferences } from './informationAndIdeas.ts';
import { boundaries, formStructureAndSense } from './standardEnglishConventions.ts';
import { GENERATED_QUESTIONS } from './generated/index.ts';
import type { RWImportRow, RWTopicBank } from './types.ts';

export * from './types.ts';

/** Ordered to mirror the curriculum (domain sortOrder, then topic sortOrder). */
const HANDWRITTEN_BANK: RWTopicBank[] = [
  crossTextConnections,
  textStructureAndPurpose,
  wordsInContext,
  rhetoricalSynthesis,
  transitions,
  centralIdeasAndDetails,
  commandOfEvidence,
  inferences,
  boundaries,
  formStructureAndSense,
];

/** Hand-written seed questions plus every generated chunk, sorted by question number. */
export const READING_WRITING_BANK: RWTopicBank[] = HANDWRITTEN_BANK.map((bank) => ({
  ...bank,
  questions: [...bank.questions, ...(GENERATED_QUESTIONS[bank.topicSlug] ?? [])].sort((a, b) => a.n - b.n),
}));

export const RW_SOURCE_INFO = 'SATLY Original • Reading & Writing QB';
const LABELS = ['A', 'B', 'C', 'D'] as const;

export function formatExplanation(steps: string[]): string {
  return steps.map((s, i) => `Step ${i + 1}: ${s.trim()}`).join('\n\n');
}

export function buildCode(bank: RWTopicBank, n: number): string {
  return `${bank.codePrefix}-${String(n).padStart(3, '0')}`;
}

/** Flattens the bank into rows accepted by the admin bulk importer. */
export function toImportRows(banks: RWTopicBank[] = READING_WRITING_BANK): RWImportRow[] {
  return banks.flatMap((bank) =>
    bank.questions.map((q) => ({
      code: buildCode(bank, q.n),
      subjectSlug: 'reading-writing' as const,
      domainSlug: bank.domainSlug,
      topicSlug: bank.topicSlug,
      difficulty: q.difficulty,
      passageText: q.passage.trim(),
      promptText: q.prompt.trim(),
      choiceA: q.choices[0].trim(),
      choiceB: q.choices[1].trim(),
      choiceC: q.choices[2].trim(),
      choiceD: q.choices[3].trim(),
      correctChoice: q.answer,
      explanation: formatExplanation(q.explanation),
      hintA: q.hints[0].trim(),
      hintB: q.hints[1].trim(),
      hintC: q.hints[2].trim(),
      hintD: q.hints[3].trim(),
      isPublished: true,
      isPremium: false,
      subtopic: q.subtopic ?? '',
      sourceInfo: RW_SOURCE_INFO,
    }))
  );
}

/** Returns a list of problems; an empty list means the bank is import-ready. */
export function validateBank(banks: RWTopicBank[] = READING_WRITING_BANK): string[] {
  const problems: string[] = [];
  const rw = DIGITAL_SAT_CURRICULUM.find((s) => s.slug === 'reading-writing');
  const validPairs = new Set(
    (rw?.domains ?? []).flatMap((d) => d.topics.map((t) => `${d.slug}/${t.slug}`))
  );
  const seenCodes = new Set<string>();

  for (const bank of banks) {
    if (!validPairs.has(`${bank.domainSlug}/${bank.topicSlug}`)) {
      problems.push(`${bank.codePrefix}: unknown curriculum slug ${bank.domainSlug}/${bank.topicSlug}`);
    }
    for (const q of bank.questions) {
      const code = buildCode(bank, q.n);
      const fail = (msg: string) => problems.push(`${code}: ${msg}`);
      if (seenCodes.has(code)) fail('duplicate code');
      seenCodes.add(code);

      const texts = [q.passage, q.prompt, ...q.choices, ...q.explanation, ...q.hints];
      if (texts.some((t) => t.includes('$'))) fail('contains "$" (renders as math)');
      if (q.choices.some((c) => !c.trim())) fail('empty choice');
      if (new Set(q.choices.map((c) => c.trim().toLowerCase())).size !== 4) fail('duplicate choices');
      if (q.explanation.length < 2) fail('explanation needs at least 2 steps');
      if (!q.explanation.at(-1)?.includes(`Choice ${q.answer}`)) {
        fail(`final explanation step does not name Choice ${q.answer}`);
      }

      const answerIdx = LABELS.indexOf(q.answer);
      q.hints.forEach((h, i) => {
        if (i === answerIdx && h.trim()) fail(`hint for correct choice ${LABELS[i]} should be empty`);
        if (i !== answerIdx && !h.trim()) fail(`missing hint for wrong choice ${LABELS[i]}`);
      });

      const blanks = (q.passage.match(/______/g) || []).length;
      if (blanks > 1) fail('passage has more than one blank');
      if (/completes the text/i.test(q.prompt) && blanks !== 1) fail('"completes the text" prompt but no blank');
    }
  }
  return problems;
}
