import { expect, test } from 'rstack/test';

import type { ColorDepth } from '../../src/core/types.ts';
import { resolveColorDepth } from '../../src/theme/color-depth.ts';
import type { ColorDepthOptions, ColorStream } from '../../src/theme/color-depth.ts';

const TRUECOLOR = 2 ** 24;

function stream(options: { isTTY?: boolean; colors?: number } = {}): ColorStream {
  return {
    isTTY: options.isTTY ?? false,
    hasColors(count = 16): boolean {
      return (options.colors ?? 0) >= count;
    },
  };
}

interface Row {
  readonly label: string;
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly stream: ColorStream;
  readonly color?: boolean | ColorDepth;
  readonly expected: ColorDepth;
}

// One row per rung of the ladder in spec §2.6, in precedence order.
const ROWS: readonly Row[] = [
  {
    label: '1. options.color: false',
    env: { FORCE_COLOR: '3' },
    stream: stream({ isTTY: true, colors: TRUECOLOR }),
    color: false,
    expected: 'none',
  },
  {
    label: '2. options.color: true probes the stream',
    env: {},
    stream: stream({ isTTY: true, colors: TRUECOLOR }),
    color: true,
    expected: 'truecolor',
  },
  {
    label: '3. options.color: a depth',
    env: { FORCE_COLOR: '3' },
    stream: stream({ isTTY: true, colors: TRUECOLOR }),
    color: 'ansi256',
    expected: 'ansi256',
  },
  {
    label: '4. FORCE_COLOR=0',
    env: { FORCE_COLOR: '0' },
    stream: stream({ isTTY: true, colors: TRUECOLOR }),
    expected: 'none',
  },
  {
    label: '5. FORCE_COLOR=1',
    env: { FORCE_COLOR: '1' },
    stream: stream({ isTTY: true, colors: TRUECOLOR }),
    expected: 'ansi16',
  },
  {
    label: '6. FORCE_COLOR=2',
    env: { FORCE_COLOR: '2' },
    stream: stream({ isTTY: true, colors: TRUECOLOR }),
    expected: 'ansi256',
  },
  { label: '7. FORCE_COLOR=3', env: { FORCE_COLOR: '3' }, stream: stream({ isTTY: false }), expected: 'truecolor' },
  {
    label: '8. NO_COLOR present',
    env: { NO_COLOR: '' },
    stream: stream({ isTTY: true, colors: TRUECOLOR }),
    expected: 'none',
  },
  {
    label: '9. TERM=dumb',
    env: { TERM: 'dumb' },
    stream: stream({ isTTY: true, colors: TRUECOLOR }),
    expected: 'none',
  },
  { label: '10. not a TTY', env: {}, stream: stream({ isTTY: false, colors: TRUECOLOR }), expected: 'none' },
  {
    label: '11. hasColors(2 ** 24)',
    env: {},
    stream: stream({ isTTY: true, colors: TRUECOLOR }),
    expected: 'truecolor',
  },
  { label: '12. hasColors(256)', env: {}, stream: stream({ isTTY: true, colors: 256 }), expected: 'ansi256' },
  { label: '13. hasColors(16)', env: {}, stream: stream({ isTTY: true, colors: 16 }), expected: 'ansi16' },
  { label: '14. no color support', env: {}, stream: stream({ isTTY: true, colors: 0 }), expected: 'none' },
];

function options(row: Row): ColorDepthOptions {
  return { env: row.env, ...(row.color === undefined ? {} : { color: row.color }) };
}

for (const row of ROWS) {
  test(`ladder ${row.label}`, () => {
    expect(resolveColorDepth(row.stream, options(row))).toBe(row.expected);
  });
}

test('FORCE_COLOR outranks NO_COLOR', () => {
  expect(resolveColorDepth(stream(), { env: { FORCE_COLOR: '2', NO_COLOR: '1' } })).toBe('ansi256');
});

test('FORCE_COLOR accepts the boolean spellings and the empty string', () => {
  expect(resolveColorDepth(stream(), { env: { FORCE_COLOR: 'false' } })).toBe('none');
  expect(resolveColorDepth(stream(), { env: { FORCE_COLOR: 'true' } })).toBe('ansi16');
  expect(resolveColorDepth(stream(), { env: { FORCE_COLOR: '' } })).toBe('ansi16');
});

test('an unrecognized FORCE_COLOR falls through instead of disabling color', () => {
  expect(resolveColorDepth(stream({ isTTY: true, colors: 256 }), { env: { FORCE_COLOR: 'yes' } })).toBe('ansi256');
});

test('LIBCONSOLE_COLOR applies only when FORCE_COLOR is absent', () => {
  expect(resolveColorDepth(stream(), { env: { LIBCONSOLE_COLOR: '3' } })).toBe('truecolor');
  expect(resolveColorDepth(stream(), { env: { LIBCONSOLE_COLOR: '0' } })).toBe('none');
  expect(resolveColorDepth(stream(), { env: { LIBCONSOLE_COLOR: '1', FORCE_COLOR: '2' } })).toBe('ansi256');
});

test('a stream without hasColors never claims a depth', () => {
  expect(resolveColorDepth({ isTTY: true }, { env: {} })).toBe('none');
});
