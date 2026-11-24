import React, { useEffect, useMemo, useRef, useState } from 'react';
import katex from 'katex';
import { Trash2 } from 'lucide-react';
import {
  HIGHLIGHT_COLORS,
  getHighlightMarkClass,
  type HighlightColor,
  type HighlightRange,
} from '../types/annotations.ts';

interface MathTextProps {
  text: string;
  className?: string;
  highlights?: HighlightRange[];
  highlightMode?: boolean;
  activeColor?: HighlightColor;
  onAddHighlight?: (
    start: number,
    end: number,
    color: HighlightColor,
    selectedText: string
  ) => void;
  onRecolorHighlight?: (highlightId: string, color: HighlightColor) => void;
  onRemoveHighlight?: (highlightId: string) => void;
}

interface PendingSelection {
  start: number;
  end: number;
  selectedText: string;
  top: number;
  left: number;
}

interface ActiveMarkPopover {
  highlightId: string;
  color: HighlightColor;
  top: number;
  left: number;
}

interface ParsedToken {
  kind: 'display' | 'inline' | 'text' | 'escaped-dollar';
  raw: string;
  start: number;
  end: number;
}

interface ParsedParagraph {
  lines: ParsedToken[][];
}

const TWO_ARG_COMMANDS = new Set(['frac', 'dfrac', 'tfrac', 'cfrac', 'binom']);
const ONE_ARG_OPT_COMMANDS = new Set(['sqrt']);
const ONE_ARG_COMMANDS = new Set([
  'overline',
  'underline',
  'bar',
  'hat',
  'vec',
  'tilde',
  'text',
  'mathrm',
  'mathbf',
  'mathbb',
  'mathcal',
]);
const STANDALONE_MATH_COMMANDS = new Set([
  'alpha', 'beta', 'gamma', 'delta', 'epsilon', 'varepsilon', 'zeta', 'eta',
  'theta', 'vartheta', 'iota', 'kappa', 'lambda', 'mu', 'nu', 'xi', 'pi',
  'varpi', 'rho', 'sigma', 'varsigma', 'tau', 'upsilon', 'phi', 'varphi',
  'chi', 'psi', 'omega', 'Gamma', 'Delta', 'Theta', 'Lambda', 'Xi', 'Pi',
  'Sigma', 'Upsilon', 'Phi', 'Psi', 'Omega', 'times', 'div', 'cdot', 'pm',
  'mp', 'leq', 'le', 'geq', 'ge', 'neq', 'ne', 'approx', 'equiv', 'sim',
  'simeq', 'cong', 'propto', 'infty', 'circ', 'degree', 'triangle', 'angle',
  'perp', 'parallel', 'therefore', 'because', 'ldots', 'cdots', 'vdots',
  'ddots', 'sin', 'cos', 'tan', 'sec', 'csc', 'cot', 'arcsin', 'arccos',
  'arctan', 'sinh', 'cosh', 'tanh', 'log', 'ln', 'exp', 'lim', 'sum', 'prod', 'int',
]);

const DOUBLE_ESCAPED_CMD_RE =
  /\\\\(?=(?:d?frac|tfrac|cfrac|binom|sqrt|left|right|begin|end|text|mathrm|mathbf|mathbb|mathcal|overline|underline|bar|hat|vec|tilde|alpha|beta|gamma|delta|epsilon|varepsilon|zeta|eta|theta|vartheta|iota|kappa|lambda|mu|nu|xi|pi|varpi|rho|sigma|varsigma|tau|upsilon|phi|varphi|chi|psi|omega|Gamma|Delta|Theta|Lambda|Xi|Pi|Sigma|Upsilon|Phi|Psi|Omega|times|div|cdot|pm|mp|leq|le|geq|ge|neq|ne|approx|equiv|sim|simeq|cong|propto|infty|circ|degree|triangle|angle|perp|parallel|therefore|because|ldots|cdots|vdots|ddots|sin|cos|tan|sec|csc|cot|arcsin|arccos|arctan|sinh|cosh|tanh|log|ln|exp|lim|sum|prod|int)\b)/g;

