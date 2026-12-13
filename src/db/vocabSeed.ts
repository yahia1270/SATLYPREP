import { count, eq } from 'drizzle-orm';
import { db } from './index.ts';
import { vocabChoices, vocabQuestions, vocabWords } from './schema.ts';
import { VOCAB_SEED_WORDS, type VocabSeedWordDef } from './vocabSeedData.ts';
import type { VocabQuestionType } from '../lib/vocab.ts';

const LABELS = ['A', 'B', 'C', 'D'] as const;

function pickDistractors(
  target: VocabSeedWordDef,
  allWords: VocabSeedWordDef[],
  seedOffset: number
): VocabSeedWordDef[] {
  const samePos = allWords.filter(
    (w) => w.slug !== target.slug && w.partOfSpeech === target.partOfSpeech
  );
  const others = allWords.filter(
    (w) => w.slug !== target.slug && w.partOfSpeech !== target.partOfSpeech
  );
  const pool = [...samePos, ...others];
  const picked: VocabSeedWordDef[] = [];
  const usedSlugs = new Set<string>([target.slug]);
  for (let i = 0; i < pool.length && picked.length < 3; i++) {
    const candidate = pool[(seedOffset + i * 3) % pool.length];
    if (!usedSlugs.has(candidate.slug)) {
      usedSlugs.add(candidate.slug);
      picked.push(candidate);
    }
  }
  return picked;
}

interface QuestionSpec {
  code: string;
  questionType: VocabQuestionType;
  promptText: string;
  passageText: string | null;
  correctIndex: number;
  explanation: string;
  choices: Array<{
    choiceText: string;
    explanation: string;
  }>;
}

