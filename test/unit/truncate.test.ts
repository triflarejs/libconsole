import { expect, test } from 'rstack/test';

import { sgrBalance } from '../../src/render/ansi.ts';
import { visibleWidth } from '../../src/render/width.ts';
import { padEnd, padStart, truncate, wrap } from '../../src/render/truncate.ts';

const SGR = /\x1b\[[0-9;]*m/g;

test('truncate keeps the width budget for the ellipsis', () => {
  expect(truncate('abcdef', 4)).toBe('abc…');
  expect(truncate('abcde', 5)).toBe('abcde');
  expect(truncate('abcde', 1)).toBe('…');
  expect(truncate('abcde', 0)).toBe('');
});

test('truncate leaves an ANSI-colored string balanced', () => {
  const result = truncate('\x1b[31mabcdef\x1b[0m', 4);
  const escapes = result.match(SGR) ?? [];
  expect(escapes.length % 2).toBe(0);
  expect(result.endsWith('\x1b[0m')).toBe(true);
  expect(result).toBe('\x1b[31mabc…\x1b[0m');
  expect(visibleWidth(result)).toBe(4);
});

test('truncate never splits a wide character', () => {
  expect(truncate('日本語です', 4)).toBe('日…');
  expect(visibleWidth(truncate('日本語です', 4))).toBe(3);
});

test('truncate falls back to a hard cut when the ellipsis cannot fit', () => {
  expect(truncate('abcdef', 2, '...')).toBe('ab');
  expect(truncate('abcdef', 3, '...')).toBe('...');
});

test('padEnd and padStart measure visible width', () => {
  expect(padEnd('ab', 4)).toBe('ab  ');
  expect(padStart('ab', 4)).toBe('  ab');
  expect(padEnd('\x1b[31mab\x1b[0m', 4)).toBe('\x1b[31mab\x1b[0m  ');
  expect(padStart('日本語', 2)).toBe('日本語');
  expect(visibleWidth(padEnd('日本語', 8))).toBe(8);
});

test('wrap breaks long tokens only when asked', () => {
  const hard = wrap('a'.repeat(10), 4, { hard: true });
  expect(hard).toHaveLength(3);
  for (const line of hard) expect(visibleWidth(line)).toBeLessThanOrEqual(4);

  const soft = wrap('a'.repeat(10), 4);
  expect(soft).toEqual(['a'.repeat(10)]);
});

test('wrap is greedy on spaces', () => {
  expect(wrap('the quick brown fox', 10)).toEqual(['the quick', 'brown fox']);
  expect(wrap('one two three', 7)).toEqual(['one two', 'three']);
});

test('wrap keeps paragraphs and never splits a grapheme cluster', () => {
  expect(wrap('ab\ncd', 10)).toEqual(['ab', 'cd']);
  expect(wrap('', 10)).toEqual(['']);
  expect(wrap('日本語です', 4, { hard: true })).toEqual(['日本', '語で', 'す']);
});

test('wrap closes attributes at a line break', () => {
  const lines = wrap('\x1b[31mred green\x1b[0m', 3);
  expect(lines).toEqual(['\x1b[31mred\x1b[0m', 'green\x1b[0m']);
  for (const line of lines) expect(sgrBalance(line)).toBe(0);
});