function skipSpaces(str: string, idx: number): number {
  let j = idx;
  while (j < str.length && (str[j] === ' ' || str[j] === '\t')) j++;
  return j;
}

function findMatchingBraceEnd(str: string, openIdx: number): number {
  if (str[openIdx] !== '{') return -1;
  let depth = 0;
  for (let j = openIdx; j < str.length; j++) {
    if (str[j] === '\\') {
      j++;
      continue;
    }
    if (str[j] === '{') depth++;
    else if (str[j] === '}') {
      depth--;
      if (depth === 0) return j + 1;
    }
  }
  return -1;
}

function consumeOptionalScript(str: string, idx: number): number {
  let pos = idx;
  for (let pass = 0; pass < 2; pass++) {
    const afterWs = skipSpaces(str, pos);
    if (afterWs >= str.length || (str[afterWs] !== '^' && str[afterWs] !== '_')) break;
    const argStart = skipSpaces(str, afterWs + 1);
    if (argStart >= str.length) break;
    if (str[argStart] === '{') {
      const braceEnd = findMatchingBraceEnd(str, argStart);
      if (braceEnd === -1) break;
      pos = braceEnd;
    } else if (str[argStart] === '\\') {
      const m = str.slice(argStart + 1).match(/^[a-zA-Z]+/);
      if (!m) break;
      pos = argStart + 1 + m[0].length;
    } else if (/[a-zA-Z0-9]/.test(str[argStart])) {
      pos = argStart + 1;
    } else {
      break;
    }
  }
  return pos;
}

function tryConsumeBareLatex(str: string, startIdx: number): number {
  if (str[startIdx] === '^') {
    const m = str.slice(startIdx).match(/^\^\s*(?:\{\s*\\(?:circ|degree)\s*\}|\\(?:circ|degree)\b)/);
    return m ? startIdx + m[0].length : -1;
  }
  if (str[startIdx] !== '\\') return -1;

  const isDouble = str[startIdx + 1] === '\\';
  const slashEnd = isDouble ? startIdx + 2 : startIdx + 1;
  const cmdMatch = str.slice(slashEnd).match(/^([a-zA-Z]+)/);
  if (!cmdMatch) return -1;

  const cmd = cmdMatch[1];
  let pos = slashEnd + cmd.length;

  if (TWO_ARG_COMMANDS.has(cmd)) {
    const a1Start = skipSpaces(str, pos);
    const a1End = findMatchingBraceEnd(str, a1Start);
    if (a1End === -1) return -1;
    const a2Start = skipSpaces(str, a1End);
    const a2End = findMatchingBraceEnd(str, a2Start);
    if (a2End === -1) return -1;
    return consumeOptionalScript(str, a2End);
  }

  if (ONE_ARG_OPT_COMMANDS.has(cmd)) {
    let cur = skipSpaces(str, pos);
    if (str[cur] === '[') {
      const closeBracket = str.indexOf(']', cur + 1);
      if (closeBracket === -1) return -1;
      cur = skipSpaces(str, closeBracket + 1);
    }
    const argEnd = findMatchingBraceEnd(str, cur);
    if (argEnd === -1) return -1;
    return consumeOptionalScript(str, argEnd);
  }

  if (ONE_ARG_COMMANDS.has(cmd)) {
    const argStart = skipSpaces(str, pos);
    const argEnd = findMatchingBraceEnd(str, argStart);
    if (argEnd === -1) return -1;
    return consumeOptionalScript(str, argEnd);
  }

  if (STANDALONE_MATH_COMMANDS.has(cmd)) {
    return consumeOptionalScript(str, pos);
  }

  return -1;
}

function isEscapedAt(str: string, idx: number): boolean {
  let slashes = 0;
  for (let j = idx - 1; j >= 0 && str[j] === '\\'; j--) slashes++;
  return slashes % 2 === 1;
}

function findUnescapedSequence(str: string, seq: string, fromIdx: number): number {
  let pos = fromIdx;
  while (pos < str.length) {
    const found = str.indexOf(seq, pos);
    if (found === -1) return -1;
    if (!isEscapedAt(str, found)) return found;
    pos = found + seq.length;
  }
  return -1;
}

