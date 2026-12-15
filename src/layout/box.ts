import type { SemanticRole } from '../core/types.ts';
import { getRail } from '../render/rail.ts';
import { truncate, wrap } from '../render/truncate.ts';
import { expandTabs, visibleWidth } from '../render/width.ts';
import type { BorderSet, BorderStyleName } from '../theme/glyphs.ts';
import type { StyleApi } from '../theme/style.ts';

import { alignText, createLayoutContext, withRail } from './support.ts';
import type { Align, LayoutContext } from './support.ts';

export interface BoxPadding {
  // Left and right. Default 2.
  readonly x?: number;
  // Blank rows above and below the content. Default 0.
  readonly y?: number;
}

export interface BoxOptions {
  readonly content: string | readonly string[];
  readonly title?: string;
  // Total width including borders. Default: solved from the content.
  readonly width?: number;
  // Default: columns - rightMargin, less the rail prefix when a rail is active.
  readonly maxWidth?: number;
  // Default: { x: 2, y: 0 }.
  readonly padding?: number | BoxPadding;
  readonly align?: Align;
  // Default 'round'.
  readonly border?: BorderStyleName;
  readonly role?: SemanticRole;
  readonly titleRole?: SemanticRole;
  // Prefix every line with the active rail. Default: reserve room for a renderer-owned
  // rail; pass false for direct, unprefixed output.
  readonly rail?: boolean;
}

interface Padding {
  readonly x: number;
  readonly y: number;
}

function toCount(value: number): number {
  return Math.max(0, Math.trunc(value));
}

function resolvePadding(padding: BoxOptions['padding']): Padding {
  if (padding === undefined) return { x: 2, y: 0 };
  if (typeof padding === 'number') return { x: toCount(padding), y: toCount(padding) };
  return { x: toCount(padding.x ?? 2), y: toCount(padding.y ?? 0) };
}

function contentLines(content: BoxOptions['content']): string[] {
  const lines = typeof content === 'string' ? content.split('\n') : [...content];
  return lines.map(expandTabs);
}

/**
 * The top rule with the title embedded: `╭─ Title ────╮`.
 *
 * The space before and after the title is mandatory, and at least three rule characters
 * must follow it; the solver reserves those columns, so a titled box is never narrower
 * than `title + 8`. When an explicit `width` is too small for that, the title is
 * truncated rather than allowed to overflow.
 */
function topRule(
  border: BorderSet,
  inner: number,
  title: string,
  role: SemanticRole,
  titleRole: SemanticRole,
  style: StyleApi,
  ellipsis: string,
): string {
  const plain = () => style(`${border.tl}${border.h.repeat(inner)}${border.tr}`, role);
  const label = truncate(title.trim(), Math.max(0, inner - 6), ellipsis);
  if (label === '') return plain();

  const dashes = Math.max(0, inner - visibleWidth(label) - 3);
  return [
    style(border.tl, role),
    style(border.h, role),
    ' ',
    style(label, titleRole),
    ' ',
    style(border.h.repeat(dashes), role),
    style(border.tr, role),
  ].join('');
}

/**
 * A bordered block of text.
 *
 * Width solver (spec §2.8): `natural = widest line + padding.x * 2 + 2`, raised to
 * `title + 8` when a title must fit, then capped by `maxWidth`. Wider content is wrapped
 * and, if a single token still overflows, truncated with the theme ellipsis, so no line
 * is ever wider than the box.
 */
export function box(options: BoxOptions, context?: LayoutContext): string {
  const layout = createLayoutContext(context);
  const { theme, style, columns, glyphs } = layout;
  const source = contentLines(options.content);
  const lines = source.length === 0 ? [''] : source;
  const padding = resolvePadding(options.padding);
  // ASCII mode is a complete fallback: never mix unicode borders with ascii logs.
  const borderName = options.border ?? (glyphs.name === 'ascii' ? 'ascii' : 'round');
  const border = theme.borders[borderName];
  const role = options.role ?? 'border';
  const titleRole = options.titleRole ?? 'muted';
  const align = options.align ?? 'left';
  // A railed box shares the line with the renderer's prefix, so the default cap leaves room
  // for it. `rail: false` opts out for direct, unprefixed output.
  const railWidth = options.rail === false || getRail() === null ? 0 : 2;
  const maxWidth = Math.max(3, Math.trunc(options.maxWidth ?? columns - theme.spacing.rightMargin - railWidth));

  const title = expandTabs(options.title?.trim() ?? '');
  const natural = lines.reduce((max, line) => Math.max(max, visibleWidth(line)), 0) + padding.x * 2 + 2;
  const minimum = title === '' ? natural : Math.max(natural, visibleWidth(title) + 8);
  const requested = options.width ?? minimum;
  const total = Math.max(3, Math.min(Math.trunc(requested), maxWidth));
  const inner = total - 2;
  const padX = Math.min(padding.x, Math.floor(inner / 2));
  const contentWidth = Math.max(0, inner - padX * 2);

  // A line that already fits is copied verbatim: wrapping would collapse its runs of
  // spaces, and content alignment inside a box is the caller's business.
  const rows: string[] = [];
  for (const line of lines) {
    const pieces = visibleWidth(line) <= contentWidth ? [line] : wrap(line, Math.max(1, contentWidth));
    for (const piece of pieces) {
      rows.push(alignText(truncate(piece, contentWidth, glyphs.glyphs.ellipsis), contentWidth, align));
    }
  }

  const blanks = Array.from({ length: padding.y }, () => alignText('', contentWidth, align));
  const body = [...blanks, ...rows, ...blanks];

  // A borderless box is alignment-only: same padding and content width, no trailing spaces.
  if (borderName === 'none') {
    const unprefixed = body.map((row) => `${' '.repeat(padX)}${row}`.trimEnd());
    return withRail(unprefixed, options.rail, layout).join('\n');
  }

  const painted = body.map(
    (row) => `${style(border.v, role)}${' '.repeat(padX)}${row}${' '.repeat(padX)}${style(border.v, role)}`,
  );
  const frame = [
    topRule(border, inner, title, role, titleRole, style, glyphs.glyphs.ellipsis),
    ...painted,
    style(`${border.bl}${border.h.repeat(inner)}${border.br}`, role),
  ];

  return withRail(frame, options.rail, layout).join('\n');
}
