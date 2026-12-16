import { expect, test } from 'rstack/test';

import type { OutputMode } from '../../src/core/types.ts';
import { createLoader } from '../../src/progress/index.ts';
import type { ProgressTimers } from '../../src/progress/timers.ts';
import { createRenderer } from '../../src/render/renderer.ts';
import { visibleWidth } from '../../src/render/width.ts';
import { UNICODE_GLYPHS } from '../../src/theme/glyphs.ts';
import { createStyle } from '../../src/theme/style.ts';
import { theme } from '../../src/theme/theme.ts';
import { createFakeClock, createFakeTty, stripAnsi } from '../helpers/index.ts';
import type { FakeClock } from '../helpers/index.ts';

const COLUMNS = 60;

interface SetupOptions {
  readonly mode?: OutputMode;
  readonly tty?: boolean;
  readonly windowSize?: number;
  readonly spinner?: boolean;
  readonly title?: string;
  readonly columns?: number;
}

function fakeTimers(clock: FakeClock): ProgressTimers {
  return {
    setTimeout: (callback, ms) => clock.schedule(callback, ms),
    clearTimeout: (handle) => clock.clear(handle as number),
  };
}

function setup(options: SetupOptions = {}) {
  const tty = options.tty ?? true;
  const columns = options.columns ?? COLUMNS;
  const out = createFakeTty({ isTTY: tty, columns });
  const err = createFakeTty({ isTTY: tty, columns });
  const clock = createFakeClock(1_000);
  const renderer = createRenderer({
    stdout: out,
    stderr: err,
    mode: options.mode ?? 'compact',
    colorDepth: 'none',
    columns,
    interactive: tty,
    clock: () => new Date(clock.now()),
  });
  const load = createLoader(
    {
      renderer,
      style: createStyle({ depth: 'none' }),
      glyphs: UNICODE_GLYPHS,
      theme,
      now: () => clock.now(),
      timers: fakeTimers(clock),
    },
    {
      ...(options.windowSize === undefined ? {} : { windowSize: options.windowSize }),
      ...(options.spinner === undefined ? {} : { spinner: options.spinner }),
      ...(options.title === undefined ? {} : { title: options.title }),
    },
  );

  return { out, err, clock, renderer, load };
}

// The rendered rows of a write log: a repaint starts at `\r`, a finalized block at `\n`.
function rows(text: string): string[] {
  return stripAnsi(text)
    .split(/\r\n|\r|\n/u)
    .filter((line) => line !== '');
}

function occurrences(text: string, needle: string): number {
  return text.split(needle).length - 1;
}

test('eight pushes keep five lines live and finalize exactly three permanently', () => {
  const { load, err } = setup({ windowSize: 5 });

  for (let index = 1; index <= 8; index += 1) load.info(`line ${index}`);

  expect(load.lines.map((line) => line.text)).toEqual(['line 4', 'line 5', 'line 6', 'line 7', 'line 8']);
  const log = stripAnsi(err.text()).replace(/\r/g, '');
  // Only the terminal form `(0ms)` marks a finalized line; live rows are repainted.
  for (const text of ['line 1', 'line 2', 'line 3']) expect(occurrences(log, `${text} (0ms)`)).toBe(1);
  expect(log.match(/• line \d+ \(0ms\)/gu) ?? []).toHaveLength(3);
});

test('wrapped append rows keep the loader text column', () => {
  const { load, err } = setup({ tty: false, columns: 20, title: '' });

  load.info('first loader line that is long enough to wrap');

  const rendered = rows(err.text());
  expect(rendered[0]).toBe('• first loader');
  expect(rendered[1]).toBe('  line that is');
  expect(rendered[2]).toBe('  long enough to');
});

test('evicted lines are written above the live block, in push order', () => {
  const { load, err } = setup({ windowSize: 2 });

  load.info('alpha');
  load.info('beta');
  load.info('gamma');
  load.info('delta');

  const log = stripAnsi(err.text()).replace(/\r/g, '');
  const alpha = log.indexOf('alpha');
  const beta = log.indexOf('beta');
  expect(alpha).toBeGreaterThanOrEqual(0);
  expect(alpha).toBeLessThan(beta);
  // Both were finalized before the window was last repainted with the new lines.
  expect(beta).toBeLessThan(log.lastIndexOf('gamma'));
});

test('the spinner frame is attached only to the last live row', () => {
  const { load, err, clock } = setup();

  load.info('one');
  load.ok('two');
  load.step('three');
  err.clear();
  clock.tick(UNICODE_GLYPHS.spinnerInterval);

  const painted = rows(err.text()).slice(-3);
  expect(painted[0]?.startsWith('• one')).toBe(true);
  expect(painted[1]?.startsWith('✓ two')).toBe(true);
  expect(painted[2]).toMatch(/^[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏] three\s+0ms$/u);
});

test('a log line has no glyph of its own', () => {
  const { load, err } = setup({ spinner: false });

  load.log('plain');
  expect(rows(err.text()).at(-1)?.startsWith('  plain')).toBe(true);
});

