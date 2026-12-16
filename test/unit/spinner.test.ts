import { expect, test } from 'rstack/test';

import type { OutputMode } from '../../src/core/types.ts';
import { createSpinner } from '../../src/progress/index.ts';
import type { ProgressTimers } from '../../src/progress/timers.ts';
import { createRenderer } from '../../src/render/renderer.ts';
import { UNICODE_GLYPHS } from '../../src/theme/glyphs.ts';
import { createStyle } from '../../src/theme/style.ts';
import { theme } from '../../src/theme/theme.ts';
import { createFakeClock, createFakeTty, stripAnsi } from '../helpers/index.ts';
import type { FakeClock } from '../helpers/index.ts';

function fakeTimers(clock: FakeClock): ProgressTimers {
  return {
    setTimeout: (callback, ms) => clock.schedule(callback, ms),
    clearTimeout: (handle) => clock.clear(handle as number),
  };
}

function setup(options: { mode?: OutputMode; tty?: boolean; columns?: number } = {}) {
  const tty = options.tty ?? true;
  const columns = options.columns ?? 60;
  const err = createFakeTty({ isTTY: tty, columns });
  const clock = createFakeClock(1_000);
  const renderer = createRenderer({
    stdout: createFakeTty({ isTTY: tty, columns }),
    stderr: err,
    mode: options.mode ?? 'compact',
    colorDepth: 'none',
    columns,
    interactive: tty,
    clock: () => new Date(clock.now()),
  });
  const spin = createSpinner(
    { renderer, style: createStyle({ depth: 'none' }), glyphs: UNICODE_GLYPHS, theme, timers: fakeTimers(clock) },
    { interval: 80 },
  );

  return { err, clock, spin };
}

// The rendered rows of a write log: a single-row repaint is separated by `\r`, a block by `\n`.
function rows(text: string): string[] {
  return stripAnsi(text)
    .split(/\r\n|\r|\n/u)
    .filter((line) => line !== '');
}

test('non-TTY prints the initial text once and the final line on stop', () => {
  const { spin, err } = setup({ tty: false });

  spin.start('Connecting');
  spin.text('Still connecting');
  spin.succeed('Connected in 412ms');

  expect(rows(err.text())).toEqual(['→ Connecting', '✓ Connected in 412ms']);
  expect(spin.isSpinning).toBe(false);
});

test('wrapped append rows keep the spinner text column', () => {
  const { spin, err } = setup({ tty: false, columns: 20 });

  spin.succeed('spinner complete with a long message');

  const rendered = rows(err.text());
  expect(rendered[0]).toBe('✓ spinner complete');
  expect(rendered[1]).toBe('  with a long');
  expect(rendered[2]).toBe('  message');
});

test('the frame advances on the interval and succeed leaves one final line', () => {
  const { spin, err, clock } = setup();

  spin.start('Connecting');
  expect(rows(err.text()).at(-1)).toBe('⠋ Connecting');

  clock.tick(80);
  expect(rows(err.text()).at(-1)).toBe('⠙ Connecting');

  spin.succeed('Connected');
  expect(rows(err.text()).at(-1)).toBe('✓ Connected');
  expect(spin.isSpinning).toBe(false);
  expect(clock.timers.size).toBe(0);
});

test('fail and warn use their own glyphs', () => {
  const { spin, err } = setup({ tty: false });

  spin.start('one');
  spin.fail('broken');
  spin.start('two');
  spin.warn('careful');

  expect(rows(err.text())).toEqual(['→ one', '✕ broken', '→ two', '▲ careful']);
});

test('a spinner in json mode writes nothing', () => {
  const { spin, err } = setup({ mode: 'json', tty: false });

  spin.start('Connecting');
  spin.succeed('Connected');

  expect(err.text()).toBe('');
  expect(spin.isSpinning).toBe(false);
});

test('a quiet spinner only reports failure', () => {
  const { spin, err } = setup({ mode: 'quiet', tty: false });

  spin.start('Connecting');
  spin.succeed('Connected');
  spin.fail('broken');

  expect(rows(err.text())).toEqual(['✕ broken']);
});

test('stop restores the single-line terminal form and drops the timer', () => {
  const { spin, err, clock } = setup();

  spin.start('Connecting');
  expect(clock.timers.size).toBe(1);
  spin.stop('Done');

  expect(rows(err.text()).at(-1)).toBe('→ Done');
  expect(clock.timers.size).toBe(0);
});

test('a terminal state is idempotent until the spinner is started again', () => {
  const { spin, err } = setup({ tty: false });

  spin.start('Connecting');
  spin.succeed('Connected');
  spin.fail('late failure');
  spin.stop('late stop');

  expect(rows(err.text())).toEqual(['→ Connecting', '✓ Connected']);

  spin.start('Again');
  spin.fail('now it counts');
  expect(rows(err.text()).at(-1)).toBe('✕ now it counts');
});

test('server mode timestamps spinner rows and keeps timestamps out of the message', () => {
  const { spin, err } = setup({ mode: 'server', tty: false });

  spin.start('Connecting');
  spin.succeed('Connected');

  const painted = rows(err.text());
  expect(painted).toHaveLength(2);
  expect(painted[0]).toContain('1970-01-01T00:00:01.000Z');
  expect(painted[0]).toContain('step');
  expect(painted[0]).toContain('→ Connecting');
  expect(painted[1]).toContain('ok');
  expect(painted[1]).toContain('✓ Connected');
});
