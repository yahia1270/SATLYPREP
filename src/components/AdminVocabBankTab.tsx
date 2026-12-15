import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Papa from 'papaparse';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Globe2,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import {
  type AdminVocabQuestionDTO,
  type AdminVocabWordDTO,
  VOCAB_LANGUAGES,
  type VocabQuestionType,
} from '../lib/vocab.ts';

interface AdminVocabBankTabProps {
  onNotice: (msg: string) => void;
  onError: (msg: string | null) => void;
}

const PART_OF_SPEECH_OPTIONS = ['verb', 'adjective', 'noun', 'adverb'] as const;
const DIFFICULTY_OPTIONS = ['foundation', 'core', 'advanced'] as const;
const TRANSLATION_LANGUAGES = VOCAB_LANGUAGES.filter((lang) => lang.code !== 'none');

const QUESTION_TYPE_LABELS: Record<VocabQuestionType, string> = {
  context: 'Learn Context MCQ',
  definition: 'Definition Quiz',
  recognition: 'Word Recognition',
  sentence_completion: 'Sentence Completion',
  synonym_antonym: 'Synonyms & Antonyms',
};

const EMPTY_TRANSLATIONS: Record<string, string> = {
  ar: '',
  es: '',
  it: '',
  hi: '',
  fr: '',
  de: '',
  tr: '',
  pt: '',
};

interface WordFormState {
  word: string;
  partOfSpeech: 'verb' | 'adjective' | 'noun' | 'adverb';
  difficulty: 'foundation' | 'core' | 'advanced';
  definitionEn: string;
  exampleSentence: string;
  synonymsText: string;
  antonymsText: string;
  wordRoot: string;
  isPublished: boolean;
  translations: Record<string, string>;
  sentenceCompletionPrompt: string;
  contextPassage: string;
  contextQuestionPrompt: string;
  regenerateQuestions: boolean;
}

function emptyWordForm(): WordFormState {
  return {
    word: '',
    partOfSpeech: 'verb',
    difficulty: 'core',
    definitionEn: '',
    exampleSentence: '',
    synonymsText: '',
    antonymsText: '',
    wordRoot: '',
    isPublished: true,
    translations: { ...EMPTY_TRANSLATIONS },
    sentenceCompletionPrompt: '',
    contextPassage: '',
    contextQuestionPrompt: '',
    regenerateQuestions: false,
  };
}

function formFromWordDTO(w: AdminVocabWordDTO): WordFormState {
  const pos = (PART_OF_SPEECH_OPTIONS as readonly string[]).includes(w.partOfSpeech)
    ? (w.partOfSpeech as WordFormState['partOfSpeech'])
    : 'verb';
  const diff = (DIFFICULTY_OPTIONS as readonly string[]).includes(w.difficulty)
    ? (w.difficulty as WordFormState['difficulty'])
    : 'core';
  return {
    word: w.word,
    partOfSpeech: pos,
    difficulty: diff,
    definitionEn: w.definitionEn,
    exampleSentence: w.exampleSentence,
    synonymsText: w.synonyms.join(', '),
    antonymsText: w.antonyms.join(', '),
    wordRoot: w.wordRoot,
    isPublished: w.isPublished,
    translations: { ...EMPTY_TRANSLATIONS, ...w.translations },
    sentenceCompletionPrompt: '',
    contextPassage: '',
    contextQuestionPrompt: '',
    regenerateQuestions: false,
  };
}

function splitCommaTerms(value: string): string[] {
  return Array.from(
    new Set(
      value
        .split(/[,;|]/)
        .map((s) => s.trim())
        .filter(Boolean)
    )
  );
}

interface ParsedImportRow {
  word: string;
  partOfSpeech: 'verb' | 'adjective' | 'noun' | 'adverb';
  difficulty: 'foundation' | 'core' | 'advanced';
  definitionEn: string;
  exampleSentence: string;
  synonyms: string[];
  antonyms: string[];
  wordRoot: string;
  isPublished: boolean;
  sentenceCompletionPrompt?: string;
  contextPassage?: string;
  translations: Record<string, string>;
}

