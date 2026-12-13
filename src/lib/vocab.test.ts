import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_VOCAB_SRS_INTERVALS,
  VOCAB_LANGUAGES,
  applyFlashcardRatingToProgress,
  applyGradedAnswerToProgress,
  computeMatchingRoundMetrics,
  formatSrsIntervalLabel,
  getVocabLanguageMeta,
  sanitizeVocabSrsIntervals,
  slugifyVocabWord,
} from './vocab.ts';
import { VOCAB_SEED_WORDS } from '../db/vocabSeedData.ts';

test('applyGradedAnswerToProgress requires >=2 consecutive correct and >=75% accuracy for mastery', () => {
  const t0 = new Date('2026-12-09T12:00:00Z');
  const first = applyGradedAnswerToProgress(null, true, t0);
  assert.equal(first.status, 'learning');
  assert.equal(first.practiceAttempts, 1);
  assert.equal(first.correctCount, 1);
  assert.equal(first.consecutiveCorrect, 1);
  assert.equal(first.masteredAt, null);
  assert.ok(first.srsIntervalMinutes >= DEFAULT_VOCAB_SRS_INTERVALS.hardMinutes);

  const second = applyGradedAnswerToProgress(first, true, new Date(t0.getTime() + 60_000));
  assert.equal(second.status, 'mastered');
  assert.equal(second.consecutiveCorrect, 2);
  assert.ok(second.masteredAt instanceof Date);
  assert.ok(second.srsIntervalMinutes >= DEFAULT_VOCAB_SRS_INTERVALS.easyMinutes);

  // Wrong answer demotes a mastered word back to learning and resets streak
  const wrong = applyGradedAnswerToProgress(second, false, new Date(t0.getTime() + 120_000));
  assert.equal(wrong.status, 'learning');
  assert.equal(wrong.consecutiveCorrect, 0);
  assert.equal(wrong.masteredAt, null);
  assert.equal(wrong.srsIntervalMinutes, DEFAULT_VOCAB_SRS_INTERVALS.againMinutes);

  // One correct after 1 wrong (1/2 = 50%, streak 1) -> still learning
  const recover1 = applyGradedAnswerToProgress(
    { practiceAttempts: 1, correctCount: 0, incorrectCount: 1, consecutiveCorrect: 0, status: 'learning' },
    true,
    t0
  );
  assert.equal(recover1.status, 'learning');

  // Second correct (2/3 = 66.7% < 75%) -> still learning despite streak=2
  const recover2 = applyGradedAnswerToProgress(recover1, true, t0);
  assert.equal(recover2.status, 'learning');

  // Third correct (3/4 = 75%, streak=3) -> mastered
  const recover3 = applyGradedAnswerToProgress(recover2, true, t0);
  assert.equal(recover3.status, 'mastered');
});

test('applyFlashcardRatingToProgress schedules configurable SRS intervals and never auto-masters', () => {
  const now = new Date('2026-12-09T12:00:00Z');
  const again = applyFlashcardRatingToProgress(null, 'again', now);
  assert.equal(again.nextIntervalMinutes, 10);
  assert.equal(again.next.status, 'learning');
  assert.equal(again.next.reviewsCount, 1);
  assert.equal(again.next.nextReviewAt?.getTime(), now.getTime() + 10 * 60_000);

  const hard = applyFlashcardRatingToProgress(null, 'hard', now);
  assert.equal(hard.nextIntervalMinutes, 1440);
  assert.equal(hard.next.status, 'learning');

  const good = applyFlashcardRatingToProgress(null, 'good', now);
  assert.equal(good.nextIntervalMinutes, 4320);
  assert.equal(good.next.status, 'learning');

  // Repeated Easy ratings still keep status as 'learning', never 'mastered'
  let state = applyFlashcardRatingToProgress(null, 'easy', now).next;
  assert.equal(state.status, 'learning');
  assert.equal(state.srsIntervalMinutes, 10080);

  state = applyFlashcardRatingToProgress(state, 'easy', now).next;
  assert.equal(state.status, 'learning');
  assert.equal(state.masteredAt, null);
  assert.ok(state.srsIntervalMinutes > 10080);

  // Admin custom SRS intervals override defaults cleanly
  const customIntervals = {
    againMinutes: 5,
    hardMinutes: 720,
    goodMinutes: 2880,
    easyMinutes: 8640,
  };
  const customGood = applyFlashcardRatingToProgress(null, 'good', now, customIntervals);
  assert.equal(customGood.nextIntervalMinutes, 2880);

  // Rating 'again' on a mastered word brings it back to 'learning'
  const demoted = applyFlashcardRatingToProgress(
    { status: 'mastered', masteredAt: now, srsIntervalMinutes: 10080, srsEaseFactorPct: 250 },
    'again',
    now
  );
  assert.equal(demoted.next.status, 'learning');
  assert.equal(demoted.next.masteredAt, null);
});

