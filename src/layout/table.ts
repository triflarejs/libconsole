import { formatCount } from '../core/format.ts';
import type { SemanticRole } from '../core/types.ts';
import { getRail } from '../render/rail.ts';
import { truncate, wrap } from '../render/truncate.ts';
import { expandTabs, visibleWidth } from '../render/width.ts';
import type { StyleApi } from '../theme/style.ts';

import { alignText, createLayoutContext, withRail } from './support.ts';
import type { Align, LayoutContext } from './support.ts';

export interface TableColumn<Row> {
  readonly key: keyof Row & string;
  readonly header?: string;
  // Default: right for numeric columns, left otherwise.
  readonly align?: Align;
  // Fixed width: disables flexing for this column.
  readonly width?: number;
  // Default 3.
  readonly minWidth?: number;
  readonly maxWidth?: number;
  // Default false: a cell that does not fit is truncated with an ellipsis.
  readonly wrap?: boolean;
  readonly format?: (value: Row[keyof Row], row: Row) => string;
}

export interface TableOptions<Row extends Record<string, unknown>> {
  readonly columns: readonly TableColumn<Row>[];
  readonly rows: readonly Row[];
  // Spaces between columns. Default 2.
  readonly gap?: number;
  // Default true.
  readonly header?: boolean;
  // Header underline. Default true.
  readonly rule?: boolean;
  // Total width. Default: columns - rightMargin, less the rail prefix when a rail is active.
  readonly width?: number;
  readonly role?: SemanticRole;
  readonly headerRole?: SemanticRole;
  readonly ruleRole?: SemanticRole;
  // Shown when there are no rows. Default '—'.
  readonly empty?: string;
  // Prefix every line with the active rail. Default: reserve room for a renderer-owned
  // rail; pass false for direct, unprefixed output.
  readonly rail?: boolean;
}

interface ColumnState<Row extends Record<string, unknown>> {
  readonly spec: TableColumn<Row>;
  readonly header: string;
  readonly align: Align;
  readonly min: number;
  readonly fixed: boolean;
  width: number;
}

function cellText<Row extends Record<string, unknown>>(column: TableColumn<Row>, row: Row): string {
  const value = row[column.key];
  if (value === undefined || value === null) return '';
  if (column.format !== undefined) {
    // A formatter is allowed to return nothing for a value it does not handle; JavaScript
    // callers can also return numbers, so normalize before width layout.
    const formatted = column.format(value, row);
    return formatted === undefined || formatted === null ? '' : expandTabs(String(formatted));
  }
  // Same grouping as the summary and server counters: 1,204, not 1204.
  return typeof value === 'number' ? formatCount(value) : expandTabs(String(value));
}

// The widest line of a cell: a value may carry its own newlines even without `wrap`.
function textWidth(text: string): number {
  return text.split('\n').reduce((max, line) => Math.max(max, visibleWidth(line)), 0);
}

// A column is numeric when every value it holds is a number (and it holds at least one).
function isNumericColumn<Row extends Record<string, unknown>>(column: TableColumn<Row>, rows: readonly Row[]): boolean {
  let seen = false;
  for (const row of rows) {
    const value = row[column.key];
    if (value === undefined || value === null) continue;
    if (typeof value !== 'number') return false;
    seen = true;
  }
  return seen;
}

/**
 * Four passes (spec §2.8): natural width, fit, shrink the widest deficit first
 * (leftmost on ties, fixed columns never shrink), then the renderer truncates.
 */
function resolveColumnsState<Row extends Record<string, unknown>>(
  columns: readonly TableColumn<Row>[],
  rows: readonly Row[],
  gap: number,
  available: number,
): ColumnState<Row>[] {
  const states = columns.map((spec): ColumnState<Row> => {
    const cap = spec.maxWidth === undefined ? Number.POSITIVE_INFINITY : Math.max(1, Math.trunc(spec.maxWidth));
    const floor = Math.min(Math.max(1, Math.trunc(spec.minWidth ?? 3)), cap);
    const header = expandTabs(spec.header ?? '');
    const widestCell = rows.reduce((max, row) => Math.max(max, textWidth(cellText(spec, row))), 0);
    const natural = Math.min(Math.max(floor, visibleWidth(header), widestCell), cap);
    const numeric = spec.align === undefined && isNumericColumn(spec, rows);
    const fixedWidth = spec.width;
    const width = fixedWidth === undefined ? natural : Math.min(Math.max(1, Math.trunc(fixedWidth)), cap);

    return {
      spec,
      header,
      align: spec.align ?? (numeric ? 'right' : 'left'),
      min: floor,
      fixed: fixedWidth !== undefined,
      width,
    };
  });

  let total = states.reduce((sum, state) => sum + state.width, 0) + gap * Math.max(0, states.length - 1);
  while (total > available) {
    let target: ColumnState<Row> | undefined;
    for (const state of states) {
      if (state.fixed || state.width <= state.min) continue;
      if (target === undefined || state.width - state.min > target.width - target.min) target = state;
    }
    if (target === undefined) break;
    target.width -= 1;
    total -= 1;
  }

  return states;
}

