import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeExamTopicInsights } from './examTopicInsights.ts';

test('summarizeExamTopicInsights returns no strongest topics when all topics are 0%', () => {
  const { weakestTopics, strongestTopics } = summarizeExamTopicInsights([
    { topicName: 'Circles', total: 2, correct: 0, accuracyPct: 0 },
    { topicName: 'Right triangles and trigonometry', total: 3, correct: 0, accuracyPct: 0 },
    { topicName: 'Probability and conditional probability', total: 1, correct: 0, accuracyPct: 0 },
  ]);

  assert.deepEqual(strongestTopics, []);
  assert.equal(weakestTopics.length, 3);
  assert.equal(weakestTopics[0].topicName, 'Right triangles and trigonometry');
});

test('summarizeExamTopicInsights omits weakest topics when all topics are 100%', () => {
  const { weakestTopics, strongestTopics } = summarizeExamTopicInsights([
    { topicName: 'Linear equations', total: 4, correct: 4, accuracyPct: 100 },
    { topicName: 'Systems of equations', total: 2, correct: 2, accuracyPct: 100 },
  ]);

  assert.deepEqual(weakestTopics, []);
  assert.equal(strongestTopics.length, 2);
  assert.equal(strongestTopics[0].topicName, 'Linear equations');
});

test('summarizeExamTopicInsights avoids putting strongest topics in weakest list', () => {
  const { weakestTopics, strongestTopics } = summarizeExamTopicInsights([
    { topicName: 'Algebra', total: 4, correct: 4, accuracyPct: 100 },
    { topicName: 'Geometry', total: 4, correct: 3, accuracyPct: 75 },
    { topicName: 'Percentages', total: 3, correct: 1, accuracyPct: 33 },
    { topicName: 'Circles', total: 2, correct: 0, accuracyPct: 0 },
  ]);

  assert.deepEqual(
    strongestTopics.map((t) => t.topicName),
    ['Algebra', 'Geometry']
  );
  assert.deepEqual(
    weakestTopics.map((t) => t.topicName),
    ['Circles', 'Percentages']
  );
});
