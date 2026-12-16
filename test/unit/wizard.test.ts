import { expect, test } from 'rstack/test';

import type { OutputMode } from '../../src/core/types.ts';
import { createDiagnostic } from '../../src/diagnostics/diagnostic.ts';
import { box, table } from '../../src/layout/index.ts';
import { createLoader } from '../../src/progress/index.ts';
import type { ProgressTimers } from '../../src/progress/timers.ts';
import { createPrompt } from '../../src/prompt/index.ts';
import type { ReadableLike } from '../../src/prompt/index.ts';
import { clearRail } from '../../src/render/rail.ts';
import { createRenderer } from '../../src/render/renderer.ts';
import { stripAnsi } from '../../src/render/ansi.ts';
import { UNICODE_GLYPHS } from '../../src/theme/glyphs.ts';
import { createStyle } from '../../src/theme/style.ts';
import { theme } from '../../src/theme/theme.ts';
import { createWizard } from '../../src/wizard/index.ts';
import { createFakeClock, createFakeTty, expectFixture } from '../helpers/index.ts';
import type { FakeClock } from '../helpers/index.ts';

interface FakeInput extends ReadableLike {
  emit(chunk: string): void;
}

function createFakeInput(): FakeInput {
  const listeners = new Set<(chunk?: unknown) => void>();
  return {
    isTTY: true,
    setRawMode(): boolean {
      return true;
    },
    on(event: string, listener: (chunk?: unknown) => void): unknown {
      if (event === 'data') listeners.add(listener);
      return undefined;
    },
    removeListener(event: string, listener: (chunk?: unknown) => void): unknown {
      if (event === 'data') listeners.delete(listener);
      return undefined;
    },
    emit(chunk: string): void {
      for (const listener of [...listeners]) listener(chunk);
    },
  };
}

function fakeTimers(clock: FakeClock): ProgressTimers {
  return {
    setTimeout: (callback, ms) => clock.schedule(callback, ms),
    clearTimeout: (handle) => clock.clear(handle as number),
  };
}

interface SetupOptions {
  readonly mode?: OutputMode;
  // A non-TTY stderr keeps the transcript free of live repaints (prompt fixture).
  readonly stderrTty?: boolean;
  readonly columns?: number;
}

function setup(options: SetupOptions = {}) {
  // The rail is process-global: never let one test's wizard leak into the next.
  clearRail();
  const columns = options.columns ?? 60;
  const err = createFakeTty({ columns, isTTY: options.stderrTty ?? false });
  const out = createFakeTty({ columns, isTTY: false });
  const clock = createFakeClock(1_000);
  const renderer = createRenderer({
    stdout: out,
    stderr: err,
    mode: options.mode ?? 'compact',
    colorDepth: 'none',
    columns,
    interactive: true,
    env: {},
  });
  const style = createStyle({ depth: 'none' });
  const glyphs = UNICODE_GLYPHS;
  // Builders receive this explicitly: their module-level default resolves the color depth
  // from the ambient stdout, which would make the transcript depend on the test runner's terminal.
  const layout = { theme, style, columns, glyphs };
  const input = createFakeInput();
  const wizard = createWizard({ renderer, style, glyphs, theme });
  const prompt = createPrompt({ renderer, style, glyphs, theme, input, env: {} });

  return { renderer, style, glyphs, layout, input, wizard, prompt, err, out, clock };
}

function rows(text: string): string[] {
  return stripAnsi(text)
    .split(/\r\n|\r|\n/u)
    .filter((line) => line !== '');
}

test('start → prompt → end matches the §3.6 fixture with the renderer rail', async () => {
  const { wizard, prompt, input, err } = setup();

  wizard.start({ title: 'Configure deployment' });
  const pending = prompt.select({
    message: 'Target',
    options: [
      { value: 'production', label: 'production', hint: 'Deploy to the live cluster' },
      { value: 'staging', label: 'staging', hint: 'Deploy to staging' },
      { value: 'local', label: 'local', hint: 'Write to ./out' },
    ],
  });
  input.emit('\r');
  await expect(pending).resolves.toBe('production');
  wizard.end('Ready to deploy');

  expectFixture(stripAnsi(err.text()), '../fixtures/wizard/session.txt');
});

test('long bookends wrap under their text', () => {
  const { wizard, err } = setup({ columns: 20 });

  wizard.start({ title: 'A very long wizard title that wraps' });
  wizard.end({ status: 'success', message: 'A long wizard completion message' });

  const rendered = rows(err.text());
  expect(rendered[0]).toBe('◇ A very long');
  expect(rendered[1]).toBe('  wizard title');
  expect(rendered[2]).toBe('  that wraps');
  const closing = rendered.findIndex((line) => line.startsWith('◆ A long wizard'));
  expect(closing).toBeGreaterThan(0);
  expect(rendered[closing + 1]).toBe('  completion');
  expect(rendered[closing + 2]).toBe('  message');
});