function buildQuestionsForWord(
  target: VocabSeedWordDef,
  index: number,
  allWords: VocabSeedWordDef[]
): QuestionSpec[] {
  const prefix = `VOCAB-${target.slug.toUpperCase()}`;
  const primarySynonym = target.synonyms[0] || target.definitionEn;

  // 1. Context / Usage MCQ (used in Learn Mode quiz)
  const ctxDistractors = pickDistractors(target, allWords, index + 1);
  const ctxCorrectIdx = (index + 0) % 4;
  const ctxRaw = [
    {
      text: target.synonyms[0]
        ? `${target.definitionEn} (${target.synonyms[0]})`
        : target.definitionEn,
      why: `"${target.word}" means "${target.definitionEn}", which directly fits the passage's context.`,
    },
    ...ctxDistractors.map((d) => ({
      text: d.definitionEn,
      why: `Incorrect: "${d.definitionEn}" defines "${d.word}", not "${target.word}" in this context.`,
    })),
  ];
  const ctxOrdered = rotateWithCorrectAt(ctxRaw, ctxCorrectIdx);

  // 2. Definition Quiz (word -> select definition)
  const defDistractors = pickDistractors(target, allWords, index + 5);
  const defCorrectIdx = (index + 1) % 4;
  const defRaw = [
    {
      text: target.definitionEn,
      why: `Correct: "${target.word}" (${target.partOfSpeech}) is defined as "${target.definitionEn}".`,
    },
    ...defDistractors.map((d) => ({
      text: d.definitionEn,
      why: `Incorrect: that is the definition of "${d.word}", not "${target.word}".`,
    })),
  ];
  const defOrdered = rotateWithCorrectAt(defRaw, defCorrectIdx);

  // 3. Word Recognition (definition -> select word)
  const recDistractors = pickDistractors(target, allWords, index + 9);
  const recCorrectIdx = (index + 2) % 4;
  const recRaw = [
    {
      text: target.word,
      why: `Correct: "${target.word}" matches the definition "${target.definitionEn}".`,
    },
    ...recDistractors.map((d) => ({
      text: d.word,
      why: `Incorrect: "${d.word}" means "${d.definitionEn}".`,
    })),
  ];
  const recOrdered = rotateWithCorrectAt(recRaw, recCorrectIdx);

  // 4. Sentence Completion (sentence with ______ -> select missing word)
  const senDistractors = pickDistractors(target, allWords, index + 13);
  const senCorrectIdx = (index + 3) % 4;
  const senRaw = [
    {
      text: target.word,
      why: `Correct: "${target.word}" (${target.definitionEn}) logically completes the sentence's meaning.`,
    },
    ...senDistractors.map((d) => ({
      text: d.word,
      why: `Incorrect: "${d.word}" (${d.definitionEn}) does not fit the sentence's logic or context.`,
    })),
  ];
  const senOrdered = rotateWithCorrectAt(senRaw, senCorrectIdx);

  // 5. Synonyms & Antonyms (alternating synonym vs antonym across words)
  const askAntonym = index % 2 === 1 && target.antonyms.length > 0;
  const synCorrectTerm = askAntonym ? target.antonyms[0] : primarySynonym;
  const synDistractors = pickDistractors(target, allWords, index + 17);
  const synCorrectIdx = (index + 2) % 4;
  const synRaw = [
    {
      text: synCorrectTerm,
      why: askAntonym
        ? `Correct: "${synCorrectTerm}" expresses the opposite meaning of "${target.word}" (${target.definitionEn}).`
        : `Correct: "${synCorrectTerm}" is a close synonym of "${target.word}" (${target.definitionEn}).`,
    },
    ...synDistractors.map((d) => {
      const distTerm = askAntonym
        ? d.antonyms[0] || d.synonyms[0] || d.word
        : d.synonyms[0] || d.word;
      return {
        text: distTerm,
        why: `Incorrect: "${distTerm}" relates to "${d.word}" (${d.definitionEn}), not to the ${
          askAntonym ? 'opposite' : 'meaning'
        } of "${target.word}".`,
      };
    }),
  ];
  const synOrdered = rotateWithCorrectAt(synRaw, synCorrectIdx);

  return [
    {
      code: `${prefix}-CTX`,
      questionType: 'context',
      promptText: target.contextQuestionPrompt,
      passageText: target.contextPassage,
      correctIndex: ctxCorrectIdx,
      explanation: `In this passage, "${target.word}" (${target.partOfSpeech}) means "${target.definitionEn}".${
        target.synonyms.length > 0 ? ` Synonyms include ${target.synonyms.join(', ')}.` : ''
      }`,
      choices: ctxOrdered.map((item) => ({ choiceText: item.text, explanation: item.why })),
    },
    {
      code: `${prefix}-DEF`,
      questionType: 'definition',
      promptText: `Which definition best matches the SAT vocabulary word "${target.word}" (${target.partOfSpeech})?`,
      passageText: null,
      correctIndex: defCorrectIdx,
      explanation: `"${target.word}" means "${target.definitionEn}".${
        target.wordRoot ? ` Word root: ${target.wordRoot}.` : ''
      }`,
      choices: defOrdered.map((item) => ({ choiceText: item.text, explanation: item.why })),
    },
    {
      code: `${prefix}-REC`,
      questionType: 'recognition',
      promptText: `Which vocabulary word matches the definition: "${target.definitionEn}"?`,
      passageText: null,
      correctIndex: recCorrectIdx,
      explanation: `"${target.word}" (${target.partOfSpeech}) means "${target.definitionEn}". Example: ${target.exampleSentence}`,
      choices: recOrdered.map((item) => ({ choiceText: item.text, explanation: item.why })),
    },
    {
      code: `${prefix}-SEN`,
      questionType: 'sentence_completion',
      promptText: 'Which choice completes the text with the most logical and precise word?',
      passageText: target.sentenceCompletionPrompt,
      correctIndex: senCorrectIdx,
      explanation: `"${target.word}" (${target.definitionEn}) fits the blank cleanly and matches the contrast or cause-and-effect in the sentence.`,
      choices: senOrdered.map((item) => ({ choiceText: item.text, explanation: item.why })),
    },
    {
      code: `${prefix}-SYN`,
      questionType: 'synonym_antonym',
      promptText: askAntonym
        ? `Which word is most nearly OPPOSITE in meaning (antonym) to "${target.word}" (${target.partOfSpeech})?`
        : `Which word is most nearly SIMILAR in meaning (synonym) to "${target.word}" (${target.partOfSpeech})?`,
      passageText: `Example: "${target.exampleSentence}"`,
      correctIndex: synCorrectIdx,
      explanation: askAntonym
        ? `"${target.word}" means "${target.definitionEn}". Its opposite among the choices is "${synCorrectTerm}".`
        : `"${target.word}" means "${target.definitionEn}". Its closest synonym among the choices is "${synCorrectTerm}".`,
      choices: synOrdered.map((item) => ({ choiceText: item.text, explanation: item.why })),
    },
  ];
}

function rotateWithCorrectAt<T>(items: T[], targetIndex: number): T[] {
  // items[0] is the correct choice; place it at targetIndex and fill others around it
  const result: T[] = new Array(items.length);
  result[targetIndex] = items[0];
  let distractorIdx = 1;
  for (let i = 0; i < items.length; i++) {
    if (i === targetIndex) continue;
    result[i] = items[distractorIdx++];
  }
  return result;
}

