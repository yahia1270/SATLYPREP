import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_EXAM_CATEGORIES,
  DEFAULT_EXAM_CATEGORY,
  extractExamYearMonthRank,
  inferExamCategoryFromTitle,
  resolveExamCategory,
  sortExamCategoriesDesc,
  sortExamsByYearDesc,
} from './examCategories.ts';

test('sortExamCategoriesDesc puts year categories from higher to lower before custom categories', () => {
  const sorted = sortExamCategoriesDesc([
    'Practice Papers',
    '2023',
    '2026',
    'Official Mocks',
    '2024',
    '2027',
    '2025',
  ]);
  assert.deepEqual(sorted, [
    '2027',
    '2026',
    '2025',
    '2024',
    '2023',
    'Practice Papers',
    'Official Mocks',
  ]);
});

test('inferExamCategoryFromTitle extracts matching year category from exam title', () => {
  assert.equal(inferExamCategoryFromTitle('December 2026 Prediction', DEFAULT_EXAM_CATEGORIES), '2026');
  assert.equal(inferExamCategoryFromTitle('March 2024 SAT Form', DEFAULT_EXAM_CATEGORIES), '2024');
  assert.equal(inferExamCategoryFromTitle('Bluebook Practice Test 1', DEFAULT_EXAM_CATEGORIES), null);
  assert.equal(inferExamCategoryFromTitle('January 2028 Forecast', DEFAULT_EXAM_CATEGORIES), null);
});

test('extractExamYearMonthRank parses year and month into chronological score', () => {
  assert.equal(extractExamYearMonthRank({ title: 'December 2026 Prediction' }), 202612);
  assert.equal(extractExamYearMonthRank({ title: 'March 2026 Prediction' }), 202603);
  assert.equal(extractExamYearMonthRank({ title: 'Practice Paper #1', category: 'Practice Papers' }), 0);
  assert.equal(extractExamYearMonthRank({ title: 'Form B', category: '2025' }), 202500);
});

test('sortExamsByYearDesc orders exams by category order then highest year/month down to lowest', () => {
  const unsorted = [
    { id: 1, title: 'March 2025 Prediction', category: '2025', sortOrder: 1 },
    { id: 2, title: 'Practice Paper #2', category: 'Practice Papers', sortOrder: 2 },
    { id: 3, title: 'May 2026 Prediction', category: '2026', sortOrder: 3 },
    { id: 4, title: 'December 2026 Prediction', category: '2026', sortOrder: 4 },
    { id: 5, title: 'October 2025 Prediction', category: '2025', sortOrder: 5 },
    { id: 6, title: 'Practice Paper #1', category: 'Practice Papers', sortOrder: 1 },
  ];

  const sorted = sortExamsByYearDesc(unsorted, DEFAULT_EXAM_CATEGORIES);
  assert.deepEqual(
    sorted.map((e) => e.id),
    [4, 3, 5, 1, 6, 2]
  );
});

test('resolveExamCategory keeps valid categories case-insensitively and falls back cleanly', () => {
  assert.equal(resolveExamCategory('practice papers', DEFAULT_EXAM_CATEGORIES), 'Practice Papers');
  assert.equal(resolveExamCategory(null, DEFAULT_EXAM_CATEGORIES), DEFAULT_EXAM_CATEGORY);
  assert.equal(resolveExamCategory('2026', DEFAULT_EXAM_CATEGORIES), '2026');
});
