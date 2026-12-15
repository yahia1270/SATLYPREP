import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Gamepad2,
  RotateCcw,
  Trophy,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { computeMatchingRoundMetrics } from '../../lib/vocab.ts';

interface MatchingCard {
  wordId: number;
  label: string;
}

interface MatchingStartResponse {
  matchType: 'definition' | 'synonym';
  pairCount: number;
  leftCards: MatchingCard[];
  rightCards: MatchingCard[];
  wordIds: number[];
}

interface MatchingRoundRecord {
  id: number;
  matchType: string;
  pairCount: number;
  matchedPairs: number;
  mistakesCount: number;
  score: number;
  accuracyPct: number;
  timedMode: boolean;
  elapsedSeconds: number;
  completedAt: string;
}

export function VocabMatchingTab({
  onProgressUpdated,
}: {
  onProgressUpdated: () => void;
}) {
  const { apiFetch } = useAuth();
  const [matchType, setMatchType] = useState<'definition' | 'synonym'>('definition');
  const [pairCount, setPairCount] = useState<number>(8);
  const [scope, setScope] = useState<'all' | 'saved' | 'learning' | 'due'>('all');
  const [timedMode, setTimedMode] = useState<boolean>(true);

  const [game, setGame] = useState<MatchingStartResponse | null>(null);
  const [selectedLeft, setSelectedLeft] = useState<number | null>(null);
  const [selectedRight, setSelectedRight] = useState<number | null>(null);
  const [matchedIds, setMatchedIds] = useState<number[]>([]);
  const [mismatchPair, setMismatchPair] = useState<{ left: number; right: number } | null>(null);
  const [mistakesCount, setMistakesCount] = useState(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [completedRound, setCompletedRound] = useState<MatchingRoundRecord | null>(null);
  const [history, setHistory] = useState<MatchingRoundRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    try {
      const res = await apiFetch<{ rounds: MatchingRoundRecord[] }>(
        '/api/vocab/matching/history'
      );
      setHistory(res.rounds || []);
    } catch {
      // Non-blocking history fetch
    }
  }, [apiFetch]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  // Live timer during active round
  useEffect(() => {
    if (!game || completedRound) return;
    const timer = window.setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [completedRound, game]);

  const startRound = async () => {
    setLoading(true);
    setError(null);
    setCompletedRound(null);
    setSelectedLeft(null);
    setSelectedRight(null);
    setMatchedIds([]);
    setMistakesCount(0);
    setElapsedSeconds(0);
    setMismatchPair(null);
    try {
      const res = await apiFetch<MatchingStartResponse>('/api/vocab/matching/start', {
        method: 'POST',
        body: JSON.stringify({ matchType, pairCount, scope }),
      });
      setGame(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start Matching Game.');
    } finally {
      setLoading(false);
    }
  };

  const finishRound = useCallback(
    async (
      activeGame: MatchingStartResponse,
      finalMistakes: number,
      finalElapsed: number
    ) => {
      try {
        const res = await apiFetch<{ round: MatchingRoundRecord }>(
          '/api/vocab/matching/complete',
          {
            method: 'POST',
            body: JSON.stringify({
              matchType: activeGame.matchType,
              pairCount: activeGame.pairCount,
              matchedPairs: activeGame.pairCount,
              mistakesCount: finalMistakes,
              timedMode,
              elapsedSeconds: finalElapsed,
              wordIds: activeGame.wordIds,
            }),
          }
        );
        setCompletedRound(res.round);
        onProgressUpdated();
        void loadHistory();
      } catch {
        const fallback = computeMatchingRoundMetrics({
          pairCount: activeGame.pairCount,
          matchedPairs: activeGame.pairCount,
          mistakesCount: finalMistakes,
          elapsedSeconds: finalElapsed,
          timedMode,
        });
        setCompletedRound({
          id: Date.now(),
          matchType: activeGame.matchType,
          pairCount: activeGame.pairCount,
          matchedPairs: activeGame.pairCount,
          mistakesCount: finalMistakes,
          score: fallback.score,
          accuracyPct: fallback.accuracyPct,
          timedMode,
          elapsedSeconds: finalElapsed,
          completedAt: new Date().toISOString(),
        });
      }
    },
    [apiFetch, loadHistory, onProgressUpdated, timedMode]
  );

  const evaluatePair = (leftWordId: number, rightWordId: number) => {
    if (!game) return;
    if (leftWordId === rightWordId) {
      const nextMatched = [...matchedIds, leftWordId];
      setMatchedIds(nextMatched);
      setSelectedLeft(null);
      setSelectedRight(null);
      if (nextMatched.length >= game.pairCount) {
        void finishRound(game, mistakesCount, elapsedSeconds);
      }
    } else {
      const nextMistakes = mistakesCount + 1;
      setMistakesCount(nextMistakes);
      setMismatchPair({ left: leftWordId, right: rightWordId });
      window.setTimeout(() => {
        setMismatchPair(null);
        setSelectedLeft(null);
        setSelectedRight(null);
      }, 550);
    }
  };

  const handleSelectLeft = (wordId: number) => {
    if (matchedIds.includes(wordId) || mismatchPair || completedRound) return;
    setSelectedLeft(wordId);
    if (selectedRight !== null) {
      evaluatePair(wordId, selectedRight);
    }
  };

  const handleSelectRight = (wordId: number) => {
    if (matchedIds.includes(wordId) || mismatchPair || completedRound) return;
    setSelectedRight(wordId);
    if (selectedLeft !== null) {
      evaluatePair(selectedLeft, wordId);
    }
  };

  const liveMetrics = game
    ? computeMatchingRoundMetrics({
        pairCount: game.pairCount,
        matchedPairs: matchedIds.length,
        mistakesCount,
        elapsedSeconds,
        timedMode,
      })
    : null;

  return (
    <div className="space-y-6">
      {/* Setup Card when not playing */}
      {!game && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
            <div>
              <h2 className="text-lg font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Gamepad2 className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                <span>SAT Vocabulary Matching Game</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Match each word to its definition or closest synonym. Every round picks 5 to 10 pairs at random.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="vocab-matching-match-mode" className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  Match Mode
                </label>
                <select
                  id="vocab-matching-match-mode"
                  value={matchType}
                  onChange={(e) => setMatchType(e.target.value as 'definition' | 'synonym')}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                >
                  <option value="definition">Words ↔ Definitions</option>
                  <option value="synonym">Words ↔ Synonyms</option>
                </select>
              </div>

              <div>
                <label htmlFor="vocab-matching-word-scope" className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  Word Scope
                </label>
                <select
                  id="vocab-matching-word-scope"
                  value={scope}
                  onChange={(e) =>
                    setScope(e.target.value as 'all' | 'saved' | 'learning' | 'due')
                  }
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                >
                  <option value="all">All Curated Words</option>
                  <option value="learning">Currently Learning</option>
                  <option value="saved">My Saved Words</option>
                  <option value="due">Due for Review</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
              <div>
                <div className="flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  <span>Pairs per Round</span>
                  <span className="font-mono tabular-nums text-blue-600 dark:text-blue-400">
                    {pairCount} pairs
                  </span>
                </div>
                <input
                  type="range"
                  min={5}
                  max={10}
                  step={1}
                  value={pairCount}
                  onChange={(e) => setPairCount(Number(e.target.value))}
                  aria-label="Pairs per round"
                  className="w-full accent-blue-600"
                />
                <div className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                  <span>5</span>
                  <span>8</span>
                  <span>10</span>
                </div>
              </div>

              <label className="flex items-center gap-3 rounded-xl border border-slate-200 dark:border-slate-800 px-4 py-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={timedMode}
                  onChange={(e) => setTimedMode(e.target.checked)}
                  className="h-4 w-4 accent-blue-600"
                />
                <div>
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                    Timed Speed Bonus
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Track elapsed seconds for extra points
                  </div>
                </div>
              </label>
            </div>

            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
                {error}
              </div>
            )}

            <button
              type="button"
              disabled={loading}
              onClick={startRound}
              className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              {loading ? 'Shuffling Pairs...' : `Start ${pairCount}-Pair Matching Game`}
            </button>
          </section>

          {/* Recent Rounds History */}
          <section className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <h3 className="text-sm font-display font-bold text-slate-900 dark:text-white mb-4 flex items-center gap-2">
              <Trophy className="h-4 w-4 text-amber-500" />
              <span>Recent Rounds</span>
            </h3>
            {history.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Complete your first round to record your best accuracy and score.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {history.slice(0, 6).map((r) => (
                  <div key={r.id} className="py-2.5 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-semibold text-slate-800 dark:text-slate-200">
                        {r.matchType === 'synonym' ? 'Words ↔ Synonyms' : 'Words ↔ Definitions'}
                      </div>
                      <div className="text-slate-500 dark:text-slate-400 tabular-nums">
                        {r.matchedPairs} pairs · {r.accuracyPct}% acc
                        {r.timedMode ? ` · ${r.elapsedSeconds}s` : ''}
                      </div>
                    </div>
                    <span className="font-mono font-bold text-blue-600 dark:text-blue-400 tabular-nums">
                      {r.score} pts
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Active Game Board */}
      {game && !completedRound && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-3.5">
            <div className="flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums">
              <span className="font-bold text-slate-900 dark:text-white">
                Matched: {matchedIds.length}/{game.pairCount}
              </span>
              <span className="text-rose-700 dark:text-rose-400">
                Mistakes: {mistakesCount}
              </span>
              <span className="text-blue-600 dark:text-blue-400 font-bold">
                Score: {liveMetrics?.score ?? 0}
              </span>
              {timedMode && (
                <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300">
                  <Clock className="h-3.5 w-3.5" />
                  {elapsedSeconds}s
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => setGame(null)}
              className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 cursor-pointer"
            >
              End Game
            </button>
          </div>

          {mismatchPair && (
            <div className="rounded-xl border border-red-500/40 bg-red-50 dark:bg-red-950/40 px-4 py-2 text-xs font-semibold text-rose-700 dark:text-rose-400 flex items-center gap-2">
              <XCircle className="h-4 w-4 shrink-0" />
              <span>Not a match — try another pair.</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Words Column */}
            <div className="space-y-2.5">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 px-1">
                SAT Words
              </div>
              {game.leftCards.map((card) => {
                const isMatched = matchedIds.includes(card.wordId);
                const isSelected = selectedLeft === card.wordId;
                const isMismatch = mismatchPair?.left === card.wordId;
                return (
                  <button
                    key={card.wordId}
                    type="button"
                    disabled={isMatched}
                    onClick={() => handleSelectLeft(card.wordId)}
                    className={`w-full text-left rounded-xl border px-4 py-3.5 text-sm font-semibold transition-all flex items-center justify-between gap-2 cursor-pointer disabled:cursor-default ${
                      isMatched
                        ? 'border-emerald-500/60 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300 opacity-75'
                        : isMismatch
                          ? 'border-red-500 bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-200'
                          : isSelected
                            ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 ring-2 ring-blue-600/30'
                            : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-white hover:border-blue-400'
                    }`}
                  >
                    <span>{card.label}</span>
                    {isMatched && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold">
                        <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                        Matched
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Definitions / Synonyms Column */}
            <div className="space-y-2.5">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 px-1">
                {game.matchType === 'synonym' ? 'Synonyms' : 'Definitions'}
              </div>
              {game.rightCards.map((card) => {
                const isMatched = matchedIds.includes(card.wordId);
                const isSelected = selectedRight === card.wordId;
                const isMismatch = mismatchPair?.right === card.wordId;
                return (
                  <button
                    key={card.wordId}
                    type="button"
                    disabled={isMatched}
                    onClick={() => handleSelectRight(card.wordId)}
                    className={`w-full text-left rounded-xl border px-4 py-3.5 text-xs sm:text-sm transition-all flex items-center justify-between gap-2 cursor-pointer disabled:cursor-default ${
                      isMatched
                        ? 'border-emerald-500/60 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300 opacity-75'
                        : isMismatch
                          ? 'border-red-500 bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-200'
                          : isSelected
                            ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 ring-2 ring-blue-600/30'
                            : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:border-blue-400'
                    }`}
                  >
                    <span className="leading-snug">{card.label}</span>
                    {isMatched && (
                      <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Completion Summary */}
      {completedRound && (
        <div className="max-w-xl mx-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-5">
          <div className="h-12 w-12 rounded-2xl bg-amber-50 dark:bg-amber-950/50 text-amber-500 flex items-center justify-center mx-auto">
            <Trophy className="h-6 w-6" />
          </div>
          <div>
            <h3 className="text-2xl font-display font-bold text-slate-900 dark:text-white">
              Matching Round Complete
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              You matched all {completedRound.pairCount} pairs cleanly.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Score</div>
              <div className="text-xl font-display font-bold text-blue-600 dark:text-blue-400 tabular-nums mt-0.5">
                {completedRound.score}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Accuracy</div>
              <div className="text-xl font-display font-bold text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5">
                {completedRound.accuracyPct}%
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Time</div>
              <div className="text-xl font-display font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">
                {completedRound.elapsedSeconds}s
              </div>
            </div>
          </div>

          <div className="flex justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={startRound}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Play Again</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setGame(null);
                setCompletedRound(null);
              }}
              className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              Change Settings
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
