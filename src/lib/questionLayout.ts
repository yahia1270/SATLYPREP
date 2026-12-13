// How a question's passage is laid out on screen.
//
// Reading & Writing questions show the passage in its own pane beside the question, like the
// real test. Math questions never do: on the real test every math question is one column, with
// any setup text, equation or table sitting right above the question. Several prediction tests
// store that setup text in passage_text, so math has to fold it back into the question column.
export type PassageLayout = 'split' | 'inline' | 'none';

export function passageLayout(opts: { isMath: boolean; passageText: string | null | undefined }): PassageLayout {
  if (!opts.passageText || !opts.passageText.trim()) return 'none';
  return opts.isMath ? 'inline' : 'split';
}
