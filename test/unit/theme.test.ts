import { expect, test } from 'rstack/test';

import { SEMANTIC_ROLES } from '../../src/core/types.ts';
import { ANSI16_CODES, hexToRgb } from '../../src/theme/palette.ts';
import { ASCII_GLYPHS, GLYPH_NAMES, UNICODE_GLYPHS } from '../../src/theme/glyphs.ts';
import { createTheme, SPACING, theme } from '../../src/theme/theme.ts';

test('1. every semantic role has a role entry', () => {
  expect(Object.keys(theme.roles).sort()).toEqual([...SEMANTIC_ROLES].sort());
  for (const role of SEMANTIC_ROLES) expect(theme.roles[role]).toBeDefined();
});

test('2. every role color exists in the palette', () => {
  for (const role of SEMANTIC_ROLES) {
    const roleStyle = theme.roles[role];
    expect(theme.colors[roleStyle.color]).toBeDefined();
  }
});

test('3. every color token has a valid hex, matching rgb and a placeholder for each depth', () => {
  for (const token of Object.values(theme.colors)) {
    expect(token.hex).toMatch(/^#[0-9a-fA-F]{6}$/);
    expect(token.rgb).toEqual(hexToRgb(token.hex));
    expect(token.ansi256).toBeGreaterThanOrEqual(0);
    expect(token.ansi256).toBeLessThanOrEqual(255);
    expect(ANSI16_CODES[token.ansi16]).toBeGreaterThanOrEqual(30);
    expect(ANSI16_CODES[token.ansi16]).toBeLessThanOrEqual(97);
  }
});

test('4. both glyph sets cover the same keys with non-empty strings', () => {
  const names = [...GLYPH_NAMES].sort();
  expect(Object.keys(UNICODE_GLYPHS.glyphs).sort()).toEqual(names);
  expect(Object.keys(ASCII_GLYPHS.glyphs).sort()).toEqual(names);

  for (const name of GLYPH_NAMES) {
    expect(UNICODE_GLYPHS.glyphs[name].length).toBeGreaterThan(0);
    expect(ASCII_GLYPHS.glyphs[name].length).toBeGreaterThan(0);
  }

  for (const set of [UNICODE_GLYPHS, ASCII_GLYPHS]) {
    expect(set.spinner.length).toBeGreaterThan(0);
    expect(set.spinnerInterval).toBeGreaterThan(0);
    for (const frame of set.spinner) expect(frame.length).toBeGreaterThan(0);
  }
});

test('5. the spacing scale keeps its layout guarantees', () => {
  expect(SPACING.unit).toBeGreaterThan(0);
  expect(SPACING.glyphGap).toBeGreaterThanOrEqual(1);
  expect(SPACING.rightMargin).toBeGreaterThanOrEqual(0);
  expect(theme.spacing).toEqual(SPACING);
});

test('6. the default theme is deeply frozen', () => {
  expect(Object.isFrozen(theme)).toBe(true);
  expect(Object.isFrozen(theme.colors)).toBe(true);
  expect(Object.isFrozen(theme.colors.accent)).toBe(true);
  expect(Object.isFrozen(theme.roles)).toBe(true);
  expect(Object.isFrozen(theme.roles.error)).toBe(true);
  expect(Object.isFrozen(theme.roles.error.attrs)).toBe(true);
  expect(Object.isFrozen(theme.glyphs)).toBe(true);
  expect(Object.isFrozen(theme.glyphs.glyphs)).toBe(true);
  expect(Object.isFrozen(theme.borders)).toBe(true);
  expect(Object.isFrozen(theme.borders.round)).toBe(true);
  expect(Object.isFrozen(theme.spacing)).toBe(true);
});

test('createTheme overrides tokens without disturbing the rest', () => {
  const custom = createTheme({
    name: 'midnight',
    colors: { accent: { hex: '#010203', rgb: [1, 2, 3], ansi256: 9, ansi16: 'red' } },
    spacing: { unit: 4 },
  });

  expect(custom.name).toBe('midnight');
  expect(custom.colors.accent).toEqual({ hex: '#010203', rgb: [1, 2, 3], ansi256: 9, ansi16: 'red' });
  expect(custom.colors.error).toEqual(theme.colors.error);
  expect(custom.roles).toEqual(theme.roles);
  expect(custom.spacing.unit).toBe(4);
  expect(custom.spacing.glyphGap).toBe(SPACING.glyphGap);
  expect(Object.isFrozen(custom)).toBe(true);
  expect(Object.isFrozen(custom.colors.accent)).toBe(true);
});

test('createTheme merges glyph overrides and rejects empty glyphs', () => {
  const custom = createTheme({ glyphs: { glyphs: { ok: 'Y' } } });
  expect(custom.glyphs.glyphs.ok).toBe('Y');
  expect(custom.glyphs.glyphs.info).toBe(UNICODE_GLYPHS.glyphs.info);
  expect(custom.glyphs.spinner).toEqual(UNICODE_GLYPHS.spinner);

  const ascii = createTheme({ glyphs: { name: 'ascii' } });
  expect(ascii.glyphs).toEqual(ASCII_GLYPHS);

  expect(() => createTheme({ glyphs: { glyphs: { ok: '' } } })).toThrow(TypeError);
  expect(() => createTheme({ glyphs: { spinner: [] } })).toThrow(TypeError);
  expect(() => createTheme({ glyphs: { glyphs: { ok: 'OK' } } })).toThrow(TypeError);
  expect(() => createTheme({ glyphs: { spinner: ['ab'] } })).toThrow(TypeError);
  expect(() => createTheme({ borders: { round: { ...theme.borders.round, h: '--' } } })).toThrow(TypeError);
});

test('createTheme rejects a spacing scale that would break alignment', () => {
  expect(() => createTheme({ spacing: { unit: 0 } })).toThrow(RangeError);
  expect(() => createTheme({ spacing: { glyphGap: 0 } })).toThrow(RangeError);
  expect(() => createTheme({ spacing: { blockGap: -1 } })).toThrow(RangeError);
  expect(() => createTheme({ spacing: { maxLineWidth: 0 } })).toThrow(RangeError);
  expect(() => createTheme({ spacing: { rightMargin: -1 } })).toThrow(RangeError);
});
