import { escapeLengthAt } from './ansi.ts';

// Terminal width: an explicit value, COLUMNS from the environment, then 80 columns.
export function resolveColumns(
  value: number | undefined,
  env: Readonly<Record<string, string | undefined>> = process.env,
): number {
  if (value !== undefined && Number.isFinite(value) && value > 0) return Math.trunc(value);
  const fromEnv = Number(env['COLUMNS']);
  if (Number.isFinite(fromEnv) && fromEnv > 0) return Math.trunc(fromEnv);
  return 80;
}

/**
 * Display width of a string, in terminal columns.
 *
 * This is a deliberately small, auditable subset of wcwidth: it covers every glyph
 * LibConsole emits plus user content in CJK and emoji. It is not a full port, and it
 * does not consult a locale or the host's wcwidth tables.
 *
 * Rules (spec §2.7):
 * 1. Escape sequences contribute 0.
 * 2. Combining marks join the preceding cluster, so `e` + U+0301 is 1 column.
 * 3. `U+200B`, `U+FEFF`, ZWJ and friends are 0.
 * 4. East-Asian Wide/Fullwidth ranges and the emoji blocks are 2.
 * 5. A tab advances to the next 8-column stop; newlines and CRs occupy 0.
 * 6. Everything else is 1.
 */

type Range = readonly [number, number];

export const TAB_WIDTH = 8;

// Layout measures tabs as fixed stops, so callers that render text must expand them
// with the same width. Plain spaces keep the measured width and the terminal width equal.
export function expandTabs(text: string): string {
  return text.replace(/\t/gu, ' '.repeat(TAB_WIDTH));
}

const ZERO_WIDTH: readonly Range[] = [
  [0x0300, 0x036f], // combining diacritical marks
  [0x0483, 0x0489], // combining Cyrillic
  [0x0591, 0x05bd], // Hebrew points
  [0x0610, 0x061a], // Arabic marks
  [0x064b, 0x065f], // Arabic marks
  [0x0e31, 0x0e31], // Thai above vowel
  [0x0e34, 0x0e3a], // Thai marks
  [0x200b, 0x200f], // ZWSP, ZWNJ, ZWJ, LRM, RLM
  [0x20d0, 0x20ff], // combining marks for symbols
  [0x20e3, 0x20e3], // combining enclosing keycap
  [0xfe00, 0xfe0f], // variation selectors
  [0xfeff, 0xfeff], // BOM / zero-width no-break space
  [0x1f3fb, 0x1f3ff], // emoji skin tone modifiers
];

const WIDE: readonly Range[] = [
  [0x1100, 0x115f], // Hangul Jamo
  [0x2e80, 0xa4cf], // CJK radicals … Yi (includes U+3000 ideographic space)
  [0xac00, 0xd7a3], // Hangul syllables
  [0xf900, 0xfaff], // CJK compatibility ideographs
  [0xfe30, 0xfe4f], // CJK compatibility forms
  [0xff00, 0xff60], // fullwidth forms
  [0xffe0, 0xffe6], // fullwidth signs
  [0x1f300, 0x1f64f], // emoji (pictographs, emoticons)
  [0x1f900, 0x1f9ff], // supplemental emoji
];

function inRanges(codePoint: number, ranges: readonly Range[]): boolean {
  for (const [start, end] of ranges) {
    if (codePoint >= start && codePoint <= end) return true;
  }
  return false;
}

// Columns occupied by a single code point, ignoring cluster context.
export function codePointWidth(codePoint: number): number {
  if (codePoint === 0x09) return TAB_WIDTH;
  if (codePoint === 0x0a || codePoint === 0x0d) return 0;
  if (inRanges(codePoint, ZERO_WIDTH)) return 0;
  return inRanges(codePoint, WIDE) ? 2 : 1;
}

function isExtender(codePoint: number): boolean {
  return inRanges(codePoint, ZERO_WIDTH);
}

// A grapheme cluster: optional leading escapes, one base code point, its extenders.
export interface Cluster {
  // The raw substring, escapes included, in original order.
  readonly raw: string;
  // The visible characters (no escapes).
  readonly visible: string;
  // Columns occupied; 0 for an escape-only cluster.
  readonly width: number;
}

/**
 * Splits text into grapheme clusters, keeping escape sequences attached to the base
 * character that follows them. Escape sequences are never split across clusters.
 */
export function splitClusters(text: string): Cluster[] {
  const clusters: Cluster[] = [];
  let pending = '';
  let i = 0;

  while (i < text.length) {
    const escapeLength = escapeLengthAt(text, i);
    if (escapeLength > 0) {
      pending += text.slice(i, i + escapeLength);
      i += escapeLength;
      continue;
    }

    const codePoint = text.codePointAt(i) ?? 0;
    const char = String.fromCodePoint(codePoint);
    i += char.length;

    const last = clusters[clusters.length - 1];
    if (last !== undefined && isExtender(codePoint)) {
      // Emoji presentation selectors and keycap marks promote a narrow base to two columns.
      const width = codePoint === 0xfe0f || codePoint === 0x20e3 ? Math.max(last.width, 2) : last.width;
      clusters[clusters.length - 1] = {
        raw: last.raw + char,
        visible: last.visible + char,
        width,
      };
      continue;
    }

    // A ZWJ joins the next base into the same grapheme for emoji sequences (family and
    // profession emoji). Text bases stay separate: `a` + ZWJ + `b` still occupies two
    // columns even though the joiner itself is zero-width.
    const nextWidth = codePointWidth(codePoint);
    if (last !== undefined && last.visible.endsWith('\u200d') && (last.width >= 2 || nextWidth >= 2)) {
      clusters[clusters.length - 1] = {
        raw: last.raw + pending + char,
        visible: last.visible + char,
        width: Math.max(last.width, nextWidth),
      };
      pending = '';
      continue;
    }

    clusters.push({ raw: pending + char, visible: char, width: codePointWidth(codePoint) });
    pending = '';
  }

  if (pending !== '') {
    const last = clusters[clusters.length - 1];
    if (last === undefined) clusters.push({ raw: pending, visible: '', width: 0 });
    else clusters[clusters.length - 1] = { raw: last.raw + pending, visible: last.visible, width: last.width };
  }

  return clusters;
}

// Columns occupied by `text` as a terminal would render it.
export function visibleWidth(text: string): number {
  let width = 0;
  for (const cluster of splitClusters(text)) width += cluster.width;
  return width;
}
