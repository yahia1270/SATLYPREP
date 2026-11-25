export interface SatExamOption {
  date: string; // YYYY-MM-DD
  label: string;
  registrationDeadline: string;
  /** Machine-readable last day to register (YYYY-MM-DD). Estimated when not yet announced. */
  registrationDeadlineDate?: string;
  status: 'official' | 'anticipated';
}

export const SAT_EXAM_SCHEDULE: SatExamOption[] = [
  {
    date: '2026-12-05',
    label: 'December 5, 2026',
    registrationDeadline: 'Nov 20, 2026',
    registrationDeadlineDate: '2026-11-20',
    status: 'official',
  },
  {
    date: '2027-03-06',
    label: 'March 6, 2027',
    registrationDeadline: 'Feb 19, 2027',
    registrationDeadlineDate: '2027-02-19',
    status: 'official',
  },
  {
    date: '2027-05-01',
    label: 'May 1, 2027',
    registrationDeadline: 'Apr 16, 2027',
    registrationDeadlineDate: '2027-04-16',
    status: 'official',
  },
  {
    date: '2027-06-05',
    label: 'June 5, 2027',
    registrationDeadline: 'May 21, 2027',
    registrationDeadlineDate: '2027-05-21',
    status: 'official',
  },
  {
    date: '2027-08-28',
    label: 'August 28, 2027',
    registrationDeadline: 'Mid-Aug 2027',
    status: 'anticipated',
  },
  {
    date: '2027-09-18',
    label: 'September 18, 2027',
    registrationDeadline: 'Early Sep 2027',
    status: 'anticipated',
  },
  {
    date: '2027-10-02',
    label: 'October 2, 2027',
    registrationDeadline: 'Mid-Sep 2027',
    status: 'anticipated',
  },
  {
    date: '2027-11-06',
    label: 'November 6, 2027',
    registrationDeadline: 'Late Oct 2027',
    status: 'anticipated',
  },
  {
    date: '2027-12-04',
    label: 'December 4, 2027',
    registrationDeadline: 'Mid-Nov 2027',
    status: 'anticipated',
  },
];

export interface UpcomingSatExam extends SatExamOption {
  daysUntil: number;
}

function startOfDayUtcMs(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1);
}

export function getDaysUntilDate(dateStr: string | null | undefined, now = new Date()): number | null {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const todayStr = now.toISOString().slice(0, 10);
  const diffMs = startOfDayUtcMs(dateStr) - startOfDayUtcMs(todayStr);
  return Math.round(diffMs / (1000 * 60 * 60 * 24));
}

export function getUpcomingSatExams(now = new Date()): UpcomingSatExam[] {
  const todayStr = now.toISOString().slice(0, 10);
  return SAT_EXAM_SCHEDULE.filter((item) => item.date >= todayStr).map((item) => ({
    ...item,
    daysUntil: getDaysUntilDate(item.date, now) ?? 0,
  }));
}

/** Registration closes ~15 days before test day when no explicit deadline is recorded. */
const DEFAULT_REGISTRATION_LEAD_DAYS = 15;

export function getRegistrationDeadlineDate(item: SatExamOption): string {
  if (item.registrationDeadlineDate && /^\d{4}-\d{2}-\d{2}$/.test(item.registrationDeadlineDate)) {
    return item.registrationDeadlineDate;
  }
  const ms = startOfDayUtcMs(item.date) - DEFAULT_REGISTRATION_LEAD_DAYS * 24 * 60 * 60 * 1000;
  return new Date(ms).toISOString().slice(0, 10);
}

/**
 * Exam dates a student can still register for: the exam date is in the future AND the
 * registration deadline (inclusive) has not passed, relative to `now`.
 */
export function getSatExamsOpenForRegistration(now = new Date()): UpcomingSatExam[] {
  const todayStr = now.toISOString().slice(0, 10);
  return getUpcomingSatExams(now).filter(
    (item) => item.date > todayStr && getRegistrationDeadlineDate(item) >= todayStr
  );
}

export function isKnownSatExamDate(dateStr: string | null | undefined): boolean {
  if (!dateStr) return false;
  return SAT_EXAM_SCHEDULE.some((item) => item.date === dateStr);
}

export function formatExamDateDisplay(dateStr: string | null | undefined): string | null {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const matched = SAT_EXAM_SCHEDULE.find((item) => item.date === dateStr);
  const baseLabel = matched
    ? matched.label
    : new Date(`${dateStr}T12:00:00Z`).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });
  const days = getDaysUntilDate(dateStr);
  if (days === null) return baseLabel;
  if (days === 0) return `${baseLabel} (Today)`;
  if (days > 0) return `${baseLabel} (${days}d left)`;
  return baseLabel;
}

export const GRADE_LEVEL_OPTIONS = [
  '9th Grade (Freshman)',
  '10th Grade (Sophomore)',
  '11th Grade (Junior)',
  '12th Grade (Senior)',
  'Gap Year / Other',
] as const;

export const FOCUS_SECTION_OPTIONS = [
  { value: 'balanced', label: 'Balanced (Reading & Writing + Math)' },
  { value: 'reading-writing', label: 'Reading & Writing Focus' },
  { value: 'math', label: 'Math Focus' },
] as const;
