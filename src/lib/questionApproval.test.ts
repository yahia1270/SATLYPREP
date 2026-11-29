import assert from 'node:assert/strict';
import test from 'node:test';
import {
  QUESTION_APPROVAL_APPROVED,
  QUESTION_APPROVAL_WAITING,
  formatApprovalStatusLabel,
  isValidApprovalStatusInput,
  normalizeApprovalStatus,
} from './questionApproval.ts';
import { canAccessQuestion } from '../server/helpers/dbPermissions.ts';
import { normalizeExamImportRow } from '../server/helpers/examImport.ts';

test('normalizeApprovalStatus accepts waiting aliases and defaults safely to approved', () => {
  assert.equal(normalizeApprovalStatus(undefined), QUESTION_APPROVAL_APPROVED);
  assert.equal(normalizeApprovalStatus(''), QUESTION_APPROVAL_APPROVED);
  assert.equal(normalizeApprovalStatus('approved'), QUESTION_APPROVAL_APPROVED);
  assert.equal(normalizeApprovalStatus('LIVE'), QUESTION_APPROVAL_APPROVED);
  assert.equal(normalizeApprovalStatus('waiting_for_approval'), QUESTION_APPROVAL_WAITING);
  assert.equal(normalizeApprovalStatus('Waiting for Approval'), QUESTION_APPROVAL_WAITING);
  assert.equal(normalizeApprovalStatus('pending-approval'), QUESTION_APPROVAL_WAITING);
  assert.equal(normalizeApprovalStatus('awaiting_approval'), QUESTION_APPROVAL_WAITING);
  assert.equal(normalizeApprovalStatus('review'), QUESTION_APPROVAL_WAITING);
  assert.equal(normalizeApprovalStatus(false), QUESTION_APPROVAL_WAITING);
  assert.equal(normalizeApprovalStatus(true), QUESTION_APPROVAL_APPROVED);
});

test('isValidApprovalStatusInput rejects unknown strings while allowing blanks and aliases', () => {
  assert.equal(isValidApprovalStatusInput(undefined), true);
  assert.equal(isValidApprovalStatusInput(''), true);
  assert.equal(isValidApprovalStatusInput('approved'), true);
  assert.equal(isValidApprovalStatusInput('waiting_for_approval'), true);
  assert.equal(isValidApprovalStatusInput('pending'), true);
  assert.equal(isValidApprovalStatusInput('nonsense_status'), false);
});

test('formatApprovalStatusLabel formats human-readable badges', () => {
  assert.equal(formatApprovalStatusLabel('waiting_for_approval'), 'Waiting for Approval');
  assert.equal(formatApprovalStatusLabel('approved'), 'Approved');
  assert.equal(formatApprovalStatusLabel(null), 'Approved');
});

test('canAccessQuestion blocks waiting_for_approval questions for students even if published', () => {
  const waitingPublished = {
    isPublished: true,
    isPremium: false,
    approvalStatus: QUESTION_APPROVAL_WAITING,
  };
  assert.equal(canAccessQuestion(waitingPublished, { isAdmin: false, hasPremium: false }), false);
  assert.equal(canAccessQuestion(waitingPublished, { isAdmin: false, hasPremium: true }), false);
  assert.equal(canAccessQuestion(waitingPublished, { isAdmin: true, hasPremium: true }), true);

  const approvedPublished = {
    isPublished: true,
    isPremium: false,
    approvalStatus: QUESTION_APPROVAL_APPROVED,
  };
  assert.equal(canAccessQuestion(approvedPublished, { isAdmin: false, hasPremium: false }), true);
});

test('normalizeExamImportRow honors approvalStatus/waitingForApproval and forces isPublished=false when waiting', () => {
  const waitingRow = normalizeExamImportRow(
    {
      code: 'RW-M1-01',
      subjectSlug: 'reading-writing',
      domainSlug: 'craft-and-structure',
      topicSlug: 'words-in-context',
      difficulty: 'medium',
      promptText: 'Which choice completes the text?',
      choiceA: 'A',
      choiceB: 'B',
      choiceC: 'C',
      choiceD: 'D',
      correctChoice: 'A',
      explanation: 'A is best.',
      isPublished: true,
      approvalStatus: 'waiting_for_approval',
    },
    'TST-'
  );
  assert.equal(waitingRow.approvalStatus, QUESTION_APPROVAL_WAITING);
  assert.equal(waitingRow.isPublished, false);

  const waitingFlagRow = normalizeExamImportRow(
    {
      code: 'RW-M1-02',
      subjectSlug: 'reading-writing',
      isPublished: 'true',
      waitingForApproval: 'true',
    },
    'TST-'
  );
  assert.equal(waitingFlagRow.approvalStatus, QUESTION_APPROVAL_WAITING);
  assert.equal(waitingFlagRow.isPublished, false);

  const approvedRow = normalizeExamImportRow(
    {
      code: 'RW-M1-03',
      subjectSlug: 'reading-writing',
      isPublished: 'true',
      approvalStatus: 'approved',
    },
    'TST-'
  );
  assert.equal(approvedRow.approvalStatus, QUESTION_APPROVAL_APPROVED);
  assert.equal(approvedRow.isPublished, true);
});
