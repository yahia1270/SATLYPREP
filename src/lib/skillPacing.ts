/**
 * Skill tags and expected solving time per question, and the student weak-area / pacing report
 * built from them. Pure functions only: shared by the server (report endpoint, admin import) and
 * the client (labels), and unit-tested without a database.
 */

export type QuestionDifficulty = 'easy' | 'medium' | 'hard' | 'boss';

export const SKILL_TAG_MAX_LENGTH = 120;
export const EXPECTED_TIME_MIN_SEC = 10;
export const EXPECTED_TIME_MAX_SEC = 600;

/**
 * Default seconds a student should spend on a question when the question has no explicit
 * expected_time_sec. Based on the Digital SAT's pacing: Reading & Writing gives 32 minutes for
 * 27 questions (about 71 s each) and Math gives 35 minutes for 22 questions (about 95 s each);
 * easier questions should go faster and harder ones may take longer.
 */
const DEFAULT_EXPECTED_TIME_SEC: Record<'math' | 'reading-writing', Record<QuestionDifficulty, number>> = {
  'reading-writing': { easy: 55, medium: 70, hard: 90, boss: 105 },
  math: { easy: 70, medium: 95, hard: 130, boss: 150 },
};

export function defaultExpectedTimeSec(
  subjectSlug: string | null | undefined,
  difficulty: string | null | undefined
): number {
  const subject = subjectSlug === 'math' ? 'math' : 'reading-writing';
  const diff = (['easy', 'medium', 'hard', 'boss'] as const).includes(difficulty as QuestionDifficulty)
    ? (difficulty as QuestionDifficulty)
    : 'medium';
  return DEFAULT_EXPECTED_TIME_SEC[subject][diff];
}

/** The question's own expected time when set and sane, otherwise the subject/difficulty default. */
export function resolveExpectedTimeSec(q: {
  expectedTimeSec?: number | null;
  subjectSlug?: string | null;
  difficulty?: string | null;
}): number {
  const own = q.expectedTimeSec;
  if (typeof own === 'number' && Number.isInteger(own) && own >= EXPECTED_TIME_MIN_SEC && own <= EXPECTED_TIME_MAX_SEC) {
    return own;
  }
  return defaultExpectedTimeSec(q.subjectSlug, q.difficulty);
}

/**
 * Cleans an admin-supplied skill tag: trims, collapses whitespace, and allows only letters,
 * digits, spaces and simple punctuation. Returns null for blank input and undefined when the
 * value is not allowed (so callers can reject it).
 */
