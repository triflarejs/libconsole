// One script exercising every primitive across the mode × depth × glyph matrix (spec M10).
//
// Everything is driven from fake streams and a fake clock, so a composition fixture depends
// only on the mode, the color depth and the glyph set — never on the wall clock or a TTY.

import { clearRail } from '../../src/render/rail.ts';
import type { ColorDepth, OutputMode } from '../../src/core/types.ts';
import { NonInteractiveError } from '../../src/core/errors.ts';
import { createDiagnostic } from '../../src/diagnostics/diagnostic.ts';
import { box, divider, table } from '../../src/layout/index.ts';
import { createLogger } from '../../src/log/logger.ts';
import { createSummary } from '../../src/log/summary.ts';
import { createLoader } from '../../src/progress/loader.ts';
import { createSpinner } from '../../src/progress/spinner.ts';
import type { ProgressTimers } from '../../src/progress/timers.ts';
import { createPrompt } from '../../src/prompt/prompt.ts';
import type { ReadableLike } from '../../src/prompt/session.ts';
import { createRenderer } from '../../src/render/renderer.ts';
import { ASCII_GLYPHS, UNICODE_GLYPHS } from '../../src/theme/glyphs.ts';
import { createStyle } from '../../src/theme/style.ts';
import { theme } from '../../src/theme/theme.ts';
import { createWizard } from '../../src/wizard/wizard.ts';
import { createFakeClock, createFakeTty } from '../helpers/index.ts';
import type { FakeClock } from '../helpers/index.ts';

export const COMPOSITION_MODES: readonly OutputMode[] = ['compact', 'guided', 'json', 'quiet', 'server'];
export const COMPOSITION_DEPTHS: readonly ColorDepth[] = ['none', 'ansi256', 'truecolor'];
export const COMPOSITION_GLYPHS = ['unicode', 'ascii'] as const;

export type CompositionGlyphs = (typeof COMPOSITION_GLYPHS)[number];

export interface CompositionCase {
  readonly mode: OutputMode;
  readonly depth: ColorDepth;
  readonly glyphs: CompositionGlyphs;
}

export function compositionFile(input: CompositionCase): string {
  return `${input.mode}-${input.depth}-${input.glyphs}.txt`;
}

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

function colorsFor(depth: ColorDepth): number {
  if (depth === 'ansi256') return 256;
  if (depth === 'truecolor') return 2 ** 24;
  return 0;
}

function withoutTrailingNewline(text: string): string {
  return text.replace(/\r\n/g, '\n').replace(/\n$/, '');
}

export async function renderComposition(input: CompositionCase): Promise<string> {
  clearRail();

  const stdout = createFakeTty({ isTTY: false, columns: 80, colors: colorsFor(input.depth) });
  const stderr = createFakeTty({ isTTY: false, columns: 80, colors: colorsFor(input.depth) });
  const promptOut = createFakeTty({ isTTY: false, columns: 80, colors: colorsFor(input.depth) });
  const clock = createFakeClock(1_000);
  const style = createStyle({ depth: input.depth });
  const glyphs = input.glyphs === 'ascii' ? ASCII_GLYPHS : UNICODE_GLYPHS;
  // Builders are given this context explicitly: falling back to their module-level defaults
  // would resolve the color depth from the ambient stdout, making a fixture depend on the
  // terminal that generated it.
  const layout = { theme, style, columns: 80, glyphs };
  const timers = fakeTimers(clock);
  const input1 = createFakeInput();

  const renderer = createRenderer({
    mode: input.mode,
    colorDepth: input.depth,
    stdout,
    stderr,
    columns: 80,
    interactive: false,
    env: {},
    style,
    clock: () => new Date(clock.now()),
  });

  const log = createLogger({ renderer, style, glyphs, theme, debug: true });
  const emitDiagnostic = createDiagnostic({ renderer, style, glyphs, theme, env: {} });
  const emitSummary = createSummary({ renderer, style, glyphs });
  const wizard = createWizard({ renderer, style, glyphs, theme });
  const prompts = createPrompt({ renderer, style, glyphs, theme, input: input1, env: {}, timers });

  log.info('warmup complete');
  log.group('Installing dependencies', (scoped) => {
    scoped.step('npm install', { index: 1, total: 2 });
    scoped.ok('214 packages in 3.1s');
  });

  emitDiagnostic({
    severity: 'warning',
    code: 'W001',
    message: 'unused variable',
    location: { file: 'src/a.ts', line: 2, column: 7, length: 1 },
    source: 'import x from "y";\nconst a = 1;',
    contextLines: 1,
    hint: 'remove the binding',
    notes: ['first introduced here'],
  });

  emitSummary({ durationMs: 1_420, files: 14, errors: 0, warnings: 2 });

  const load = createLoader({ renderer, style, glyphs, theme, now: () => clock.now(), timers }, { title: 'Compile' });
  load.info('Resolved 214 packages');
  clock.tick(120);
  load.ok('Bundled 318 modules');
  clock.tick(80);
  load.finish('Compile complete');

  const ticker = createSpinner({ renderer, style, glyphs, theme, timers }, { text: 'Linking' });
  ticker.start();
  clock.tick(50);
  ticker.succeed('Linked');

  const columns = [
    { key: 'package', header: 'Package' },
    { key: 'size', header: 'Size' },
  ] as const;
  const blocks = [
    box({ title: 'Build report', content: ['Files      14', 'Errors      0'], width: 30 }, layout),
    table({ columns, rows: [{ package: '@triflare/core', size: '187 kB' }], width: 30 }, layout),
    divider({ width: 30 }, layout),
  ];
  for (const block of blocks) renderer.block(block.split('\n'));

  // Prompt echo: a non-TTY surface writes the final rows once, with no live repaint.
  try {
    const pending = prompts.select({
      message: 'Target',
      options: [
        { value: 'production', label: 'production', hint: 'Deploy to the live cluster' },
        { value: 'staging', label: 'staging', hint: 'Deploy to staging' },
      ],
      stream: { input: input1, output: promptOut },
    });
    input1.emit('\r');
    await pending;
  } catch (error) {
    if (!(error instanceof NonInteractiveError)) throw error;
    promptOut.write(`ERR_NON_INTERACTIVE: ${error.message}\n`);
  }

  try {
    wizard.start({ title: 'Configure deployment', subtitle: 'step 1 of 3' });
    log.info('Deploying to production');
    renderer.block(box({ content: 'ok', width: 20 }, layout).split('\n'));
    wizard.end('Ready to deploy');
  } catch (error) {
    if (!(error instanceof NonInteractiveError)) throw error;
    stderr.write(`ERR_NON_INTERACTIVE: ${error.message}\n`);
  }

  clearRail();

  return [
    `[${input.mode} · ${input.depth} · ${input.glyphs}]`,
    '',
    '--- stdout ---',
    withoutTrailingNewline(stdout.text()),
    '--- stderr ---',
    withoutTrailingNewline(stderr.text()),
    '--- prompt ---',
    withoutTrailingNewline(promptOut.text()),
  ].join('\n');
}
