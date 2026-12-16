import { expect, test } from 'rstack/test';

import type { WritableLike } from '../../src/core/types.ts';
import { createRenderer } from '../../src/render/renderer.ts';
import { setRail } from '../../src/render/rail.ts';
import { createFakeTty } from '../helpers/index.ts';

const CLOCK = (): Date => new Date('2026-12-04T16:27:03.482Z');

test('repainting fewer rows rewrites the block with exact cursor math', () => {
  const tty = createFakeTty({ columns: 80 });
  const renderer = createRenderer({ stdout: tty, mode: 'compact', colorDepth: 'none', interactive: true });
  const live = renderer.live();
  tty.clear();

  live.setRows(['a', 'b', 'c', 'd', 'e']);
  live.paint();
  expect(tty.text()).toBe('a\nb\nc\nd\ne');

  tty.clear();
  live.setRows(['1', '2', '3', '4']);
  live.paint();
  expect(tty.writes).toEqual(['\x1b[4A', '\r', '\x1b[0J', '1\n2\n3\n4']);

  renderer.dispose();
});

test('painting identical rows twice writes nothing the second time', () => {
  const tty = createFakeTty({ columns: 80 });
  const renderer = createRenderer({ stdout: tty, mode: 'compact', colorDepth: 'none', interactive: true });
  const live = renderer.live();

  live.setRows(['a', 'b']);
  live.paint();
  tty.clear();
  live.setRows(['a', 'b']);
  live.paint();

  expect(tty.writes).toEqual([]);
  renderer.dispose();
});

test('a non-TTY renderer never writes an escape sequence', () => {
  const out = createFakeTty({ isTTY: false });
  const err = createFakeTty({ isTTY: false });
  const renderer = createRenderer({ stdout: out, stderr: err, mode: 'compact' });

  renderer.commit('info', 'hello');
  renderer.commit('error', 'bad');
  renderer.block(['x', 'y']);
  const live = renderer.live();
  live.setRows(['one', 'two']);
  live.paint();

  expect(`${out.text()}${err.text()}`).not.toContain('\x1b[');
  expect(out.text()).toBe('hello\nx\ny\none\ntwo\n');
  expect(err.text()).toBe('bad\n');
  renderer.dispose();
});

test('server mode prefixes an ISO timestamp and pads the level column', () => {
  const out = createFakeTty();
  const err = createFakeTty();
  const renderer = createRenderer({ stdout: out, stderr: err, mode: 'server', clock: CLOCK, colorDepth: 'none' });

  renderer.commit('info', 'Collecting packages');
  renderer.commit('warn', 'Deprecated flag');

  expect(out.text()).toBe('2026-12-04T16:27:03.482Z  info   Collecting packages\n');
  expect(err.text()).toBe('2026-12-04T16:27:03.482Z  warn   Deprecated flag\n');
  renderer.dispose();
});

test('quiet keeps only warnings and errors', () => {
  const out = createFakeTty();
  const err = createFakeTty();
  const renderer = createRenderer({ stdout: out, stderr: err, mode: 'quiet', colorDepth: 'none' });

  for (const level of ['debug', 'info', 'ok', 'step'] as const) renderer.commit(level, 'dropped');
  expect(out.text()).toBe('');

  renderer.commit('warn', 'kept warn');
  renderer.commit('error', 'kept error');
  expect(err.text()).toBe('kept warn\nkept error\n');
  renderer.dispose();
});

test('json mode writes exactly one parseable line per event and routes errors to stderr', () => {
  const out = createFakeTty();
  const err = createFakeTty();
  const renderer = createRenderer({ stdout: out, stderr: err, mode: 'json', clock: CLOCK });

  renderer.emitEvent({ type: 'log', level: 'info', message: 'hi' });
  renderer.commit('ok', 'finished');
  renderer.emitEvent({ type: 'log', level: 'error', message: 'bad' });
  renderer.emitEvent({ type: 'summary', ok: true, durationMs: 1420.3, files: 14, warnings: 2 });

  const lines = out.text().trimEnd().split('\n');
  expect(lines).toHaveLength(3);
  expect(JSON.parse(lines[0] ?? '')).toEqual({
    type: 'log',
    ts: '2026-12-04T16:27:03.482Z',
    mode: 'json',
    level: 'info',
    message: 'hi',
  });
  expect(JSON.parse(lines[1] ?? '')).toMatchObject({ type: 'log', level: 'ok', message: 'finished' });
  expect(JSON.parse(lines[2] ?? '')).toMatchObject({ type: 'summary', durationMs: 1420.3, files: 14, warnings: 2 });

  expect(err.text().trimEnd().split('\n')).toHaveLength(1);
  expect(JSON.parse(err.text())).toMatchObject({ type: 'log', level: 'error', message: 'bad' });
  renderer.dispose();
});

test('an EPIPE write is swallowed and stops further writes', () => {
  let attempts = 0;
  const broken: WritableLike = {
    isTTY: false,
    write(): unknown {
      attempts += 1;
      throw Object.assign(new Error('write EPIPE'), { code: 'EPIPE' });
    },
  };
  const renderer = createRenderer({ stdout: broken, stderr: createFakeTty(), mode: 'compact', colorDepth: 'none' });

  expect(() => renderer.commit('info', 'one')).not.toThrow();
  renderer.commit('info', 'two');

  expect(attempts).toBe(1);
  renderer.dispose();
});

test('a log line finalizes the live block and repaints it below', () => {
  const tty = createFakeTty({ columns: 80 });
  const renderer = createRenderer({ stdout: tty, mode: 'compact', colorDepth: 'none', interactive: true });
  const live = renderer.live();
  live.setRows(['live 1', 'live 2']);
  live.paint();
  tty.clear();

  renderer.commit('info', 'committed');

  expect(tty.writes).toEqual(['\x1b[1A', '\r\x1b[0J', 'committed\n', 'live 1\nlive 2']);
  renderer.dispose();
});

