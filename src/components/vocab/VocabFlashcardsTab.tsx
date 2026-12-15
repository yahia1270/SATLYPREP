import React, { useCallback, useEffect, useState } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  CheckCircle2,
  Eye,
  RotateCcw,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import {
  DEFAULT_VOCAB_SRS_INTERVALS,
  type VocabCollectionDTO,
  type VocabFlashcardRating,
  type VocabLanguageCode,
  type VocabSrsIntervals,
  type VocabWordDTO,
  formatSrsIntervalLabel,
} from '../../lib/vocab.ts';
import { VocabTranslationDisplay } from './VocabTranslationDisplay.tsx';

export type FlashcardScope = 'due' | 'learning' | 'saved' | 'all' | 'collection';

export function VocabFlashcardsTab({
  preferredLanguage,
  collections,
  initialScope = 'due',
  onProgressUpdated,
}: {
  preferredLanguage: VocabLanguageCode;
  collections: VocabCollectionDTO[];
  initialScope?: FlashcardScope;
  onProgressUpdated: () => void;
}) {
  const { apiFetch } = useAuth();
  const [scope, setScope] = useState<FlashcardScope>(initialScope);
  const [collectionId, setCollectionId] = useState<number | ''>('');
  const [cards, setCards] = useState<VocabWordDTO[]>([]);
  const [srsIntervals, setSrsIntervals] = useState<VocabSrsIntervals>(DEFAULT_VOCAB_SRS_INTERVALS);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [loading, setLoading] = useState(true);
  const [ratingBusy, setRatingBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reviewedInSession, setReviewedInSession] = useState(0);

  useEffect(() => {
    setScope(initialScope);
  }, [initialScope]);

  const loadCards = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ scope });
      if (scope === 'collection' && collectionId) {
        params.set('collectionId', String(collectionId));
      }
      const res = await apiFetch<{ cards: VocabWordDTO[]; srsIntervals: VocabSrsIntervals }>(
        `/api/vocab/flashcards?${params.toString()}`
      );
      setCards(res.cards || []);
      if (res.srsIntervals) setSrsIntervals(res.srsIntervals);
      setIndex(0);
      setFlipped(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load flashcards.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch, collectionId, scope]);

  useEffect(() => {
    if (scope === 'collection' && !collectionId) {
      setCards([]);
      setLoading(false);
      return;
    }
    void loadCards();
  }, [collectionId, loadCards, scope]);

  const currentCard = cards[index] ?? null;

  const handleRate = useCallback(
    async (rating: VocabFlashcardRating) => {
      if (!currentCard || ratingBusy) return;
      setRatingBusy(true);
      setError(null);
      try {
        await apiFetch(`/api/vocab/flashcards/${currentCard.id}/rate`, {
          method: 'POST',
          body: JSON.stringify({ rating }),
        });
        setReviewedInSession((n) => n + 1);
        setFlipped(false);
        if (rating === 'again') {
          // Move card to end of current review queue for immediate second pass if desired
          setCards((prev) => {
            const rest = prev.filter((_, i) => i !== index);
            return [...rest, currentCard];
          });
          setIndex((i) => (i >= cards.length - 1 ? 0 : i));
        } else if (scope === 'due') {
          // Remove from due queue after scheduling future review
          setCards((prev) => prev.filter((_, i) => i !== index));
          setIndex((i) => (i >= cards.length - 1 ? 0 : i));
        } else {
          setIndex((i) => i + 1);
        }
        onProgressUpdated();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to save rating.');
      } finally {
        setRatingBusy(false);
      }
    },
    [apiFetch, cards.length, currentCard, index, onProgressUpdated, ratingBusy, scope]
  );

  // Keyboard support: Space flips card; 1-4 rates when flipped
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (!currentCard) return;
      if (e.code === 'Space') {
        e.preventDefault();
        setFlipped((f) => !f);
      } else if (flipped && !ratingBusy) {
        if (e.key === '1') void handleRate('again');
        else if (e.key === '2') void handleRate('hard');
        else if (e.key === '3') void handleRate('good');
        else if (e.key === '4') void handleRate('easy');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [currentCard, flipped, handleRate, ratingBusy]);

  const handleToggleSave = async (word: VocabWordDTO) => {
    try {
      if (word.saved.isSaved) {
        await apiFetch(`/api/vocab/saved/${word.id}`, { method: 'DELETE' });
      } else {
        await apiFetch('/api/vocab/saved', {
          method: 'POST',
          body: JSON.stringify({ wordId: word.id }),
        });
      }
      setCards((prev) =>
        prev.map((c) =>
          c.id === word.id ? { ...c, saved: { ...c.saved, isSaved: !c.saved.isSaved } } : c
        )
      );
      onProgressUpdated();
    } catch {
      // Ignore transient toggle error
    }
  };

  return (
    <div className="space-y-6">
      {/* Deck Scope Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-4">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'due', label: 'Due for Review' },
              { id: 'learning', label: 'Currently Learning' },
              { id: 'saved', label: 'My Saved Words' },
              { id: 'all', label: 'All Curated Words' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setScope(item.id)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                scope === item.id
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {item.label}
            </button>
          ))}

          {collections.length > 0 && (
            <select
              value={scope === 'collection' ? collectionId : ''}
              onChange={(e) => {
                const val = e.target.value;
                if (val) {
                  setScope('collection');
                  setCollectionId(Number(val));
                }
              }}
              aria-label="Filter flashcards by collection"
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              <option value="">Collection...</option>
              {collections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.wordCount})
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
          {cards.length > 0 && currentCard
            ? `Card ${index + 1} of ${cards.length} · Reviewed: ${reviewedInSession}`
            : `Reviewed today: ${reviewedInSession}`}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="max-w-2xl mx-auto h-72 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse" />
      ) : !currentCard ? (
        <div className="max-w-xl mx-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-4">
          <CheckCircle2 className="h-10 w-10 text-emerald-500 mx-auto" />
          <div>
            <h3 className="text-lg font-display font-bold text-slate-900 dark:text-white">
              {scope === 'due' ? 'All Due Flashcards Reviewed' : 'No Cards in This Selection'}
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              {scope === 'due'
                ? 'You are caught up on spaced-repetition reviews! Switch to All Curated Words to keep practicing.'
                : 'Try switching decks above or saving words in My Words.'}
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-3">
            {scope !== 'all' && (
              <button
                type="button"
                onClick={() => setScope('all')}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                Study All Curated Words
              </button>
            )}
            <button
              type="button"
              onClick={() => void loadCards()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reload Deck</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="max-w-2xl mx-auto space-y-5">
          {/* Interactive Flip Card */}
          <div
            onClick={() => setFlipped((f) => !f)}
            role="button"
            tabIndex={0}
            aria-label={flipped ? 'Show card front' : 'Flip flashcard to see definition'}
            onKeyDown={(e) => {
              if (e.key === 'Enter') setFlipped((f) => !f);
            }}
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 min-h-[320px] flex flex-col justify-between shadow-xs hover:border-blue-300 dark:hover:border-blue-700 transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="uppercase font-semibold tracking-wider text-blue-600 dark:text-blue-400">
                  {currentCard.partOfSpeech}
                </span>
                <span>·</span>
                <span className="capitalize">Status: {currentCard.progress.status}</span>
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void handleToggleSave(currentCard);
                }}
                aria-label={currentCard.saved.isSaved ? 'Remove bookmark' : 'Save word'}
                className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400"
              >
                {currentCard.saved.isSaved ? (
                  <BookmarkCheck className="h-4 w-4 text-amber-500" />
                ) : (
                  <Bookmark className="h-4 w-4" />
                )}
              </button>
            </div>

            {!flipped ? (
              <div className="py-12 text-center space-y-3">
                <h2 className="text-4xl sm:text-5xl font-display font-bold tracking-tight text-slate-900 dark:text-white">
                  {currentCard.word}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Click card or press Space to reveal definition &amp; translations
                </p>
              </div>
            ) : (
              <div
                className="py-4 space-y-4"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-baseline justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
                  <h3 className="text-2xl font-display font-bold text-slate-900 dark:text-white">
                    {currentCard.word}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setFlipped(false)}
                    className="text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  >
                    Show front
                  </button>
                </div>

                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    English Definition
                  </div>
                  <p className="text-base font-medium text-slate-900 dark:text-slate-100 mt-0.5">
                    {currentCard.definitionEn}
                  </p>
                </div>

                <VocabTranslationDisplay
                  translations={currentCard.translations}
                  preferredLanguage={preferredLanguage}
                />

                <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800 p-3.5 text-sm text-slate-700 dark:text-slate-300">
                  “{currentCard.exampleSentence}”
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                      Synonyms:{' '}
                    </span>
                    <span className="text-slate-700 dark:text-slate-300">
                      {currentCard.synonyms.join(', ')}
                    </span>
                  </div>
                  <div>
                    <span className="font-semibold text-rose-700 dark:text-rose-400">
                      Antonyms:{' '}
                    </span>
                    <span className="text-slate-700 dark:text-slate-300">
                      {currentCard.antonyms.join(', ')}
                    </span>
                  </div>
                  <div>
                    <span className="font-semibold text-slate-500 dark:text-slate-400">Root: </span>
                    <span className="text-slate-600 dark:text-slate-400">
                      {currentCard.wordRoot}
                    </span>
                  </div>
                </div>
              </div>
            )}

            <div className="text-[11px] text-slate-500 dark:text-slate-400 text-center">
              Flashcards schedule spaced-repetition reviews; Mastery is earned through Practice &amp; Learn quizzes.
            </div>
          </div>

          {/* Action Bar: Reveal or Rate SRS */}
          {!flipped ? (
            <button
              type="button"
              onClick={() => setFlipped(true)}
              className="w-full py-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Eye className="h-4 w-4" />
              <span>Show Answer (Space)</span>
            </button>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {(
                [
                  {
                    rating: 'again' as const,
                    label: 'Again',
                    interval: formatSrsIntervalLabel(srsIntervals.againMinutes),
                    cls: 'border-rose-300 dark:border-rose-900 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300',
                    keyHint: '1',
                  },
                  {
                    rating: 'hard' as const,
                    label: 'Hard',
                    interval: formatSrsIntervalLabel(srsIntervals.hardMinutes),
                    cls: 'border-amber-300 dark:border-amber-900 bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300',
                    keyHint: '2',
                  },
                  {
                    rating: 'good' as const,
                    label: 'Good',
                    interval: formatSrsIntervalLabel(srsIntervals.goodMinutes),
                    cls: 'border-blue-300 dark:border-blue-900 bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/40 text-blue-800 dark:text-blue-300',
                    keyHint: '3',
                  },
                  {
                    rating: 'easy' as const,
                    label: 'Easy',
                    interval: formatSrsIntervalLabel(srsIntervals.easyMinutes),
                    cls: 'border-emerald-300 dark:border-emerald-900 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300',
                    keyHint: '4',
                  },
                ] as const
              ).map((btn) => (
                <button
                  key={btn.rating}
                  type="button"
                  disabled={ratingBusy}
                  onClick={() => void handleRate(btn.rating)}
                  className={`rounded-xl border px-4 py-3 text-center transition-colors cursor-pointer disabled:opacity-50 ${btn.cls}`}
                >
                  <div className="text-sm font-bold">
                    {btn.label}{' '}
                    <span className="text-[10px] font-mono opacity-60">[{btn.keyHint}]</span>
                  </div>
                  <div className="text-xs font-mono tabular-nums mt-0.5">{btn.interval}</div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
