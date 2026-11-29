import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, CheckCircle2, Crown, Lock, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { parseExplanationSteps } from '../lib/explanationSteps.ts';
import { MathText } from './MathText.tsx';
import { DesmosGuideModal } from './DesmosGuideModal.tsx';

export interface StepByStepExplanationProps {
  questionId?: number;
  questionCode?: string;
  hasDesmosGuide?: boolean;
  explanation?: string | null;
  explanationSteps?: string[];
  totalExplanationSteps?: number;
  explanationStepsLocked?: boolean;
  resetKey?: string | number;
  compact?: boolean;
}

export function StepByStepExplanation({
  questionId,
  questionCode,
  hasDesmosGuide = false,
  explanation,
  explanationSteps,
  totalExplanationSteps,
  explanationStepsLocked,
  resetKey,
  compact = false,
}: StepByStepExplanationProps) {
  const { isPremium, profile, securityStatus, apiFetch, openUpgradePrompt } = useAuth();

  const hasFullAccess = Boolean(
    isPremium ||
      (profile?.role === 'admin' &&
        securityStatus.twoFactorVerified &&
        securityStatus.adminGateVerified)
  );

  const [fetchedSteps, setFetchedSteps] = useState<string[] | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [revealedCount, setRevealedCount] = useState(1);
  const [desmosGuideOpen, setDesmosGuideOpen] = useState(false);
  const pendingUnlockAdvanceRef = useRef(false);

  const baseSteps = useMemo(() => {
    if (explanationSteps && explanationSteps.length > 0) {
      return explanationSteps;
    }
    return parseExplanationSteps(explanation);
  }, [explanation, explanationSteps]);

  const activeSteps = fetchedSteps && fetchedSteps.length > 0 ? fetchedSteps : baseSteps;
  const totalSteps = Math.max(activeSteps.length, totalExplanationSteps ?? activeSteps.length);
  const needsRemoteFetch =
    hasFullAccess &&
    Boolean(questionId) &&
    (Boolean(explanationStepsLocked) || activeSteps.length < totalSteps);

  // Reset step progression when switching questions or when explanation text changes (e.g. admin edit)
  useEffect(() => {
    setFetchedSteps(null);
    setFetchError(null);
    setRevealedCount(1);
    setDesmosGuideOpen(false);
    pendingUnlockAdvanceRef.current = false;
  }, [resetKey, questionId, explanation]);

  // If user upgrades (e.g. activates 3-day free trial) while viewing a gated explanation, unlock steps from server
  useEffect(() => {
    if (!needsRemoteFetch || !questionId) return;
    let cancelled = false;
    setLoadingMore(true);
    setFetchError(null);

    apiFetch<{
      explanationSteps?: string[];
      explanation?: string;
    }>(`/api/question-bank/questions/${questionId}/explanation`)
      .then((res) => {
        if (cancelled) return;
        const nextSteps =
          res.explanationSteps && res.explanationSteps.length > 0
            ? res.explanationSteps
            : parseExplanationSteps(res.explanation);
        if (nextSteps.length > 0) {
          setFetchedSteps(nextSteps);
          if (pendingUnlockAdvanceRef.current) {
            pendingUnlockAdvanceRef.current = false;
            setRevealedCount((prev) => Math.min(nextSteps.length, Math.max(prev + 1, 2)));
          }
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setFetchError(err instanceof Error ? err.message : 'Could not load remaining steps.');
      })
      .finally(() => {
        if (!cancelled) setLoadingMore(false);
      });

    return () => {
      cancelled = true;
    };
  }, [apiFetch, needsRemoteFetch, questionId]);

  if (totalSteps === 0 || activeSteps.length === 0) {
    return null;
  }

  // Single-step short explanations render cleanly as Step 1 without a locked Next Step button
  const visibleCount = hasFullAccess
    ? Math.min(activeSteps.length, Math.max(1, revealedCount))
    : 1;
  const visibleSteps = activeSteps.slice(0, visibleCount);
  const hasMoreSteps = visibleCount < totalSteps;
  const nextStepNumber = visibleCount + 1;

  const handleNextStep = () => {
    if (!hasFullAccess) {
      pendingUnlockAdvanceRef.current = true;
      openUpgradePrompt(
        'Step 1 is unlocked for free. Upgrade to SatlyPrep Pro (or start your 3-day free trial) to unlock the remaining step-by-step explanation.'
      );
      return;
    }

    if (needsRemoteFetch && visibleCount >= activeSteps.length) {
      pendingUnlockAdvanceRef.current = true;
      return;
    }

    setRevealedCount((prev) => Math.min(totalSteps, prev + 1));
  };

  const handleShowAll = () => {
    if (!hasFullAccess) {
      openUpgradePrompt(
        'Upgrade to SatlyPrep Pro to unlock all explanation steps at once.'
      );
      return;
    }
    setRevealedCount(totalSteps);
  };

  return (
    <div className={compact ? 'space-y-2.5' : 'space-y-3'}>
      {/* Step progress header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          {totalSteps > 1
            ? `Step-by-Step Explanation · ${visibleCount} of ${totalSteps} ${
                visibleCount === 1 ? 'Step' : 'Steps'
              } Unlocked`
            : 'Explanation'}
        </span>
        <div className="flex items-center gap-2 ml-auto">
          {hasDesmosGuide && questionId && (
            <button
              type="button"
              onClick={() => setDesmosGuideOpen(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-purple-600 hover:bg-purple-700 text-white border border-purple-500 shadow-xs whitespace-nowrap transition-colors cursor-pointer"
            >
              <Sparkles className="h-3 w-3" />
              <span>Show how to solve with Desmos</span>
            </button>
          )}
          {hasFullAccess && hasMoreSteps && totalSteps - visibleCount > 1 && (
            <button
              type="button"
              disabled={loadingMore}
              onClick={handleShowAll}
              className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline disabled:opacity-50"
            >
              Show All Steps
            </button>
          )}
        </div>
      </div>

      {/* Rendered unlocked steps */}
      <div className={compact ? 'space-y-2' : 'space-y-2.5'}>
        {visibleSteps.map((stepText, idx) => {
          const stepNum = idx + 1;
          return (
            <div
              key={`${stepNum}-${stepText.slice(0, 24)}`}
              className={`rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900/90 ${
                compact ? 'p-3' : 'p-3.5'
              }`}
            >
              {totalSteps > 1 && (
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-mono font-bold text-blue-700 dark:text-blue-300">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                    <span>Step {stepNum}</span>
                  </span>
                  {stepNum === 1 && !hasFullAccess && totalSteps > 1 && (
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-emerald-600 dark:text-emerald-400">
                      Free Preview
                    </span>
                  )}
                </div>
              )}
              <div
                className={`${
                  compact ? 'text-xs' : 'text-sm'
                } text-slate-700 dark:text-slate-300 leading-relaxed`}
              >
                <MathText text={stepText} />
              </div>
            </div>
          );
        })}
      </div>

      {fetchError && (
        <div className="text-xs text-rose-600 dark:text-rose-400">{fetchError}</div>
      )}

      {/* Next Step control (or Pro lock prompt for Free users) */}
      {hasMoreSteps && (
        <div
          className={`rounded-xl border ${
            hasFullAccess
              ? 'border-blue-200/80 dark:border-blue-900/60 bg-blue-50/50 dark:bg-blue-950/20'
              : 'border-amber-200/80 dark:border-amber-800/60 bg-amber-50/60 dark:bg-amber-950/25'
          } ${compact ? 'px-3 py-2.5' : 'px-4 py-3'} flex flex-wrap items-center justify-between gap-3`}
        >
          <div className="flex items-center gap-2 min-w-0 text-xs">
            {hasFullAccess ? (
              <span className="text-slate-600 dark:text-slate-300 font-medium">
                {loadingMore
                  ? 'Loading remaining steps...'
                  : `${totalSteps - visibleCount} more ${
                      totalSteps - visibleCount === 1 ? 'step' : 'steps'
                    } available`}
              </span>
            ) : (
              <>
                <Lock className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                <span className="text-amber-900 dark:text-amber-200 font-medium">
                  Step {nextStepNumber}
                  {totalSteps > nextStepNumber ? `–${totalSteps}` : ''} require SatlyPrep Pro
                </span>
              </>
            )}
          </div>

          <button
            type="button"
            disabled={loadingMore}
            onClick={handleNextStep}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 ${
              hasFullAccess
                ? 'bg-blue-600 hover:bg-blue-700 text-white'
                : 'bg-amber-500 hover:bg-amber-600 text-white'
            }`}
          >
            {!hasFullAccess && <Crown className="h-3.5 w-3.5" />}
            <span>
              {hasFullAccess
                ? loadingMore
                  ? 'Loading...'
                  : `Next Step (${nextStepNumber}/${totalSteps})`
                : `Next Step`}
            </span>
            {hasFullAccess ? (
              <ArrowRight className="h-3.5 w-3.5" />
            ) : (
              <Lock className="h-3 w-3 opacity-90" />
            )}
          </button>
        </div>
      )}
      {hasDesmosGuide && questionId && (
        <DesmosGuideModal
          isOpen={desmosGuideOpen}
          questionId={questionId}
          questionCode={questionCode}
          onClose={() => setDesmosGuideOpen(false)}
        />
      )}
    </div>
  );
}
