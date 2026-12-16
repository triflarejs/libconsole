import type { SemanticRole } from '../core/types.ts';
import { truncate } from '../render/truncate.ts';
import { expandTabs, visibleWidth } from '../render/width.ts';
import type { GlyphSet } from '../theme/glyphs.ts';
import type { StyleApi } from '../theme/style.ts';

// One loader/spinner row: `rail? + glyph + gap + text`, with an optional right-aligned tail.

export interface RowContext {
  readonly style: StyleApi;
  readonly glyphs: GlyphSet;
  readonly glyphGap: number;
}

export interface RowInput {
  readonly glyph: string;
  readonly role: SemanticRole;
  readonly text: string;
  // Already formatted, e.g. `89ms`. Right-aligned to the row width in `muted`.
  readonly elapsed?: string;
  // Target width in columns.
  readonly width: number;
}

/**
 * Composes one row and keeps its visible width under control.
 *
 * Without a tail the row is right-trimmed, so a loader never emits trailing spaces.
 * With a tail the text is truncated first: the elapsed column must stay at the right
 * edge or the window would jitter as texts change length.
 */
export function composeRow(input: RowInput, context: RowContext): string {
  const { style, glyphs, glyphGap } = context;
  const gap = ' '.repeat(Math.max(1, glyphGap));
  // No rail here: the renderer prefixes live rows while a wizard is open (spec §3.6).
  const lead = `${style(input.glyph, input.role)}${gap}`;
  const text = expandTabs(input.text);
  const head = (value: string): string => `${lead}${style(value, input.role)}`;

  if (input.elapsed === undefined) return head(text.trimEnd());

  const tail = input.elapsed;
  // The tail keeps its one separating space; only the text gives up columns.
  const budget = Math.max(0, input.width - visibleWidth(lead) - visibleWidth(tail) - 1);
  const composed = head(truncate(text, budget, glyphs.glyphs.ellipsis));
  const padding = Math.max(1, input.width - visibleWidth(composed) - visibleWidth(tail));
  return `${composed}${' '.repeat(padding)}${style.muted(tail)}`;
}