export async function upsertQuestionsForWord(opts: {
  wordId: number;
  def: VocabSeedWordDef;
  index: number;
  distractorPool: VocabSeedWordDef[];
  overwriteExisting?: boolean;
  isPublished?: boolean;
}): Promise<void> {
  const {
    wordId,
    def,
    index,
    distractorPool,
    overwriteExisting = false,
    isPublished = true,
  } = opts;
  const qSpecs = buildQuestionsForWord(def, index, distractorPool);

  for (const qSpec of qSpecs) {
    const correctLabel = LABELS[qSpec.correctIndex];
    const [existingQ] = await db
      .select()
      .from(vocabQuestions)
      .where(eq(vocabQuestions.code, qSpec.code))
      .limit(1);

    let questionId = existingQ?.id;
    if (!questionId) {
      const [insertedQ] = await db
        .insert(vocabQuestions)
        .values({
          wordId,
          code: qSpec.code,
          questionType: qSpec.questionType,
          promptText: qSpec.promptText,
          passageText: qSpec.passageText,
          correctChoice: correctLabel,
          explanation: qSpec.explanation,
          isPublished,
        })
        .onConflictDoNothing()
        .returning();
      questionId = insertedQ?.id;
    } else if (overwriteExisting) {
      await db
        .update(vocabQuestions)
        .set({
          wordId,
          questionType: qSpec.questionType,
          promptText: qSpec.promptText,
          passageText: qSpec.passageText,
          correctChoice: correctLabel,
          explanation: qSpec.explanation,
          isPublished,
        })
        .where(eq(vocabQuestions.id, questionId));
    }

    if (!questionId) continue;

    for (let cIdx = 0; cIdx < qSpec.choices.length; cIdx++) {
      const label = LABELS[cIdx];
      const ch = qSpec.choices[cIdx];
      if (overwriteExisting) {
        await db
          .insert(vocabChoices)
          .values({
            questionId,
            label,
            choiceText: ch.choiceText,
            explanation: ch.explanation,
          })
          .onConflictDoUpdate({
            target: [vocabChoices.questionId, vocabChoices.label],
            set: {
              choiceText: ch.choiceText,
              explanation: ch.explanation,
            },
          });
      } else {
        await db
          .insert(vocabChoices)
          .values({
            questionId,
            label,
            choiceText: ch.choiceText,
            explanation: ch.explanation,
          })
          .onConflictDoNothing();
      }
    }
  }
}

let vocabSeedPromise: Promise<void> | null = null;

export async function ensureVocabSeeded(): Promise<void> {
  if (!vocabSeedPromise) {
    vocabSeedPromise = runVocabSeed().catch((err) => {
      vocabSeedPromise = null;
      throw err;
    });
  }
  return vocabSeedPromise;
}

async function runVocabSeed(): Promise<void> {
  const [{ value: wordCount }] = await db.select({ value: count() }).from(vocabWords);
  const [{ value: questionCount }] = await db.select({ value: count() }).from(vocabQuestions);

  if (
    Number(wordCount) >= VOCAB_SEED_WORDS.length &&
    Number(questionCount) >= VOCAB_SEED_WORDS.length * 5
  ) {
    return;
  }

  for (let idx = 0; idx < VOCAB_SEED_WORDS.length; idx++) {
    const def = VOCAB_SEED_WORDS[idx];

    const [wordRow] = await db
      .insert(vocabWords)
      .values({
        slug: def.slug,
        word: def.word,
        partOfSpeech: def.partOfSpeech,
        definitionEn: def.definitionEn,
        translationsJson: def.translations,
        exampleSentence: def.exampleSentence,
        synonymsJson: def.synonyms,
        antonymsJson: def.antonyms,
        wordRoot: def.wordRoot,
        difficulty: def.difficulty,
        sortOrder: idx + 1,
        isPublished: true,
      })
      .onConflictDoUpdate({
        target: vocabWords.slug,
        set: {
          word: def.word,
          partOfSpeech: def.partOfSpeech,
          definitionEn: def.definitionEn,
          translationsJson: def.translations,
          exampleSentence: def.exampleSentence,
          synonymsJson: def.synonyms,
          antonymsJson: def.antonyms,
          wordRoot: def.wordRoot,
          difficulty: def.difficulty,
          sortOrder: idx + 1,
          updatedAt: new Date(),
        },
      })
      .returning();

    await upsertQuestionsForWord({
      wordId: wordRow.id,
      def,
      index: idx,
      distractorPool: VOCAB_SEED_WORDS,
      overwriteExisting: false,
      isPublished: true,
    });
  }
}