function splitCell<Row extends Record<string, unknown>>(
  text: string,
  state: ColumnState<Row>,
  wrapCells: boolean,
): string[] {
  const lines = text.split('\n');
  if (!wrapCells || state.spec.wrap !== true) return lines;
  // Only overflow is re-flowed: wrapping a fitting cell would collapse its spacing.
  if (lines.every((line) => visibleWidth(line) <= state.width)) return lines;
  return lines.flatMap((line) => (visibleWidth(line) <= state.width ? [line] : wrap(line, Math.max(1, state.width))));
}

function composeRow<Row extends Record<string, unknown>>(
  texts: readonly string[],
  states: readonly ColumnState<Row>[],
  gap: number,
  role: SemanticRole,
  wrapCells: boolean,
  style: StyleApi,
  ellipsis: string,
): string[] {
  const cells = states.map((state, index) => splitCell(texts[index] ?? '', state, wrapCells));
  const height = cells.reduce((max, cell) => Math.max(max, cell.length), 1);
  const lines: string[] = [];

  for (let line = 0; line < height; line += 1) {
    const cells_ = states.map((state, index) =>
      alignText(truncate(cells[index]?.[line] ?? '', state.width, ellipsis), state.width, state.align),
    );

    // Right-trim before styling: no line may end in spaces, and an SGR reset after a
    // padded cell would otherwise defeat a plain `trimEnd()`.
    let end = cells_.length - 1;
    while (end > 0 && (cells_[end] ?? '').trim() === '') end -= 1;
    const kept = cells_.slice(0, end + 1);
    kept[end] = (kept[end] ?? '').replace(/ +$/u, '');

    lines.push(kept.map((text) => style(text, role)).join(' '.repeat(gap)));
  }

  return lines;
}

/**
 * A crisp table: header, a single rule under it, and no row separators.
 *
 * The header rule spans exactly the rendered width, never the terminal width, so a
 * table stays usable inside a box. No line exceeds `width`; when fixed columns make
 * that impossible, the composed line is truncated rather than allowed to wrap.
 */
export function table<Row extends Record<string, unknown>>(
  options: TableOptions<Row>,
  context?: LayoutContext,
): string {
  if (options.columns.length === 0) return '';

  const layout = createLayoutContext(context);
  const { theme, style, columns, glyphs } = layout;
  const gap = Math.max(0, Math.trunc(options.gap ?? 2));
  // A railed table shares the line with the renderer's prefix, so the default leaves room
  // for it. `rail: false` opts out for direct, unprefixed output.
  const railWidth = options.rail === false || getRail() === null ? 0 : 2;
  const available = Math.max(1, Math.trunc(options.width ?? columns - theme.spacing.rightMargin - railWidth));
  const showHeader = options.header !== false;
  const showRule = showHeader && options.rule !== false;
  const states = resolveColumnsState(options.columns, options.rows, gap, available);
  let rendered = states.reduce((sum, state) => sum + state.width, 0) + gap * Math.max(0, states.length - 1);

  // An empty table is sized by its message, not by the headers alone, so the message
  // spans the table instead of being truncated to the first column.
  if (options.rows.length === 0) {
    const message = visibleWidth(expandTabs(options.empty ?? '—'));
    const target = Math.min(available, Math.max(rendered, message));
    const first = states[0];
    if (first !== undefined && target > rendered) {
      first.width += target - rendered;
      rendered = target;
    }
  }

  const lines: string[] = [];
  if (showHeader) {
    lines.push(
      ...composeRow(
        states.map((state) => state.header),
        states,
        gap,
        options.headerRole ?? 'muted',
        false,
        style,
        glyphs.glyphs.ellipsis,
      ),
    );
  }
  if (showRule) {
    const rule = theme.borders[glyphs.name === 'ascii' ? 'ascii' : 'round'].h;
    lines.push(style(rule.repeat(rendered), options.ruleRole ?? 'border'));
  }

  const bodyRole = options.role ?? 'text';
  if (options.rows.length === 0) {
    // One row, not zero: the message spans the table, not just the first column.
    const message = truncate(expandTabs(options.empty ?? '—'), Math.max(1, rendered), glyphs.glyphs.ellipsis);
    lines.push(style(message, bodyRole));
  } else {
    for (const row of options.rows) {
      lines.push(
        ...composeRow(
          states.map((state) => cellText(state.spec, row)),
          states,
          gap,
          bodyRole,
          true,
          style,
          glyphs.glyphs.ellipsis,
        ),
      );
    }
  }

  const clamped = lines.map((line) =>
    visibleWidth(line) > available ? truncate(line, available, glyphs.glyphs.ellipsis) : line,
  );

  return withRail(clamped, options.rail, layout).join('\n');
}
