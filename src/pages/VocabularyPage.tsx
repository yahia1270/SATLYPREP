import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Bookmark,
  CheckCircle2,
  Gamepad2,
  Layers,
  LayoutDashboard,
  LogIn,
  Target,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import type { NavRoute } from '../components/SidebarLayout.tsx';
import {
  type VocabCollectionDTO,
  type VocabDashboardDTO,
  type VocabLanguageCode,
  type VocabSubTab,
  type VocabWordDTO,
} from '../lib/vocab.ts';
import {
  VocabDashboardTab,
  type VocabNavigateOptions,
} from '../components/vocab/VocabDashboardTab.tsx';
import { VocabLearnTab } from '../components/vocab/VocabLearnTab.tsx';
import { VocabPracticeTab } from '../components/vocab/VocabPracticeTab.tsx';
import {
  type FlashcardScope,
  VocabFlashcardsTab,
} from '../components/vocab/VocabFlashcardsTab.tsx';
import { VocabMatchingTab } from '../components/vocab/VocabMatchingTab.tsx';
import { VocabMyWordsTab } from '../components/vocab/VocabMyWordsTab.tsx';
import { VocabProgressTab } from '../components/vocab/VocabProgressTab.tsx';
import {
  VocabLanguageSelector,
  VocabTranslationDisplay,
} from '../components/vocab/VocabTranslationDisplay.tsx';

interface VocabularyPageProps {
  subTab: VocabSubTab;
  onNavigate: (route: NavRoute) => void;
}

interface OverviewPayload {
  totalWords: number;
  totalLearnBatches: number;
  sampleWords: VocabWordDTO[];
}

const VOCAB_TABS: Array<{
  id: VocabSubTab;
  route: NavRoute;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', route: 'vocabulary/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'learn', route: 'vocabulary/learn', label: 'Learn', icon: BookOpen },
  { id: 'practice', route: 'vocabulary/practice', label: 'Practice', icon: Target },
  { id: 'flashcards', route: 'vocabulary/flashcards', label: 'Flashcards', icon: Layers },
  { id: 'matching', route: 'vocabulary/matching', label: 'Matching Game', icon: Gamepad2 },
  { id: 'my-words', route: 'vocabulary/my-words', label: 'My Words', icon: Bookmark },
  { id: 'progress', route: 'vocabulary/progress', label: 'Progress', icon: BarChart3 },
];

