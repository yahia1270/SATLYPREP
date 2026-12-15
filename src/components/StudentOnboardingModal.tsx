import React, { useEffect, useMemo, useState } from 'react';
import { EscapeToClose } from '../hooks/useEscapeToClose.ts';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calculator,
  Calendar,
  CheckCircle2,
  Clock,
  GraduationCap,
  Lock,
  Scale,
  Sparkles,
  Target,
  TrendingUp,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { usePublishedExamCount } from '../hooks/usePublishedExamCount.ts';
import {
  FOCUS_SECTION_OPTIONS,
  GRADE_LEVEL_OPTIONS,
  getSatExamsOpenForRegistration,
  isKnownSatExamDate,
} from '../lib/satDates.ts';
import {
  getUsernameCooldownStatus,
  validateDisplayName,
} from '../lib/usernameValidation.ts';

type FocusSection = 'balanced' | 'reading-writing' | 'math';

/**
 * Steps are ordered easiest-first: quick taps up front, typing (and the
 * username, which locks for 14 days) at the end.
 */
const STEPS = ['grade', 'focus', 'exam', 'target', 'previous', 'pace', 'username'] as const;
type StepId = (typeof STEPS)[number];

const FOCUS_ICONS: Record<FocusSection, React.ComponentType<{ className?: string }>> = {
  balanced: Scale,
  'reading-writing': BookOpen,
  math: Calculator,
};

const GRADE_REPLIES: Record<string, string> = {
  '9th Grade (Freshman)': 'Starting early is a superpower. You have plenty of runway.',
  '10th Grade (Sophomore)': 'Great timing. Sophomore year is ideal for building fundamentals.',
  '11th Grade (Junior)': 'Junior year is prime SAT season. Let’s make it count.',
  '12th Grade (Senior)': 'Senior sprint! We’ll keep your plan focused and efficient.',
  'Gap Year / Other': 'Every path works. We’ll tailor the plan to you.',
};

const FOCUS_REPLIES: Record<FocusSection, string> = {
  balanced: 'Balanced it is. We’ll split practice evenly across both sections.',
  'reading-writing': 'Got it. We’ll lean your daily mix toward Reading & Writing.',
  math: 'Got it. We’ll lean your daily mix toward Math.',
};

const PACE_PRESETS = [
  { label: 'Light', daily: 10, hours: 4 },
  { label: 'Steady', daily: 15, hours: 8 },
  { label: 'Intense', daily: 30, hours: 14 },
];

/** The "answer back": a short reply that reacts to what was just entered. */
const Reply = ({ children, tone = 'good' }: { children: React.ReactNode; tone?: 'good' | 'info' }) => (
  <div
    aria-live="polite"
    className={`onboarding-reply flex items-start gap-2 rounded-xl px-3.5 py-2.5 text-sm ${
      tone === 'good'
        ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
        : 'bg-blue-50 text-blue-800 dark:bg-blue-950/40 dark:text-blue-300'
    }`}
  >
    <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0" />
    <span>{children}</span>
  </div>
);

const StepHeading = ({
  icon: Icon,
  title,
  hint,
  htmlFor,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  hint?: string;
  htmlFor?: string;
}) => (
  <div className="space-y-1.5">
    <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400">
      <Icon className="h-5 w-5" />
    </div>
    {htmlFor ? (
      <label
        htmlFor={htmlFor}
        id="student-onboarding-title"
        className="block text-xl sm:text-2xl font-display font-bold text-slate-900 dark:text-white"
      >
        {title}
      </label>
    ) : (
      <h2
        id="student-onboarding-title"
        className="text-xl sm:text-2xl font-display font-bold text-slate-900 dark:text-white"
      >
        {title}
      </h2>
    )}
    {hint && <p className="text-sm text-slate-500 dark:text-slate-400">{hint}</p>}
  </div>
);

