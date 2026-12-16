import { SGR_RESET, closeSgr, sgrBalance } from './ansi.ts';
import { splitClusters, visibleWidth } from './width.ts';

/**
 * Cuts `text` to at most `width` visible columns, adding an ellipsis when something was lost.
 *
 * ANSI-safe: escape sequences are copied whole, never counted, never split. If the kept
 * prefix leaves attributes open, a single `ESC[0m` closes them, so the result never leaks
 * color into whatever follows it.
 *
 * ```ts
 * truncate('abcdef', 4);                        // 'abc…'
 * truncate('\x1b[31mabcdef\x1b[0m', 4);         // '\x1b[31mabc…\x1b[0m'
 * ```
 */
export function truncate(text: string, width: number, ellipsis = '…'): string {
  const limit = Math.max(0, Math.trunc(width));
  if (visibleWidth(text) <= limit) return text;

  const ellipsisWidth = visibleWidth(ellipsis);
  const marker = ellipsisWidth <= limit ? ellipsis : '';
  const budget = limit - visibleWidth(marker);

  let out = '';
  let used = 0;
  for (const cluster of splitClusters(text)) {
    if (cluster.width > 0 && used + cluster.width > budget) break;
    out += cluster.raw;
    used += cluster.width;
  }

  const result = out + marker;
  return sgrBalance(result) > 0 ? `${result}${SGR_RESET}` : result;
}

// Right-pads with spaces to `width` visible columns. Returns `text` untouched if it is wider.
export function padEnd(text: string, width: number): string {
  const pad = Math.max(0, Math.trunc(width) - visibleWidth(text));
  return pad === 0 ? text : text + ' '.repeat(pad);
}

// Left-pads with spaces to `width` visible columns. Returns `text` untouched if it is wider.
export function padStart(text: string, width: number): string {
  const pad = Math.max(0, Math.trunc(width) - visibleWidth(text));
  return pad === 0 ? text : ' '.repeat(pad) + text;
}

export interface WrapOptions {
  /**
   * Break inside tokens longer than the line (URLs, stack traces, hashes).
   * Default `false`: an overlong token keeps its own overlong line and the caller truncates.
   */
  readonly hard?: boolean;
}

/**
 * Greedy word wrap to `width` visible columns.
 *
 * Never splits a grapheme cluster, never counts escape bytes, and closes attributes at a
 * line break so a colored paragraph cannot bleed into the next line. An empty input
 * yields `['']` — one blank line, not zero — so callers can always join with `'\n'`.
 */
export function wrap(text: string, width: number, options: WrapOptions = {}): string[] {
  const limit = Math.max(1, Math.trunc(width));
  const hard = options.hard === true;
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) lines.push(...wrapParagraph(paragraph, limit, hard));
  return lines;
}

function wrapParagraph(text: string, limit: number, hard: boolean): string[] {
  const words = splitWords(text);
  if (words.length === 0) return [''];

  const lines: string[] = [];
  let line = '';
  let lineWidth = 0;

  const flush = (): void => {
    lines.push(closeSgr(line));
    line = '';
    lineWidth = 0;
  };

  for (const word of words) {
    const wordWidth = visibleWidth(word);

    if (line !== '' && lineWidth + 1 + wordWidth <= limit) {
      line += ` ${word}`;
      lineWidth += 1 + wordWidth;
      continue;
    }

    if (line !== '') flush();

    if (wordWidth <= limit || !hard) {
      line = word;
      lineWidth = wordWidth;
      continue;
    }

    for (const cluster of splitClusters(word)) {
      if (cluster.width > 0 && lineWidth > 0 && lineWidth + cluster.width > limit) flush();
      line += cluster.raw;
      lineWidth += cluster.width;
    }
  }

  if (line !== '' || lines.length === 0) lines.push(closeSgr(line));
  return lines;
}

// Splits on whitespace runs, keeping escape sequences with the word they precede.
function splitWords(text: string): string[] {
  const words: string[] = [];
  let current = '';

  for (const cluster of splitClusters(text)) {
    if (cluster.visible === '') {
      current += cluster.raw;
      continue;
    }
    if (isWhitespace(cluster.visible)) {
      if (current !== '') {
        words.push(current);
        current = '';
      }
      continue;
    }
    current += cluster.raw;
  }

  if (current !== '') words.push(current);
  return words;
}

function isWhitespace(text: string): boolean {
  return /^[ \t\v\f]+$/.test(text);
}
