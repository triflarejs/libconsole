// The `@triflarejs/libconsole/theme` entry point: tokens, roles, glyphs, depth, theme and style.
export { ANSI16_CODES, createColorToken, hexToRgb, PALETTE } from './palette.ts';
export type { Ansi16Name, ColorName, ColorToken } from './palette.ts';

export { ROLES } from './roles.ts';
export type { RoleStyle } from './roles.ts';

export {
  ASCII_GLYPHS,
  ASCII_SPINNER,
  BORDERS,
  GLYPH_NAMES,
  resolveGlyphs,
  UNICODE_GLYPHS,
  UNICODE_SPINNER,
} from './glyphs.ts';
export type { BorderSet, BorderStyleName, GlyphContext, GlyphMode, GlyphName, GlyphSet } from './glyphs.ts';

export { resolveColorDepth } from './color-depth.ts';
export type { ColorDepthOptions, ColorStream } from './color-depth.ts';

export { createTheme, SPACING, theme } from './theme.ts';
export type { SpacingScale, Theme, ThemeOverrides } from './theme.ts';

export { createStyle, style } from './style.ts';
export type { StyleApi, StyleInput, StyleOptions } from './style.ts';

export { sgr } from '../render/ansi.ts';
