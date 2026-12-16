import { expect, test } from 'rstack/test';

import type { OutputMode } from '../../src/core/types.ts';
import { CANCEL, createPrompt, isCancel } from '../../src/prompt/index.ts';
import type { ReadableLike } from '../../src/prompt/index.ts';
import { clearRail, setRail } from '../../src/render/rail.ts';
import { createRenderer } from '../../src/render/renderer.ts';
import { UNICODE_GLYPHS } from '../../src/theme/glyphs.ts';
import { createStyle } from '../../src/theme/style.ts';
import { theme } from '../../src/theme/theme.ts';
import { createFakeTty, stripAnsi } from '../helpers/index.ts';
import type { FakeTty } from '../helpers/index.ts';

interface FakeInput extends ReadableLike {
  readonly rawModes: boolean[];
  readonly pauses: number;
  readonly resumes: number;
  emit(chunk: string): void;
  close(): void;
}

function createFakeInput(options: { isTTY?: boolean } = {}): FakeInput {
  const dataListeners = new Set<(chunk?: unknown) => void>();
  const endListeners = new Set<(chunk?: unknown) => void>();
  const rawModes: boolean[] = [];
  let pauses = 0;
  let resumes = 0;

  return {
    isTTY: options.isTTY ?? true,
    rawModes,
    get pauses(): number {
      return pauses;
    },
    get resumes(): number {
      return resumes;
    },
    pause(): void {
      pauses += 1;
    },
    resume(): void {
      resumes += 1;
    },
    setRawMode(mode: boolean): boolean {
      rawModes.push(mode);
      return mode;
    },
    on(event: string, listener: (chunk?: unknown) => void): unknown {
      if (event === 'data') dataListeners.add(listener);
      if (event === 'end') endListeners.add(listener);
      return undefined;
    },
    removeListener(event: string, listener: (chunk?: unknown) => void): unknown {
      if (event === 'data') dataListeners.delete(listener);
      if (event === 'end') endListeners.delete(listener);
      return undefined;
    },
    emit(chunk: string): void {
      for (const listener of [...dataListeners]) listener(chunk);
    },
    close(): void {
      for (const listener of [...endListeners]) listener();
    },
  };
}

interface SetupOptions {
  readonly mode?: OutputMode;
  readonly tty?: boolean;
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly columns?: number;
}

function setup(options: SetupOptions = {}) {
  const env = options.env ?? {};
  const columns = options.columns ?? 60;
  const out = createFakeTty({ columns });
  const err = createFakeTty({ columns });
  const renderer = createRenderer({
    stdout: out,
    stderr: err,
    mode: options.mode ?? 'compact',
    colorDepth: 'none',
    columns,
    interactive: true,
    env,
  });
  const input = createFakeInput({ isTTY: options.tty ?? true });
  const prompt = createPrompt({
    renderer,
    style: createStyle({ depth: 'none' }),
    glyphs: UNICODE_GLYPHS,
    theme,
    input,
    env,
  });

  return { prompt, input, out, err };
}

// Every painted prompt row, with cursor controls stripped.
function painted(err: FakeTty): string[] {
  return stripAnsi(err.text())
    .split(/\r\n|\r|\n/u)
    .filter((line) => line !== '');
}

const flushQueue = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

test('text resolves the typed input', async () => {
  const { prompt, input } = setup();
  const pending = prompt.text('Name');

  input.emit('abc');
  input.emit('\r');

  await expect(pending).resolves.toBe('abc');
});

test('initial prefills and editing follows the caret', async () => {
  const { prompt, input } = setup();
  const pending = prompt.text({ message: 'Name', initial: 'ac' });

  input.emit('\x1b[D'); // left, caret between a and c
  input.emit('b');
  input.emit('\r');

  await expect(pending).resolves.toBe('abc');
});

test('a finished prompt pauses stdin so the CLI can exit', async () => {
  const { prompt, input } = setup();
  const pending = prompt.text('Name');

  input.emit('x\r');
  await expect(pending).resolves.toBe('x');
  expect(input.pauses).toBeGreaterThan(0);
});

