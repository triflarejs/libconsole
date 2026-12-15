import { expect, test } from 'rstack/test';

import { createStyle } from '../../src/theme/style.ts';
import { createTheme } from '../../src/theme/theme.ts';

const SGR = /\x1b\[[0-9;]*m/g;
const RESET = '\x1b[0m';

test('depth none is the identity transform', () => {
  const plain = createStyle({ depth: 'none' });
  expect(plain.error('x')).toBe('x');
  expect(plain('x', 'error', 'bold')).toBe('x');
  expect(plain.bold(plain.info('x'))).toBe('x');
});

test('a role emits its attrs then its color', () => {
  const at256 = createStyle({ depth: 'ansi256' });
  expect(at256.error('x')).toBe(`\x1b[1;38;5;203mx${RESET}`);
  expect(at256.info('x')).toBe(`\x1b[38;5;75mx${RESET}`);
  expect(at256.debug('x')).toBe(`\x1b[2;38;5;242mx${RESET}`);
});

test('the same role renders at every depth', () => {
  expect(createStyle({ depth: 'ansi16' }).error('x')).toBe(`\x1b[1;91mx${RESET}`);
  expect(createStyle({ depth: 'truecolor' }).error('x')).toBe(`\x1b[1;38;2;248;113;113mx${RESET}`);
});

test('an explicit style emits exactly one open and one reset', () => {
  const style = createStyle({ depth: 'ansi256' });
  const out = style('x', 'error', 'bold');
  expect(out.match(SGR)).toEqual(['\x1b[1;38;5;203m', RESET]);
});

test('token order is stable and repeated tokens are deduped', () => {
  const style = createStyle({ depth: 'ansi256' });
  const expected = style('x', 'error', 'bold');
  expect(style('x', 'bold', 'error')).toBe(expected);
  expect(style('x', 'error', 'error', 'bold', 'bold')).toBe(expected);
  expect(style('x', ['bold', 'error'])).toBe(expected);
});

test('attributes apply on their own', () => {
  const style = createStyle({ depth: 'ansi256' });
  expect(style.bold('x')).toBe(`\x1b[1mx${RESET}`);
  expect(style('x', 'underline', 'italic')).toBe(`\x1b[3;4mx${RESET}`);
});

test('plain text and unstyled calls are untouched', () => {
  const style = createStyle({ depth: 'ansi256' });
  expect(style('x')).toBe('x');
  expect(style('')).toBe('');
  expect(style.error('')).toBe('');
});

test('a custom theme supplies the color a role resolves to', () => {
  const custom = createTheme({
    colors: { error: { hex: '#010203', rgb: [1, 2, 3], ansi256: 9, ansi16: 'red' } },
  });
  expect(createStyle({ theme: custom, depth: 'truecolor' }).error('x')).toBe(`\x1b[1;38;2;1;2;3mx${RESET}`);
  expect(createStyle({ theme: custom, depth: 'ansi16' }).error('x')).toBe(`\x1b[1;31mx${RESET}`);
});

test('nesting keeps the inner value self-contained', () => {
  const style = createStyle({ depth: 'ansi256' });
  const nested = style.bold(style.info('note'));
  expect(nested.startsWith('\x1b[1m')).toBe(true);
  expect(nested).toContain(`\x1b[38;5;75mnote${RESET}`);
  expect(nested.endsWith(RESET)).toBe(true);
});
