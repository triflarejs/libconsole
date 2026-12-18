import { getReporter } from '../configure.ts';
import { formatDuration, plural } from '../core/format.ts';
import type { Renderer } from '../render/renderer.ts';
import { visibleWidth } from '../render/width.ts';
import type { GlyphSet } from '../theme/glyphs.ts';
import type { StyleApi } from '../theme/style.ts';

export interface SummaryStats {
  readonly durationMs: number;
  readonly files?: number;
  readonly errors?: number;
  readonly warnings?: number;
  // Default: derived from `errors`.
  readonly message?: string;
  readonly details?: readonly string[];
  readonly ok?: boolean;
  // json only.
  readonly meta?: Record<string, unknown>;
}

export interface SummaryContext {
  readonly renderer: Renderer;
  readonly style: StyleApi;
  readonly glyphs: GlyphSet;
}

// Styled pieces plus the widths needed to align them.
export interface SummaryLayout {
  readonly ok: boolean;
  readonly glyph: string;
  readonly message: string;
  readonly duration: string;
  readonly counters: string;
  readonly markerWidth: number;
  readonly messageWidth: number;
  readonly durationWidth: number;
  // False when the terminal is too narrow: the duration moves to its own line.
  readonly durationOnFirstLine: boolean;
}

export interface LayoutOptions {
  readonly columns: number;
  readonly glyphs: GlyphSet;
  readonly glyphGap?: number;
}

function countersFor(stats: SummaryStats): string {
  const parts: string[] = [];
  if (stats.files !== undefined) parts.push(plural(stats.files, 'file'));
  if (stats.errors !== undefined) parts.push(plural(stats.errors, 'error'));
  if (stats.warnings !== undefined) parts.push(plural(stats.warnings, 'warning'));
  return parts.join(' · ');
}

export function isSummaryOk(stats: SummaryStats): boolean {
  return stats.ok ?? (stats.errors ?? 0) === 0;
}

export function summaryMessage(stats: SummaryStats): string {
  if (stats.message !== undefined) return stats.message;
  return (stats.errors ?? 0) > 0 ? 'Build failed' : 'Build complete';
}

// Pure layout: no color, so the alignment math is testable against visible width alone.
export function layoutSummary(stats: SummaryStats, options: LayoutOptions): SummaryLayout {
  const ok = isSummaryOk(stats);
  const glyph = options.glyphs.glyphs[ok ? 'ok' : 'error'];
  const gap = options.glyphGap ?? 1;
  const message = summaryMessage(stats);
  const duration = formatDuration(stats.durationMs);
  const markerWidth = visibleWidth(glyph) + gap;
  const messageWidth = visibleWidth(message);
  const durationWidth = visibleWidth(duration);

  return {
    ok,
    glyph,
    message,
    duration,
    counters: countersFor(stats),
    markerWidth,
    messageWidth,
    durationWidth,
    // Rule: narrower than message + duration + 8 → the duration moves instead of the message truncating.
    durationOnFirstLine: options.columns >= messageWidth + durationWidth + 8,
  };
}

export function renderSummaryLines(layout: SummaryLayout): string[] {
  const head = `${layout.glyph}${' '.repeat(layout.markerWidth - visibleWidth(layout.glyph))}${layout.message}`;
  const lines: string[] = [];

  if (layout.durationOnFirstLine) {
    lines.push(`${head} · ${layout.duration}`);
  } else {
    lines.push(head);
    lines.push(`${' '.repeat(layout.markerWidth)}${layout.duration}`);
  }

  if (layout.counters !== '') lines.push(`${' '.repeat(layout.markerWidth)}${layout.counters}`);
  return lines;
}

// Styled composition: the glyph and message take the ok/error role, the numbers stay muted.
export function composeSummary(stats: SummaryStats, context: SummaryContext): string[] {
  const layout = layoutSummary(stats, { columns: context.renderer.columns, glyphs: context.glyphs });
  const role = layout.ok ? 'ok' : 'error';
  const { style } = context;
  const gap = ' '.repeat(layout.markerWidth - visibleWidth(layout.glyph));
  const head = `${style(layout.glyph, role)}${gap}${style(layout.message, role)}`;
  const duration = style.muted(layout.duration);
  const separator = style.muted(' · ');
  const lines: string[] = [];

  if (layout.durationOnFirstLine) {
    lines.push(`${head}${separator}${duration}`);
  } else {
    lines.push(head);
    lines.push(`${' '.repeat(layout.markerWidth)}${duration}`);
  }

  if (layout.counters !== '') {
    lines.push(`${' '.repeat(layout.markerWidth)}${style.muted(layout.counters)}`);
  }
  for (const detail of stats.details ?? []) {
    lines.push(`${' '.repeat(layout.markerWidth)}${style.muted(detail)}`);
  }
  return lines;
}

/** The module-level summary, bound to the default reporter. */
export const summary = (stats: SummaryStats): void => {
  getReporter().summary(stats);
};

export function createSummary(context: SummaryContext): (stats: SummaryStats) => void {
  const { renderer } = context;

  return (stats: SummaryStats): void => {
    const ok = isSummaryOk(stats);
    const message = summaryMessage(stats);

    if (renderer.policy.json) {
      renderer.emitEvent({
        type: 'summary',
        ok,
        durationMs: stats.durationMs,
        ...(stats.files === undefined ? {} : { files: stats.files }),
        ...(stats.errors === undefined ? {} : { errors: stats.errors }),
        ...(stats.warnings === undefined ? {} : { warnings: stats.warnings }),
        ...(stats.message === undefined ? {} : { message: stats.message }),
        ...(stats.details === undefined ? {} : { details: stats.details }),
        ...(stats.meta === undefined ? {} : { meta: stats.meta }),
      });
      return;
    }

    // Quiet only reports failures.
    if (renderer.policy.quiet && ok && (stats.errors ?? 0) === 0) return;

    if (renderer.policy.server) {
      const counters = [
        stats.files === undefined ? undefined : plural(stats.files, 'file'),
        stats.errors === undefined ? undefined : plural(stats.errors, 'error'),
        stats.warnings === undefined ? undefined : plural(stats.warnings, 'warning'),
      ]
        .filter((part): part is string => part !== undefined)
        .join(', ');
      const suffix = counters === '' ? '' : ` (${counters})`;
      renderer.commit(ok ? 'ok' : 'error', `${message}${suffix} in ${formatDuration(stats.durationMs)}`);
      return;
    }

    const composed = composeSummary(stats, context);
    const [head, ...rest] = composed;
    if (head !== undefined) {
      // Marker-width continuation keeps a wrapped message aligned with its duration and
      // counters instead of falling back to column 0.
      renderer.block([head], {
        continuation: ' '.repeat(
          layoutSummary(stats, { columns: renderer.columns, glyphs: context.glyphs }).markerWidth,
        ),
      });
    }
    if (rest.length > 0) renderer.block(rest);
  };
}