test('the next prompt resumes stdin after the previous one paused it', async () => {
  const { prompt, input } = setup();

  const first = prompt.text('First');
  input.emit('a\r');
  await expect(first).resolves.toBe('a');

  const second = prompt.text('Second');
  input.emit('b\r');
  await expect(second).resolves.toBe('b');
  expect(input.resumes).toBeGreaterThan(1);
});

test('text keeps the terminal cursor visible at the caret', async () => {
  const { prompt, input, err } = setup();
  const pending = prompt.text({ message: 'Name', initial: 'ac' });

  input.emit('\x1b[D'); // left, caret between a and c
  input.emit('b');
  await flushQueue();

  expect(err.text()).toContain('\x1b[?25h');
  // indent (2) + marker (1) + gap (1) + "ab" (2)
  expect(err.text()).toContain('\x1b[6C');

  input.emit('\r');
  await expect(pending).resolves.toBe('abc');
});

test('text places the cursor past an active wizard rail', async () => {
  setRail({ label: 'Configure', status: 'running' });
  try {
    const { prompt, input, err } = setup();
    const pending = prompt.text('Name');

    input.emit('ab');
    await flushQueue();

    // rail (2) + indent (1) + marker (1) + gap (1) + "ab" (2)
    expect(err.text()).toContain('\x1b[7C');

    input.emit('\r');
    await expect(pending).resolves.toBe('ab');
  } finally {
    clearRail();
  }
});

test('prompt rows stay inside the usable width under an active rail', async () => {
  setRail({ label: 'Configure', status: 'running' });
  try {
    const { prompt, input, err } = setup();
    const pending = prompt.text('A prompt message that is deliberately long enough to truncate');

    input.emit('x'.repeat(80));
    await flushQueue();

    const rows = painted(err);
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) expect(row.length).toBeLessThanOrEqual(59);
    expect(rows.some((row) => row.startsWith('│ '))).toBe(true);

    input.emit('\r');
    await expect(pending).resolves.toBe('x'.repeat(80));
  } finally {
    clearRail();
  }
});

test('backspace, delete and Ctrl+U edit at the caret', async () => {
  const first = setup();
  const back = first.prompt.text({ message: 'Name', initial: 'ab' });
  first.input.emit('\x7f');
  first.input.emit('c');
  first.input.emit('\r');
  await expect(back).resolves.toBe('ac');

  const second = setup();
  const cleared = second.prompt.text({ message: 'Name', initial: 'abc' });
  second.input.emit('\x15');
  second.input.emit('z');
  second.input.emit('\r');
  await expect(cleared).resolves.toBe('z');

  const third = setup();
  const deleted = third.prompt.text({ message: 'Name', initial: 'abc' });
  third.input.emit('\x1b[H');
  third.input.emit('\x1b[3~');
  third.input.emit('\r');
  await expect(deleted).resolves.toBe('bc');
});

test('default applies on an empty submit', async () => {
  const { prompt, input } = setup();
  const pending = prompt.text({ message: 'Name', default: 'fallback' });

  input.emit('\r');

  await expect(pending).resolves.toBe('fallback');
});

test('required re-prompts with the custom message', async () => {
  const { prompt, input, err } = setup();
  const pending = prompt.text({ message: 'Name', required: 'name is required' });

  input.emit('\r');
  await flushQueue();
  expect(painted(err).join('\n')).toContain('✕ name is required');

  input.emit('x');
  input.emit('\r');
  await expect(pending).resolves.toBe('x');
});

test('sync validation re-prompts with the error until it passes', async () => {
  const { prompt, input, err } = setup();
  const pending = prompt.text({
    message: 'Name',
    validate: (value) => (value === 'ok' ? true : 'invalid value'),
  });

  input.emit('bad');
  input.emit('\r');
  await flushQueue();
  expect(painted(err).join('\n')).toContain('✕ invalid value');

  input.emit('\x15');
  input.emit('ok');
  input.emit('\r');

  await expect(pending).resolves.toBe('ok');
});

test('a long validation error wraps instead of truncating', async () => {
  const { prompt, input, err } = setup({ columns: 20 });
  const pending = prompt.text({
    message: 'Name',
    validate: (value) => (value === 'ok' ? true : 'This is a long validation error that must fit'),
  });

  input.emit('no');
  input.emit('\r');
  await flushQueue();

  const text = painted(err).join('\n');
  expect(text).toContain('✕ This is a long');
  expect(text).toContain('validation');
  expect(text).toContain('error that must');

  input.emit('\x15');
  input.emit('ok\r');
  await expect(pending).resolves.toBe('ok');
});

