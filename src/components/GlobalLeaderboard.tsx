import React, { useEffect, useState } from 'react';
import { Award, Medal, Trophy, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import type { NavRoute } from './SidebarLayout.tsx';

type LeaderboardPeriod = 'overall' | 'month' | 'week' | 'day';

interface LeaderboardEntry {
  rank: number;
  userId: number;
  memberNumber: number | null;
  displayName: string;
  photoUrl: string | null;
  isCurrentUser: boolean;
  completedRushDrills: number;
  completedPracticeDrills: number;
  completedDrills: number;
  completedExams: number;
  questionsAttempted: number;
  questionsCorrect: number;
  accuracyPct: number;
  bestTestScore: number | null;
  avgTestScore: number | null;
  points: number;
}

interface LeaderboardResponse {
  period: LeaderboardPeriod;
  totalRanked: number;
  entries: LeaderboardEntry[];
  currentUserEntry: LeaderboardEntry | null;
}

function RankBadge({ rank }: { rank: number }) {
  if (rank === 1) {
    return (
      <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 font-mono text-xs font-bold">
        <Trophy className="h-3.5 w-3.5" />
      </span>
    );
  }
  if (rank === 2) {
    return (
      <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-200 font-mono text-xs font-bold">
        <Medal className="h-3.5 w-3.5" />
      </span>
    );
  }
  if (rank === 3) {
    return (
      <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-orange-100 text-orange-700 dark:bg-orange-950/60 dark:text-orange-300 font-mono text-xs font-bold">
        <Award className="h-3.5 w-3.5" />
      </span>
    );
  }
  return (
    <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-xs font-mono font-bold text-slate-500 dark:text-slate-400 tabular-nums">
      #{rank}
    </span>
  );
}

export function GlobalLeaderboard({ onNavigate }: { onNavigate: (route: NavRoute) => void }) {
  const { apiFetch, profile } = useAuth();
  const [period, setPeriod] = useState<LeaderboardPeriod>('overall');
  const [data, setData] = useState<LeaderboardResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiFetch<LeaderboardResponse>(`/api/account/leaderboard?period=${period}`)
      .then((res) => {
        if (active) setData(res);
      })
      .catch(console.error)
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [apiFetch, period, profile?.id]);

  const entries = data?.entries || [];
  const currentUserEntry = data?.currentUserEntry || null;
  const userInTopList =
    currentUserEntry !== null && entries.some((e) => e.userId === currentUserEntry.userId);

  const periodNoun =
    period === 'day'
      ? 'today'
      : period === 'week'
      ? 'this week'
      : period === 'month'
      ? 'this month'
      : '';

  return (
    <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
      {/* Header & Timeframe Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Trophy className="h-5 w-5 text-amber-500" />
            <h2 className="text-base font-display font-bold text-slate-900 dark:text-white">
              Global Leaderboard
            </h2>
            {data && (
              <span className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                · <Users className="h-3.5 w-3.5" /> {data.totalRanked} ranked
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Top SatlyPrep students ranked by completed drills, question accuracy, and Full-Length Test scores.
          </p>
        </div>

        <div className="inline-flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-950 p-1 border border-slate-200 dark:border-slate-800 self-start sm:self-auto shrink-0">
          {(
            [
              { id: 'overall', label: 'Overall' },
              { id: 'month', label: 'Month' },
              { id: 'week', label: 'Week' },
              { id: 'day', label: 'Day' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              onClick={() => setPeriod(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                period === tab.id
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Current User Standing Bar */}
      {profile && (
        <div className="rounded-xl border border-blue-200/80 dark:border-blue-900/70 bg-blue-50/50 dark:bg-blue-950/20 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          {currentUserEntry ? (
            <>
              <div className="flex items-center gap-2.5">
                <span className="font-mono font-bold text-blue-700 dark:text-blue-300 tabular-nums">
                  Your Rank: #{currentUserEntry.rank}
                </span>
              </div>
              <span className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                {currentUserEntry.points.toLocaleString()} pts
              </span>
            </>
          ) : (
            <>
              <span className="text-slate-600 dark:text-slate-300">
                {periodNoun
                  ? `Complete a FLASH drill, Question Bank session, or Full-Length Test ${periodNoun} to appear on this leaderboard.`
                  : 'Complete a FLASH drill, Question Bank session, or Full-Length Test to appear on the Global Leaderboard.'}
              </span>
              <button
                onClick={() => onNavigate('rush')}
                className="font-semibold text-blue-600 dark:text-blue-400 hover:underline"
              >
                Start a FLASH Drill →
              </button>
            </>
          )}
        </div>
      )}

      {/* Leaderboard Table */}
      {loading && !data ? (
        <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
          Loading global rankings...
        </div>
      ) : entries.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-8 text-center space-y-3">
          <Trophy className="h-8 w-8 text-amber-500/80 mx-auto" />
          <div>
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              {period === 'day'
                ? 'No Ranked Sessions Today Yet'
                : period === 'week'
                ? 'No Ranked Sessions This Week Yet'
                : period === 'month'
                ? 'No Ranked Sessions This Month Yet'
                : 'No Ranked Sessions Yet'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Be the first student on the leaderboard{periodNoun ? ` ${periodNoun}` : ''} by completing a Question Bank drill, FLASH sprint, or Full-Length Practice Test.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <button
              onClick={() => onNavigate('rush')}
              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold transition-colors"
            >
              Start FLASH Drill
            </button>
            <button
              onClick={() => onNavigate('tests')}
              className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors"
            >
              Take Practice Test
            </button>
          </div>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-3 w-14">Rank</th>
                <th className="py-2.5 px-3">Student</th>
                <th className="py-2.5 px-3 text-right">Score</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {entries.map((entry) => (
                <tr
                  key={entry.userId}
                  className={
                    entry.isCurrentUser
                      ? 'bg-blue-50/60 dark:bg-blue-950/25'
                      : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/30'
                  }
                >
                  <td className="py-3 px-3">
                    <RankBadge rank={entry.rank} />
                  </td>
                  <td className="py-3 px-3">
                    <div className="flex items-center gap-2.5 min-w-[160px]">
                      {entry.photoUrl ? (
                        <img
                          src={entry.photoUrl}
                          alt={entry.displayName}
                          referrerPolicy="no-referrer"
                          className="h-7 w-7 rounded-full object-cover shrink-0"
                        />
                      ) : (
                        <div className="h-7 w-7 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center text-[11px] font-bold shrink-0">
                          {entry.displayName.slice(0, 1).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0 font-semibold text-slate-900 dark:text-white truncate flex items-center gap-1.5">
                        <span className="truncate">{entry.displayName}</span>
                        {entry.isCurrentUser && (
                          <span className="px-1.5 py-0.5 rounded bg-blue-600 text-white text-[10px] font-bold shrink-0">
                            You
                          </span>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-3 text-right font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                    {entry.points.toLocaleString()} pts
                  </td>
                </tr>
              ))}

              {currentUserEntry && !userInTopList && (
                <tr className="bg-blue-50/60 dark:bg-blue-950/25 border-t-2 border-blue-200 dark:border-blue-900">
                  <td className="py-3 px-3">
                    <RankBadge rank={currentUserEntry.rank} />
                  </td>
                  <td className="py-3 px-3">
                    <div className="flex items-center gap-2.5 min-w-[160px]">
                      {currentUserEntry.photoUrl ? (
                        <img
                          src={currentUserEntry.photoUrl}
                          alt={currentUserEntry.displayName}
                          referrerPolicy="no-referrer"
                          className="h-7 w-7 rounded-full object-cover shrink-0"
                        />
                      ) : (
                        <div className="h-7 w-7 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center text-[11px] font-bold shrink-0">
                          {currentUserEntry.displayName.slice(0, 1).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0 font-semibold text-slate-900 dark:text-white truncate flex items-center gap-1.5">
                        <span className="truncate">{currentUserEntry.displayName}</span>
                        <span className="px-1.5 py-0.5 rounded bg-blue-600 text-white text-[10px] font-bold shrink-0">
                          You
                        </span>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-3 text-right font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                    {currentUserEntry.points.toLocaleString()} pts
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