function normalizeImportedRow(raw: Record<string, unknown>): ParsedImportRow | null {
  const getString = (...keys: string[]): string => {
    for (const k of keys) {
      const val = raw[k];
      if (typeof val === 'string' && val.trim()) return val.trim();
      if (typeof val === 'number') return String(val);
    }
    return '';
  };

  const word = getString('word', 'Word');
  const definitionEn = getString('definitionEn', 'definition', 'Definition', 'definition_en');
  const exampleSentence = getString(
    'exampleSentence',
    'example',
    'Example',
    'example_sentence'
  );
  if (!word || !definitionEn || !exampleSentence) return null;

  const posRaw = getString('partOfSpeech', 'part_of_speech', 'pos').toLowerCase();
  const partOfSpeech = (PART_OF_SPEECH_OPTIONS as readonly string[]).includes(posRaw)
    ? (posRaw as ParsedImportRow['partOfSpeech'])
    : 'verb';

  const diffRaw = getString('difficulty', 'Difficulty').toLowerCase();
  const difficulty = (DIFFICULTY_OPTIONS as readonly string[]).includes(diffRaw)
    ? (diffRaw as ParsedImportRow['difficulty'])
    : 'core';

  const pubRaw = raw.isPublished ?? raw.is_published ?? raw.published;
  const isPublished =
    typeof pubRaw === 'boolean'
      ? pubRaw
      : typeof pubRaw === 'string'
        ? !['false', '0', 'no', 'draft'].includes(pubRaw.trim().toLowerCase())
        : true;

  const synRaw = raw.synonyms ?? raw.synonymsJson;
  const antRaw = raw.antonyms ?? raw.antonymsJson;

  const existingTranslations =
    raw.translations && typeof raw.translations === 'object'
      ? (raw.translations as Record<string, unknown>)
      : {};
  const translations: Record<string, string> = {};
  for (const lang of TRANSLATION_LANGUAGES) {
    const val =
      typeof existingTranslations[lang.code] === 'string'
        ? (existingTranslations[lang.code] as string).trim()
        : getString(lang.code, `translation_${lang.code}`);
    if (val) translations[lang.code] = val;
  }

  return {
    word,
    partOfSpeech,
    difficulty,
    definitionEn,
    exampleSentence,
    synonyms: Array.isArray(synRaw)
      ? synRaw.map((s) => String(s).trim()).filter(Boolean)
      : splitCommaTerms(typeof synRaw === 'string' ? synRaw : ''),
    antonyms: Array.isArray(antRaw)
      ? antRaw.map((s) => String(s).trim()).filter(Boolean)
      : splitCommaTerms(typeof antRaw === 'string' ? antRaw : ''),
    wordRoot: getString('wordRoot', 'word_root', 'root'),
    isPublished,
    sentenceCompletionPrompt:
      getString('sentenceCompletionPrompt', 'sentence_completion_prompt') || undefined,
    contextPassage: getString('contextPassage', 'context_passage') || undefined,
    translations,
  };
}

