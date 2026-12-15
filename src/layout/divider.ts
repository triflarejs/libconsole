import type { SemanticRole } from '../core/types.ts';
import { truncate } from '../render/truncate.ts';
import { expandTabs, visibleWidth } from '../render/width.ts';

import { getRail } from '../render/rail.ts';

import { createLayoutContext, railLine } from './support.ts';
import type { LayoutContext } from './support.ts';

export interface DividerOptions {
  // Default: the usable width (columns - rightMargin), less the rail prefix when a rail is active.
  readonly width?: number;
  // Default: the theme border rule.
  readonly char?: string;
  // Centered between two spaces on each side. Uppercase is preserved, never forced.
  readonly label?: string;
  readonly role?: SemanticRole;
  readonly labelRole?: SemanticRole;
  // Prefix the line with the active rail. Default: reserve room for a renderer-owned rail;
  // pass false for direct, unprefixed output.
  readonly rail?: boolean;
}

/**
 * A horizontal rule, optionally interrupted by a label.
 *
 * The result is exactly `width` columns wide: the free space is split as evenly as
 * possible, with the left half taking the extra column when the remainder is odd.
 * A label too wide for the rule is truncated, never allowed to widen the line.
 *
 * With no explicit width a rule spans the usable terminal width, so a divider never
 * shrinks to an arbitrary fixed cap.
 */
export function divider(options: DividerOptions = {}, context?: LayoutContext): string {
  const layout = createLayoutContext(context);
  const { theme, style, columns, glyphs } = layout;
  // The default spans the line, including the rail prefix: the two columns it occupies
  // come out of the rule, not out of the right margin. `rail: false` opts out.
  const railWidth = options.rail === false || getRail() === null ? 0 : 2;
  const fallback = columns - theme.spacing.rightMargin - railWidth;
  const width = Math.max(1, Math.trunc(options.width ?? fallback));
  const char = options.char ?? theme.borders[glyphs.name === 'ascii' ? 'ascii' : 'round'].h;
  if (visibleWidth(char) !== 1) throw new TypeError('divider char must be exactly one column wide');

  const role = options.role ?? 'border';
  const labelRole = options.labelRole ?? 'muted';
  // Two spaces plus one rule character on each side, so a labelled rule never becomes label-only.
  const label = truncate(expandTabs(options.label ?? ''), Math.max(0, width - 6), glyphs.glyphs.ellipsis);

  if (label === '') return railLine(style(char.repeat(width), role), options.rail, layout);

  const remaining = Math.max(0, width - visibleWidth(label) - 4);
  const left = Math.ceil(remaining / 2);
  const right = remaining - left;
  const line = [
    style(char.repeat(left), role),
    '  ',
    style(label, labelRole),
    '  ',
    style(char.repeat(right), role),
  ].join('');

  return railLine(line, options.rail, layout);
}
