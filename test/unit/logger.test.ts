import { expect, test } from 'rstack/test';

import { createLogger } from '../../src/log/logger.ts';
import { createRenderer } from '../../src/render/renderer.ts';
import { UNICODE_GLYPHS } from '../../src/theme/glyphs.ts';
import type { GlyphSet } from '../../src/theme/glyphs.ts';
import { createStyle } from '../../src/theme/style.ts';
import { theme } from '../../src/theme/theme.ts';
import type { ColorDepth, OutputMode } from '../../src/core/types.ts';
import { createFakeTty } from '../helpers/index.ts';

const CLOCK = (): Date => new Date('2026-12-04T16:27:03.482Z');

interface SetupOptions {
  readonly mode?: OutputMode;
  readonly depth?: ColorDepth;
  readonly columns?: number;
  readonly glyphs?: GlyphSet;
  readonly debug?: boolean;
}

function setup(options: SetupOptions = {}) {
  const columns = options.columns ?? 80;
  const out = createFakeTty({ columns });
  const err = createFakeTty({ columns });
  const depth = options.depth ?? 'none';
  const renderer = createRenderer({
    stdout: out,
    stderr: err,
    mode: options.mode ?? 'compact',
    colorDepth: depth,
    columns,
    clock: CLOCK,
  });
  const style = createStyle({ theme, depth });
  const log = createLogger({
    renderer,
    style,
    glyphs: options.glyphs ?? UNICODE_GLYPHS,
    theme,
    debug: options.debug ?? false,
  });
  return { out, err, renderer, log, style };
}

function lines(text: string): string[] {
  return text.split('\n').filter((line) => line !== '');
}

test('every level starts its text at column 2', () => {
  const { out, err, log } = setup();

  log.info('info text');
  log.ok('ok text');
  log.warn('warn text');
  log.error('error text');
  log.step('step text');

  const all = [...lines(out.text()), ...lines(err.text())];
  expect(all).toHaveLength(5);
  // stdout first (info, ok, step), then stderr (warn, error).
  expect(all).toEqual(['• info text', '✓ ok text', '→ step text', '▲ warn text', '✕ error text']);
  for (const line of all) expect(line.slice(1, 2)).toBe(' ');
});

test('details align to the text column at every depth', () => {
  const { out, log } = setup();

  log.info('top', { details: ['zero'] });
  log.group('Outer', (scoped) => {
    scoped.info('one', { details: ['one detail'] });
    scoped.group('Inner', (deep) => {
      deep.info('two', { details: ['two detail'] });
    });
  });

  expect(lines(out.text())).toEqual([
    '• top',
    '  zero',
    '▾ Outer',
    '  • one',
    '    one detail',
    '  ▾ Inner',
    '    • two',
    '      two detail',
  ]);
});

test('wrapped messages keep the text column', () => {
  const { out, log } = setup({ columns: 40 });

  log.info('a very long log message that should wrap cleanly inside the terminal width');

  const rendered = lines(out.text());
  expect(rendered[0]).toBe('• a very long log message that should');
  expect(rendered[1]).toBe('  wrap cleanly inside the terminal');
  expect(rendered[2]).toBe('  width');
});

test('a step renders its counter before the message', () => {
  const { out, log } = setup();

  log.step('npm install', { index: 2, total: 5 });
  log.step('solo', { index: 3 });

  expect(lines(out.text())).toEqual(['→ [2/5] npm install', '→ [3] solo']);
});

test('a throwing group leaves the outer depth untouched', () => {
  const { out, log } = setup();

  expect(() =>
    log.group('Bad', (scoped) => {
      scoped.info('inner');
      throw new Error('boom');
    }),
  ).toThrow('boom');

  log.info('after');
  expect(lines(out.text())).toEqual(['▾ Bad', '  • inner', '• after']);
});

test('a rejected async group leaves the outer depth untouched', async () => {
  const { out, log } = setup();

  await expect(
    log.group('Bad', (scoped) => {
      scoped.info('inner');
      return Promise.reject(new Error('boom'));
    }),
  ).rejects.toThrow('boom');

  log.info('after');
  expect(lines(out.text()).at(-1)).toBe('• after');
});

test('quiet suppresses info, ok, step and the group header but keeps warn and error', () => {
  const { out, err, log } = setup({ mode: 'quiet' });

  log.info('info');
  log.ok('ok');
  log.step('step');
  log.group('Header', (scoped) => scoped.info('scoped'));
  log.warn('warn');
  log.error('error');

  expect(out.text()).toBe('');
  expect(lines(err.text())).toEqual(['▲ warn', '✕ error']);
});

test('debug is gated by the debug flag, not by the mode', () => {
  const off = setup();
  off.log.debug('hidden');
  expect(off.out.text()).toBe('');

  const on = setup({ debug: true });
  on.log.debug('traced');
  expect(lines(on.out.text())).toEqual(['· traced']);
});

test('a styled logger emits one open and one reset per segment', () => {
  const { out, log } = setup({ depth: 'ansi256' });
  log.info('x');
  expect(out.text()).toBe('\x1b[38;5;75m•\x1b[0m \x1b[38;5;75mx\x1b[0m\n');
});

test('json mode emits step and log events instead of lines', () => {
  const { out, err, log } = setup({ mode: 'json' });

  log.step('Building', { index: 2, total: 5 });
  log.error('boom', { details: 'why', meta: { code: 1 } });

  const [step] = lines(out.text());
  expect(JSON.parse(step ?? '')).toMatchObject({ type: 'step', message: 'Building', index: 2, total: 5, mode: 'json' });

  const [failure] = lines(err.text());
  expect(JSON.parse(failure ?? '')).toMatchObject({ type: 'log', level: 'error', message: 'boom', details: ['why'] });
  expect(JSON.parse(failure ?? '')).toMatchObject({ meta: { code: 1 } });
});

test('server mode drops the glyph and lets the renderer pad the level column', () => {
  const { out, err, log } = setup({ mode: 'server' });

  log.info('Collecting packages');
  log.error('Cannot find module');

  expect(out.text()).toBe('2026-12-04T16:27:03.482Z  info   Collecting packages\n');
  expect(err.text()).toBe('2026-12-04T16:27:03.482Z  error  Cannot find module\n');
});

test('multi-line messages keep the continuation indent', () => {
  const { out, log } = setup();

  log.info('first line\nsecond line');

  expect(lines(out.text())).toEqual(['• first line', '  second line']);
});
