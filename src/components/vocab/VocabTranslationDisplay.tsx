import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Globe } from 'lucide-react';
import {
  VOCAB_LANGUAGES,
  type VocabLanguageCode,
  getVocabLanguageMeta,
} from '../../lib/vocab.ts';

export function VocabLanguageSelector({
  value,
  onChange,
  disabled = false,
  compact = false,
}: {
  value: VocabLanguageCode;
  onChange: (lang: VocabLanguageCode) => void;
  disabled?: boolean;
  compact?: boolean;
}) {
  return (
    <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
      <Globe className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
      {!compact && <span className="font-medium whitespace-nowrap">Translation:</span>}
      <select
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value as VocabLanguageCode)}
        aria-label="Translation language"
        className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-60"
      >
        {VOCAB_LANGUAGES.map((lang) => (
          <option key={lang.code} value={lang.code}>
            {lang.code === 'none' ? lang.label : `${lang.label} (${lang.nativeLabel})`}
          </option>
        ))}
      </select>
    </label>
  );
}

export function VocabTranslationDisplay({
  translations,
  preferredLanguage,
  showAllToggle = true,
}: {
  translations: Record<string, string>;
  preferredLanguage: VocabLanguageCode;
  showAllToggle?: boolean;
}) {
  const [expandedAll, setExpandedAll] = useState(false);
  const langMeta = getVocabLanguageMeta(preferredLanguage);
  const activeText =
    preferredLanguage !== 'none' ? translations[preferredLanguage] || '' : '';

  const availableOther = VOCAB_LANGUAGES.filter(
    (l) => l.code !== 'none' && Boolean(translations[l.code])
  );

  if (preferredLanguage === 'none' && !showAllToggle) {
    return null;
  }

  return (
    <div className="space-y-2">
      {preferredLanguage !== 'none' && activeText && (
        <div className="rounded-xl border border-blue-200/70 dark:border-blue-900/60 bg-blue-50/50 dark:bg-blue-950/30 px-4 py-3">
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-blue-700 dark:text-blue-300">
              {langMeta.label} ({langMeta.nativeLabel})
            </span>
            {showAllToggle && availableOther.length > 1 && (
              <button
                type="button"
                onClick={() => setExpandedAll((prev) => !prev)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 dark:text-blue-300 hover:underline"
              >
                <span>{expandedAll ? 'Hide other languages' : 'All languages'}</span>
                {expandedAll ? (
                  <ChevronUp className="h-3 w-3" />
                ) : (
                  <ChevronDown className="h-3 w-3" />
                )}
              </button>
            )}
          </div>
          <p
            lang={preferredLanguage}
            dir={langMeta.dir}
            className="text-base font-medium text-slate-900 dark:text-white leading-relaxed"
          >
            {activeText}
          </p>
        </div>
      )}

      {preferredLanguage === 'none' && showAllToggle && availableOther.length > 0 && (
        <div>
          <button
            type="button"
            onClick={() => setExpandedAll((prev) => !prev)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
          >
            <Globe className="h-3.5 w-3.5" />
            <span>{expandedAll ? 'Hide multilingual translations' : 'Show multilingual translations'}</span>
            {expandedAll ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      )}

      {expandedAll && availableOther.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
          {availableOther.map((lang) => (
            <div
              key={lang.code}
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 px-3 py-2"
            >
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {lang.label} · {lang.nativeLabel}
              </div>
              <div
                lang={lang.code}
                dir={lang.dir}
                className="text-sm font-medium text-slate-900 dark:text-slate-100 mt-0.5"
              >
                {translations[lang.code]}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
