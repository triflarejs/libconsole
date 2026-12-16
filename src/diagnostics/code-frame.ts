import { visibleWidth } from '../render/width.ts';

// The code frame is pure layout: it never styles, never writes, never reads the filesystem.
// Callers hand it the source text they already have; diagnostics apply the roles.

export const DEFAULT_CONTEXT_LINES = 2;

export interface CodeFrameInput {
  // The source text around the span; `line` is 1-based into this text.
  readonly source: string;
  // 1-based line and code-point column of the span.
  readonly line: number;
  readonly column: number;
  // Default: `line`.
  readonly endLine?: number;
  // Exclusive end column. Default: `column + (length ?? 1)`.
  readonly endColumn?: number;
  // Caret length when `endColumn` is absent.
  readonly length?: number;
  // Lines rendered before and after the span. Default 2; 0 renders only the span.
  readonly contextLines?: number;
  // The line-number separator. Default `│`; ASCII mode passes `|`.
  readonly separator?: string;
}

export type CodeFrameRowKind = 'gap' | 'source' | 'caret';

// Offset and length of the carets inside `content`, so a composer can color only the carets.
export interface CodeFrameCaret {
  readonly offset: number;
  readonly length: number;
}

export interface CodeFrameRow {
  readonly kind: CodeFrameRowKind;
  // The source-line number this row belongs to (source and caret rows).
  readonly line?: number;
  // The line number column plus the `│` separator.
  readonly gutter: string;
  // Everything after the gutter, including the separating space.
  readonly content: string;
  readonly caret?: CodeFrameCaret;
}

export interface CodeFrame {
  readonly gutterWidth: number;
  readonly rows: readonly CodeFrameRow[];
}

// One trailing newline is not a line; CRLF is normalized so the gutter math is byte-stable.
function splitSource(source: string): string[] {
  const normalized = source.replace(/\r\n/g, '\n').replace(/\n$/, '');
  return normalized.split('\n');
}

function gutterFor(width: number, line: number | undefined, separator: string): string {
  const label = line === undefined ? ' '.repeat(width) : String(line).padStart(width, ' ');
  return `${label} ${separator}`;
}

// Carets start at the text column and follow the display width of the prefix (CJK-safe).
// The §3.3 illustration draws its caret two columns left of the token (it drops the space
// before `│` and the separator space); aligning with the token is the correct behavior.
function caretRowFor(
  width: number,
  lineNumber: number,
  text: string,
  startColumn: number,
  endColumn: number,
  separator: string,
): CodeFrameRow {
  // A column past the end of the line clamps to the line length instead of running off.
  const start = Math.min(Math.max(1, startColumn), Math.max(1, text.length));
  const end = Math.max(start + 1, Math.min(endColumn, text.length + 1));
  const offset = 1 + visiblePrefixWidth(text, start);
  const length = end - start;

  return {
    kind: 'caret',
    line: lineNumber,
    gutter: gutterFor(width, undefined, separator),
    content: `${' '.repeat(offset)}${'^'.repeat(length)}`,
    caret: { offset, length },
  };
}

function visiblePrefixWidth(text: string, column: number): number {
  return visibleWidth(text.slice(0, column - 1));
}

/**
 * Resolves the span and the surrounding rows.
 *
 * A multi-line span emits one caret row per source line: the first line to the end of
 * the line, intermediate lines across their full width, and the last line to `endColumn`.
 */
export function layoutCodeFrame(input: CodeFrameInput): CodeFrame {
  const lines = splitSource(input.source);
  const lastLine = lines.length;
  const line = Math.min(Math.max(1, input.line), lastLine);
  const endLine = Math.min(Math.max(line, input.endLine ?? line), lastLine);
  const context = Math.max(0, input.contextLines ?? DEFAULT_CONTEXT_LINES);
  const from = Math.max(1, line - context);
  const to = Math.min(lastLine, endLine + context);
  const width = Math.max(2, String(to).length);
  const endColumn = Math.max(input.column + 1, input.endColumn ?? input.column + (input.length ?? 1));
  const separator = input.separator ?? '│';

  const rows: CodeFrameRow[] = [{ kind: 'gap', gutter: gutterFor(width, undefined, separator), content: '' }];

  for (let number = from; number <= to; number += 1) {
    const text = lines[number - 1] ?? '';
    rows.push({ kind: 'source', line: number, gutter: gutterFor(width, number, separator), content: ` ${text}` });

    if (number < line || number > endLine) continue;

    const startColumn = number === line ? input.column : 1;
    // The last span line stops at `endColumn`; any earlier line runs to its own end.
    const rowEnd = number === endLine ? endColumn : text.length + 1;
    rows.push(caretRowFor(width, number, text, startColumn, rowEnd, separator));
  }

  rows.push({ kind: 'gap', gutter: gutterFor(width, undefined, separator), content: '' });
  return { gutterWidth: width, rows };
}

// Plain text, no styling: golden fixtures compare this.
export function renderCodeFrame(input: CodeFrameInput): string[] {
  return layoutCodeFrame(input).rows.map((row) => `${row.gutter}${row.content}`);
}
