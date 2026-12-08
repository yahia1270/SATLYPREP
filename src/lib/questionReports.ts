/** Reasons a student can pick when reporting a question. Stored as the code in reported_questions.reason. */
export const QUESTION_REPORT_REASONS = [
  { code: 'wrong_answer_key', label: 'The marked correct answer looks wrong' },
  { code: 'difficulty_label', label: 'The difficulty label seems wrong' },
  { code: 'explanation_issue', label: 'The explanation is wrong or confusing' },
  { code: 'unclear_question', label: 'The question is unclear or has no correct choice' },
  { code: 'typo_formatting', label: 'Typo, formatting or math notation problem' },
  { code: 'missing_figure', label: 'A graph, table or figure is missing' },
  { code: 'wrong_topic', label: 'Wrong topic or skill' },
  { code: 'other', label: 'Something else' },
] as const;

export type QuestionReportReason = (typeof QUESTION_REPORT_REASONS)[number]['code'];

export const QUESTION_REPORT_REASON_CODES = QUESTION_REPORT_REASONS.map((r) => r.code) as [
  QuestionReportReason,
  ...QuestionReportReason[],
];

export const QUESTION_REPORT_DETAILS_MAX = 1000;

/** Label for a stored reason; older reports stored free text, which is shown as is. */
export function questionReportReasonLabel(reason: string): string {
  return QUESTION_REPORT_REASONS.find((r) => r.code === reason)?.label ?? reason;
}
