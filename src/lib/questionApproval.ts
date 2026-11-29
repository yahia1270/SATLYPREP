export type QuestionApprovalStatus = 'approved' | 'waiting_for_approval';

export const QUESTION_APPROVAL_APPROVED: QuestionApprovalStatus = 'approved';
export const QUESTION_APPROVAL_WAITING: QuestionApprovalStatus = 'waiting_for_approval';

const WAITING_ALIASES = new Set([
  'waiting_for_approval',
  'waiting',
  'pending',
  'pending_approval',
  'needs_approval',
  'unapproved',
  'awaiting_approval',
  'review',
  'in_review',
]);

const APPROVED_ALIASES = new Set(['approved', 'approve', 'live', 'accepted']);

function canonicalToken(raw: unknown): string {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
}

export function isValidApprovalStatusInput(raw: unknown): boolean {
  if (raw === undefined || raw === null) return true;
  if (typeof raw === 'boolean') return true;
  const s = canonicalToken(raw);
  if (!s) return true;
  return WAITING_ALIASES.has(s) || APPROVED_ALIASES.has(s);
}

export function normalizeApprovalStatus(
  raw: unknown,
  fallback: QuestionApprovalStatus = QUESTION_APPROVAL_APPROVED
): QuestionApprovalStatus {
  if (typeof raw === 'boolean') {
    return raw ? QUESTION_APPROVAL_APPROVED : QUESTION_APPROVAL_WAITING;
  }
  const s = canonicalToken(raw);
  if (!s) return fallback;
  if (WAITING_ALIASES.has(s)) return QUESTION_APPROVAL_WAITING;
  if (APPROVED_ALIASES.has(s)) return QUESTION_APPROVAL_APPROVED;
  return fallback;
}

export function formatApprovalStatusLabel(status: string | null | undefined): string {
  return status === QUESTION_APPROVAL_WAITING ? 'Waiting for Approval' : 'Approved';
}