test('the rail prefixes commits only in chrome modes', () => {
  const tty = createFakeTty();
  const renderer = createRenderer({ stdout: tty, mode: 'compact', colorDepth: 'none' });
  setRail({ label: 'Configure build', status: 'running' });

  renderer.commit('info', 'railed');

  setRail(null);
  renderer.commit('info', 'plain');

  expect(tty.text()).toBe('│ railed\nplain\n');
  renderer.dispose();
});

test('wrapped continuation lines keep their original indentation', () => {
  const tty = createFakeTty({ columns: 20 });
  const renderer = createRenderer({ stdout: tty, mode: 'compact', colorDepth: 'none', columns: 20 });

  renderer.commit('info', '  a detail line that is long enough to wrap');

  const lines = tty.text().trimEnd().split('\n');
  expect(lines.length).toBeGreaterThan(1);
  for (const line of lines) expect(line.startsWith('  ')).toBe(true);
  renderer.dispose();
});

test('a narrow server line omits the timestamp instead of splitting it', () => {
  const tty = createFakeTty({ columns: 24 });
  const renderer = createRenderer({
    stdout: tty,
    mode: 'server',
    colorDepth: 'none',
    columns: 24,
    clock: CLOCK,
  });

  renderer.commit('error', 'E_AUDIT: boom');

  const lines = tty.text().trimEnd().split('\n');
  expect(tty.text()).not.toContain('2026-12-04T16:27:03.482Z  ');
  for (const line of lines) expect(line).toBe(line.trimEnd());
  renderer.dispose();
});

test('wrapped commits keep the rail on every physical line', () => {
  const tty = createFakeTty({ columns: 30 });
  const renderer = createRenderer({ stdout: tty, mode: 'compact', colorDepth: 'none', columns: 30 });
  setRail({ label: 'Configure build', status: 'running' });

  renderer.commit('info', 'alpha beta gamma delta epsilon zeta eta theta iota kappa');

  setRail(null);
  const lines = tty.text().trimEnd().split('\n');
  expect(lines.length).toBeGreaterThan(1);
  for (const line of lines) {
    expect(line.startsWith('│ ')).toBe(true);
    expect(line).toBe(line.trimEnd());
    expect(line.length).toBeLessThanOrEqual(29);
  }
  renderer.dispose();
});

test('rail wrapping preserves explicit indentation and block prefixing', () => {
  const tty = createFakeTty({ columns: 30 });
  const renderer = createRenderer({ stdout: tty, mode: 'compact', colorDepth: 'none', columns: 30 });
  setRail({ label: 'Configure build', status: 'running' });

  renderer.commit('info', '    detail alpha beta gamma delta epsilon zeta eta theta');
  renderer.block(['block alpha beta gamma delta epsilon zeta eta theta']);

  setRail(null);
  const lines = tty.text().trimEnd().split('\n');
  expect(lines.slice(0, 2).every((line) => line.startsWith('│     '))).toBe(true);
  expect(lines.slice(2).every((line) => line.startsWith('│ '))).toBe(true);
  renderer.dispose();
});

test('the timestamp follows the rail and is omitted when it would strand', () => {
  const tty = createFakeTty({ columns: 80 });
  const renderer = createRenderer({
    stdout: tty,
    stderr: tty,
    mode: 'compact',
    colorDepth: 'none',
    columns: 80,
    timestamps: true,
    clock: CLOCK,
  });
  setRail({ label: 'Configure build', status: 'running' });

  renderer.commit('error', 'boom');
  setRail(null);
  expect(tty.text().startsWith('│ 2026-12-04T16:27:03.482Z  ')).toBe(true);

  const narrow = createFakeTty({ columns: 30 });
  const narrowRenderer = createRenderer({
    stdout: narrow,
    stderr: narrow,
    mode: 'compact',
    colorDepth: 'none',
    columns: 30,
    timestamps: true,
    clock: CLOCK,
  });
  setRail({ label: 'Configure build', status: 'running' });
  narrowRenderer.commit('error', 'boom');
  setRail(null);
  expect(narrow.text()).toBe('│ boom\n');
  narrowRenderer.dispose();
  renderer.dispose();
});

test('a long token under a rail never starts a line with only the rail', () => {
  const tty = createFakeTty({ columns: 24 });
  const renderer = createRenderer({ stdout: tty, mode: 'compact', colorDepth: 'none', columns: 24 });
  setRail({ label: 'Configure build', status: 'running' });

  renderer.commit('info', 'x'.repeat(40));

  setRail(null);
  const lines = tty.text().trimEnd().split('\n');
  expect(lines.length).toBeGreaterThan(1);
  for (const line of lines) {
    expect(line.startsWith('│ ')).toBe(true);
    expect(line.startsWith('│ x')).toBe(true);
    expect(line.length).toBeLessThanOrEqual(23);
  }
  renderer.dispose();
});

test('commits expand tabs and split embedded newlines', () => {
  const tty = createFakeTty({ columns: 80 });
  const renderer = createRenderer({ stdout: tty, mode: 'compact', colorDepth: 'none' });

  renderer.commit('info', 'a\tb\nsecond');

  expect(tty.text()).toBe('a        b\nsecond\n');
  renderer.dispose();
});

test('flush resolves and dispose is idempotent', async () => {
  const tty = createFakeTty();
  const renderer = createRenderer({ stdout: tty, mode: 'compact', colorDepth: 'none' });

  await expect(renderer.flush()).resolves.toBeUndefined();
  renderer.dispose();
  expect(() => renderer.dispose()).not.toThrow();
});