function scanMathTokens(text: string): ParsedToken[] {
  const tokens: ParsedToken[] = [];
  let i = 0;
  let plainStart = 0;

  const flushPlain = (endIdx: number) => {
    if (endIdx > plainStart) {
      tokens.push({
        kind: 'text',
        raw: text.slice(plainStart, endIdx),
        start: plainStart,
        end: endIdx,
      });
    }
  };

  while (i < text.length) {
    // 1. Display math: $$ ... $$
    if (text.startsWith('$$', i) && !isEscapedAt(text, i)) {
      const closeIdx = findUnescapedSequence(text, '$$', i + 2);
      if (closeIdx > i + 2) {
        flushPlain(i);
        const end = closeIdx + 2;
        tokens.push({ kind: 'display', raw: text.slice(i, end), start: i, end });
        i = end;
        plainStart = i;
        continue;
      }
    }

    // 2. Display math: \[ ... \]
    if (text.startsWith('\\[', i) && !isEscapedAt(text, i)) {
      const closeIdx = text.indexOf('\\]', i + 2);
      if (closeIdx > i + 2) {
        flushPlain(i);
        const end = closeIdx + 2;
        tokens.push({ kind: 'display', raw: text.slice(i, end), start: i, end });
        i = end;
        plainStart = i;
        continue;
      }
    }

    // 3. Inline math: \( ... \)
    if (text.startsWith('\\(', i) && !isEscapedAt(text, i)) {
      const closeIdx = text.indexOf('\\)', i + 2);
      if (closeIdx > i + 2) {
        flushPlain(i);
        const end = closeIdx + 2;
        tokens.push({ kind: 'inline', raw: text.slice(i, end), start: i, end });
        i = end;
        plainStart = i;
        continue;
      }
    }

    // 4. Bare LaTeX environment: \begin{env} ... \end{env}
    if (text.startsWith('\\begin{', i) && !isEscapedAt(text, i)) {
      const envMatch = text.slice(i).match(/^\\begin\{([a-zA-Z*]+)\}/);
      if (envMatch) {
        const endTag = `\\end{${envMatch[1]}}`;
        const closeIdx = text.indexOf(endTag, i + envMatch[0].length);
        if (closeIdx !== -1) {
          flushPlain(i);
          const end = closeIdx + endTag.length;
          tokens.push({ kind: 'display', raw: text.slice(i, end), start: i, end });
          i = end;
          plainStart = i;
          continue;
        }
      }
    }

    // 5. Inline math: $ ... $ (allowing escaped \$ inside)
    if (text[i] === '$' && !text.startsWith('$$', i) && !isEscapedAt(text, i)) {
      let j = i + 1;
      let closeIdx = -1;
      while (j < text.length) {
        if (text[j] === '\\') {
          j += 2;
          continue;
        }
        if (text[j] === '\n') {
          break;
        }
        if (text[j] === '$') {
          if (j > i + 1) closeIdx = j;
          break;
        }
        j++;
      }
      if (closeIdx !== -1) {
        flushPlain(i);
        const end = closeIdx + 1;
        tokens.push({ kind: 'inline', raw: text.slice(i, end), start: i, end });
        i = end;
        plainStart = i;
        continue;
      }
    }

    // 5b. Escaped literal dollar sign outside math mode: \$ -> $
    if (text.startsWith('\\$', i) && !isEscapedAt(text, i)) {
      flushPlain(i);
      tokens.push({ kind: 'escaped-dollar', raw: '\\$', start: i, end: i + 2 });
      i += 2;
      plainStart = i;
      continue;
    }

    // 6. Bare LaTeX command fallback (e.g. \frac{1}{2}, \sqrt{x}, 90^\circ, \times)
    if (text[i] === '\\' || text[i] === '^') {
      const bareEnd = tryConsumeBareLatex(text, i);
      if (bareEnd > i) {
        flushPlain(i);
        tokens.push({ kind: 'inline', raw: text.slice(i, bareEnd), start: i, end: bareEnd });
        i = bareEnd;
        plainStart = i;
        continue;
      }
    }

    i++;
  }

  flushPlain(text.length);
  return tokens;
}