test('succeed finalizes the remaining lines and prints exactly one ✓ line', () => {
  const { load, err } = setup();

  load.info('one');
  load.info('two');
  load.succeed('Done');

  const painted = rows(err.text());
  expect(painted.filter((line) => line.startsWith('✓'))).toEqual(['✓ Done']);
  expect(load.state).toBe('finished');

  const before = err.text();
  load.finish();
  expect(err.text()).toBe(before);
});

test('a message-less succeed appends the whole lifetime', () => {
  const { load, err, clock } = setup({ title: 'Build' });

  load.info('one');
  clock.tick(1420);
  load.succeed();

  expect(rows(err.text()).at(-1)).toBe('✓ Build (1.42s)');
});

test('non-TTY prints every push once, with no ANSI and no spinner', () => {
  const { load, err } = setup({ tty: false });

  for (let index = 1; index <= 8; index += 1) load.info(`line ${index}`);

  const text = err.text();
  expect(text.includes('\x1b')).toBe(false);
  const painted = text.split('\n').filter((line) => line !== '');
  expect(painted).toHaveLength(8);
  expect(painted[0]).toBe('• line 1 (0ms)');
});

test('a non-TTY title is announced once, above the window', () => {
  const { load, err } = setup({ tty: false, title: 'Build' });

  load.info('one');
  load.info('two');

  const painted = rows(err.text());
  expect(painted[0]).toBe('→ Build');
  expect(painted.filter((line) => line === '→ Build')).toHaveLength(1);
  expect(painted).toHaveLength(3);
});

test('the title stays a live row in the TTY window', () => {
  const { load, err } = setup({ title: 'Build' });

  load.info('one');

  expect(rows(err.text()).at(-2)).toBe('◇ Build');
});

test('an animated finish keeps the title in the finalized transcript', () => {
  const { load, err } = setup({ title: 'Build' });

  load.info('one');
  err.clear();
  load.succeed('Done');

  const painted = rows(err.text());
  expect(painted[0]).toBe('◇ Build');
  expect(painted).toContain('✓ Done');
});

test('json mode emits one progress event per push', () => {
  const { load, out, err } = setup({ mode: 'json', tty: false });

  for (let index = 1; index <= 8; index += 1) load.info(`line ${index}`);

  const events = out
    .text()
    .trimEnd()
    .split('\n')
    .map((line) => JSON.parse(line) as Record<string, unknown>);
  expect(events).toHaveLength(8);
  expect(events.every((event) => event['type'] === 'progress')).toBe(true);
  expect(events[0]).toMatchObject({ type: 'progress', title: '', message: 'line 1', level: 'info' });
  expect(err.text()).toBe('');
});

test('clearLines(2) removes the last two rows and repaints what is left', () => {
  const { load, err } = setup();

  load.info('a');
  load.info('b');
  load.info('c');
  err.clear();
  load.clearLines(2);

  expect(load.lines.map((line) => line.text)).toEqual(['a']);
  const painted = rows(err.text());
  expect(painted).toHaveLength(1);
  // `a` is now the last row, so it takes the spinner frame.
  expect(painted[0]).toMatch(/^[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏] a\s+0ms$/u);
});

test('clearLines emits nothing when the stream is not a TTY', () => {
  const { load, err } = setup({ tty: false });

  load.info('a');
  load.info('b');
  err.clear();
  load.clearLines(1);

  expect(err.text()).toBe('');
  expect(load.lines.map((line) => line.text)).toEqual(['a']);
});

test('no timer survives finish()', () => {
  const { load, clock } = setup();

  load.info('one');
  expect(clock.timers.size).toBe(1);
  load.succeed();
  expect(clock.timers.size).toBe(0);
});

test('live rows keep the elapsed time at the right edge inside columns - 1', () => {
  const { load, err } = setup();

  load.info('a'.repeat(200));

  const last = rows(err.text()).at(-1) ?? '';
  expect(last.endsWith('0ms')).toBe(true);
  expect(visibleWidth(last)).toBe(COLUMNS - 1);
  expect(last).toContain('…');
});

test('server mode timestamps the announced title and pushed lines', () => {
  const { load, err } = setup({ mode: 'server', tty: false, title: 'Build' });

  load.info('one');
  load.succeed('Done');

  const painted = rows(err.text());
  expect(painted[0]).toContain('1970-01-01T00:00:01.000Z');
  expect(painted[0]).toContain('→ Build');
  expect(painted[1]).toContain('one (0ms)');
  expect(painted.some((line) => line.includes('Done'))).toBe(true);
});

test('mutators after finish are no-ops', () => {
  const { load, err, clock } = setup();

  load.info('one');
  load.finish();
  const before = err.text();
  const timersBefore = clock.timers.size;

  load.info('two');
  load.clearLines();
  load.title('late');
  load.fail('late');

  expect(err.text()).toBe(before);
  expect(clock.timers.size).toBe(timersBefore);
  expect(load.state).toBe('finished');
});
