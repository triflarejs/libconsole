import { expect, test } from 'rstack/test';

import { eventStream, serializeEvent, stampEvent } from '../../src/json/emit.ts';

const CLOCK = new Date('2026-12-04T16:27:03.482Z');

test('stamping adds the timestamp and the mode', () => {
  const event = stampEvent({ type: 'log', level: 'info', message: 'hi' }, CLOCK);
  expect(event).toEqual({
    type: 'log',
    ts: '2026-12-04T16:27:03.482Z',
    mode: 'json',
    level: 'info',
    message: 'hi',
  });
});

test('serialization is one line with no trailing newline', () => {
  const line = serializeEvent(stampEvent({ type: 'step', message: 'Building', index: 1, total: 2 }, CLOCK));
  expect(line).not.toContain('\n');
  expect(JSON.parse(line)).toMatchObject({ type: 'step', index: 1, total: 2, mode: 'json' });
});

test('every string field is stripped of SGR, including nested ones', () => {
  const line = serializeEvent(
    stampEvent(
      {
        type: 'diagnostic',
        severity: 'warning',
        message: '\x1b[33mcareful\x1b[0m',
        notes: ['\x1b[1mfirst\x1b[0m'],
        location: { file: '\x1b[36msrc/a.ts\x1b[0m', line: 3, column: 7 },
      },
      CLOCK,
    ),
  );

  expect(line).not.toContain('\x1b');
  const event = JSON.parse(line) as { message: string; notes: string[]; location: { file: string } };
  expect(event.message).toBe('careful');
  expect(event.notes).toEqual(['first']);
  expect(event.location.file).toBe('src/a.ts');
});

test('error-level events route to stderr', () => {
  expect(eventStream(stampEvent({ type: 'log', level: 'error', message: 'x' }, CLOCK))).toBe('err');
  expect(eventStream(stampEvent({ type: 'log', level: 'warn', message: 'x' }, CLOCK))).toBe('out');
  expect(eventStream(stampEvent({ type: 'diagnostic', severity: 'error', message: 'x' }, CLOCK))).toBe('err');
  expect(eventStream(stampEvent({ type: 'diagnostic', severity: 'info', message: 'x' }, CLOCK))).toBe('out');
  expect(eventStream(stampEvent({ type: 'summary', ok: false, durationMs: 1 }, CLOCK))).toBe('out');
});