export function AdminVocabBankTab({ onNotice, onError }: AdminVocabBankTabProps) {
  const { apiFetch } = useAuth();
  const [words, setWords] = useState<AdminVocabWordDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'published' | 'draft'>('all');
  const [difficultyFilter, setDifficultyFilter] = useState<
    'all' | 'foundation' | 'core' | 'advanced'
  >('all');
  const [busyWordId, setBusyWordId] = useState<number | null>(null);
  const [reordering, setReordering] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  // Add / Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingWord, setEditingWord] = useState<AdminVocabWordDTO | null>(null);
  const [form, setForm] = useState<WordFormState>(emptyWordForm);
  const [showTranslations, setShowTranslations] = useState(true);
  const [savingWord, setSavingWord] = useState(false);

  // Question editor state (inside Edit modal)
  const [wordQuestions, setWordQuestions] = useState<AdminVocabQuestionDTO[]>([]);
  const [loadingQuestions, setLoadingQuestions] = useState(false);
  const [expandedQuestionId, setExpandedQuestionId] = useState<number | null>(null);
  const [savingQuestionId, setSavingQuestionId] = useState<number | null>(null);
  const [regeneratingAll, setRegeneratingAll] = useState(false);

  // Import panel state
  const [importOpen, setImportOpen] = useState(false);
  const [importRawText, setImportRawText] = useState('');
  const [importRows, setImportRows] = useState<ParsedImportRow[]>([]);
  const [importParseError, setImportParseError] = useState<string | null>(null);
  const [importOverwrite, setImportOverwrite] = useState(false);
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadWords = useCallback(async () => {
    setLoading(true);
    onError(null);
    try {
      const res = await apiFetch<{ words: AdminVocabWordDTO[] }>('/api/vocab/admin/words');
      setWords(res.words);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load vocabulary bank.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch, onError]);

  useEffect(() => {
    void loadWords();
  }, [loadWords]);

  const stats = useMemo(() => {
    const total = words.length;
    const published = words.filter((w) => w.isPublished).length;
    const drafts = total - published;
    const totalQuestions = words.reduce((acc, w) => acc + w.questionCount, 0);
    return { total, published, drafts, totalQuestions };
  }, [words]);

  const isFiltered =
    search.trim().length > 0 || statusFilter !== 'all' || difficultyFilter !== 'all';

  const filteredWords = useMemo(() => {
    const q = search.trim().toLowerCase();
    return words.filter((w) => {
      if (statusFilter === 'published' && !w.isPublished) return false;
      if (statusFilter === 'draft' && w.isPublished) return false;
      if (difficultyFilter !== 'all' && w.difficulty !== difficultyFilter) return false;
      if (!q) return true;
      const inWord = w.word.toLowerCase().includes(q);
      const inDef = w.definitionEn.toLowerCase().includes(q);
      const inRoot = w.wordRoot.toLowerCase().includes(q);
      const inSyn = w.synonyms.some((s) => s.toLowerCase().includes(q));
      const inTr = Object.values(w.translations).some((t) => t.toLowerCase().includes(q));
      return inWord || inDef || inRoot || inSyn || inTr;
    });
  }, [words, search, statusFilter, difficultyFilter]);

  const openCreateModal = () => {
    setEditingWord(null);
    setForm(emptyWordForm());
    setWordQuestions([]);
    setExpandedQuestionId(null);
    setShowTranslations(true);
    setModalOpen(true);
  };

  const openEditModal = async (wordRow: AdminVocabWordDTO) => {
    setEditingWord(wordRow);
    setForm(formFromWordDTO(wordRow));
    setWordQuestions([]);
    setExpandedQuestionId(null);
    setShowTranslations(true);
    setModalOpen(true);
    setLoadingQuestions(true);
    try {
      const res = await apiFetch<{
        word: AdminVocabWordDTO;
        questions: AdminVocabQuestionDTO[];
      }>(`/api/vocab/admin/words/${wordRow.id}`);
      setEditingWord(res.word);
      setForm(formFromWordDTO(res.word));
      setWordQuestions(res.questions);
      if (res.questions.length > 0) {
        setExpandedQuestionId(res.questions[0].id);
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load word quiz questions.');
    } finally {
      setLoadingQuestions(false);
    }
  };

  const handleSaveWord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.word.trim() || !form.definitionEn.trim() || !form.exampleSentence.trim()) {
      onError('Word, English definition, and example sentence are required.');
      return;
    }

    setSavingWord(true);
    onError(null);
    try {
      const payload = {
        word: form.word.trim(),
        partOfSpeech: form.partOfSpeech,
        difficulty: form.difficulty,
        definitionEn: form.definitionEn.trim(),
        exampleSentence: form.exampleSentence.trim(),
        synonyms: splitCommaTerms(form.synonymsText),
        antonyms: splitCommaTerms(form.antonymsText),
        wordRoot: form.wordRoot.trim(),
        isPublished: form.isPublished,
        translations: form.translations,
        ...(form.sentenceCompletionPrompt.trim()
          ? { sentenceCompletionPrompt: form.sentenceCompletionPrompt.trim() }
          : {}),
        ...(form.contextPassage.trim() ? { contextPassage: form.contextPassage.trim() } : {}),
        ...(form.contextQuestionPrompt.trim()
          ? { contextQuestionPrompt: form.contextQuestionPrompt.trim() }
          : {}),
      };

      if (editingWord) {
        const res = await apiFetch<{
          word: AdminVocabWordDTO;
          questions: AdminVocabQuestionDTO[];
        }>(`/api/vocab/admin/words/${editingWord.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            ...payload,
            regenerateQuestions: form.regenerateQuestions,
          }),
        });
        setWords((prev) => prev.map((w) => (w.id === res.word.id ? res.word : w)));
        setEditingWord(res.word);
        setWordQuestions(res.questions);
        setForm((prev) => ({ ...prev, regenerateQuestions: false }));
        onNotice(`Updated vocabulary word "${res.word.word}".`);
      } else {
        const res = await apiFetch<{
          word: AdminVocabWordDTO;
          questions: AdminVocabQuestionDTO[];
        }>('/api/vocab/admin/words', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setWords((prev) => [...prev, res.word]);
        setEditingWord(res.word);
        setWordQuestions(res.questions);
        if (res.questions.length > 0) {
          setExpandedQuestionId(res.questions[0].id);
        }
        onNotice(`Added "${res.word.word}" and generated ${res.questions.length} MCQs.`);
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save vocabulary word.');
    } finally {
      setSavingWord(false);
    }
  };

  const handleRegenerateAllQuestions = async () => {
    if (!editingWord) return;
    setRegeneratingAll(true);
    onError(null);
    try {
      const res = await apiFetch<{
        word: AdminVocabWordDTO;
        questions: AdminVocabQuestionDTO[];
      }>(`/api/vocab/admin/words/${editingWord.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          regenerateQuestions: true,
          ...(form.sentenceCompletionPrompt.trim()
            ? { sentenceCompletionPrompt: form.sentenceCompletionPrompt.trim() }
            : {}),
          ...(form.contextPassage.trim() ? { contextPassage: form.contextPassage.trim() } : {}),
          ...(form.contextQuestionPrompt.trim()
            ? { contextQuestionPrompt: form.contextQuestionPrompt.trim() }
            : {}),
        }),
      });
      setWords((prev) => prev.map((w) => (w.id === res.word.id ? res.word : w)));
      setEditingWord(res.word);
      setWordQuestions(res.questions);
      onNotice(`Regenerated ${res.questions.length} MCQs for "${res.word.word}".`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to regenerate questions.');
    } finally {
      setRegeneratingAll(false);
    }
  };

  const handleSaveQuestion = async (q: AdminVocabQuestionDTO) => {
    setSavingQuestionId(q.id);
    onError(null);
    try {
      const res = await apiFetch<{ question: AdminVocabQuestionDTO }>(
        `/api/vocab/admin/questions/${q.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            promptText: q.promptText,
            passageText: q.passageText,
            correctChoice: q.correctChoice,
            explanation: q.explanation,
            isPublished: q.isPublished,
            choices: q.choices.map((c) => ({
              label: c.label,
              choiceText: c.choiceText,
              explanation: c.explanation,
            })),
          }),
        }
      );
      setWordQuestions((prev) =>
        prev.map((item) => (item.id === res.question.id ? res.question : item))
      );
      onNotice(`Saved ${QUESTION_TYPE_LABELS[res.question.questionType]} question.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to update question.');
    } finally {
      setSavingQuestionId(null);
    }
  };

  const handleTogglePublished = async (wordRow: AdminVocabWordDTO) => {
    setBusyWordId(wordRow.id);
    onError(null);
    try {
      const res = await apiFetch<{ word: AdminVocabWordDTO }>(
        `/api/vocab/admin/words/${wordRow.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ isPublished: !wordRow.isPublished }),
        }
      );
      setWords((prev) => prev.map((w) => (w.id === res.word.id ? res.word : w)));
      onNotice(
        res.word.isPublished
          ? `Published "${res.word.word}" to students.`
          : `Moved "${res.word.word}" to draft.`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to update publish status.');
    } finally {
      setBusyWordId(null);
    }
  };

  const handleDeleteWord = async (wordRow: AdminVocabWordDTO) => {
    setBusyWordId(wordRow.id);
    onError(null);
    try {
      await apiFetch(`/api/vocab/admin/words/${wordRow.id}`, { method: 'DELETE' });
      setWords((prev) => prev.filter((w) => w.id !== wordRow.id));
      setConfirmDeleteId(null);
      if (editingWord?.id === wordRow.id) {
        setModalOpen(false);
        setEditingWord(null);
      }
      onNotice(`Deleted "${wordRow.word}" from vocabulary bank.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to delete word.');
    } finally {
      setBusyWordId(null);
    }
  };

  const handleMoveWord = async (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= words.length) return;
    const nextWords = [...words];
    const [moved] = nextWords.splice(index, 1);
    nextWords.splice(targetIdx, 0, moved);
    const reindexed = nextWords.map((w, i) => ({ ...w, sortOrder: i + 1 }));
    setWords(reindexed);
    setReordering(true);
    onError(null);
    try {
      await apiFetch('/api/vocab/admin/words/reorder', {
        method: 'PATCH',
        body: JSON.stringify({ wordIds: reindexed.map((w) => w.id) }),
      });
      onNotice(`Moved "${moved.word}" to position #${targetIdx + 1}.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save new word order.');
      await loadWords();
    } finally {
      setReordering(false);
    }
  };

  const handleExportCsv = () => {
    const exportRows = words.map((w) => ({
      word: w.word,
      partOfSpeech: w.partOfSpeech,
      difficulty: w.difficulty,
      definitionEn: w.definitionEn,
      exampleSentence: w.exampleSentence,
      synonyms: w.synonyms.join('; '),
      antonyms: w.antonyms.join('; '),
      wordRoot: w.wordRoot,
      ar: w.translations.ar ?? '',
      es: w.translations.es ?? '',
      it: w.translations.it ?? '',
      hi: w.translations.hi ?? '',
      fr: w.translations.fr ?? '',
      de: w.translations.de ?? '',
      tr: w.translations.tr ?? '',
      pt: w.translations.pt ?? '',
      isPublished: w.isPublished ? 'true' : 'false',
    }));
    const csv = Papa.unparse(exportRows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `satlyprep-vocab-bank-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    onNotice(`Exported ${words.length} vocabulary words to CSV.`);
  };

  const handleDownloadTemplate = () => {
    const sampleRows = [
      {
        word: 'ubiquitous',
        partOfSpeech: 'adjective',
        difficulty: 'core',
        definitionEn: 'present, appearing, or found everywhere',
        exampleSentence:
          'Smartphones have become ubiquitous tools in modern university lecture halls.',
        synonyms: 'omnipresent; pervasive; universal',
        antonyms: 'rare; scarce; localized',
        wordRoot: 'Latin ubique ("everywhere")',
        sentenceCompletionPrompt:
          'Coffee shops have become ______ across urban neighborhoods, appearing on nearly every block.',
        contextPassage:
          'Once a luxury limited to research labs, high-speed wireless sensors are now ubiquitous across urban transit networks.',
        ar: 'منتشر في كل مكان',
        es: 'ubicuo / omnipresente',
        it: 'onnipresente / ubiquo',
        hi: 'सर्वव्यापी',
        fr: 'omniprésent',
        de: 'allgegenwärtig',
        tr: 'her yerde bulunan',
        pt: 'onipresente / ubíquo',
        isPublished: 'true',
      },
    ];
    const csv = Papa.unparse(sampleRows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'satlyprep-vocab-import-template.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const parseImportContent = (rawText: string) => {
    setImportRawText(rawText);
    setImportParseError(null);
    const trimmed = rawText.trim();
    if (!trimmed) {
      setImportRows([]);
      return;
    }

    if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
      try {
        const parsedJson = JSON.parse(trimmed);
        const arr = Array.isArray(parsedJson)
          ? parsedJson
          : Array.isArray(parsedJson.words)
            ? parsedJson.words
            : null;
        if (!arr) {
          setImportParseError('JSON must be an array of word objects or { "words": [...] }.');
          setImportRows([]);
          return;
        }
        const normalized = (arr as unknown[])
          .map((item) =>
            item && typeof item === 'object'
              ? normalizeImportedRow(item as Record<string, unknown>)
              : null
          )
          .filter((item: ParsedImportRow | null): item is ParsedImportRow => item !== null);
        if (normalized.length === 0) {
          setImportParseError(
            'No valid rows found. Each object needs word, definitionEn, and exampleSentence.'
          );
        }
        setImportRows(normalized);
        return;
      } catch {
        setImportParseError('Invalid JSON syntax.');
        setImportRows([]);
        return;
      }
    }

    const csvResult = Papa.parse<Record<string, unknown>>(trimmed, {
      header: true,
      skipEmptyLines: true,
    });
    if (csvResult.errors.length > 0 && csvResult.data.length === 0) {
      setImportParseError(`CSV parse error: ${csvResult.errors[0].message}`);
      setImportRows([]);
      return;
    }
    const normalized = csvResult.data
      .map((row) => normalizeImportedRow(row))
      .filter((item): item is ParsedImportRow => item !== null);
    if (normalized.length === 0) {
      setImportParseError(
        'No valid rows found. Required columns: word, definitionEn, exampleSentence.'
      );
    }
    setImportRows(normalized);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    parseImportContent(text);
    e.target.value = '';
  };

  const handleRunImport = async () => {
    if (importRows.length === 0) return;
    setImporting(true);
    onError(null);
    try {
      const res = await apiFetch<{
        created: number;
        updated: number;
        skipped: number;
        total: number;
        errors: string[];
      }>('/api/vocab/admin/words/import', {
        method: 'POST',
        body: JSON.stringify({
          words: importRows.slice(0, 250),
          overwriteExisting: importOverwrite,
        }),
      });
      await loadWords();
      setImportRawText('');
      setImportRows([]);
      setImportOpen(false);
      onNotice(
        `Import complete: ${res.created} added, ${res.updated} updated, ${res.skipped} skipped.`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to import vocabulary words.');
    } finally {
      setImporting(false);
    }
  };

  const updateQuestionDraft = (
    questionId: number,
    updater: (prev: AdminVocabQuestionDTO) => AdminVocabQuestionDTO
  ) => {
    setWordQuestions((prev) => prev.map((q) => (q.id === questionId ? updater(q) : q)));
  };

  return (
    <div className="space-y-5">
      {/* Header & Actions */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-display font-bold text-slate-900 dark:text-white">
              Vocabulary Bank &amp; Quiz Editor
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Manage SAT vocabulary words, 8-language translations, Learn/Practice order, and each
              word&apos;s 5 predefined multiple-choice questions.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-100 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Word</span>
            </button>
            <button
              type="button"
              onClick={() => setImportOpen((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap shrink-0"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>{importOpen ? 'Close Import' : 'Import CSV / JSON'}</span>
            </button>
            <button
              type="button"
              disabled={words.length === 0}
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        {/* Summary Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1 border-t border-slate-100 dark:border-slate-800">
          <div className="pt-2">
            <div className="text-xs text-slate-500 dark:text-slate-400">Total Words</div>
            <div className="text-xl font-display font-bold tabular-nums text-slate-900 dark:text-white mt-0.5">
              {stats.total}
            </div>
          </div>
          <div className="pt-2">
            <div className="text-xs text-slate-500 dark:text-slate-400">Published</div>
            <div className="text-xl font-display font-bold tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
              {stats.published}
            </div>
          </div>
          <div className="pt-2">
            <div className="text-xs text-slate-500 dark:text-slate-400">Drafts (Hidden)</div>
            <div className="text-xl font-display font-bold tabular-nums text-amber-700 dark:text-amber-400 mt-0.5">
              {stats.drafts}
            </div>
          </div>
          <div className="pt-2">
            <div className="text-xs text-slate-500 dark:text-slate-400">Predefined MCQs</div>
            <div className="text-xl font-display font-bold tabular-nums text-slate-900 dark:text-white mt-0.5">
              {stats.totalQuestions}
            </div>
          </div>
        </div>
      </div>

      {/* Bulk CSV / JSON Import Panel */}
      {importOpen && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <FileSpreadsheet className="h-4 w-4 text-slate-600 dark:text-slate-300" />
                <span>Bulk Import Vocabulary Words</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Upload a CSV or JSON file (up to 250 words per batch). Missing MCQs are automatically
                generated for every imported word.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download CSV Template</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Choose File</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.json,text/csv,application/json"
                onChange={handleImportFile}
                className="hidden"
              />
            </div>
          </div>

          <textarea
            rows={5}
            value={importRawText}
            onChange={(e) => parseImportContent(e.target.value)}
            placeholder="Paste CSV rows (with header row: word,partOfSpeech,difficulty,definitionEn,exampleSentence,...) or JSON array here..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-2 focus:outline-slate-900 dark:focus:outline-white"
          />

          {importParseError && (
            <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">
              {importParseError}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={importOverwrite}
                onChange={(e) => setImportOverwrite(e.target.checked)}
                className="rounded border-slate-300 dark:border-slate-600"
              />
              <span>Overwrite existing matching words &amp; regenerate their 5 MCQs</span>
            </label>

            <div className="flex items-center gap-3">
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {importRows.length} valid row{importRows.length === 1 ? '' : 's'} ready
              </span>
              <button
                type="button"
                disabled={importing || importRows.length === 0}
                onClick={handleRunImport}
                className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                {importing ? 'Importing…' : `Import ${importRows.length} Words`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Search & Filters */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search word, English definition, synonym, root, or translation..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
            {(
              [
                { id: 'all', label: 'All Status' },
                { id: 'published', label: 'Published' },
                { id: 'draft', label: 'Drafts' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setStatusFilter(opt.id)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  statusFilter === opt.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
            {(
              [
                { id: 'all', label: 'All Levels' },
                { id: 'foundation', label: 'Foundation' },
                { id: 'core', label: 'Core' },
                { id: 'advanced', label: 'Advanced' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setDifficultyFilter(opt.id)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  difficultyFilter === opt.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Word Table */}
        {loading ? (
          <div className="space-y-2 py-2">
            {[0, 1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="h-14 rounded-xl bg-slate-100 dark:bg-slate-800/60 animate-pulse"
              />
            ))}
          </div>
        ) : filteredWords.length === 0 ? (
          <div className="py-12 text-center space-y-3">
            <BookOpen className="h-8 w-8 text-slate-400 mx-auto" />
            <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              {words.length === 0
                ? 'No vocabulary words in the bank yet'
                : 'No vocabulary words match your filter'}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {words.length === 0
                ? 'Add your first SAT vocabulary word or import a CSV batch.'
                : 'Clear your search query or switch filters to see all words.'}
            </p>
            {words.length === 0 && (
              <button
                type="button"
                onClick={openCreateModal}
                className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold"
              >
                Add First Word
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredWords.map((wordRow) => {
              const fullIdx = words.findIndex((item) => item.id === wordRow.id);
              const translatedCount = TRANSLATION_LANGUAGES.filter(
                (lang) => (wordRow.translations[lang.code] ?? '').trim().length > 0
              ).length;
              const isBusy = busyWordId === wordRow.id;
              const confirmingDelete = confirmDeleteId === wordRow.id;

              return (
                <div
                  key={wordRow.id}
                  className="py-3 px-2 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 rounded-lg transition-colors"
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    {/* Order & Reorder Controls */}
                    <div className="flex items-center gap-1 pt-0.5 shrink-0">
                      <span className="w-7 text-right text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        #{fullIdx + 1}
                      </span>
                      <button
                        type="button"
                        disabled={isFiltered || reordering || fullIdx <= 0}
                        title={
                          isFiltered
                            ? 'Clear search and filters to reorder words'
                            : 'Move word up'
                        }
                        onClick={() => handleMoveWord(fullIdx, -1)}
                        className="p-1 rounded-md text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={isFiltered || reordering || fullIdx >= words.length - 1}
                        title={
                          isFiltered
                            ? 'Clear search and filters to reorder words'
                            : 'Move word down'
                        }
                        onClick={() => handleMoveWord(fullIdx, 1)}
                        className="p-1 rounded-md text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline gap-2">
                        <span className="text-sm font-display font-bold text-slate-900 dark:text-white">
                          {wordRow.word}
                        </span>
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          {wordRow.partOfSpeech}
                        </span>
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                          ·
                        </span>
                        <span className="text-xs text-slate-500 dark:text-slate-400 capitalize">
                          {wordRow.difficulty}
                        </span>
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                          ·
                        </span>
                        <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {wordRow.questionCount} MCQs
                        </span>
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                          ·
                        </span>
                        <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400">
                          {translatedCount}/8 languages
                        </span>
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                          ·
                        </span>
                        <span
                          className={`text-xs font-semibold ${
                            wordRow.isPublished
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {wordRow.isPublished ? 'Published' : 'Draft'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 line-clamp-1">
                        {wordRow.definitionEn}
                      </p>
                    </div>
                  </div>

                  {/* Row Actions */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleTogglePublished(wordRow)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      {wordRow.isPublished ? (
                        <>
                          <EyeOff className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                          <span>Unpublish</span>
                        </>
                      ) : (
                        <>
                          <Eye className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                          <span>Publish</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => void openEditModal(wordRow)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      <span>Edit &amp; Quiz</span>
                    </button>

                    {!confirmingDelete ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setConfirmDeleteId(wordRow.id)}
                        aria-label={`Delete ${wordRow.word}`}
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:border-rose-300 dark:hover:border-rose-800 disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    ) : (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleDeleteWord(wordRow)}
                          className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                        >
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap shrink-0"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Add / Edit Word & Quiz Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="modal-panel w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-6">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
              <div>
                <h2 className="text-lg font-display font-bold text-slate-900 dark:text-white">
                  {editingWord ? `Edit "${editingWord.word}"` : 'Add Vocabulary Word'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {editingWord
                    ? 'Update word details, multilingual meanings, and fine-tune the 5 predefined MCQs below.'
                    : 'All 5 quiz questions (Context, Definition, Recognition, Sentence Completion, Synonyms/Antonyms) are generated automatically when you save.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveWord} className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Word *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.word}
                    onChange={(e) => setForm((p) => ({ ...p, word: e.target.value }))}
                    placeholder="e.g. ubiquitous"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Part of Speech
                  </label>
                  <select
                    value={form.partOfSpeech}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        partOfSpeech: e.target.value as WordFormState['partOfSpeech'],
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                  >
                    {PART_OF_SPEECH_OPTIONS.map((pos) => (
                      <option key={pos} value={pos}>
                        {pos}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Difficulty Tier
                  </label>
                  <select
                    value={form.difficulty}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        difficulty: e.target.value as WordFormState['difficulty'],
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                  >
                    {DIFFICULTY_OPTIONS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  English Definition *
                </label>
                <input
                  type="text"
                  required
                  value={form.definitionEn}
                  onChange={(e) => setForm((p) => ({ ...p, definitionEn: e.target.value }))}
                  placeholder="Clear, concise SAT-style definition"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Example Sentence *
                </label>
                <textarea
                  rows={2}
                  required
                  value={form.exampleSentence}
                  onChange={(e) => setForm((p) => ({ ...p, exampleSentence: e.target.value }))}
                  placeholder="Academic sentence using the word naturally in context"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Synonyms (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={form.synonymsText}
                    onChange={(e) => setForm((p) => ({ ...p, synonymsText: e.target.value }))}
                    placeholder="omnipresent, pervasive"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Antonyms (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={form.antonymsText}
                    onChange={(e) => setForm((p) => ({ ...p, antonymsText: e.target.value }))}
                    placeholder="rare, scarce"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Word Root (optional)
                  </label>
                  <input
                    type="text"
                    value={form.wordRoot}
                    onChange={(e) => setForm((p) => ({ ...p, wordRoot: e.target.value }))}
                    placeholder='Latin ubique ("everywhere")'
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              {/* Translations Accordion */}
              <div className="border-t border-slate-200 dark:border-slate-800 pt-4">
                <button
                  type="button"
                  onClick={() => setShowTranslations((p) => !p)}
                  className="flex items-center justify-between w-full text-left text-xs font-semibold text-slate-800 dark:text-slate-200"
                >
                  <span className="inline-flex items-center gap-2">
                    <Globe2 className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                    <span>Translations (8 Languages — Optional)</span>
                  </span>
                  {showTranslations ? (
                    <ChevronUp className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                  )}
                </button>

                {showTranslations && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mt-3">
                    {TRANSLATION_LANGUAGES.map((lang) => (
                      <div key={lang.code}>
                        <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                          {lang.label} · {lang.nativeLabel}
                        </label>
                        <input
                          type="text"
                          dir={lang.dir}
                          value={form.translations[lang.code] ?? ''}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              translations: { ...p.translations, [lang.code]: e.target.value },
                            }))
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Optional MCQ generation overrides */}
              {(!editingWord || form.regenerateQuestions) && (
                <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-3">
                  <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Optional Custom Quiz Prompts (Leave blank to auto-derive from Example Sentence)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                        Sentence Completion Blank (include ______)
                      </label>
                      <input
                        type="text"
                        value={form.sentenceCompletionPrompt}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, sentenceCompletionPrompt: e.target.value }))
                        }
                        placeholder="The new policy had an ______ effect..."
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                        Learn Mode Context Passage
                      </label>
                      <input
                        type="text"
                        value={form.contextPassage}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, contextPassage: e.target.value }))
                        }
                        placeholder="Short passage using the word in context"
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 dark:border-slate-800 pt-4">
                <div className="flex flex-wrap items-center gap-4">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.isPublished}
                      onChange={(e) => setForm((p) => ({ ...p, isPublished: e.target.checked }))}
                      className="rounded border-slate-300 dark:border-slate-600"
                    />
                    <span>Published to students</span>
                  </label>
                  {editingWord && (
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.regenerateQuestions}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, regenerateQuestions: e.target.checked }))
                        }
                        className="rounded border-slate-300 dark:border-slate-600"
                      />
                      <span>Regenerate all 5 MCQs on save</span>
                    </label>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Close
                  </button>
                  <button
                    type="submit"
                    disabled={savingWord}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold disabled:opacity-50"
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>
                      {savingWord
                        ? 'Saving…'
                        : editingWord
                          ? 'Save Word Details'
                          : 'Create Word & Generate 5 MCQs'}
                    </span>
                  </button>
                </div>
              </div>
            </form>

            {/* Predefined Quiz Questions Editor */}
            {editingWord && (
              <div className="border-t border-slate-200 dark:border-slate-800 pt-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-display font-bold text-slate-900 dark:text-white">
                      Predefined Quiz Questions ({wordQuestions.length})
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Edit prompts, passages, choices A–D, correct answer, or explanations for Learn
                      and Practice modes.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={regeneratingAll}
                    onClick={handleRegenerateAllQuestions}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>{regeneratingAll ? 'Regenerating…' : 'Regenerate All 5 MCQs'}</span>
                  </button>
                </div>

                {loadingQuestions ? (
                  <div className="h-24 rounded-xl bg-slate-100 dark:bg-slate-800/60 animate-pulse" />
                ) : wordQuestions.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                    No quiz questions found for this word yet. Click &ldquo;Regenerate All 5
                    MCQs&rdquo; to build them.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
                    {wordQuestions.map((q) => {
                      const isExpanded = expandedQuestionId === q.id;
                      return (
                        <div key={q.id} className="p-3.5 space-y-3">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedQuestionId((prev) => (prev === q.id ? null : q.id))
                            }
                            className="flex items-center justify-between gap-3 w-full text-left"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-slate-900 dark:text-white">
                                {QUESTION_TYPE_LABELS[q.questionType] ?? q.questionType}
                                <span className="mx-2 text-slate-300 dark:text-slate-700">·</span>
                                <span className="font-mono text-slate-500 dark:text-slate-400">
                                  Answer {q.correctChoice}
                                </span>
                                <span className="mx-2 text-slate-300 dark:text-slate-700">·</span>
                                <span
                                  className={
                                    q.isPublished
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : 'text-amber-700 dark:text-amber-400'
                                  }
                                >
                                  {q.isPublished ? 'Active' : 'Hidden'}
                                </span>
                              </div>
                              <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                {q.promptText}
                              </div>
                            </div>
                            {isExpanded ? (
                              <ChevronUp className="h-4 w-4 text-slate-500 dark:text-slate-400 shrink-0" />
                            ) : (
                              <ChevronDown className="h-4 w-4 text-slate-500 dark:text-slate-400 shrink-0" />
                            )}
                          </button>

                          {isExpanded && (
                            <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                              <div>
                                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                                  Question Prompt
                                </label>
                                <textarea
                                  rows={2}
                                  value={q.promptText}
                                  onChange={(e) =>
                                    updateQuestionDraft(q.id, (prev) => ({
                                      ...prev,
                                      promptText: e.target.value,
                                    }))
                                  }
                                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                                />
                              </div>

                              <div>
                                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                                  Passage / Sentence Context (optional)
                                </label>
                                <textarea
                                  rows={2}
                                  value={q.passageText ?? ''}
                                  onChange={(e) =>
                                    updateQuestionDraft(q.id, (prev) => ({
                                      ...prev,
                                      passageText: e.target.value,
                                    }))
                                  }
                                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                                />
                              </div>

                              <div className="space-y-2">
                                <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                                  Answer Choices &amp; Per-Choice Explanations
                                </div>
                                {q.choices.map((ch) => (
                                  <div
                                    key={ch.label}
                                    className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                                  >
                                    <label className="sm:col-span-1 flex items-center gap-1.5 text-xs font-mono font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
                                      <input
                                        type="radio"
                                        name={`correct-${q.id}`}
                                        checked={q.correctChoice === ch.label}
                                        onChange={() =>
                                          updateQuestionDraft(q.id, (prev) => ({
                                            ...prev,
                                            correctChoice: ch.label,
                                          }))
                                        }
                                      />
                                      <span>{ch.label}</span>
                                    </label>
                                    <input
                                      type="text"
                                      value={ch.choiceText}
                                      onChange={(e) =>
                                        updateQuestionDraft(q.id, (prev) => ({
                                          ...prev,
                                          choices: prev.choices.map((c) =>
                                            c.label === ch.label
                                              ? { ...c, choiceText: e.target.value }
                                              : c
                                          ),
                                        }))
                                      }
                                      placeholder={`Choice ${ch.label} text`}
                                      className="sm:col-span-5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                                    />
                                    <input
                                      type="text"
                                      value={ch.explanation}
                                      onChange={(e) =>
                                        updateQuestionDraft(q.id, (prev) => ({
                                          ...prev,
                                          choices: prev.choices.map((c) =>
                                            c.label === ch.label
                                              ? { ...c, explanation: e.target.value }
                                              : c
                                          ),
                                        }))
                                      }
                                      placeholder={`Why ${ch.label} is right or wrong`}
                                      className="sm:col-span-6 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                                    />
                                  </div>
                                ))}
                              </div>

                              <div>
                                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                                  Overall Question Explanation
                                </label>
                                <textarea
                                  rows={2}
                                  value={q.explanation}
                                  onChange={(e) =>
                                    updateQuestionDraft(q.id, (prev) => ({
                                      ...prev,
                                      explanation: e.target.value,
                                    }))
                                  }
                                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                                />
                              </div>

                              <div className="flex flex-wrap items-center justify-between gap-3">
                                <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={q.isPublished}
                                    onChange={(e) =>
                                      updateQuestionDraft(q.id, (prev) => ({
                                        ...prev,
                                        isPublished: e.target.checked,
                                      }))
                                    }
                                    className="rounded border-slate-300 dark:border-slate-600"
                                  />
                                  <span>Active in quizzes</span>
                                </label>

                                <button
                                  type="button"
                                  disabled={savingQuestionId === q.id}
                                  onClick={() => handleSaveQuestion(q)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold disabled:opacity-50"
                                >
                                  <Save className="h-3.5 w-3.5" />
                                  <span>
                                    {savingQuestionId === q.id ? 'Saving…' : 'Save Question'}
                                  </span>
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