export function VocabularyPage({ subTab, onNavigate }: VocabularyPageProps) {
  const { firebaseUser, profile, apiFetch, openAuthModal } = useAuth();
  const isSignedIn = Boolean(firebaseUser && profile);

  const [dashboard, setDashboard] = useState<VocabDashboardDTO | null>(null);
  const [collections, setCollections] = useState<VocabCollectionDTO[]>([]);
  const [overview, setOverview] = useState<OverviewPayload | null>(null);

  const [preferredLanguage, setPreferredLanguage] = useState<VocabLanguageCode>(() => {
    try {
      const saved = window.localStorage.getItem('satly_vocab_lang') as VocabLanguageCode | null;
      return saved || 'ar';
    } catch {
      return 'ar';
    }
  });
  const [flashcardScope, setFlashcardScope] = useState<FlashcardScope>('due');
  const [wordSearch, setWordSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savingLang, setSavingLang] = useState(false);

  const loadDashboardAndCollections = useCallback(async () => {
    if (!isSignedIn) return;
    setLoading(true);
    setError(null);
    try {
      const [dashRes, colRes] = await Promise.all([
        apiFetch<VocabDashboardDTO>('/api/vocab/dashboard'),
        apiFetch<{ collections: VocabCollectionDTO[] }>('/api/vocab/collections'),
      ]);
      setDashboard(dashRes);
      setCollections(colRes.collections || []);
      if (dashRes.settings?.preferredLanguage) {
        setPreferredLanguage(dashRes.settings.preferredLanguage);
        try {
          window.localStorage.setItem('satly_vocab_lang', dashRes.settings.preferredLanguage);
        } catch {
          // Ignore storage restrictions
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Vocabulary hub.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch, isSignedIn]);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/vocab/overview');
      if (!res.ok) throw new Error('Failed to load curriculum preview.');
      const data = (await res.json()) as OverviewPayload;
      setOverview(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load curriculum preview.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isSignedIn) {
      void loadDashboardAndCollections();
    } else {
      setDashboard(null);
      setCollections([]);
      void loadOverview();
    }
  }, [isSignedIn, loadDashboardAndCollections, loadOverview]);

  const handleLanguageChange = async (lang: VocabLanguageCode) => {
    setPreferredLanguage(lang);
    try {
      window.localStorage.setItem('satly_vocab_lang', lang);
    } catch {
      // Ignore storage restrictions
    }
    if (!isSignedIn) return;
    setSavingLang(true);
    try {
      await apiFetch('/api/vocab/settings', {
        method: 'PATCH',
        body: JSON.stringify({ preferredLanguage: lang }),
      });
      setDashboard((prev) =>
        prev
          ? {
              ...prev,
              settings: { ...prev.settings, preferredLanguage: lang },
            }
          : prev
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save language preference.');
    } finally {
      setSavingLang(false);
    }
  };

  const handleUpdateDailyGoal = async (dailyGoal: number) => {
    if (!isSignedIn) return;
    await apiFetch('/api/vocab/settings', {
      method: 'PATCH',
      body: JSON.stringify({ dailyGoal }),
    });
    await loadDashboardAndCollections();
  };

  const handleNavigateTab = (tab: VocabSubTab, opts?: VocabNavigateOptions) => {
    if (opts?.flashcardScope) {
      setFlashcardScope(opts.flashcardScope);
    }
    // A search from the dashboard opens My Words on the full bank with the query filled in.
    setWordSearch(opts?.search ?? '');
    const target = VOCAB_TABS.find((t) => t.id === tab);
    if (target) {
      onNavigate(target.route);
    }
  };

  const handleRefreshAfterProgress = () => {
    void loadDashboardAndCollections();
  };

  const handleCollectionsChanged = () => {
    void loadDashboardAndCollections();
  };

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-slate-900 dark:text-white tracking-tight">
            SAT Vocabulary
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Learn SAT words in short daily sessions, then review them before they fade.
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Vocabulary list credit: <span className="font-semibold text-slate-700 dark:text-slate-200">D7sat</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-1.5 shadow-2xs">
            <VocabLanguageSelector
              value={preferredLanguage}
              disabled={savingLang}
              onChange={(lang) => void handleLanguageChange(lang)}
            />
          </div>
          {!isSignedIn && (
            <button
              type="button"
              onClick={() => openAuthModal('signin')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
            >
              <LogIn className="h-4 w-4" />
              <span>Sign In to Track Progress</span>
            </button>
          )}
        </div>
      </div>

      {/* Workspace Sub-Navigation */}
      <nav
        aria-label="Vocabulary learning modes"
        className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-slate-200 dark:border-slate-800"
      >
        {VOCAB_TABS.map((item) => {
          const Icon = item.icon;
          const isActive = subTab === item.id;
          const badgeCount =
            item.id === 'flashcards' && dashboard?.stats.wordsDueForReview
              ? dashboard.stats.wordsDueForReview
              : null;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavigateTab(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`inline-flex items-center gap-2 px-3.5 py-2.5 rounded-t-xl text-xs sm:text-sm font-semibold whitespace-nowrap border-b-2 transition-colors ${
                isActive
                  ? 'border-blue-600 text-blue-600 dark:text-blue-400 bg-blue-50/60 dark:bg-blue-950/30'
                  : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100/70 dark:hover:bg-slate-800/50'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{item.label}</span>
              {badgeCount !== null && badgeCount > 0 && (
                <span className="ml-0.5 px-1.5 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-[11px] font-mono tabular-nums">
                  {badgeCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Signed-Out Guest Preview */}
      {!isSignedIn ? (
        <div className="space-y-6">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-3 max-w-2xl">
              <p className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                Curated SAT Curriculum · {overview?.totalWords ?? 40} Core Words
              </p>
              <h2 className="text-xl sm:text-2xl font-display font-bold text-slate-900 dark:text-white">
                Master High-Frequency SAT Vocabulary Without Guesswork
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Study structured 10-word batches with English definitions and translations in Arabic, Spanish, Italian, Hindi, French, German, Turkish, and Portuguese. Sign in to unlock spaced-repetition flashcards, graded quizzes, matching rounds, personal collections, and analytics.
              </p>
              <div className="flex flex-wrap gap-3 pt-1 text-xs text-slate-600 dark:text-slate-300">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  10-Word Structured Learn Batches
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  4 Predefined MCQ Practice Modes
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  SRS Flashcards &amp; Matching Game
                </span>
              </div>
            </div>
            <div className="shrink-0">
              <button
                type="button"
                onClick={() => openAuthModal('signin')}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shadow-sm transition-colors"
              >
                <LogIn className="h-4 w-4" />
                <span>Sign In to Start Learning</span>
              </button>
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 p-4 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 animate-pulse">
              {Array.from({ length: 4 }).map((_, idx) => (
                <div key={idx} className="h-48 rounded-2xl bg-slate-100 dark:bg-slate-800/60" />
              ))}
            </div>
          ) : (
            <div className="space-y-3">
              <h3 className="text-sm font-display font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Sample Words From Batch 1
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {(overview?.sampleWords ?? []).map((w) => (
                  <div
                    key={w.id}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <div>
                        <span className="text-lg font-display font-bold text-slate-900 dark:text-white">
                          {w.word}
                        </span>
                        <span className="ml-2 text-xs italic text-slate-500 dark:text-slate-400">
                          {w.partOfSpeech}
                        </span>
                      </div>
                      <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        {w.difficulty}
                      </span>
                    </div>
                    <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                      {w.definitionEn}
                    </p>
                    <VocabTranslationDisplay
                      translations={w.translations}
                      preferredLanguage={preferredLanguage}
                      showAllToggle
                    />
                    <p className="text-xs italic text-slate-500 dark:text-slate-400 border-l-2 border-slate-200 dark:border-slate-700 pl-3">
                      &ldquo;{w.exampleSentence}&rdquo;
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        /* Signed-In Active Learning Workspace */
        <div>
          {subTab === 'dashboard' && (
            <VocabDashboardTab
              data={dashboard}
              loading={loading}
              error={error}
              onRetry={() => void loadDashboardAndCollections()}
              onNavigateTab={handleNavigateTab}
              onUpdateDailyGoal={handleUpdateDailyGoal}
            />
          )}

          {subTab === 'learn' && (
            <VocabLearnTab
              preferredLanguage={preferredLanguage}
              totalBatches={dashboard?.totalLearnBatches ?? 4}
              onProgressUpdated={handleRefreshAfterProgress}
            />
          )}

          {subTab === 'practice' && (
            <VocabPracticeTab
              collections={collections}
              onProgressUpdated={handleRefreshAfterProgress}
            />
          )}

          {subTab === 'flashcards' && (
            <VocabFlashcardsTab
              preferredLanguage={preferredLanguage}
              collections={collections}
              initialScope={flashcardScope}
              onProgressUpdated={handleRefreshAfterProgress}
            />
          )}

          {subTab === 'matching' && (
            <VocabMatchingTab onProgressUpdated={handleRefreshAfterProgress} />
          )}

          {subTab === 'my-words' && (
            <VocabMyWordsTab
              key={wordSearch}
              initialSearch={wordSearch}
              preferredLanguage={preferredLanguage}
              collections={collections}
              onCollectionsChanged={handleCollectionsChanged}
              onOpenFlashcards={(scope) => handleNavigateTab('flashcards', { flashcardScope: scope })}
            />
          )}

          {subTab === 'progress' && <VocabProgressTab />}
        </div>
      )}
    </div>
  );
}
