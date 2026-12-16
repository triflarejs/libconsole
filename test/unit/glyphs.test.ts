import { expect, test } from 'rstack/test';

import { visibleWidth } from '../../src/render/width.ts';
import { ASCII_GLYPHS, GLYPH_NAMES, resolveGlyphs, UNICODE_GLYPHS } from '../../src/theme/glyphs.ts';

test('the ascii set mirrors every unicode key', () => {
  expect(Object.keys(ASCII_GLYPHS.glyphs).sort()).toEqual(Object.keys(UNICODE_GLYPHS.glyphs).sort());
  for (const name of GLYPH_NAMES) {
    expect(ASCII_GLYPHS.glyphs[name].length).toBeGreaterThan(0);
    expect(UNICODE_GLYPHS.glyphs[name].length).toBeGreaterThan(0);
  }
});

test('every unicode glyph and spinner frame is exactly one column', () => {
  for (const name of GLYPH_NAMES) expect(visibleWidth(UNICODE_GLYPHS.glyphs[name])).toBe(1);
  for (const frame of UNICODE_GLYPHS.spinner) expect(visibleWidth(frame)).toBe(1);
});

test('ascii multi-character fallbacks keep their own width', () => {
  expect(visibleWidth(ASCII_GLYPHS.glyphs.checkOn)).toBe(3);
  expect(visibleWidth(ASCII_GLYPHS.glyphs.ellipsis)).toBe(3);
  expect(visibleWidth(ASCII_GLYPHS.glyphs.ok)).toBe(1);
  expect(ASCII_GLYPHS.spinnerInterval).toBe(UNICODE_GLYPHS.spinnerInterval * 2);
});

test('an explicit glyph mode is never overridden by the environment', () => {
  expect(resolveGlyphs('unicode', { env: { TERM: 'dumb' }, isTTY: false }).name).toBe('unicode');
  expect(resolveGlyphs('ascii', { env: { LANG: 'en_US.UTF-8' }, isTTY: true }).name).toBe('ascii');
});

test('LIBCONSOLE_GLYPHS forces a set', () => {
  expect(resolveGlyphs('auto', { env: { LIBCONSOLE_GLYPHS: 'ascii' }, isTTY: true }).name).toBe('ascii');
  expect(resolveGlyphs('auto', { env: { LIBCONSOLE_GLYPHS: 'unicode' }, isTTY: false }).name).toBe('unicode');
  expect(resolveGlyphs('auto', { env: { LIBCONSOLE_GLYPHS: 'nonsense' }, isTTY: false }).name).toBe('ascii');
});

test('dumb terminals and pipes fall back to ascii', () => {
  expect(resolveGlyphs('auto', { env: { TERM: 'dumb', LANG: 'en_US.UTF-8' }, isTTY: true }).name).toBe('ascii');
  expect(resolveGlyphs('auto', { env: { LANG: 'en_US.UTF-8' }, isTTY: false }).name).toBe('ascii');
});

test('windows consoles need a Unicode-capable host', () => {
  const utf8 = { LANG: 'en_US.UTF-8' };
  expect(resolveGlyphs('auto', { env: utf8, isTTY: true, platform: 'win32' }).name).toBe('ascii');
  expect(resolveGlyphs('auto', { env: { ...utf8, WT_SESSION: '1' }, isTTY: true, platform: 'win32' }).name).toBe(
    'unicode',
  );
  expect(resolveGlyphs('auto', { env: { ...utf8, TERM_PROGRAM: 'vscode' }, isTTY: true, platform: 'win32' }).name).toBe(
    'unicode',
  );
  expect(
    resolveGlyphs('auto', { env: { ...utf8, TERM_PROGRAM: 'Apple_Terminal' }, isTTY: true, platform: 'win32' }).name,
  ).toBe('ascii');
});

test('a non-UTF-8 locale falls back to ascii', () => {
  expect(resolveGlyphs('auto', { env: { LANG: 'en_US.UTF-8' }, isTTY: true }).name).toBe('unicode');
  expect(resolveGlyphs('auto', { env: { LC_ALL: 'en_US.utf8', LANG: 'C' }, isTTY: true }).name).toBe('unicode');
  expect(resolveGlyphs('auto', { env: { LANG: 'C' }, isTTY: true }).name).toBe('ascii');
  expect(resolveGlyphs('auto', { env: {}, isTTY: true }).name).toBe('ascii');
});
