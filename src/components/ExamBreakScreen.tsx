import React, { useEffect, useRef, useState } from 'react';
import { Coffee, Loader2 } from 'lucide-react';

/**
 * 10-minute break between Reading & Writing and Math, like on test day. In practice the student
 * can resume early; when the countdown reaches 0 the test resumes automatically.
 */
export function ExamBreakScreen({
  endsAt,
  nextModuleTitle,
  resuming,
  error,
  onResume,
}: {
  endsAt: number;
  nextModuleTitle?: string;
  resuming: boolean;
  error?: string | null;
  onResume: () => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  const autoResumedRef = useRef(false);
  const remainingSec = Math.max(0, Math.ceil((endsAt - now) / 1000));

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (remainingSec === 0 && !autoResumedRef.current && !resuming) {
      autoResumedRef.current = true;
      onResume();
    }
  }, [remainingSec, resuming, onResume]);

  const mm = String(Math.floor(remainingSec / 60)).padStart(2, '0');
  const ss = String(remainingSec % 60).padStart(2, '0');

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-slate-950 text-slate-100"
      role="dialog"
      aria-modal="true"
      aria-label="Break between test sections"
    >
      <div className="min-h-full flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-4xl grid gap-8 md:grid-cols-[18rem_1fr] items-start">
          <div className="space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600 text-white font-display font-bold">
                S
              </div>
              <span className="font-display text-2xl font-bold tracking-tight">SatlyPrep</span>
            </div>
            <div className="rounded-2xl bg-slate-900 border border-slate-800 p-6 text-center">
              <div className="text-xs text-slate-400">Break time remaining</div>
              <div
                className="mt-1 font-display text-6xl font-bold tabular-nums"
                role="timer"
                aria-live="off"
                aria-label={`${Math.floor(remainingSec / 60)} minutes ${remainingSec % 60} seconds left`}
              >
                {mm}:{ss}
              </div>
            </div>
            <button
              type="button"
              onClick={onResume}
              disabled={resuming}
              className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold"
            >
              {resuming && <Loader2 className="h-4 w-4 animate-spin" />}
              Resume Testing
            </button>
            {error && <p className="text-xs text-rose-400">{error}</p>}
          </div>

          <div className="space-y-5">
            <div>
              <h1 className="flex items-center gap-2 text-xl font-display font-bold">
                <Coffee className="h-5 w-5 text-amber-400" /> Section break
              </h1>
              <p className="mt-2 text-sm text-slate-300 leading-relaxed">
                Reading &amp; Writing is done. Stretch, drink some water and rest your eyes.
                {nextModuleTitle ? ` Next up: ${nextModuleTitle}.` : ''} Your Math timer starts when
                you resume. In practice you can resume early; on test day you wait for the full 10
                minutes.
              </p>
            </div>
            <div>
              <h2 className="text-base font-display font-semibold">On test day</h2>
              <ul className="mt-2 space-y-1.5 text-sm text-slate-300 list-disc pl-5">
                <li>Don’t disturb students who are still testing.</li>
                <li>Don’t exit the testing app or close your device.</li>
                <li>Don’t use phones, smartwatches, notes, textbooks or the internet.</li>
                <li>Don’t eat or drink near any testing device.</li>
                <li>Don’t talk in the testing room, and don’t discuss the exam with anyone.</li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
