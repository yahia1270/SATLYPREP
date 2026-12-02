import assert from 'node:assert/strict';
import test from 'node:test';
import { buildMediaRefPattern } from './mediaReferences.ts';

const m = (kind: 'diagram' | 'desmos', id: number, text: string) =>
  new RegExp(buildMediaRefPattern(kind, id)).test(text);

test('reference pattern matches the exact id only (sequential ids do not collide)', () => {
  assert.equal(m('diagram', 12, '/api/question-bank/diagrams/12?alt=x'), true);
  assert.equal(m('diagram', 12, '![a](/api/question-bank/diagrams/12)'), true);
  assert.equal(m('diagram', 12, '/api/question-bank/diagrams/12'), true);
  assert.equal(m('diagram', 1, '/api/question-bank/diagrams/12?alt=x'), false);
  assert.equal(m('diagram', 2, '/api/question-bank/diagrams/12'), false);
  assert.equal(m('diagram', 12, '/api/question-bank/diagrams/123'), false);
  assert.equal(m('diagram', 12, '/api/question-bank/desmos-media/12'), false);
  assert.equal(m('desmos', 12, '/api/question-bank/desmos-media/12'), true);
  assert.equal(m('desmos', 12, '/api/question-bank/diagrams/12'), false);
});