function parseTextWithOffsets(text: string): ParsedParagraph[] {
  const flatTokens = scanMathTokens(text);
  const paragraphs: ParsedParagraph[] = [{ lines: [[]] }];

  for (const token of flatTokens) {
    if (token.kind !== 'text') {
      const currPara = paragraphs[paragraphs.length - 1];
      currPara.lines[currPara.lines.length - 1].push(token);
      continue;
    }

    // Split plain text token by \r?\n\r?\n (paragraphs) and \r?\n (line breaks)
    // while keeping exact character offsets into `text`.
    let pos = 0;
    const raw = token.raw;
    const newlineRe = /\r?\n(?:\r?\n)?/g;
    let m: RegExpExecArray | null;

    while ((m = newlineRe.exec(raw)) !== null) {
      if (m.index > pos) {
        const chunk = raw.slice(pos, m.index);
        const currPara = paragraphs[paragraphs.length - 1];
        currPara.lines[currPara.lines.length - 1].push({
          kind: 'text',
          raw: chunk,
          start: token.start + pos,
          end: token.start + m.index,
        });
      }
      const sep = m[0];
      const isParagraphBreak = sep.includes('\n\n') || sep.includes('\r\n\r\n');
      if (isParagraphBreak) {
        paragraphs.push({ lines: [[]] });
      } else {
        paragraphs[paragraphs.length - 1].lines.push([]);
      }
      pos = m.index + sep.length;
    }

    if (pos < raw.length) {
      const chunk = raw.slice(pos);
      const currPara = paragraphs[paragraphs.length - 1];
      currPara.lines[currPara.lines.length - 1].push({
        kind: 'text',
        raw: chunk,
        start: token.start + pos,
        end: token.end,
      });
    }
  }

  return paragraphs;
}

function extractLatexForKatex(raw: string, kind: 'display' | 'inline'): {
  latex: string;
  isDisplay: boolean;
} {
  let inner = raw;
  let isDisplay = kind === 'display';

  if (raw.startsWith('$$') && raw.endsWith('$$') && raw.length > 4) {
    inner = raw.slice(2, -2);
    isDisplay = true;
  } else if (raw.startsWith('\\[') && raw.endsWith('\\]') && raw.length > 4) {
    inner = raw.slice(2, -2);
    isDisplay = true;
  } else if (raw.startsWith('\\(') && raw.endsWith('\\)') && raw.length > 4) {
    inner = raw.slice(2, -2);
    isDisplay = false;
  } else if (raw.startsWith('$') && raw.endsWith('$') && raw.length > 2) {
    inner = raw.slice(1, -1);
    isDisplay = false;
  } else if (raw.startsWith('\\begin{')) {
    inner = raw;
    isDisplay = true;
  } else if (raw.startsWith('^') || raw.startsWith('_')) {
    inner = `{}${raw}`;
    isDisplay = false;
  }

  const normalized = inner.replace(DOUBLE_ESCAPED_CMD_RE, '\\');
  return { latex: normalized, isDisplay };
}

function findBoundaryTokenOffset(node: Node, which: 'first' | 'last'): number | null {
  if (node instanceof Element) {
    if (node.hasAttribute('data-token-start')) {
      return Number(
        which === 'first'
          ? node.getAttribute('data-token-start')
          : node.getAttribute('data-token-end')
      );
    }
    const tagged = node.querySelectorAll('[data-token-start]');
    if (tagged.length > 0) {
      const targetEl = which === 'first' ? tagged[0] : tagged[tagged.length - 1];
      return Number(
        which === 'first'
          ? targetEl.getAttribute('data-token-start')
          : targetEl.getAttribute('data-token-end')
      );
    }
  }
  return null;
}

