import { expect, test } from 'rstack/test';

import { formatCount, formatDuration, isoNow, LEVEL_COLUMN_WIDTH, padLevel, plural } from '../../src/core/format.ts';

test('formatDuration matches the spec table exactly', () => {
  expect(formatDuration(0.4)).toBe('0ms');
  expect(formatDuration(89)).toBe('89ms');
  expect(formatDuration(842.2)).toBe('842ms');
  expect(formatDuration(1420)).toBe('1.42s');
  expect(formatDuration(65400)).toBe('1m 05s');
});

test('formatDuration clamps nonsense instead of printing NaN', () => {
  expect(formatDuration(-5)).toBe('0ms');
  expect(formatDuration(Number.NaN)).toBe('0ms');
  expect(formatDuration(Number.POSITIVE_INFINITY)).toBe('0ms');
});

test('formatDuration boundaries', () => {
  expect(formatDuration(999)).toBe('999ms');
  expect(formatDuration(1000)).toBe('1.00s');
  expect(formatDuration(59_999)).toBe('60.00s');
  expect(formatDuration(60_000)).toBe('1m 00s');
  expect(formatDuration(3_600_000)).toBe('60m 00s');
});

test('plural selects the right word', () => {
  expect(plural(1, 'error')).toBe('1 error');
  expect(plural(2, 'error')).toBe('2 errors');
  expect(plural(0, 'warning')).toBe('0 warnings');
  expect(plural(1204, 'module')).toBe('1,204 modules');
  expect(plural(2, 'entry', 'entries')).toBe('2 entries');
});

test('formatCount groups integers', () => {
  expect(formatCount(1204)).toBe('1,204');
});

test('padLevel builds a five-column level column', () => {
  expect(padLevel('info')).toBe('info ');
  expect(padLevel('ok')).toBe('ok   ');
  expect(padLevel('warn')).toBe('warn ');
  expect(padLevel('error')).toBe('error');
  expect(padLevel('step')).toBe('step ');
  expect(padLevel('debug')).toBe('debug');
  for (const level of ['debug', 'info', 'ok', 'warn', 'error', 'step'] as const) {
    expect(padLevel(level)).toHaveLength(LEVEL_COLUMN_WIDTH);
  }
});

test('isoNow is UTC with millisecond precision', () => {
  const stamp = isoNow(new Date('2026-12-04T16:27:03.482Z'));
  expect(stamp).toBe('2026-12-04T16:27:03.482Z');
  expect(stamp).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
});
