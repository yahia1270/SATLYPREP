import React, { useEffect, useMemo, useState } from 'react';
import { EscapeToClose } from '../hooks/useEscapeToClose.ts';
import {
  Calendar,
  CheckCircle2,
  Clock,
  GraduationCap,
  Lock,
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

export function StudentOnboardingModal() {
  const { profile, apiFetch, refreshAccount } = useAuth();
  const publishedExamCount = usePublishedExamCount();
  const [manualOpen, setManualOpen] = useState(false);

  useEffect(() => {
    const onOpenSurvey = () => setManualOpen(true);
    window.addEventListener('satly:open-survey', onOpenSurvey);
    return () => window.removeEventListener('satly:open-survey', onOpenSurvey);
  }, []);

  const shouldOpen = Boolean(profile && (!profile.onboardingCompleted || manualOpen));

  const upcomingExams = useMemo(() => getSatExamsOpenForRegistration(), []);

  const [displayName, setDisplayName] = useState('');
  const [examSelection, setExamSelection] = useState<string>('');
  const [customExamDate, setCustomExamDate] = useState<string>('');
  const [targetScore, setTargetScore] = useState<number>(1450);
  const [hasPreviousScore, setHasPreviousScore] = useState<boolean>(false);
  const [previousScore, setPreviousScore] = useState<number>(1150);
  const [gradeLevel, setGradeLevel] = useState<string>('11th Grade (Junior)');
  const [focusSection, setFocusSection] = useState<'balanced' | 'reading-writing' | 'math'>('balanced');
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
    }
    if (profile.focusSection) {
      setFocusSection(profile.focusSection);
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!cooldown.isLocked && !usernameCheck.valid) {
      setError(usernameCheck.error || 'Please enter a valid username.');
      return;
    }

    if (clampedTarget < 400 || clampedTarget > 1600) {
      setError('Wanted score must be between 400 and 1600.');
      return;
    }

    if (hasPreviousScore && (clampedPrev === null || clampedPrev < 400 || clampedPrev > 1600)) {
      setError('Previous score must be between 400 and 1600.');
      return;
    }

    if (examSelection === 'custom' && !customExamDate) {
      setError('Please pick your custom exam date or select an upcoming SAT date.');
      return;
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
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save your study survey.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDismissOrClose = async () => {
    if (profile.onboardingCompleted && manualOpen) {
      setManualOpen(false);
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
        className="modal-panel w-full max-w-2xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl"
      >
        {/* Header */}
        <div className="modal-sticky-header px-4 sm:px-6 py-4 sm:py-5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Welcome to SatlyPrep · Quick Student Setup</span>
            </div>
            <h2
              id="student-onboarding-title"
              className="text-xl sm:text-2xl font-display font-bold text-slate-900 dark:text-white mt-1"
            >
              Set Up Your Digital SAT Profile
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1">
              Tell us a few details so we can customize your Study Planner, countdown, and target milestones.
            </p>
          </div>
          {canDismiss && (
            <button
              type="button"
              disabled={submitting}
              onClick={handleDismissOrClose}
              aria-label="Close survey"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 shrink-0"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {error && (
            <div className="rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-xs sm:text-sm text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          {/* 1. Username with 14-day lock notice */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="survey-username"
                className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5"
              >
                <Lock className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                <span>Choose Your Username</span>
              </label>
              <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 px-2 py-0.5 rounded-md">
                Locked for 14 days after saving
              </span>
            </div>

            <input
              id="survey-username"
              type="text"
              required
              maxLength={40}
              disabled={cooldown.isLocked || submitting}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="e.g., AlexK_SAT"
              className={`w-full px-3.5 py-2.5 rounded-xl border bg-white dark:bg-slate-900 text-sm font-medium disabled:opacity-60 ${
                displayName.trim().length > 0 && !usernameCheck.valid
                  ? 'border-rose-400 dark:border-rose-700'
                  : 'border-slate-200 dark:border-slate-700'
              }`}
            />

            {cooldown.isLocked ? (
              <p className="text-[11px] text-amber-700 dark:text-amber-300">
                Your username is currently locked ({cooldown.remainingLabel} remaining). Only an admin can update it sooner.
              </p>
            ) : displayName.trim().length > 0 && !usernameCheck.valid ? (
              <p className="text-[11px] text-rose-600 dark:text-rose-400">
                {usernameCheck.error}
              </p>
            ) : (
              <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                {displayName.trim().length >= 2 && (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                )}
                <span>
                  Shown on your profile and score reports. Once set, you cannot edit it for 14 days unless an admin updates it.
                </span>
              </p>
            )}
          </div>

          {/* 2. Real Next SAT Exam Day Dropdown */}
          <div className="space-y-2">
            <label
              htmlFor="survey-exam-date"
              className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5"
            >
              <Calendar className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
              <span>When is your next SAT exam day?</span>
            </label>
            <select
              id="survey-exam-date"
              value={examSelection}
              onChange={(e) => setExamSelection(e.target.value)}
              disabled={submitting}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            >
              {upcomingExams.map((ex) => (
                <option key={ex.date} value={ex.date}>
                  {ex.label} ({ex.status === 'official' ? 'Official' : 'Anticipated'} · {ex.daysUntil}d left · Reg. {ex.registrationDeadline})
                </option>
              ))}
              <option value="custom">School Day SAT / Other Custom Date</option>
              <option value="">Not registered yet / Undecided</option>
            </select>

            {examSelection === 'custom' && (
              <input
                type="date"
                value={customExamDate}
                min={new Date().toISOString().slice(0, 10)}
                onChange={(e) => setCustomExamDate(e.target.value)}
                required
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            )}
          </div>

          {/* 3 & 4. Wanted Score (400-1600) + Last Score (optional) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Wanted Score */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="survey-target-score"
                  className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5"
                >
                  <Target className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>Wanted Score (400–1600)</span>
                </label>
                <span className="font-mono text-sm font-bold text-blue-600 dark:text-blue-400 tabular-nums">
                  {clampedTarget}
                </span>
              </div>

              <input
                id="survey-target-score"
                type="number"
                min={400}
                max={1600}
                step={10}
                required
                value={targetScore}
                onChange={(e) => setTargetScore(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
              />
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
              <div className="flex flex-wrap gap-1.5">
                {[1250, 1350, 1450, 1550, 1600].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setTargetScore(preset)}
                    className={`px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold border transition-colors ${
                      clampedTarget === preset
                        ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            {/* Last Score (if any) */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
              <label className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                <TrendingUp className="h-3.5 w-3.5 text-purple-600 dark:text-purple-400" />
                <span>Last SAT / Practice Score</span>
              </label>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setHasPreviousScore(false)}
                  className={`py-1.5 px-2.5 rounded-lg border text-xs font-semibold transition-colors ${
                    !hasPreviousScore
                      ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  No Score Yet
                </button>
                <button
                  type="button"
                  onClick={() => setHasPreviousScore(true)}
                  className={`py-1.5 px-2.5 rounded-lg border text-xs font-semibold transition-colors ${
                    hasPreviousScore
                      ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  I Have a Score
                </button>
              </div>

              {hasPreviousScore ? (
                <div className="space-y-1.5">
                  <input
                    type="number"
                    min={400}
                    max={1600}
                    step={10}
                    value={previousScore}
                    onChange={(e) => setPreviousScore(Number(e.target.value))}
                    placeholder="400–1600"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
                  />
                  {scoreDiff !== null && (
                    <p
                      className={`text-[11px] font-semibold ${
                        scoreDiff > 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {scoreDiff > 0
                        ? `+${scoreDiff} pts improvement goal from ${clampedPrev} to ${clampedTarget}`
                        : `Baseline score: ${clampedPrev}`}
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed pt-1">
                  {publishedExamCount && publishedExamCount > 0
                    ? 'No problem! Try Full-Length Practice Test #1 or FLASH to establish your baseline score.'
                    : 'No problem! Try FLASH to establish your baseline score.'}
                </p>
              )}
            </div>
          </div>

          {/* 5. Important Extra Context: Grade, Focus Area, Study Pace, Goal */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="survey-grade"
                className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5 mb-1.5"
              >
                <GraduationCap className="h-3.5 w-3.5 text-slate-500" />
                <span>Current Grade Level</span>
              </label>
              <select
                id="survey-grade"
                value={gradeLevel}
                onChange={(e) => setGradeLevel(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                {GRADE_LEVEL_OPTIONS.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-bold text-slate-800 dark:text-slate-100 block mb-1.5">
                Biggest Focus Area
              </label>
              <select
                value={focusSection}
                onChange={(e) =>
                  setFocusSection(e.target.value as 'balanced' | 'reading-writing' | 'math')
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                {FOCUS_SECTION_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor="survey-daily-goal"
                className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5 mb-1.5"
              >
                <Clock className="h-3.5 w-3.5 text-slate-500" />
                <span>Daily Questions</span>
              </label>
              <input
                id="survey-daily-goal"
                type="number"
                min={5}
                max={200}
                value={dailyQuestionGoal}
                onChange={(e) => setDailyQuestionGoal(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
              />
            </div>

            <div>
              <label
                htmlFor="survey-weekly-hours"
                className="text-xs font-bold text-slate-800 dark:text-slate-100 block mb-1.5"
              >
                Hours / Week
              </label>
              <input
                id="survey-weekly-hours"
                type="number"
                min={1}
                max={60}
                value={weeklyStudyHours}
                onChange={(e) => setWeeklyStudyHours(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
              />
            </div>

            <div>
              <label
                htmlFor="survey-study-goal"
                className="text-xs font-bold text-slate-800 dark:text-slate-100 block mb-1.5"
              >
                Personal Goal Note
              </label>
              <input
                id="survey-study-goal"
                type="text"
                maxLength={120}
                value={studyGoal}
                onChange={(e) => setStudyGoal(e.target.value)}
                placeholder={`Reach ${clampedTarget}+ on the SAT`}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
          </div>

          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              You can adjust your exam date and score goals anytime in Account Settings.
            </p>
            <div className="flex items-center justify-end gap-2">
              {canDismiss && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleDismissOrClose}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  {profile.onboardingCompleted ? 'Cancel' : 'Skip (Admin)'}
                </button>
              )}
              <button
                type="submit"
                disabled={submitting || (!cooldown.isLocked && !usernameCheck.valid)}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold transition-colors whitespace-nowrap"
              >
                <span>{submitting ? 'Saving Setup...' : 'Save & Start Studying'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
