export type HighlightColor = 'yellow' | 'blue' | 'pink';

export type AnnotationTarget = 'passage' | 'prompt';

export interface HighlightRange {
  id: string;
  target: AnnotationTarget;
  start: number;
  end: number;
  color: HighlightColor;
  text: string;
}

export interface QuestionAnnotation {
  highlights: HighlightRange[];
  noteText: string;
  updatedAt?: string;
}

export const HIGHLIGHT_COLORS: Array<{
  id: HighlightColor;
  label: string;
  swatchClass: string;
  markClass: string;
}> = [
  {
    id: 'yellow',
    label: 'Yellow',
    swatchClass: 'bg-amber-300 border-amber-500',
    markClass:
      'bg-amber-200/85 text-slate-900 dark:bg-amber-400/35 dark:text-amber-50 rounded-[2px] px-[1px] cursor-pointer transition-colors hover:bg-amber-300/90 dark:hover:bg-amber-400/50',
  },
  {
    id: 'blue',
    label: 'Blue',
    swatchClass: 'bg-sky-300 border-sky-500',
    markClass:
      'bg-sky-200/85 text-slate-900 dark:bg-sky-400/35 dark:text-sky-50 rounded-[2px] px-[1px] cursor-pointer transition-colors hover:bg-sky-300/90 dark:hover:bg-sky-400/50',
  },
  {
    id: 'pink',
    label: 'Pink',
    swatchClass: 'bg-rose-300 border-rose-500',
    markClass:
      'bg-rose-200/85 text-slate-900 dark:bg-rose-400/35 dark:text-rose-50 rounded-[2px] px-[1px] cursor-pointer transition-colors hover:bg-rose-300/90 dark:hover:bg-rose-400/50',
  },
];

export function getHighlightMarkClass(color: HighlightColor): string {
  return (
    HIGHLIGHT_COLORS.find((c) => c.id === color)?.markClass ||
    HIGHLIGHT_COLORS[0].markClass
  );
}
