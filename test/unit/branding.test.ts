import { expect, test } from 'rstack/test';

import { createBrandTheme, resolveBranding } from '../../src/branding.ts';
import { createColorToken, PALETTE } from '../../src/theme/palette.ts';
import { theme as defaultTheme } from '../../src/theme/theme.ts';

test('resolveBranding derives the binary and package name from the display name', () => {
  expect(resolveBranding({ name: '  My App  ' })).toEqual({
    name: 'My App',
    binary: 'my-app',
    packageName: 'My App',
  });
});

test('resolveBranding keeps explicit values and passes metadata through', () => {
  expect(
    resolveBranding({
      name: 'Orbit',
      binary: ' orbit ',
      packageName: '@example/orbit',
      version: '0.1.0',
      tagline: 'A demo CLI.',
    }),
  ).toEqual({
    name: 'Orbit',
    binary: 'orbit',
    packageName: '@example/orbit',
    version: '0.1.0',
    tagline: 'A demo CLI.',
  });
});

test('resolveBranding rejects empty identity fields', () => {
  expect(() => resolveBranding({ name: '   ' })).toThrow(TypeError);
  expect(() => resolveBranding({ name: 'Orbit', binary: ' ' })).toThrow(TypeError);
  expect(() => resolveBranding({ name: 'Orbit', packageName: ' ' })).toThrow(TypeError);
});

test('createBrandTheme maps the brand scale onto semantic roles', () => {
  const brand = createBrandTheme({
    name: 'Orbit',
    colors: {
      primary: PALETTE.info,
      secondary: PALETTE.step,
      success: PALETTE.warn,
      warning: PALETTE.error,
      danger: PALETTE.ok,
    },
  });

  expect(brand.name).toBe('Orbit');
  expect(brand.colors.accent).toBe(PALETTE.info);
  expect(brand.colors.prompt).toBe(PALETTE.info);
  expect(brand.colors.info).toBe(PALETTE.step);
  expect(brand.colors.step).toBe(PALETTE.step);
  expect(brand.colors.ok).toBe(PALETTE.warn);
  expect(brand.colors.warn).toBe(PALETTE.error);
  expect(brand.colors.error).toBe(PALETTE.ok);
  // Neutrals are not part of the brand scale.
  expect(brand.colors.ink).toBe(defaultTheme.colors.ink);
  expect(brand.colors.muted).toBe(defaultTheme.colors.muted);
});

test('createBrandTheme accepts both hex strings and full tokens', () => {
  const brand = createBrandTheme({
    name: 'Orbit',
    colors: { primary: '#FF0000', secondary: PALETTE.info },
  });

  expect(brand.colors.accent).toEqual(createColorToken('#FF0000'));
  expect(brand.colors.prompt).toEqual(createColorToken('#FF0000'));
  expect(brand.colors.step).toBe(PALETTE.info);
});

test('createBrandTheme applies overrides last', () => {
  const accent = createColorToken('#00FF00');
  const brand = createBrandTheme(
    { name: 'Orbit', colors: { primary: '#FF0000' } },
    { name: 'Overridden', colors: { accent } },
  );

  expect(brand.name).toBe('Overridden');
  expect(brand.colors.accent).toBe(accent);
  expect(brand.colors.prompt).toEqual(createColorToken('#FF0000'));
});

test('createBrandTheme never mutates the default theme', () => {
  const accent = defaultTheme.colors.accent;
  createBrandTheme({ name: 'Orbit', colors: { primary: '#000000' } });

  expect(defaultTheme.colors.accent).toBe(accent);
});

test('createBrandTheme rejects an invalid brand color', () => {
  expect(() => createBrandTheme({ name: 'Orbit', colors: { primary: 'red' } })).toThrow(/branding\.colors\.primary/u);
});

test('createColorToken fills truecolor, ansi256 and ansi16', () => {
  const red = createColorToken('#FF0000');
  expect(red.rgb).toEqual([255, 0, 0]);
  expect(red.ansi256).toBe(196);
  expect(red.ansi16).toBe('brightRed');

  const gray = createColorToken('#808080');
  expect(gray.ansi256).toBe(244);
  expect(gray.ansi16).toBe('brightBlack');

  expect(() => createColorToken('#FFF')).toThrow(TypeError);
});