function resolveRangeEndpointOffset(node: Node, offset: number, isEnd: boolean): number | null {
  if (node.nodeType === Node.TEXT_NODE) {
    const taggedParent = node.parentElement?.closest('[data-token-start]');
    if (!taggedParent) return null;
    if (taggedParent.getAttribute('data-is-math') === 'true') {
      return Number(
        isEnd
          ? taggedParent.getAttribute('data-token-end')
          : taggedParent.getAttribute('data-token-start')
      );
    }
    const base = Number(taggedParent.getAttribute('data-token-start'));
    return Number.isNaN(base) ? null : base + offset;
  }

  if (node instanceof Element) {
    const taggedSelf = node.closest('[data-token-start]');
    if (taggedSelf) {
      if (taggedSelf.getAttribute('data-is-math') === 'true') {
        return Number(
          isEnd
            ? taggedSelf.getAttribute('data-token-end')
            : taggedSelf.getAttribute('data-token-start')
        );
      }
      const base = Number(taggedSelf.getAttribute('data-token-start'));
      return Number.isNaN(base) ? null : base;
    }

    const children = Array.from(node.childNodes);
    if (children.length === 0) return null;

    if (isEnd && offset > 0) {
      for (let i = Math.min(offset - 1, children.length - 1); i >= 0; i--) {
        const found = findBoundaryTokenOffset(children[i], 'last');
        if (found !== null) return found;
      }
    } else {
      for (let i = Math.min(offset, children.length - 1); i < children.length; i++) {
        const found = findBoundaryTokenOffset(children[i], 'first');
        if (found !== null) return found;
      }
      for (let i = Math.min(offset - 1, children.length - 1); i >= 0; i--) {
        const found = findBoundaryTokenOffset(children[i], 'last');
        if (found !== null) return found;
      }
    }
  }

  return null;
}

