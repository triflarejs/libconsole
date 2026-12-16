import { getRail } from '../render/rail.ts';
import { visibleWidth } from '../render/width.ts';
import { style } from '../theme/style.ts';
import type { GlyphSet } from '../theme/glyphs.ts';
import { theme } from '../theme/theme.ts';
import type { Theme } from '../theme/theme.ts';
import type { StyleApi } from '../theme/style.ts';

// Shared layout plumbing: terminal width, rail prefixing and cell alignment.

export type Align = 'left' | 'center' | 'right';

// Everything a layout builder needs from its owner. The reporter passes its own, so a
// branded theme, glyph mode and explicit width apply to every builder.
export interface LayoutContext {
  readonly theme: Theme;
  readonly style: StyleApi;
  readonly columns: number;
  readonly glyphs: GlyphSet;
}

export function createLayoutContext(context: Partial<LayoutContext> = {}): LayoutContext {
  return {
    theme: context.theme ?? theme,
    style: context.style ?? style,
    columns: context.columns ?? resolveColumns(),
    glyphs: context.glyphs ?? theme.glyphs,
  };
}

// Defaults to stdout, then COLUMNS, then 80: layout must never depend on a real TTY,
// and a piped run should still honor the width the caller asked for.
export function resolveColumns(columns?: number): number {
  if (columns !== undefined && Number.isFinite(columns) && columns > 0) return Math.trunc(columns);
  const fromStdout = process.stdout.columns;
  if (fromStdout !== undefined && Number.isFinite(fromStdout) && fromStdout > 0) return Math.trunc(fromStdout);
  const fromEnv = Number(process.env['COLUMNS']);
  if (Number.isFinite(fromEnv) && fromEnv > 0) return Math.trunc(fromEnv);
  return 80;
}

// The renderer applies the ambient rail. Builders prefix only on an explicit `rail: true`,
// which is the direct-printing path (`console.log(box(...))`, spec §3.7).
export function railLine(line: string, requested: boolean | undefined, context: LayoutContext): string {
  if (requested !== true || getRail() === null) return line;
  const prefix = `${context.style.rail(context.glyphs.glyphs.rail)} `;
  return line === '' ? prefix.trimEnd() : `${prefix}${line}`;
}

export function withRail(lines: readonly string[], requested: boolean | undefined, context: LayoutContext): string[] {
  return lines.map((line) => railLine(line, requested, context));
}

// Pads to `width` visible columns. Alignment never counts SGR bytes.
export function alignText(text: string, width: number, align: Align): string {
  const padding = Math.max(0, Math.trunc(width) - visibleWidth(text));
  if (padding === 0) return text;
  if (align === 'right') return `${' '.repeat(padding)}${text}`;
  if (align === 'center') {
    const left = Math.floor(padding / 2);
    return `${' '.repeat(left)}${text}${' '.repeat(padding - left)}`;
  }
  return `${text}${' '.repeat(padding)}`;
}