export function normalizeSkillTag(raw: unknown): string | null | undefined {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (!cleaned) return null;
  if (cleaned.length > SKILL_TAG_MAX_LENGTH) return undefined;
  // Plain text only: must start with a letter or digit; no markup, braces, quotes or backslashes.
  if (!/^[\p{L}\p{N}]/u.test(cleaned) || /[<>{}`"\\\p{Cc}]/u.test(cleaned)) return undefined;
  return cleaned;
}

/** Parses an expected-time value from a form or CSV cell. null = blank, undefined = invalid. */
export function parseExpectedTimeSec(raw: unknown): number | null | undefined {
  if (raw === null || raw === undefined) return null;
  const s = String(raw).trim();
  if (!s) return null;
  if (!/^\d{1,4}$/.test(s)) return undefined;
  const n = Number(s);
  if (n < EXPECTED_TIME_MIN_SEC || n > EXPECTED_TIME_MAX_SEC) return undefined;
  return n;
}

/** Skill shown to students: the question's skill tag, or its topic name when untagged. */
export function resolveSkillLabel(skillTag: string | null | undefined, topicName: string): string {
  const tag = skillTag?.trim();
  return tag ? tag : topicName;
}

// ---------------------------------------------------------------------------------------------
// Weak-area and pacing report
// ---------------------------------------------------------------------------------------------

export interface SkillAttemptInput {
  skill: string;
  subjectSlug: string;
  topicName: string;
  isCorrect: boolean;
  /** Recorded solve time, or null when it was not plausible (too short / too long). */
  timeSpentSec: number | null;
  expectedTimeSec: number;
}

export type SkillMastery = 'weak' | 'developing' | 'strong' | 'not_enough_data';
export type SkillPacing = 'slow' | 'rushing' | 'on_pace' | 'not_enough_data';

export interface SkillReportRow {
  skill: string;
  subjectSlug: string;
  topicName: string;
  attempts: number;
  correct: number;
  accuracyPct: number;
  avgTimeSec: number | null;
  expectedTimeSec: number;
  /** Average of (time spent / expected time) across timed attempts; 1 = exactly on pace. */
  paceRatio: number | null;
  mastery: SkillMastery;
  pacing: SkillPacing;
  advice: string;
}

export interface SkillReport {
  totalAttempts: number;
  skills: SkillReportRow[];
  /** Up to 5 skills to work on next, worst first. */
  weakAreas: SkillReportRow[];
  pacing: {
    timedAttempts: number;
    paceRatio: number | null;
    status: SkillPacing;
    slowSkills: string[];
    rushedSkills: string[];
    advice: string;
  };
}

export const MIN_ATTEMPTS_FOR_MASTERY = 3;
export const MIN_TIMED_ATTEMPTS_FOR_PACING = 3;
const WEAK_BELOW_PCT = 60;
const STRONG_FROM_PCT = 80;
const SLOW_ABOVE_RATIO = 1.3;
const RUSHING_BELOW_RATIO = 0.6;
const RUSHING_ONLY_IF_ACCURACY_BELOW = 70;

function classifyMastery(attempts: number, accuracyPct: number): SkillMastery {
  if (attempts < MIN_ATTEMPTS_FOR_MASTERY) return 'not_enough_data';
  if (accuracyPct < WEAK_BELOW_PCT) return 'weak';
  if (accuracyPct >= STRONG_FROM_PCT) return 'strong';
  return 'developing';
}

function classifyPacing(timed: number, paceRatio: number | null, accuracyPct: number): SkillPacing {
  if (timed < MIN_TIMED_ATTEMPTS_FOR_PACING || paceRatio === null) return 'not_enough_data';
  if (paceRatio > SLOW_ABOVE_RATIO) return 'slow';
  // Finishing fast is only a problem when it costs points.
  if (paceRatio < RUSHING_BELOW_RATIO && accuracyPct < RUSHING_ONLY_IF_ACCURACY_BELOW) return 'rushing';
  return 'on_pace';
}

function skillAdvice(row: Pick<SkillReportRow, 'mastery' | 'pacing' | 'avgTimeSec' | 'expectedTimeSec'>): string {
  const target = `about ${row.expectedTimeSec} seconds`;
  if (row.mastery === 'not_enough_data') {
    return 'Answer a few more questions on this skill so we can tell how you are doing.';
  }
  if (row.pacing === 'rushing') {
    return `You are answering quickly but missing points. Slow down to ${target} per question and check your work before you choose.`;
  }
  if (row.mastery === 'weak' && row.pacing === 'slow') {
    return `This skill is costing you time and points. Review the explanations for questions you missed, then practice easy and medium ones until each takes ${target}.`;
  }
  if (row.mastery === 'weak') {
    return 'Review the explanations for questions you missed here, then practice this skill starting with easier questions.';
  }
  if (row.pacing === 'slow') {
    return `You usually get these right but take too long. Aim for ${target}; if you are stuck past that, guess, mark it, and come back.`;
  }
  if (row.mastery === 'developing') {
    return 'You are close. Practice medium and hard questions on this skill to make it reliable.';
  }
  return 'Strong skill. Keep it fresh with a few hard questions now and then.';
}

function overallPacingAdvice(status: SkillPacing, ratio: number | null): string {
  if (status === 'not_enough_data' || ratio === null) {
    return 'Answer at least a few timed questions to get pacing advice.';
  }
  const pct = Math.round(Math.abs(ratio - 1) * 100);
  if (status === 'slow') {
    return `On average you spend ${pct}% more time than the SAT allows per question. Practice with a timer, and skip and return to questions that take more than twice the target.`;
  }
  if (status === 'rushing') {
    return `On average you finish ${pct}% faster than needed and lose points to careless mistakes. Use the extra time to re-read the question and check your answer.`;
  }
  return 'Your overall pace fits the SAT time limits. Keep practicing with a timer to hold it.';
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const round2 = (n: number) => Math.round(n * 100) / 100;

const masteryRank: Record<SkillMastery, number> = { weak: 0, developing: 1, strong: 2, not_enough_data: 3 };

export function buildSkillReport(attempts: SkillAttemptInput[]): SkillReport {
  type Acc = {
    subjectSlug: string;
    topicName: string;
    topics: Set<string>;
    attempts: number;
    correct: number;
    timed: number;
    timeSum: number;
    ratioSum: number;
    expectedSum: number;
  };
  const bySkill = new Map<string, Acc>();
  let totalTimed = 0;
  let totalRatio = 0;
  let totalCorrect = 0;

  for (const a of attempts) {
    const key = `${a.subjectSlug}\u0000${a.skill}`;
    let acc = bySkill.get(key);
    if (!acc) {
      acc = { subjectSlug: a.subjectSlug, topicName: a.topicName, topics: new Set(), attempts: 0, correct: 0, timed: 0, timeSum: 0, ratioSum: 0, expectedSum: 0 };
      bySkill.set(key, acc);
    }
    acc.attempts += 1;
    acc.topics.add(a.topicName);
    acc.expectedSum += a.expectedTimeSec;
    if (a.isCorrect) {
      acc.correct += 1;
      totalCorrect += 1;
    }
    if (a.timeSpentSec !== null && a.timeSpentSec > 0 && a.expectedTimeSec > 0) {
      const ratio = a.timeSpentSec / a.expectedTimeSec;
      acc.timed += 1;
      acc.timeSum += a.timeSpentSec;
      acc.ratioSum += ratio;
      totalTimed += 1;
      totalRatio += ratio;
    }
  }

  const skills: SkillReportRow[] = [];
  for (const [key, acc] of bySkill) {
    const skill = key.slice(key.indexOf('\u0000') + 1);
    const accuracyPct = Math.round((acc.correct / acc.attempts) * 100);
    const paceRatio = acc.timed > 0 ? round2(acc.ratioSum / acc.timed) : null;
    const mastery = classifyMastery(acc.attempts, accuracyPct);
    const pacing = classifyPacing(acc.timed, paceRatio, accuracyPct);
    const expectedTimeSec = Math.round(acc.expectedSum / acc.attempts);
    const avgTimeSec = acc.timed > 0 ? round1(acc.timeSum / acc.timed) : null;
    skills.push({
      skill,
      subjectSlug: acc.subjectSlug,
      // A tag that spans several topics shows no single topic.
      topicName: acc.topics.size === 1 ? acc.topicName : skill,
      attempts: acc.attempts,
      correct: acc.correct,
      accuracyPct,
      avgTimeSec,
      expectedTimeSec,
      paceRatio,
      mastery,
      pacing,
      advice: skillAdvice({ mastery, pacing, avgTimeSec, expectedTimeSec }),
    });
  }

  skills.sort(
    (a, b) =>
      masteryRank[a.mastery] - masteryRank[b.mastery] ||
      a.accuracyPct - b.accuracyPct ||
      b.attempts - a.attempts ||
      a.skill.localeCompare(b.skill)
  );

  const weakAreas = skills
    .filter((s) => s.mastery === 'weak' || s.pacing === 'rushing' || (s.mastery === 'developing' && s.pacing === 'slow'))
    .slice(0, 5);

  const overallRatio = totalTimed > 0 ? round2(totalRatio / totalTimed) : null;
  const overallAccuracy = attempts.length > 0 ? Math.round((totalCorrect / attempts.length) * 100) : 0;
  const overallStatus = classifyPacing(totalTimed, overallRatio, overallAccuracy);

  return {
    totalAttempts: attempts.length,
    skills,
    weakAreas,
    pacing: {
      timedAttempts: totalTimed,
      paceRatio: overallRatio,
      status: overallStatus,
      slowSkills: skills.filter((s) => s.pacing === 'slow').map((s) => s.skill),
      rushedSkills: skills.filter((s) => s.pacing === 'rushing').map((s) => s.skill),
      advice: overallPacingAdvice(overallStatus, overallRatio),
    },
  };
}