export function MathText({
  text,
  className = '',
  highlights = [],
  highlightMode = false,
  activeColor = 'yellow',
  onAddHighlight,
  onRecolorHighlight,
  onRemoveHighlight,
}: MathTextProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [pendingSelection, setPendingSelection] = useState<PendingSelection | null>(null);
  const [markPopover, setMarkPopover] = useState<ActiveMarkPopover | null>(null);

  const interactive = Boolean(onAddHighlight);
  const sortedHighlights = useMemo(
    () => [...highlights].sort((a, b) => a.start - b.start),
    [highlights]
  );

  const paragraphs = useMemo(() => parseTextWithOffsets(text), [text]);

  useEffect(() => {
    setPendingSelection(null);
    setMarkPopover(null);
  }, [text]);

  useEffect(() => {
    if (!pendingSelection && !markPopover) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (target && containerRef.current?.contains(target)) {
        const isToolbar = (target as Element).closest?.('[data-annotation-popover="true"]');
        if (isToolbar) return;
      }
      setPendingSelection(null);
      setMarkPopover(null);
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [markPopover, pendingSelection]);

  const handleMouseUp = () => {
    if (!interactive || !onAddHighlight || !containerRef.current) return;
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) {
      setPendingSelection(null);
      return;
    }

    const range = sel.getRangeAt(0);
    if (
      !containerRef.current.contains(range.startContainer) ||
      !containerRef.current.contains(range.endContainer)
    ) {
      return;
    }

    const startRaw = resolveRangeEndpointOffset(range.startContainer, range.startOffset, false);
    const endRaw = resolveRangeEndpointOffset(range.endContainer, range.endOffset, true);
    if (startRaw === null || endRaw === null) return;

    const start = Math.max(0, Math.min(startRaw, endRaw));
    const end = Math.min(text.length, Math.max(startRaw, endRaw));
    if (end <= start) return;

    const selectedText = text.slice(start, end);
    if (!selectedText.trim()) return;

    if (highlightMode) {
      onAddHighlight(start, end, activeColor, selectedText);
      sel.removeAllRanges();
      setPendingSelection(null);
      setMarkPopover(null);
      return;
    }

    const rect = range.getBoundingClientRect();
    const containerRect = containerRef.current.getBoundingClientRect();
    const left = Math.max(
      70,
      Math.min(containerRect.width - 70, rect.left - containerRect.left + rect.width / 2)
    );
    const top = Math.max(4, rect.top - containerRect.top);

    setMarkPopover(null);
    setPendingSelection({
      start,
      end,
      selectedText,
      top,
      left,
    });
  };

  const handleMarkClick = (
    e: React.MouseEvent<HTMLElement>,
    highlightId: string,
    color: HighlightColor
  ) => {
    if (!interactive) return;
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed) return;
    e.stopPropagation();

    if (!containerRef.current) return;
    const targetRect = e.currentTarget.getBoundingClientRect();
    const containerRect = containerRef.current.getBoundingClientRect();
    const left = Math.max(
      70,
      Math.min(
        containerRect.width - 70,
        targetRect.left - containerRect.left + targetRect.width / 2
      )
    );
    const top = Math.max(4, targetRect.top - containerRect.top);

    setPendingSelection(null);
    setMarkPopover((prev) =>
      prev?.highlightId === highlightId
        ? null
        : { highlightId, color, top, left }
    );
  };

  const renderTextToken = (token: ParsedToken, keyPrefix: string) => {
    if (!interactive && sortedHighlights.length === 0) {
      return <React.Fragment key={keyPrefix}>{token.raw}</React.Fragment>;
    }

    const overlapping = sortedHighlights.filter(
      (h) => h.end > token.start && h.start < token.end
    );

    if (overlapping.length === 0) {
      return (
        <span
          key={keyPrefix}
          data-token-start={token.start}
          data-token-end={token.end}
        >
          {token.raw}
        </span>
      );
    }

    const nodes: React.ReactNode[] = [];
    let cursor = token.start;

    for (const h of overlapping) {
      const segStart = Math.max(token.start, h.start);
      const segEnd = Math.min(token.end, h.end);
      if (segStart > cursor) {
        nodes.push(
          <span
            key={`${keyPrefix}-plain-${cursor}`}
            data-token-start={cursor}
            data-token-end={segStart}
          >
            {token.raw.slice(cursor - token.start, segStart - token.start)}
          </span>
        );
      }
      if (segEnd > segStart) {
        nodes.push(
          <mark
            key={`${keyPrefix}-hl-${h.id}-${segStart}`}
            data-highlight-id={h.id}
            data-token-start={segStart}
            data-token-end={segEnd}
            onClick={(e) => handleMarkClick(e, h.id, h.color)}
            className={getHighlightMarkClass(h.color)}
          >
            {token.raw.slice(segStart - token.start, segEnd - token.start)}
          </mark>
        );
      }
      cursor = Math.max(cursor, segEnd);
    }

    if (cursor < token.end) {
      nodes.push(
        <span
          key={`${keyPrefix}-tail-${cursor}`}
          data-token-start={cursor}
          data-token-end={token.end}
        >
          {token.raw.slice(cursor - token.start)}
        </span>
      );
    }

    return <React.Fragment key={keyPrefix}>{nodes}</React.Fragment>;
  };

  const renderMathToken = (token: ParsedToken, keyPrefix: string) => {
    const { latex, isDisplay } = extractLatexForKatex(
      token.raw,
      token.kind === 'display' ? 'display' : 'inline'
    );
    const covering = sortedHighlights.find(
      (h) => h.end > token.start && h.start < token.end
    );
    const hlClass = covering ? getHighlightMarkClass(covering.color) : '';

    try {
      const html = katex.renderToString(latex, {
        displayMode: isDisplay,
        throwOnError: false,
        strict: false,
        macros: { '\\degree': '^\\circ' },
      });
      return (
        <span
          key={keyPrefix}
          data-token-start={token.start}
          data-token-end={token.end}
          data-is-math="true"
          data-highlight-id={covering?.id}
          onClick={
            covering ? (e) => handleMarkClick(e, covering.id, covering.color) : undefined
          }
          className={`${isDisplay ? 'block my-2' : ''} ${hlClass}`.trim()}
          dangerouslySetInnerHTML={{ __html: html }}
        />
      );
    } catch {
      return (
        <span
          key={keyPrefix}
          data-token-start={token.start}
          data-token-end={token.end}
          className={hlClass}
        >
          {token.raw}
        </span>
      );
    }
  };

  const renderEscapedDollarToken = (token: ParsedToken, keyPrefix: string) => {
    const covering = sortedHighlights.find(
      (h) => h.end > token.start && h.start < token.end
    );
    const hlClass = covering ? getHighlightMarkClass(covering.color) : '';

    if (!interactive && !covering) {
      return <React.Fragment key={keyPrefix}>$</React.Fragment>;
    }

    return (
      <span
        key={keyPrefix}
        data-token-start={token.start}
        data-token-end={token.end}
        data-is-math="true"
        data-highlight-id={covering?.id}
        onClick={
          covering ? (e) => handleMarkClick(e, covering.id, covering.color) : undefined
        }
        className={hlClass || undefined}
      >
        $
      </span>
    );
  };

  return (
    <div
      ref={containerRef}
      onMouseUp={interactive ? handleMouseUp : undefined}
      className={`relative ${highlightMode ? 'cursor-text selection:bg-amber-200/80 dark:selection:bg-amber-400/40' : ''} ${className}`.trim()}
    >
      {paragraphs.map((para, pIdx) => (
        <p key={pIdx} className={pIdx > 0 ? 'mt-3' : undefined}>
          {para.lines.map((tokens, lIdx) => (
            <React.Fragment key={lIdx}>
              {lIdx > 0 && <br />}
              {tokens.map((token, tIdx) =>
                token.kind === 'text'
                  ? renderTextToken(token, `${pIdx}-${lIdx}-${tIdx}`)
                  : token.kind === 'escaped-dollar'
                    ? renderEscapedDollarToken(token, `${pIdx}-${lIdx}-${tIdx}`)
                    : renderMathToken(token, `${pIdx}-${lIdx}-${tIdx}`)
              )}
            </React.Fragment>
          ))}
        </p>
      ))}

      {/* Quick Selection Popover (when Highlight Mode is OFF) */}
      {interactive && pendingSelection && onAddHighlight && (
        <div
          data-annotation-popover="true"
          style={{
            top: `${pendingSelection.top >= 46 ? pendingSelection.top - 42 : pendingSelection.top + 24}px`,
            left: `${pendingSelection.left}px`,
            transform: 'translateX(-50%)',
          }}
          className="absolute z-30 flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 shadow-lg"
        >
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 pr-1">
            Highlight
          </span>
          {HIGHLIGHT_COLORS.map((c) => (
            <button
              key={c.id}
              type="button"
              title={`Highlight ${c.label}`}
              onClick={() => {
                onAddHighlight(
                  pendingSelection.start,
                  pendingSelection.end,
                  c.id,
                  pendingSelection.selectedText
                );
                window.getSelection()?.removeAllRanges();
                setPendingSelection(null);
              }}
              className={`h-4 w-4 rounded-full border ${c.swatchClass} transition-transform hover:scale-110`}
            />
          ))}
        </div>
      )}

      {/* Existing Highlight Popover (recolor or remove) */}
      {interactive && markPopover && (
        <div
          data-annotation-popover="true"
          style={{
            top: `${markPopover.top >= 46 ? markPopover.top - 42 : markPopover.top + 24}px`,
            left: `${markPopover.left}px`,
            transform: 'translateX(-50%)',
          }}
          className="absolute z-30 flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 shadow-lg"
        >
          {HIGHLIGHT_COLORS.map((c) => (
            <button
              key={c.id}
              type="button"
              title={`Switch to ${c.label}`}
              onClick={() => {
                onRecolorHighlight?.(markPopover.highlightId, c.id);
                setMarkPopover(null);
              }}
              className={`h-4 w-4 rounded-full border ${c.swatchClass} transition-transform hover:scale-110 ${
                markPopover.color === c.id ? 'ring-2 ring-slate-900 dark:ring-white ring-offset-1' : ''
              }`}
            />
          ))}
          <span className="w-px h-3.5 bg-slate-200 dark:bg-slate-700 mx-0.5" />
          <button
            type="button"
            title="Remove highlight"
            onClick={() => {
              onRemoveHighlight?.(markPopover.highlightId);
              setMarkPopover(null);
            }}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:text-rose-700 px-1"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Remove</span>
          </button>
        </div>
      )}
    </div>
  );
}