test('computeMatchingRoundMetrics scores accuracy, mistake penalty, and timed speed bonus', () => {
  const cleanTimed = computeMatchingRoundMetrics({
    pairCount: 8,
    matchedPairs: 8,
    mistakesCount: 0,
    elapsedSeconds: 20,
    timedMode: true,
  });
  assert.equal(cleanTimed.accuracyPct, 100);
  assert.ok(cleanTimed.score > 800);

  const withMistakesUntimed = computeMatchingRoundMetrics({
    pairCount: 5,
    matchedPairs: 5,
    mistakesCount: 3,
    elapsedSeconds: 15,
    timedMode: false,
  });
  assert.equal(withMistakesUntimed.accuracyPct, 63);
  assert.equal(withMistakesUntimed.score, 500 - 60);

  const floorZero = computeMatchingRoundMetrics({
    pairCount: 5,
    matchedPairs: 0,
    mistakesCount: 10,
    elapsedSeconds: 50,
    timedMode: false,
  });
  assert.equal(floorZero.score, 0);
});

test('sanitizeVocabSrsIntervals and formatSrsIntervalLabel validate bounds cleanly', () => {
  const sanitized = sanitizeVocabSrsIntervals({
    againMinutes: -5,
    hardMinutes: 999999,
    goodMinutes: 'bad',
    easyMinutes: 10080,
  });
  assert.equal(sanitized.againMinutes, 1);
  assert.equal(sanitized.hardMinutes, 43200);
  assert.equal(sanitized.goodMinutes, DEFAULT_VOCAB_SRS_INTERVALS.goodMinutes);
  assert.equal(sanitized.easyMinutes, 10080);

  assert.equal(formatSrsIntervalLabel(10), '10 min');
  assert.equal(formatSrsIntervalLabel(1440), '1 day');
  assert.equal(formatSrsIntervalLabel(4320), '3 days');
  assert.equal(formatSrsIntervalLabel(10080), '7 days');
});

test('seeded SAT vocabulary curriculum includes 40 words with 8 language translations and valid prompts', () => {
  assert.equal(VOCAB_SEED_WORDS.length, 40);
  const langCodes = VOCAB_LANGUAGES.map((l) => l.code).filter((c) => c !== 'none');
  assert.deepEqual(langCodes, ['ar', 'es', 'it', 'hi', 'fr', 'de', 'tr', 'pt']);
  assert.equal(getVocabLanguageMeta('ar').dir, 'rtl');
  assert.equal(getVocabLanguageMeta('es').dir, 'ltr');

  const slugs = new Set<string>();
  const words = new Set<string>();
  for (const w of VOCAB_SEED_WORDS) {
    assert.ok(w.slug.length > 0);
    assert.ok(!slugs.has(w.slug), `Duplicate slug ${w.slug}`);
    slugs.add(w.slug);

    assert.ok(!words.has(w.word.toLowerCase()), `Duplicate word ${w.word}`);
    words.add(w.word.toLowerCase());

    assert.ok(w.definitionEn.trim().length > 10, `${w.word} missing definitionEn`);
    assert.ok(w.exampleSentence.trim().length > 15, `${w.word} missing exampleSentence`);
    assert.ok(w.sentenceCompletionPrompt.includes('______'), `${w.word} missing ______ blank`);
    assert.ok(w.contextPassage.trim().length > 20, `${w.word} missing contextPassage`);
    assert.ok(w.wordRoot.trim().length > 3, `${w.word} missing wordRoot`);
    assert.ok(w.synonyms.length >= 2, `${w.word} needs >=2 synonyms`);
    assert.ok(w.antonyms.length >= 2, `${w.word} needs >=2 antonyms`);

    for (const code of langCodes) {
      const tr = w.translations[code as keyof typeof w.translations];
      assert.ok(typeof tr === 'string' && tr.trim().length > 0, `${w.word} missing translation ${code}`);
    }
  }
});

test('slugifyVocabWord normalizes words and strips punctuation into clean URL slugs', () => {
  assert.equal(slugifyVocabWord('Mitigate'), 'mitigate');
  assert.equal(slugifyVocabWord('  Semi-Transparent! '), 'semi-transparent');
  assert.equal(slugifyVocabWord('Ad Hoc'), 'ad-hoc');
  assert.equal(slugifyVocabWord('!!!'), '');
});
