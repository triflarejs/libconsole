import { expect, test } from 'rstack/test';

import { NonInteractiveError } from '../../src/core/errors.ts';
import type { OutputMode } from '../../src/core/types.ts';
import { createPrompt } from '../../src/prompt/index.ts';
import type { ReadableLike } from '../../src/prompt/index.ts';
import { createRenderer } from '../../src/render/renderer.ts';
import { UNICODE_GLYPHS } from '../../src/theme/glyphs.ts';
import { createStyle } from '../../src/theme/style.ts';
import { theme } from '../../src/theme/theme.ts';
import { createFakeTty } from '../helpers/index.ts';

interface GuardInput extends ReadableLike {
  readonly rawModes: boolean[];
  emit(chunk: string): void;
}

function createInput(isTTY: boolean): GuardInput {
  const listeners = new Set<(chunk?: unknown) => void>();
  const rawModes: boolean[] = [];

  return {
    isTTY,
    rawModes,
    setRawMode(mode: boolean): boolean {
      rawModes.push(mode);
      return mode;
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

function setup(options: { mode?: OutputMode; tty?: boolean; env?: Record<string, string> } = {}) {
  const env = options.env ?? {};
  const err = createFakeTty({ columns: 60 });
  const renderer = createRenderer({
    stdout: createFakeTty({ columns: 60 }),
    stderr: err,
    mode: options.mode ?? 'compact',
    colorDepth: 'none',
    columns: 60,
    interactive: true,
    env,
  });
  const input = createInput(options.tty ?? true);
  const prompt = createPrompt({
    renderer,
    style: createStyle({ depth: 'none' }),
    glyphs: UNICODE_GLYPHS,
    theme,
    input,
    env,
  });

  return { prompt, input, err };
}

async function expectNonInteractive(
  mode: OutputMode | undefined,
  tty: boolean,
  env?: Record<string, string>,
): Promise<void> {
  const { prompt, input, err } = setup({
    ...(mode === undefined ? {} : { mode }),
    tty,
    ...(env === undefined ? {} : { env }),
  });

  const failure = await prompt.text('Project name').catch((error: unknown) => error);

  expect(failure).toBeInstanceOf(NonInteractiveError);
  expect((failure as NonInteractiveError).code).toBe('ERR_NON_INTERACTIVE');
  expect((failure as NonInteractiveError).prompt).toBe('Project name');
  // The guard runs before any stream is touched.
  expect(err.text()).toBe('');
  expect(input.rawModes).toEqual([]);
}

test('json mode always throws NonInteractiveError', async () => {
  await expectNonInteractive('json', true);
  await expectNonInteractive('json', false);
});

test('server mode always throws, even on a TTY', async () => {
  await expectNonInteractive('server', true);
  await expectNonInteractive('server', false);
});

test('compact, guided and quiet need a TTY', async () => {
  await expectNonInteractive('compact', false);
  await expectNonInteractive('guided', false);
  await expectNonInteractive('quiet', false);
});

test('CI forces the non-interactive path even behind a TTY', async () => {
  await expectNonInteractive('compact', true, { CI: 'true' });
});

test('quiet on a TTY still prompts', async () => {
  const { prompt, input } = setup({ mode: 'quiet' });
  const pending = prompt.text('Project name');

  input.emit('libconsole');
  input.emit('\r');

  await expect(pending).resolves.toBe('libconsole');
});