test('async validation shows a spinner frame and ignores keystrokes until it settles', async () => {
  let settle: (value: true | string) => void = () => undefined;
  const gate = new Promise<true | string>((resolve) => {
    settle = resolve;
  });
  const { prompt, input, err } = setup();
  const pending = prompt.text({ message: 'Name', validate: () => gate });

  input.emit('ab');
  input.emit('\r');
  await flushQueue();

  expect(painted(err).join('\n')).toMatch(/[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏] ab/u);

  input.emit('zzz');
  settle(true);
  await expect(pending).resolves.toBe('ab');
});

test('Ctrl+C resolves CANCEL, writes a muted cancelled line and restores raw mode', async () => {
  const { prompt, input, err } = setup();
  const pending = prompt.text('Name');

  input.emit('\x03');
  const result = await pending;

  expect(isCancel(result)).toBe(true);
  expect(result).toBe(CANCEL);
  expect(painted(err).join('\n')).toContain('✕ Cancelled');
  expect(input.rawModes).toEqual([true, false]);
});

test('quiet prompts cancel without writing a cancellation line', async () => {
  const { prompt, input, err } = setup({ mode: 'quiet' });
  const pending = prompt.text('Name');

  input.emit('\x03');
  expect(isCancel(await pending)).toBe(true);
  expect(painted(err).join('\n')).not.toContain('Cancelled');
});

test('a lone Esc resolves CANCEL once the escape delay elapses', async () => {
  const { prompt, input } = setup();
  const pending = prompt.text('Name');

  input.emit('\x1b');

  expect(isCancel(await pending)).toBe(true);
});

test('a closed stdin resolves CANCEL', async () => {
  const { prompt, input } = setup();
  const pending = prompt.text('Name');

  input.close();

  expect(isCancel(await pending)).toBe(true);
});

test('raw mode is restored when validation throws', async () => {
  const { prompt, input } = setup();
  const pending = prompt.text({
    message: 'Name',
    validate: () => {
      throw new Error('boom');
    },
  });

  input.emit('x');
  input.emit('\r');

  await expect(pending).rejects.toThrow('boom');
  expect(input.rawModes).toEqual([true, false]);
});

test('password echoes only mask characters and never writes the raw value', async () => {
  const { prompt, input, err } = setup();
  const pending = prompt.password({ message: 'Token' });

  input.emit('secret');
  input.emit('\r');

  await expect(pending).resolves.toBe('secret');
  const rows = painted(err).join('\n');
  expect(rows).not.toContain('secret');
  expect(rows).toContain('••••••');
});

test('a late validation resolve after cancel writes nothing', async () => {
  let settle: (value: true | string) => void = () => undefined;
  const gate = new Promise<true | string>((resolve) => {
    settle = resolve;
  });
  const { prompt, input, err } = setup();
  const pending = prompt.text({ message: 'Name', validate: () => gate });

  input.emit('x');
  input.emit('\r');
  await flushQueue();
  input.emit('\x03');

  expect(isCancel(await pending)).toBe(true);
  const before = err.text();
  settle(true);
  await flushQueue();

  expect(err.text()).toBe(before);
});

test('confirm maps y, n and Enter with initial', async () => {
  const yes = setup();
  const fromY = yes.prompt.confirm('Proceed?');
  yes.input.emit('y');
  await expect(fromY).resolves.toBe(true);

  const no = setup();
  const fromN = no.prompt.confirm('Proceed?');
  no.input.emit('n');
  await expect(fromN).resolves.toBe(false);

  const defaultTrue = setup();
  const fromEnter = defaultTrue.prompt.confirm({ message: 'Proceed?', initial: true });
  defaultTrue.input.emit('\r');
  await expect(fromEnter).resolves.toBe(true);

  expect(painted(defaultTrue.err).join('\n')).toContain('(Y/n)');
});

