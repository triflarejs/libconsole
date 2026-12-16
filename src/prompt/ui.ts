import type { SemanticRole, WritableLike } from '../core/types.ts';
import { createLiveBlock } from '../render/live-block.ts';
import type { LiveBlock } from '../render/live-block.ts';
import { truncate, wrap } from '../render/truncate.ts';
import { expandTabs, splitClusters, visibleWidth } from '../render/width.ts';
import type { GlyphSet } from '../theme/glyphs.ts';
import type { StyleApi } from '../theme/style.ts';

// Prompt rows are composed here: question, answer, hint, error — plus the live view that
// rewrites exactly those rows while the prompt is active (spec §3.6 rule 3).
//
// No row carries a rail prefix: the renderer decorates blocks and live rows while a wizard
// is open. Only the indent shrinks by one column, because the rail prefix supplies a space.

export interface Ui {
  readonly style: StyleApi;
  readonly glyphs: GlyphSet;
  readonly rail: boolean;
  // Usable width: `columns - rightMargin` (sized so the rail prefix still fits).
  readonly width: number;
}

export function indentOf(ui: Ui): string {
  return ' '.repeat(ui.rail ? 1 : 2);
}

export function clipRow(ui: Ui, row: string): string {
  return truncate(expandTabs(row), Math.max(1, ui.width), ui.glyphs.glyphs.ellipsis);
}

export function questionRow(ui: Ui, message: string): string {
  return clipRow(ui, `${indentOf(ui)}${ui.style(message, 'text')}`).trimEnd();
}

export function answerRow(ui: Ui, marker: string, text: string, role: SemanticRole = 'text'): string {
  return clipRow(ui, `${indentOf(ui)}${ui.style(marker, 'prompt')} ${ui.style(text, role)}`).trimEnd();
}

export function hintRow(ui: Ui, hint: string): string {
  return clipRow(ui, `${indentOf(ui)}${ui.style(`${ui.glyphs.glyphs.hint} ${hint}`, 'muted')}`).trimEnd();
}

export function errorRow(ui: Ui, message: string): string {
  return clipRow(ui, `${indentOf(ui)}${ui.style(`${ui.glyphs.glyphs.error} ${message}`, 'error')}`).trimEnd();
}

// Validation text can be longer than one row; wrap it under the error glyph instead of
// truncating the explanation.
export function errorRows(ui: Ui, message: string): string[] {
  const head = `${indentOf(ui)}${ui.glyphs.glyphs.error} `;
  const available = Math.max(1, ui.width - visibleWidth(head));
  const parts = wrap(message, available, { hard: true });
  return parts.map((part, index) =>
    clipRow(
      ui,
      index === 0
        ? `${ui.style(head, 'error')}${ui.style(part, 'error')}`
        : `${' '.repeat(visibleWidth(head))}${ui.style(part, 'error')}`,
    ).trimEnd(),
  );
}

export function noteRow(ui: Ui, message: string): string {
  return clipRow(ui, `${indentOf(ui)}${ui.style(message, 'muted')}`).trimEnd();
}

export function cancelledRow(ui: Ui): string {
  return clipRow(ui, `${indentOf(ui)}${ui.style(`${ui.glyphs.glyphs.error} Cancelled`, 'muted')}`).trimEnd();
}

// Keeps the tail of an over-wide value visible: the caret lives at the end of the line.
export function tailFit(text: string, width: number): string {
  if (visibleWidth(text) <= width) return text;
  const clusters = splitClusters(text);
  let out = '';
  let used = 0;
  for (let index = clusters.length - 1; index >= 0; index -= 1) {
    const cluster = clusters[index];
    if (cluster === undefined) continue;
    if (cluster.width > 0 && used + cluster.width > width - 1) break;
    out = cluster.raw + out;
    used += cluster.width;
  }
  return `…${out}`;
}

// The value as the answer line shows it: tail-fitted to the space after the marker.
export function displayValue(ui: Ui, text: string): string {
  const trimmed = text.trimEnd();
  return displayValueAt(ui, trimmed, [...trimmed].length).text;
}

export interface CaretView {
  readonly text: string;
  // Visible columns from the start of the value to the caret.
  readonly column: number;
}

// The display value plus where the caret sits in it, keeping the caret visible when the value
// is tail-fitted. A caret inside the clipped prefix parks just after the ellipsis.
export function displayValueAt(ui: Ui, text: string, caret: number): CaretView {
  const available = Math.max(1, ui.width - visibleWidth(indentOf(ui)) - visibleWidth(ui.glyphs.glyphs.pointer) - 1);
  const chars = [...text];
  const index = Math.max(0, Math.min(Math.trunc(caret), chars.length));
  const prefix = chars.slice(0, index).join('');

  if (visibleWidth(text) <= available) return { text, column: visibleWidth(prefix) };

  const fitted = tailFit(text, available);
  const ellipsis = fitted.startsWith('…');
  const visible = ellipsis ? fitted.slice(1) : fitted;
  const hidden = Math.max(0, chars.length - [...visible].length);
  const hiddenWidth = visibleWidth(chars.slice(0, hidden).join(''));
  return {
    text: fitted,
    column: (ellipsis ? 1 : 0) + Math.max(0, visibleWidth(prefix) - hiddenWidth),
  };
}

export interface PromptView {
  paint(rows: readonly string[]): void;
  placeCursor(row: number, column: number): void;
  close(): void;
}

// A live block that owns exactly the prompt rows; close() erases them for a final rewrite.
export function createPromptView(output: WritableLike, columns: number): PromptView {
  const live: LiveBlock = createLiveBlock({ stream: output, columns, animate: true });
  let closed = false;

  return {
    paint(rows: readonly string[]): void {
      if (closed) return;
      live.setRows([...rows]);
      live.paint();
    },
    placeCursor(row: number, column: number): void {
      if (closed) return;
      live.placeCursor(row, column);
    },
    close(): void {
      if (closed) return;
      closed = true;
      live.clear();
      live.dispose();
    },
  };
}

// A prompt rendered into a non-TTY stream: nothing is painted, only the final rows are written.
export const QUIET_VIEW: PromptView = {
  paint(): void {
    // no terminal to repaint
  },
  placeCursor(): void {
    // no cursor to place
  },
  close(): void {
    // nothing was painted
  },
};
