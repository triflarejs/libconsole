import { expect, test } from 'rstack/test';

import type { ColorDepth, OutputMode } from '../../src/core/types.ts';
import { createSummary, layoutSummary, renderSummaryLines } from '../../src/log/summary.ts';
import { createRenderer } from '../../src/render/renderer.ts';
import { UNICODE_GLYPHS } from '../../src/theme/glyphs.ts';
import { createStyle } from '../../src/theme/style.ts';
import { theme } from '../../src/theme/theme.ts';
import { createFakeTty } from '../helpers/index.ts';

const CLOCK = (): Date => new Date('2026-12-04T16:27:03.482Z');
const GLYPHS = { columns: 80, glyphs: UNICODE_GLYPHS };

function setup(options: { mode?: OutputMode; depth?: ColorDepth; columns?: number } = {}) {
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
  const summary = createSummary({ renderer, style, glyphs: UNICODE_GLYPHS });
  return { out, err, renderer, summary };
}

function lines(text: string): string[] {
  return text.split('\n').filter((line) => line !== '');
}

test('the duration trails the message on the same line', () => {
  const layout = layoutSummary({ durationMs: 1420, files: 14, errors: 0, warnings: 2 }, GLYPHS);
  const rendered = renderSummaryLines(layout);

  expect(rendered[0]).toBe('✓ Build complete · 1.42s');
  expect(rendered[1]).toBe('  14 files · 0 errors · 2 warnings');
});

test('a narrow terminal moves the duration to its own line instead of truncating', () => {
  const layout = layoutSummary(
    { durationMs: 3080, message: 'Build failed after post-processing', errors: 3 },
    {
      columns: 40,
      glyphs: UNICODE_GLYPHS,
    },
  );
  const rendered = renderSummaryLines(layout);

  expect(layout.durationOnFirstLine).toBe(false);
  expect(rendered[0]).toBe('✕ Build failed after post-processing');
  expect(rendered[1]).toBe('  3.08s');
  expect(rendered[2]).toBe('  3 errors');
});

test('a wrapped summary message keeps the marker indent', () => {
  const { out, summary } = setup({ columns: 20 });
  summary({ durationMs: 1250, errors: 2, message: 'A very long build summary message needs room' });

  const rendered = lines(out.text());
  expect(rendered[0]).toBe('✕ A very long');
  expect(rendered[1]).toBe('  build summary');
  expect(rendered).toContain('  1.25s');
  expect(rendered).toContain('  2 errors');
});

test('counters pluralize and skip undefined values', () => {
  const one = layoutSummary({ durationMs: 1, errors: 1, warnings: 0 }, GLYPHS);
  expect(one.counters).toBe('1 error · 0 warnings');

  const many = layoutSummary({ durationMs: 1, files: 2, errors: 2 }, GLYPHS);
  expect(many.counters).toBe('2 files · 2 errors');

  const none = layoutSummary({ durationMs: 1 }, GLYPHS);
  expect(none.counters).toBe('');
  expect(renderSummaryLines(none)).toEqual([expect.stringMatching(/^✓ Build complete · 1ms$/)]);
});

test('ok defaults to "no errors" and drives the glyph and default message', () => {
  expect(layoutSummary({ durationMs: 1, errors: 0 }, GLYPHS).ok).toBe(true);
  expect(layoutSummary({ durationMs: 1, errors: 3 }, GLYPHS).ok).toBe(false);
  expect(layoutSummary({ durationMs: 1, errors: 3 }, GLYPHS).message).toBe('Build failed');
  expect(layoutSummary({ durationMs: 1, ok: false }, GLYPHS).glyph).toBe('✕');
});

test('compact printing goes through the block writer', () => {
  const { out, summary } = setup();
  summary({ durationMs: 1420, files: 14, errors: 0, warnings: 2 });

  const rendered = lines(out.text());
  expect(rendered[0]).toBe('✓ Build complete · 1.42s');
  expect(rendered[1]).toBe('  14 files · 0 errors · 2 warnings');
});

test('quiet reports only failures', () => {
  const { out, summary } = setup({ mode: 'quiet' });
  summary({ durationMs: 10, errors: 0 });
  expect(out.text()).toBe('');

  summary({ durationMs: 10, errors: 2 });
  expect(lines(out.text()).some((line) => line.startsWith('✕ Build failed'))).toBe(true);
});

test('server mode pluralizes and wraps counters at the terminal width', () => {
  const { out, err, summary } = setup({ mode: 'server' });
  summary({ durationMs: 1420, files: 14, errors: 0, warnings: 2 });

  expect(out.text()).toBe(
    '2026-12-04T16:27:03.482Z  ok     Build complete (14 files, 0 errors, 2\nwarnings) in 1.42s\n',
  );

  err.clear();
  summary({ durationMs: 5, files: 1, errors: 1, warnings: 0 });
  expect(err.text()).toContain('(1 file, 1 error, 0 warnings)');
});

test('json mode emits a summary event', () => {
  const { out, summary } = setup({ mode: 'json' });
  summary({ durationMs: 1420.3, files: 14, errors: 0, warnings: 2 });

  expect(JSON.parse(lines(out.text())[0] ?? '')).toEqual({
    type: 'summary',
    ts: '2026-12-04T16:27:03.482Z',
    mode: 'json',
    ok: true,
    durationMs: 1420.3,
    files: 14,
    errors: 0,
    warnings: 2,
  });
});