export function StudentOnboardingModal() {
  const { profile, apiFetch, refreshAccount } = useAuth();
  const publishedExamCount = usePublishedExamCount();
  const [manualOpen, setManualOpen] = useState(false);

  useEffect(() => {
    const onOpenSurvey = () => {
      setManualOpen(true);
      setStepIndex(0);
    };
    window.addEventListener('satly:open-survey', onOpenSurvey);
    return () => window.removeEventListener('satly:open-survey', onOpenSurvey);
  }, []);

  const shouldOpen = Boolean(profile && (!profile.onboardingCompleted || manualOpen));

  const upcomingExams = useMemo(() => getSatExamsOpenForRegistration(), []);

  const [stepIndex, setStepIndex] = useState(0);
  const [direction, setDirection] = useState<'forward' | 'back'>('forward');

  const [displayName, setDisplayName] = useState('');
  const [examSelection, setExamSelection] = useState<string>('');
  const [customExamDate, setCustomExamDate] = useState<string>('');
  const [targetScore, setTargetScore] = useState<number>(1450);
  const [hasPreviousScore, setHasPreviousScore] = useState<boolean>(false);
  const [previousScore, setPreviousScore] = useState<number>(1150);
  const [gradeLevel, setGradeLevel] = useState<string>('11th Grade (Junior)');
  const [gradeTouched, setGradeTouched] = useState(false);
  const [focusSection, setFocusSection] = useState<FocusSection>('balanced');
  const [focusTouched, setFocusTouched] = useState(false);
  const [dailyQuestionGoal, setDailyQuestionGoal] = useState<number>(15);
  const [weeklyStudyHours, setWeeklyStudyHours] = useState<number>(8);
  const [studyGoal, setStudyGoal] = useState<string>('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!profile) return;
    setDisplayName(profile.displayName || '');
    setTargetScore(profile.targetScore || 1450);
    if (profile.previousScore !== null && profile.previousScore !== undefined) {
      setHasPreviousScore(true);
      setPreviousScore(profile.previousScore);
    } else {
      setHasPreviousScore(false);
    }
    if (profile.gradeLevel) {
      setGradeLevel(profile.gradeLevel);
      setGradeTouched(true);
    }
    if (profile.focusSection) {
      setFocusSection(profile.focusSection);
      setFocusTouched(true);
    }
    if (profile.dailyQuestionGoal) {
      setDailyQuestionGoal(profile.dailyQuestionGoal);
    }
    if (profile.weeklyStudyHours) {
      setWeeklyStudyHours(profile.weeklyStudyHours);
    }
    if (profile.examDate) {
      if (
        isKnownSatExamDate(profile.examDate) &&
        upcomingExams.some((ex) => ex.date === profile.examDate)
      ) {
        setExamSelection(profile.examDate);
      } else {
        setExamSelection('custom');
        setCustomExamDate(profile.examDate);
      }
    } else if (upcomingExams.length > 0) {
      setExamSelection(upcomingExams[0].date);
    } else {
      setExamSelection('');
    }
  }, [profile, upcomingExams]);

  if (!shouldOpen || !profile) {
    return null;
  }

  const isAdmin = profile.role === 'admin';
  const cooldown = getUsernameCooldownStatus(profile.usernameUpdatedAt, profile.role);
  const usernameCheck = validateDisplayName(displayName, { isAdmin });
  const resolvedExamDate =
    examSelection === 'custom'
      ? customExamDate.trim() || null
      : examSelection.trim() || null;

  const clampedTarget = Math.min(1600, Math.max(400, Number(targetScore) || 1450));
  const clampedPrev = hasPreviousScore
    ? Math.min(1600, Math.max(400, Number(previousScore) || 1100))
    : null;
  const scoreDiff = clampedPrev !== null ? clampedTarget - clampedPrev : null;

  const step: StepId = STEPS[stepIndex];
  const isLastStep = stepIndex === STEPS.length - 1;
  const progressPct = Math.round(((stepIndex + 1) / STEPS.length) * 100);

  const daysUntilExam = (() => {
    if (!resolvedExamDate) return null;
    const target = new Date(`${resolvedExamDate}T00:00:00`);
    if (Number.isNaN(target.getTime())) return null;
    return Math.ceil((target.getTime() - Date.now()) / 86_400_000);
  })();

  /** Returns an error message if the current step can't be left yet. */
  const validateStep = (id: StepId): string | null => {
    switch (id) {
      case 'exam':
        if (examSelection === 'custom' && !customExamDate) {
          return 'Pick your exam date, or choose one of the upcoming SAT dates.';
        }
        return null;
      case 'target':
        if (!Number.isFinite(Number(targetScore)) || targetScore < 400 || targetScore > 1600) {
          return 'Wanted score must be between 400 and 1600.';
        }
        return null;
      case 'previous':
        if (hasPreviousScore && (previousScore < 400 || previousScore > 1600)) {
          return 'Previous score must be between 400 and 1600.';
        }
        return null;
      case 'pace':
        if (dailyQuestionGoal < 5 || dailyQuestionGoal > 200) {
          return 'Daily questions must be between 5 and 200.';
        }
        if (weeklyStudyHours < 1 || weeklyStudyHours > 60) {
          return 'Hours per week must be between 1 and 60.';
        }
        return null;
      case 'username':
        if (!cooldown.isLocked && !usernameCheck.valid) {
          return usernameCheck.error || 'Please enter a valid username.';
        }
        return null;
      default:
        return null;
    }
  };

  const goNext = () => {
    const stepError = validateStep(step);
    if (stepError) {
      setError(stepError);
      return;
    }
    setError(null);
    setDirection('forward');
    setStepIndex((i) => Math.min(STEPS.length - 1, i + 1));
  };

  const goBack = () => {
    setError(null);
    setDirection('back');
    setStepIndex((i) => Math.max(0, i - 1));
  };

  /** Single-tap answers move on by themselves after a beat so the reply can be read. */
  const autoAdvance = () => {
    window.setTimeout(() => {
      setDirection('forward');
      setStepIndex((i) => (STEPS[i] === step ? Math.min(STEPS.length - 1, i + 1) : i));
    }, 450);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isLastStep) {
      goNext();
      return;
    }
    setError(null);

    for (let i = 0; i < STEPS.length; i += 1) {
      const stepError = validateStep(STEPS[i]);
      if (stepError) {
        setError(stepError);
        setStepIndex(i);
        return;
      }
    }

    setSubmitting(true);
    try {
      await apiFetch('/api/account/onboarding', {
        method: 'POST',
        body: JSON.stringify({
          displayName: cooldown.isLocked ? profile.displayName : usernameCheck.normalized,
          examDate: resolvedExamDate,
          targetScore: clampedTarget,
          previousScore: clampedPrev,
          gradeLevel: gradeLevel || null,
          focusSection,
          dailyQuestionGoal: Math.min(200, Math.max(5, Number(dailyQuestionGoal) || 15)),
          weeklyStudyHours: Math.min(60, Math.max(1, Number(weeklyStudyHours) || 8)),
          studyGoal:
            studyGoal.trim().length >= 2
              ? studyGoal.trim()
              : `Reach ${clampedTarget}+ on the Digital SAT`,
        }),
      });
      await refreshAccount();
      setManualOpen(false);
      setStepIndex(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save your study survey.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDismissOrClose = async () => {
    if (profile.onboardingCompleted && manualOpen) {
      setManualOpen(false);
      setStepIndex(0);
      return;
    }
    if (!isAdmin) return;
    setSubmitting(true);
    setError(null);
    try {
      await apiFetch('/api/account/onboarding/dismiss', { method: 'POST' });
      await refreshAccount();
      setManualOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to skip onboarding.');
    } finally {
      setSubmitting(false);
    }
  };

  const canDismiss = (profile.onboardingCompleted && manualOpen) || isAdmin;

  const optionClass = (selected: boolean) =>
    `w-full flex items-center gap-3 text-left px-4 py-3.5 rounded-xl border-2 text-sm font-semibold transition-all ${
      selected
        ? 'border-blue-600 bg-blue-50 text-blue-800 dark:bg-blue-950/50 dark:text-blue-200 dark:border-blue-500'
        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800/60'
    }`;

  const inputClass =
    'w-full px-4 py-3 rounded-xl border-2 border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-base focus:border-blue-600 dark:focus:border-blue-500 outline-none transition-colors';

  const renderStep = () => {
    switch (step) {
      case 'grade':
        return (
          <>
            <StepHeading
              icon={GraduationCap}
              title="What grade are you in?"
              hint="Let’s start easy. One tap and you’re on your way."
            />
            <div role="radiogroup" aria-labelledby="student-onboarding-title" className="space-y-2">
              {GRADE_LEVEL_OPTIONS.map((g) => (
                <button
                  key={g}
                  type="button"
                  role="radio"
                  aria-checked={gradeTouched && gradeLevel === g}
                  onClick={() => {
                    setGradeLevel(g);
                    setGradeTouched(true);
                    autoAdvance();
                  }}
                  className={optionClass(gradeTouched && gradeLevel === g)}
                >
                  <span className="flex-1">{g}</span>
                  {gradeTouched && gradeLevel === g && <CheckCircle2 className="h-4 w-4 text-blue-600" />}
                </button>
              ))}
            </div>
            {gradeTouched && <Reply>{GRADE_REPLIES[gradeLevel] ?? 'Nice. Noted!'}</Reply>}
          </>
        );

      case 'focus':
        return (
          <>
            <StepHeading
              icon={Target}
              title="Which section needs the most love?"
              hint="We’ll shape your daily practice mix around it."
            />
            <div role="radiogroup" aria-labelledby="student-onboarding-title" className="space-y-2">
              {FOCUS_SECTION_OPTIONS.map((opt) => {
                const Icon = FOCUS_ICONS[opt.value];
                const selected = focusTouched && focusSection === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => {
                      setFocusSection(opt.value);
                      setFocusTouched(true);
                      autoAdvance();
                    }}
                    className={optionClass(selected)}
                  >
                    <Icon className="h-4 w-4 shrink-0 opacity-70" />
                    <span className="flex-1">{opt.label}</span>
                    {selected && <CheckCircle2 className="h-4 w-4 text-blue-600" />}
                  </button>
                );
              })}
            </div>
            {focusTouched && <Reply>{FOCUS_REPLIES[focusSection]}</Reply>}
          </>
        );

      case 'exam':
        return (
          <>
            <StepHeading
              icon={Calendar}
              title="When is your next SAT?"
              hint="This powers your countdown and study planner."
              htmlFor="survey-exam-date"
            />
            <select
              id="survey-exam-date"
              value={examSelection}
              onChange={(e) => setExamSelection(e.target.value)}
              disabled={submitting}
              className={inputClass}
            >
              {upcomingExams.map((ex) => (
                <option key={ex.date} value={ex.date}>
                  {ex.label} ({ex.status === 'official' ? 'Official' : 'Anticipated'} · Reg. {ex.registrationDeadline})
                </option>
              ))}
              <option value="custom">School day SAT or another date</option>
              <option value="">Not signed up yet</option>
            </select>
            {examSelection === 'custom' && (
              <input
                type="date"
                aria-label="Custom exam date"
                value={customExamDate}
                min={new Date().toISOString().slice(0, 10)}
                onChange={(e) => setCustomExamDate(e.target.value)}
                className={inputClass}
              />
            )}
            {daysUntilExam !== null && daysUntilExam > 0 ? (
              <Reply>
                {daysUntilExam} days to go
                {daysUntilExam >= 14 ? ` (about ${Math.round(daysUntilExam / 7)} weeks)` : ''}. Plenty we can do
                with that.
              </Reply>
            ) : examSelection === '' ? (
              <Reply tone="info">No problem. You can add your date later in Settings.</Reply>
            ) : null}
          </>
        );

      case 'target':
        return (
          <>
            <StepHeading
              icon={Target}
              title="What score are you aiming for?"
              hint="Dream a little. You can change it anytime."
              htmlFor="survey-target-score"
            />
            <div className="text-center">
              <span className="font-mono text-5xl font-bold text-blue-600 dark:text-blue-400 tabular-nums">
                {clampedTarget}
              </span>
              <span className="text-sm text-slate-500 dark:text-slate-400 ml-1">/ 1600</span>
            </div>
            <input
              type="range"
              min={400}
              max={1600}
              step={10}
              value={clampedTarget}
              onChange={(e) => setTargetScore(Number(e.target.value))}
              aria-label="Wanted score slider"
              className="w-full accent-blue-600 cursor-pointer"
            />
            <div className="flex flex-wrap justify-center gap-1.5">
              {[1250, 1350, 1450, 1550, 1600].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setTargetScore(preset)}
                  className={`px-3 py-1 rounded-lg text-xs font-mono font-semibold border transition-colors ${
                    clampedTarget === preset
                      ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
            <input
              id="survey-target-score"
              type="number"
              min={400}
              max={1600}
              step={10}
              value={targetScore}
              onChange={(e) => setTargetScore(Number(e.target.value))}
              className={`${inputClass} font-mono tabular-nums text-center`}
            />
            <Reply>
              {clampedTarget >= 1500
                ? `${clampedTarget}+ puts you in elite territory. Let’s go get it.`
                : clampedTarget >= 1300
                  ? `${clampedTarget} is a strong, competitive goal.`
                  : `${clampedTarget} is a solid target. We’ll build toward it step by step.`}
            </Reply>
          </>
        );

      case 'previous':
        return (
          <>
            <StepHeading
              icon={TrendingUp}
              title="Have you taken the SAT or a practice test?"
              hint="Optional. It helps us measure your progress."
            />
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-pressed={!hasPreviousScore}
                onClick={() => setHasPreviousScore(false)}
                className={optionClass(!hasPreviousScore)}
              >
                Not yet
              </button>
              <button
                type="button"
                aria-pressed={hasPreviousScore}
                onClick={() => setHasPreviousScore(true)}
                className={optionClass(hasPreviousScore)}
              >
                Yes, I have a score
              </button>
            </div>
            {hasPreviousScore && (
              <input
                type="number"
                min={400}
                max={1600}
                step={10}
                aria-label="Last SAT or practice score"
                value={previousScore}
                onChange={(e) => setPreviousScore(Number(e.target.value))}
                placeholder="400–1600"
                className={`${inputClass} font-mono tabular-nums text-center`}
                autoFocus
              />
            )}
            {hasPreviousScore && scoreDiff !== null ? (
              <Reply>
                {scoreDiff > 0
                  ? `+${scoreDiff} points from ${clampedPrev} to ${clampedTarget}. That’s your mission.`
                  : `You’re already at ${clampedPrev}. Let’s lock it in.`}
              </Reply>
            ) : (
              <Reply tone="info">
                {publishedExamCount && publishedExamCount > 0
                  ? 'No problem! Try Full-Length Practice Test #1 or FLASH to find your baseline.'
                  : 'No problem! Try FLASH to find your baseline.'}
              </Reply>
            )}
          </>
        );

      case 'pace':
        return (
          <>
            <StepHeading
              icon={Clock}
              title="How much can you practice?"
              hint="Pick a pace, or fine-tune the numbers."
            />
            <div className="grid grid-cols-3 gap-2">
              {PACE_PRESETS.map((p) => {
                const selected = dailyQuestionGoal === p.daily && weeklyStudyHours === p.hours;
                return (
                  <button
                    key={p.label}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      setDailyQuestionGoal(p.daily);
                      setWeeklyStudyHours(p.hours);
                    }}
                    className={`${optionClass(selected)} flex-col !items-start !gap-0.5`}
                  >
                    <span>{p.label}</span>
                    <span className="text-[11px] font-normal opacity-70">
                      {p.daily} q/day · {p.hours}h/wk
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="survey-daily-goal"
                  className="text-xs font-semibold text-slate-600 dark:text-slate-300 block mb-1"
                >
                  Questions / day
                </label>
                <input
                  id="survey-daily-goal"
                  type="number"
                  min={5}
                  max={200}
                  value={dailyQuestionGoal}
                  onChange={(e) => setDailyQuestionGoal(Number(e.target.value))}
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </div>
              <div>
                <label
                  htmlFor="survey-weekly-hours"
                  className="text-xs font-semibold text-slate-600 dark:text-slate-300 block mb-1"
                >
                  Hours / week
                </label>
                <input
                  id="survey-weekly-hours"
                  type="number"
                  min={1}
                  max={60}
                  value={weeklyStudyHours}
                  onChange={(e) => setWeeklyStudyHours(Number(e.target.value))}
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </div>
            </div>
            {dailyQuestionGoal >= 5 && dailyQuestionGoal <= 200 && (
              <Reply>
                That’s about {(dailyQuestionGoal * 7).toLocaleString()} questions a week
                {daysUntilExam !== null && daysUntilExam > 0
                  ? ` and ~${(dailyQuestionGoal * daysUntilExam).toLocaleString()} before test day`
                  : ''}
                .
              </Reply>
            )}
          </>
        );

      case 'username':
        return (
          <>
            <StepHeading
              icon={Lock}
              title="Last one: pick your username"
              hint="Shown on your profile and score reports. Locked for 14 days after saving."
              htmlFor="survey-username"
            />
            <input
              id="survey-username"
              type="text"
              maxLength={40}
              disabled={cooldown.isLocked || submitting}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="e.g., AlexK_SAT"
              autoFocus
              className={`${inputClass} font-medium disabled:opacity-60 ${
                displayName.trim().length > 0 && !usernameCheck.valid && !cooldown.isLocked
                  ? '!border-rose-400 dark:!border-rose-700'
                  : ''
              }`}
            />
            {cooldown.isLocked ? (
              <Reply tone="info">
                Your username is locked ({cooldown.remainingLabel} remaining). Only an admin can change it sooner.
              </Reply>
            ) : displayName.trim().length > 0 && !usernameCheck.valid ? (
              <p className="text-sm text-rose-600 dark:text-rose-400">{usernameCheck.error}</p>
            ) : displayName.trim().length >= 2 ? (
              <Reply>Looking good, {usernameCheck.normalized || displayName.trim()}!</Reply>
            ) : null}

            <div className="pt-1">
              <label
                htmlFor="survey-study-goal"
                className="text-xs font-semibold text-slate-600 dark:text-slate-300 block mb-1"
              >
                A note about your goal <span className="font-normal text-slate-500 dark:text-slate-400">(optional)</span>
              </label>
              <input
                id="survey-study-goal"
                type="text"
                maxLength={120}
                value={studyGoal}
                onChange={(e) => setStudyGoal(e.target.value)}
                placeholder={`Reach ${clampedTarget}+ on the SAT`}
                className={inputClass}
              />
            </div>
          </>
        );
    }
  };

  const nextDisabled =
    submitting ||
    (step === 'grade' && !gradeTouched) ||
    (step === 'focus' && !focusTouched) ||
    (step === 'username' && !cooldown.isLocked && !usernameCheck.valid);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && canDismiss && !submitting) void handleDismissOrClose();
      }}
    >
      <EscapeToClose
        enabled={canDismiss && !submitting}
        onClose={() => void handleDismissOrClose()}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="student-onboarding-title"
        className="modal-panel w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl"
      >
        {/* Header: progress, so students always know how far there is to go */}
        <div className="modal-sticky-header px-5 sm:px-6 pt-4 pb-3 bg-white dark:bg-slate-900">
          <div className="flex items-center justify-between gap-3">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Welcome to SatlyPrep</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                {stepIndex + 1} of {STEPS.length}
              </span>
              {canDismiss && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleDismissOrClose}
                  aria-label="Close survey"
                  className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
          <div
            className="mt-3 h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progressPct}
            aria-label="Setup progress"
          >
            <div
              className="h-full rounded-full bg-blue-600 transition-[width] duration-500 ease-out"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        <form onSubmit={handleSubmit} className="px-5 sm:px-6 pb-5 sm:pb-6 pt-3">
          <div
            key={step}
            className={`space-y-4 min-h-[300px] ${
              direction === 'forward' ? 'onboarding-step-forward' : 'onboarding-step-back'
            }`}
          >
            {renderStep()}
          </div>

          {error && (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-sm text-rose-700 dark:text-rose-300"
            >
              {error}
            </div>
          )}

          <div className="mt-6 flex items-center justify-between gap-2">
            {stepIndex > 0 ? (
              <button
                type="button"
                disabled={submitting}
                onClick={goBack}
                className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl text-sm font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <ArrowLeft className="h-4 w-4" />
                Back
              </button>
            ) : canDismiss && !profile.onboardingCompleted ? (
              <button
                type="button"
                disabled={submitting}
                onClick={handleDismissOrClose}
                className="px-3 py-2.5 rounded-xl text-xs font-semibold text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Skip (Admin)
              </button>
            ) : (
              <span />
            )}
            <button
              type="submit"
              disabled={nextDisabled}
              className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold transition-colors whitespace-nowrap"
            >
              {isLastStep ? (
                <span>{submitting ? 'Saving…' : 'Save & Start Studying'}</span>
              ) : (
                <>
                  <span>Continue</span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