test('a subtitle renders as a railed muted line', () => {
  const { wizard, err } = setup();

  wizard.start({ title: 'Deploy', subtitle: 'step 1 of 3' });

  expect(rows(err.text())).toEqual(['◇ Deploy', '│ step 1 of 3', '│']);
});

test('box and table gain the rail without losing their internal alignment', () => {
  const { renderer, wizard, layout, err } = setup();
  const boxLines = box({ title: 'Build report', content: ['Files      14'], width: 30 }, layout).split('\n');
  const tableColumns = [
    { key: 'name', header: 'Package' },
    { key: 'size', header: 'Size' },
  ] as const;
  const tableLines = table(
    { columns: tableColumns, rows: [{ name: '@triflare/core', size: 18700 }], width: 30 },
    layout,
  ).split('\n');

  wizard.start('Configure deployment');
  err.clear();
  renderer.block(boxLines, { stream: 'err' });
  renderer.block(tableLines, { stream: 'err' });

  expect(rows(err.text())).toEqual([...boxLines, ...tableLines].map((line) => `│ ${line}`));
});

test('the loader gains the rail on its live rows', () => {
  const { renderer, style, glyphs, wizard, err, clock, input } = setup({ stderrTty: true });
  void input;
  const load = createLoader(
    { renderer, style, glyphs, theme, now: () => clock.now(), timers: fakeTimers(clock) },
    { title: 'Build' },
  );

  wizard.start('Configure deployment');
  err.clear();
  load.info('one');
  load.info('two');

  const painted = rows(err.text());
  expect(painted[0]).toBe('│ ◇ Build');
  expect(painted.some((line) => line.startsWith('│ • one'))).toBe(true);
  // `two` is the active line, so it carries the spinner frame, not the level glyph.
  expect(painted.some((line) => /^│ [⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏] two/u.test(line))).toBe(true);
  expect(painted.every((line) => line.startsWith('│'))).toBe(true);
  expect(painted.join('')).not.toContain('…');

  load.finish();
});

test('a diagnostic gains the rail on every frame line', () => {
  const { renderer, style, glyphs, wizard, err } = setup();
  const diagnostic = createDiagnostic({ renderer, style, glyphs, theme, env: {} });

  wizard.start('Configure deployment');
  err.clear();
  diagnostic({
    severity: 'warning',
    code: 'W001',
    message: 'unused variable',
    location: { file: 'src/a.ts', line: 2, column: 7, length: 1 },
    source: 'import x from "y";\nconst a = 1;',
    contextLines: 1,
  });

  const painted = rows(err.text());
  expect(painted[0]).toMatch(/^│ ▲\s+warning W001: unused variable$/u);
  expect(painted.some((line) => line.includes('2 │ const a = 1;'))).toBe(true);
});

test('cancel renders ✕ Cancelled and sets the state', () => {
  const { wizard, err } = setup();

  wizard.start('Deploy');
  err.clear();
  wizard.cancel();

  expect(wizard.state).toBe('cancelled');
  expect(rows(err.text())).toEqual(['✕ Cancelled']);
});

test('end and cancel while idle are no-ops', () => {
  const { wizard, err } = setup();

  wizard.end('nothing');
  wizard.cancel();

  expect(err.text()).toBe('');
  expect(wizard.state).toBe('idle');
});

test('start while active closes the previous block as neutral', () => {
  const { wizard, err } = setup();

  wizard.start('First');
  wizard.start('Second');

  const transcript = stripAnsi(err.text());
  expect(wizard.state).toBe('active');
  expect(wizard.title).toBe('Second');
  // The neutral bookend repeats the first title after the blank rail line.
  expect(transcript.match(/◇ First/gu) ?? []).toHaveLength(2);
  expect(transcript).toContain('◇ Second');
});

test('compact mode without a wizard adds no rail characters', () => {
  const { renderer, layout, err } = setup();
  const lines = [
    ...box({ content: 'ok', width: 20 }, layout).split('\n'),
    ...table({ columns: [{ key: 'a', header: 'A' }], rows: [{ a: 'x' }] }, layout).split('\n'),
  ];

  renderer.block(lines, { stream: 'err' });

  expect(stripAnsi(err.text())).toBe(`${lines.join('\n')}\n`);
});
