import assert from 'node:assert/strict';
import test from 'node:test';
import {
  analyzeQuestionStats,
  questionStatsPriority,
  suggestDifficultyFromAccuracy,
  type QuestionStatsInput,
} from './questionStats.ts';
import { questionReportReasonLabel, QUESTION_REPORT_REASON_CODES } from './questionReports.ts';

const base = (over: Partial<QuestionStatsInput>): QuestionStatsInput => ({
  questionId: 1,
  code: 'M-TEST-1',
  difficulty: 'medium',
  questionType: 'multiple_choice',
  correctAnswer: 'A',
  subjectSlug: 'math',
  topicName: 'Linear equations',
  attempts: 20,
  correct: 12,
  avgTimeSec: 80,
  wrongAnswers: [
    { answer: 'B', count: 5 },
    { answer: 'C', count: 3 },
  ],
  choiceCounts: { A: 12, B: 5, C: 3, D: 0 },
  openReports: 0,
  ...over,
});

test('a normal medium question has no flags', () => {
  const r = analyzeQuestionStats(base({}));
  assert.equal(r.accuracyPct, 60);
  assert.deepEqual(r.flags, []);
  assert.equal(r.topWrongAnswer, 'B');
  assert.equal(r.topWrongAnswerPct, 25);
  assert.equal(r.suggestedDifficulty, 'medium');
});

test('most students picking the same other choice flags a possible wrong key', () => {
  const r = analyzeQuestionStats(base({ correct: 4, wrongAnswers: [{ answer: 'C', count: 14 }, { answer: 'B', count: 2 }] }));
  assert.ok(r.flags.includes('possible_wrong_key'));
  assert.equal(r.topWrongAnswer, 'C');
  assert.equal(r.topWrongAnswerPct, 70);
});

test('multiple choice below random-guess accuracy is flagged even when wrong answers are spread out', () => {
  const r = analyzeQuestionStats(
    base({ correct: 3, wrongAnswers: [{ answer: 'B', count: 6 }, { answer: 'C', count: 6 }, { answer: 'D', count: 5 }] })
  );
  assert.ok(r.flags.includes('possible_wrong_key'));
});

test('a hard question with spread-out wrong answers is not called a wrong key', () => {
  const r = analyzeQuestionStats(
    base({ difficulty: 'hard', correct: 3, wrongAnswers: [{ answer: 'B', count: 6 }, { answer: 'C', count: 6 }, { answer: 'D', count: 5 }] })
  );
  assert.ok(!r.flags.includes('possible_wrong_key'));
});

test('grid-in with a popular wrong value is flagged; spread-out wrong values are not', () => {
  const popular = analyzeQuestionStats(
    base({ questionType: 'student_produced_response', correctAnswer: '12', choiceCounts: undefined, correct: 5, wrongAnswers: [{ answer: '-12', count: 12 }] })
  );
  assert.ok(popular.flags.includes('possible_wrong_key'));
  const spread = analyzeQuestionStats(
    base({ questionType: 'student_produced_response', correctAnswer: '12', choiceCounts: undefined, correct: 3, wrongAnswers: [{ answer: '1', count: 4 }, { answer: '2', count: 4 }, { answer: '3', count: 4 }] })
  );
  assert.ok(!spread.flags.includes('possible_wrong_key'), 'hard grid-ins are not below a guessing baseline');
});

test('difficulty mismatches are flagged both ways', () => {
  const hardEasy = analyzeQuestionStats(base({ difficulty: 'easy', correct: 8, wrongAnswers: [{ answer: 'B', count: 6 }, { answer: 'C', count: 6 }] }));
  assert.ok(hardEasy.flags.includes('harder_than_label'));
  assert.equal(hardEasy.suggestedDifficulty, 'hard');
  const easyHard = analyzeQuestionStats(base({ difficulty: 'hard', correct: 19, wrongAnswers: [{ answer: 'B', count: 1 }] }));
  assert.ok(easyHard.flags.includes('easier_than_label'));
  assert.equal(easyHard.suggestedDifficulty, 'easy');
});

test('fewer than 10 students: no accuracy flags, but open reports still show', () => {
  const r = analyzeQuestionStats(base({ attempts: 5, correct: 0, wrongAnswers: [{ answer: 'C', count: 5 }], openReports: 2 }));
  assert.deepEqual(r.flags, ['open_reports']);
  assert.equal(r.suggestedDifficulty, null);
});

test('zero attempts does not divide by zero', () => {
  const r = analyzeQuestionStats(base({ attempts: 0, correct: 0, wrongAnswers: [], openReports: 1 }));
  assert.equal(r.accuracyPct, 0);
  assert.equal(r.topWrongAnswer, null);
});

test('priority puts likely wrong keys above difficulty mismatches', () => {
  const wrongKey = analyzeQuestionStats(base({ correct: 4, wrongAnswers: [{ answer: 'C', count: 14 }] }));
  const mislabeled = analyzeQuestionStats(base({ difficulty: 'hard', correct: 19, wrongAnswers: [{ answer: 'B', count: 1 }] }));
  assert.ok(questionStatsPriority(wrongKey) > questionStatsPriority(mislabeled));
});

test('suggestDifficultyFromAccuracy bands', () => {
  assert.equal(suggestDifficultyFromAccuracy(90), 'easy');
  assert.equal(suggestDifficultyFromAccuracy(60), 'medium');
  assert.equal(suggestDifficultyFromAccuracy(20), 'hard');
});

test('report reason labels; legacy free-text reasons shown as is', () => {
  assert.ok(QUESTION_REPORT_REASON_CODES.includes('wrong_answer_key'));
  assert.ok(QUESTION_REPORT_REASON_CODES.includes('difficulty_label'));
  assert.equal(questionReportReasonLabel('wrong_answer_key'), 'The marked correct answer looks wrong');
  assert.equal(questionReportReasonLabel('Typo or formatting issue'), 'Typo or formatting issue');
});