test('confirm names the keys instead of drawing the select pointer', async () => {
  const { prompt, input, err } = setup();
  const pending = prompt.confirm({ message: 'Publish v1.0.0 to stable?', initial: false, hint: 'this is live' });

  input.emit('y');
  await expect(pending).resolves.toBe(true);

  const rows = painted(err);
  expect(rows).toContain('  ↳ this is live · press y or n');
  expect(rows.some((row) => row.includes('yes / no'))).toBe(false);
  expect(rows[rows.length - 1]).toBe('  › yes');
});

test('select skips disabled options, wraps at both ends and returns the value', async () => {
  const options = [
    { value: 'prod', label: 'production' },
    { value: 'stage', label: 'staging', disabled: 'not configured' },
    { value: 'local', label: 'local' },
  ] as const;

  const down = setup();
  const skipped = down.prompt.select({ message: 'Target', options });
  down.input.emit('\x1b[B');
  down.input.emit('\r');
  await expect(skipped).resolves.toBe('local');

  const up = setup();
  const wrapped = up.prompt.select({ message: 'Target', options });
  up.input.emit('\x1b[A');
  up.input.emit('\r');
  await expect(wrapped).resolves.toBe('local');
});

test('disabled options render muted with their reason', async () => {
  const { prompt, input, err } = setup();
  const pending = prompt.select({
    message: 'Target',
    options: [
      { value: 'prod', label: 'production' },
      { value: 'stage', label: 'staging', disabled: 'not configured' },
    ],
  });

  expect(painted(err).join('\n')).toContain('not configured');
  input.emit('\r');
  await expect(pending).resolves.toBe('prod');
});

test('select windows a long list with more-indicators', async () => {
  const options = ['one', 'two', 'three', 'four', 'five', 'six'].map((label) => ({ value: label, label }));
  const { prompt, input, err } = setup();
  const pending = prompt.select({ message: 'Pick', options, maxItems: 3 });

  expect(painted(err).join('\n')).toContain('3 more');
  input.emit('\r');
  await expect(pending).resolves.toBe('one');
});

test('multiselect toggles with space and returns values in option order', async () => {
  const options = [
    { value: 'diagnostics', label: 'diagnostics' },
    { value: 'loaders', label: 'loaders' },
    { value: 'cli', label: 'cli' },
  ];
  const { prompt, input } = setup();
  const pending = prompt.multiselect({ message: 'Features', options });

  input.emit(' ');
  input.emit('\x1b[B');
  input.emit(' ');
  input.emit('\r');

  await expect(pending).resolves.toEqual(['diagnostics', 'loaders']);
});

test('multiselect enforces min and a toggles every enabled option', async () => {
  const options = [
    { value: 'diagnostics', label: 'diagnostics' },
    { value: 'loaders', label: 'loaders' },
    { value: 'cli', label: 'cli', disabled: 'coming later' },
  ];
  const { prompt, input, err } = setup();
  const pending = prompt.multiselect({ message: 'Features', options, min: 2 });

  input.emit(' ');
  input.emit('\r');
  await flushQueue();
  expect(painted(err).join('\n')).toContain('✕ select at least 2 options');

  input.emit('a');
  input.emit('\r');

  await expect(pending).resolves.toEqual(['diagnostics', 'loaders']);
});

test('multiselect required rejects an empty submission', async () => {
  const { prompt, input, err } = setup();
  const pending = prompt.multiselect({
    message: 'Features',
    options: [{ value: 'a', label: 'a' }],
    required: true,
  });

  input.emit('\r');
  await flushQueue();
  expect(painted(err).join('\n')).toContain('✕ select at least one option');

  input.emit(' ');
  input.emit('\r');
  await expect(pending).resolves.toEqual(['a']);
});

test('multiselect max refuses extra selections', async () => {
  const { prompt, input, err } = setup();
  const pending = prompt.multiselect({
    message: 'Features',
    options: [
      { value: 'a', label: 'a' },
      { value: 'b', label: 'b' },
    ],
    max: 1,
  });

  input.emit(' ');
  input.emit('\x1b[B');
  input.emit(' ');
  await flushQueue();
  expect(painted(err).join('\n')).toContain('✕ select at most 1 options');

  input.emit('\r');
  await expect(pending).resolves.toEqual(['a']);
});

test('tab is ignored by a text prompt', async () => {
  const { prompt, input } = setup();
  const pending = prompt.text('Name');

  input.emit('a\tb');
  input.emit('\r');

  await expect(pending).resolves.toBe('ab');
});
