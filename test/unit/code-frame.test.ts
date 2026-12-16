import { expect, test } from 'rstack/test';

import { layoutCodeFrame, renderCodeFrame } from '../../src/diagnostics/code-frame.ts';

function numbered(count: number): string {
  return Array.from({ length: count }, (_, index) => `line ${String(index + 1)}`).join('\n');
}

test('the gutter widens for three-digit line numbers and the caret follows the text', () => {
  const rows = layoutCodeFrame({ source: numbered(100), line: 99, column: 2, contextLines: 2 });
  const source = rows.rows.filter((row) => row.kind === 'source').map((row) => `${row.gutter}${row.content}`);

  expect(rows.gutterWidth).toBe(3);
  expect(source).toEqual([' 97 │ line 97', ' 98 │ line 98', ' 99 │ line 99', '100 │ line 100']);

  const caret = rows.rows.find((row) => row.kind === 'caret');
  expect(caret?.gutter).toBe('    │');
  // Column 2 of `line 99` is the `i`; the caret sits exactly above it.
  expect(caret?.content).toBe('  ^');
  const caretAt = (caret?.gutter.length ?? 0) + (caret?.content.indexOf('^') ?? 0);
  expect(caretAt).toBe(' 99 │ line 99'.indexOf('i'));
});

test('the caret length comes from `length` when `endColumn` is absent', () => {
  const rows = layoutCodeFrame({ source: 'abcdef', line: 1, column: 2, length: 3 });
  const caret = rows.rows.find((row) => row.kind === 'caret');

  expect(caret?.content).toBe('  ^^^');
  expect(caret?.caret).toEqual({ offset: 2, length: 3 });
  expect(renderCodeFrame({ source: 'abcdef', line: 1, column: 2, length: 3 })).toEqual([
    '   │',
    ' 1 │ abcdef',
    '   │  ^^^',
    '   │',
  ]);
});

test('a multi-line span emits one caret row per line', () => {
  const rows = layoutCodeFrame({ source: 'aa\nbbb\ncc', line: 1, column: 2, endLine: 2, endColumn: 3 });
  const carets = rows.rows.filter((row) => row.kind === 'caret');

  expect(carets).toHaveLength(2);
  // First line: from column 2 to the end of `aa`.
  expect(carets[0]?.line).toBe(1);
  expect(carets[0]?.content).toBe('  ^');
  // Last line: from column 1 to `endColumn` 3.
  expect(carets[1]?.line).toBe(2);
  expect(carets[1]?.content).toBe(' ^^');
});

test('contextLines 0 renders only the offending line', () => {
  const rows = renderCodeFrame({ source: numbered(5), line: 3, column: 1, contextLines: 0 });

  expect(rows).toHaveLength(4);
  expect(rows[1]).toBe(' 3 │ line 3');
  expect(rows.some((row) => row.includes('line 2') || row.includes('line 4'))).toBe(false);
});

test('column 1 leaves zero leading spaces before the caret', () => {
  const rows = layoutCodeFrame({ source: 'abc', line: 1, column: 1 });

  expect(rows.rows[2]?.content).toBe(' ^');
  expect(rows.rows[2]?.caret).toEqual({ offset: 1, length: 1 });
});

test('a column beyond the source length clamps to the line length', () => {
  const rows = layoutCodeFrame({ source: 'abc', line: 1, column: 10 });

  // `^` points at `c`, the last character, instead of running past the line.
  expect(rows.rows[2]?.content).toBe('   ^');
  expect(`${rows.rows[1]?.gutter}${rows.rows[1]?.content}`).toBe(' 1 │ abc');
});

test('CRLF and one trailing newline do not add a phantom line', () => {
  const rows = renderCodeFrame({ source: 'a\r\nb\r\n', line: 2, column: 1, contextLines: 0 });

  expect(rows[1]).toBe(' 2 │ b');
});
