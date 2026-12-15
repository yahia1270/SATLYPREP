import React, { useCallback, useEffect, useState } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  FolderPlus,
  Layers,
  Pencil,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import type {
  VocabCollectionDTO,
  VocabLanguageCode,
  VocabWordDTO,
} from '../../lib/vocab.ts';
import { VocabTranslationDisplay } from './VocabTranslationDisplay.tsx';
import { EscapeToClose } from '../../hooks/useEscapeToClose.ts';

type StatusFilter = 'all' | 'new' | 'learning' | 'due' | 'mastered';

const WORDS_PAGE_SIZE = 40;

export function VocabMyWordsTab({
  preferredLanguage,
  collections,
  onCollectionsChanged,
  onOpenFlashcards,
  initialSearch = '',
}: {
  initialSearch?: string;
  preferredLanguage: VocabLanguageCode;
  collections: VocabCollectionDTO[];
  onCollectionsChanged: () => void;
  onOpenFlashcards: (scope: 'saved' | 'all') => void;
}) {
  const { apiFetch } = useAuth();
  const [words, setWords] = useState<VocabWordDTO[]>([]);
  const [search, setSearch] = useState(initialSearch);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  // A search handed over from the dashboard looks through the whole bank, not just saved words.
  const [viewMode, setViewMode] = useState<'saved' | 'all' | number>(
    initialSearch ? 'all' : 'saved'
  );
  // The full bank has hundreds of words, so render it in pages.
  const [visibleCount, setVisibleCount] = useState(WORDS_PAGE_SIZE);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [detailWord, setDetailWord] = useState<VocabWordDTO | null>(null);
  const [newColName, setNewColName] = useState('');
  const [creatingCol, setCreatingCol] = useState(false);
  const [renamingColId, setRenamingColId] = useState<number | null>(null);
  const [renameValue, setRenameValue] = useState('');

  const loadWords = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (viewMode === 'saved') params.set('savedOnly', 'true');
      else if (typeof viewMode === 'number') {
        params.set('savedOnly', 'true');
        params.set('collectionId', String(viewMode));
      }

      const res = await apiFetch<{ words: VocabWordDTO[] }>(
        `/api/vocab/words?${params.toString()}`
      );
      setWords(res.words || []);
      setVisibleCount(WORDS_PAGE_SIZE);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load vocabulary words.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch, search, statusFilter, viewMode]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void loadWords();
    }, 150);
    return () => window.clearTimeout(t);
  }, [loadWords]);

  const handleToggleSave = async (word: VocabWordDTO, targetColId?: number | null) => {
    setError(null);
    try {
      if (word.saved.isSaved && targetColId === undefined) {
        await apiFetch(`/api/vocab/saved/${word.id}`, { method: 'DELETE' });
      } else {
        await apiFetch('/api/vocab/saved', {
          method: 'POST',
          body: JSON.stringify({
            wordId: word.id,
            collectionId:
              targetColId !== undefined
                ? targetColId
                : typeof viewMode === 'number'
                  ? viewMode
                  : word.saved.collectionId,
          }),
        });
      }
      onCollectionsChanged();
      void loadWords();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update saved word.');
    }
  };

  const handleCreateCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newColName.trim();
    if (!trimmed) return;
    setCreatingCol(true);
    setError(null);
    try {
      await apiFetch('/api/vocab/collections', {
        method: 'POST',
        body: JSON.stringify({ name: trimmed }),
      });
      setNewColName('');
      onCollectionsChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create collection.');
    } finally {
      setCreatingCol(false);
    }
  };

  const handleRenameCollection = async (id: number) => {
    const trimmed = renameValue.trim();
    if (!trimmed) return;
    try {
      await apiFetch(`/api/vocab/collections/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ name: trimmed }),
      });
      setRenamingColId(null);
      onCollectionsChanged();
      void loadWords();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not rename collection.');
    }
  };

  const handleDeleteCollection = async (id: number) => {
    try {
      await apiFetch(`/api/vocab/collections/${id}`, { method: 'DELETE' });
      if (viewMode === id) setViewMode('saved');
      onCollectionsChanged();
      void loadWords();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete collection.');
    }
  };

  const statusBadge = (w: VocabWordDTO) => {
    if (w.progress.status === 'mastered') {
      return (
        <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900">
          Mastered
        </span>
      );
    }
    if (w.progress.isDue) {
      return (
        <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300 border border-amber-200 dark:border-amber-900">
          Due
        </span>
      );
    }
    if (w.progress.status === 'learning') {
      return (
        <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300 border border-blue-200 dark:border-blue-900">
          Learning
        </span>
      );
    }
    return (
      <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
        New
      </span>
    );
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left Sidebar: Collections & Library View */}
      <aside className="lg:col-span-4 space-y-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-display font-bold text-slate-900 dark:text-white">
              My Collections
            </h3>
            <button
              type="button"
              onClick={() => onOpenFlashcards(viewMode === 'all' ? 'all' : 'saved')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              <Layers className="h-3.5 w-3.5" />
              <span>Review Deck</span>
            </button>
          </div>

          <div className="space-y-1">
            <button
              type="button"
              onClick={() => setViewMode('saved')}
              className={`w-full text-left px-3 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                viewMode === 'saved'
                  ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              All Saved Words
            </button>
            <button
              type="button"
              onClick={() => setViewMode('all')}
              className={`w-full text-left px-3 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                viewMode === 'all'
                  ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              Browse Full SatlyPrep Bank
            </button>

            {collections.map((c) => (
              <div
                key={c.id}
                className={`flex items-center justify-between gap-1 rounded-xl px-3 py-2 text-xs ${
                  viewMode === c.id
                    ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 font-semibold'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {renamingColId === c.id ? (
                  <div className="flex items-center gap-1 flex-1">
                    <input
                      aria-label="New collection name"
                      type="text"
                      value={renameValue}
                      onChange={(e) => setRenameValue(e.target.value)}
                      className="flex-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-0.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => void handleRenameCollection(c.id)}
                      className="text-blue-600 font-semibold px-1"
                    >
                      Save
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setViewMode(c.id)}
                    className="flex-1 text-left truncate cursor-pointer"
                  >
                    {c.name}{' '}
                    <span className="text-slate-500 dark:text-slate-400 font-mono">({c.wordCount})</span>
                  </button>
                )}

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    aria-label={`Rename ${c.name}`}
                    onClick={() => {
                      setRenamingColId(c.id);
                      setRenameValue(c.name);
                    }}
                    className="p-1 text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    <Pencil className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${c.name}`}
                    onClick={() => void handleDeleteCollection(c.id)}
                    className="p-1 text-slate-500 dark:text-slate-400 hover:text-rose-600"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Create Personal Collection (for organizing saved curated words only) */}
          <form
            onSubmit={handleCreateCollection}
            className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2"
          >
            <input
              aria-label="New collection name"
              type="text"
              value={newColName}
              onChange={(e) => setNewColName(e.target.value)}
              placeholder="New collection name..."
              maxLength={60}
              className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
            />
            <button
              type="submit"
              disabled={creatingCol || !newColName.trim()}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-white dark:text-slate-900 text-white text-xs font-semibold disabled:opacity-40 cursor-pointer"
            >
              <FolderPlus className="h-3.5 w-3.5" />
              <span>Add</span>
            </button>
          </form>

          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Save any curated SatlyPrep vocabulary word into your personal collections to organize revision.
          </p>
        </div>
      </aside>

      {/* Main Column: Search + Status Filter + Words List */}
      <div className="lg:col-span-8 space-y-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              aria-label="Search words"
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search SatlyPrep vocabulary, meanings, synonyms, roots, or translations..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-10 pr-4 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'all', label: 'All Statuses' },
                { id: 'new', label: 'New' },
                { id: 'learning', label: 'Learning' },
                { id: 'due', label: 'Due' },
                { id: 'mastered', label: 'Mastered' },
              ] as const
            ).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setStatusFilter(s.id)}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  statusFilter === s.id
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
            {error}
          </div>
        )}

        {loading ? (
          <div className="space-y-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-24 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse"
              />
            ))}
          </div>
        ) : words.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-3">
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {viewMode === 'saved'
                ? 'You have not saved any words yet. Browse the full SatlyPrep bank to bookmark words.'
                : 'No vocabulary words match your search or status filter.'}
            </p>
            {viewMode !== 'all' && (
              <button
                type="button"
                onClick={() => {
                  setViewMode('all');
                  setStatusFilter('all');
                  setSearch('');
                }}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
              >
                Browse Curated Vocabulary Bank
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {words.length > WORDS_PAGE_SIZE && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Showing {Math.min(visibleCount, words.length)} of {words.length} words
              </p>
            )}
            {words.slice(0, visibleCount).map((w) => (
              <div
                key={w.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div
                  className="space-y-1 flex-1 min-w-0 cursor-pointer"
                  onClick={() => setDetailWord(w)}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="text-base font-display font-bold text-slate-900 dark:text-white hover:text-blue-600 dark:hover:text-blue-400">
                      {w.word}
                    </h4>
                    <span className="text-xs text-slate-500 dark:text-slate-400 italic">{w.partOfSpeech}</span>
                    {statusBadge(w)}
                  </div>
                  <p className="text-sm text-slate-600 dark:text-slate-300 line-clamp-2">
                    {w.definitionEn}
                  </p>
                  {preferredLanguage !== 'none' && w.translations[preferredLanguage] && (
                    <p
                      lang={preferredLanguage}
                      dir={preferredLanguage === 'ar' ? 'rtl' : 'ltr'}
                      className="text-xs text-blue-700 dark:text-blue-300"
                    >
                      {w.translations[preferredLanguage]}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {collections.length > 0 && w.saved.isSaved && (
                    <select
                      value={w.saved.collectionId ?? ''}
                      onChange={(e) =>
                        void handleToggleSave(
                          w,
                          e.target.value ? Number(e.target.value) : null
                        )
                      }
                      aria-label={`Collection for ${w.word}`}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs text-slate-700 dark:text-slate-200"
                    >
                      <option value="">No collection</option>
                      {collections.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  )}

                  <button
                    type="button"
                    onClick={() => void handleToggleSave(w)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                      w.saved.isSaved
                        ? 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {w.saved.isSaved ? (
                      <>
                        <BookmarkCheck className="h-3.5 w-3.5 text-amber-500" />
                        <span>Saved</span>
                      </>
                    ) : (
                      <>
                        <Bookmark className="h-3.5 w-3.5" />
                        <span>Save</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setDetailWord(w)}
                    className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    Details
                  </button>
                </div>
              </div>
            ))}
            {visibleCount < words.length && (
              <button
                type="button"
                onClick={() => setVisibleCount((n) => n + WORDS_PAGE_SIZE)}
                className="w-full px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Show {Math.min(WORDS_PAGE_SIZE, words.length - visibleCount)} more
              </button>
            )}
          </div>
        )}
      </div>

      {/* Word Detail Modal */}
      {detailWord && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setDetailWord(null)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="vocab-word-detail-title"
        >
          <EscapeToClose onClose={() => setDetailWord(null)} />
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-5 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="uppercase font-semibold text-blue-600 dark:text-blue-400">
                    {detailWord.partOfSpeech}
                  </span>
                  <span>·</span>
                  {statusBadge(detailWord)}
                </div>
                <h3 id="vocab-word-detail-title" className="text-3xl font-display font-bold text-slate-900 dark:text-white mt-1">
                  {detailWord.word}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDetailWord(null)}
                aria-label="Close word details"
                className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                English Definition
              </div>
              <p className="text-base font-medium text-slate-900 dark:text-slate-100 mt-1">
                {detailWord.definitionEn}
              </p>
            </div>

            <VocabTranslationDisplay
              translations={detailWord.translations}
              preferredLanguage={preferredLanguage}
            />

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                Example Sentence
              </div>
              <p className="text-sm text-slate-800 dark:text-slate-200">
                “{detailWord.exampleSentence}”
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                  Synonyms:{' '}
                </span>
                <span className="text-slate-700 dark:text-slate-300">
                  {detailWord.synonyms.join(', ')}
                </span>
              </div>
              <div>
                <span className="font-semibold text-rose-700 dark:text-rose-400">
                  Antonyms:{' '}
                </span>
                <span className="text-slate-700 dark:text-slate-300">
                  {detailWord.antonyms.join(', ')}
                </span>
              </div>
            </div>

            <div className="text-xs text-slate-500 dark:text-slate-400">
              <span className="font-semibold">Word Root: </span>
              {detailWord.wordRoot}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
