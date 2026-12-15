import type { SemanticRole } from '../core/types.ts';

import { ASCII_GLYPHS, BORDERS, GLYPH_NAMES, UNICODE_GLYPHS } from './glyphs.ts';
import { visibleWidth } from '../render/width.ts';
import type { BorderSet, BorderStyleName, GlyphName, GlyphSet } from './glyphs.ts';
import { PALETTE } from './palette.ts';
import type { ColorName, ColorToken } from './palette.ts';
import { ROLES } from './roles.ts';
import type { RoleStyle } from './roles.ts';

export interface SpacingScale {
  // Every indent level.
  readonly unit: number;
  // Spaces between marker and text.
  readonly glyphGap: number;
  // Blank line between unrelated blocks (guided only).
  readonly blockGap: number;
  // Soft wrap target for prose.
  readonly maxLineWidth: number;
  // Never use the last terminal column.
  readonly rightMargin: number;
}

export interface Theme {
  readonly name: string;
  readonly colors: Readonly<Record<ColorName, ColorToken>>;
  readonly roles: Readonly<Record<SemanticRole, RoleStyle>>;
  readonly glyphs: GlyphSet;
  readonly spacing: SpacingScale;
  readonly borders: Readonly<Record<BorderStyleName, BorderSet>>;
}

// Overrides replace whole tokens; a half-specified color would be unrenderable.
export interface ThemeOverrides {
  readonly name?: string;
  readonly colors?: Partial<Record<ColorName, ColorToken>>;
  readonly roles?: Partial<Record<SemanticRole, RoleStyle>>;
  readonly glyphs?: {
    readonly name?: 'unicode' | 'ascii';
    readonly glyphs?: Partial<Record<GlyphName, string>>;
    readonly spinner?: readonly string[];
    readonly spinnerInterval?: number;
  };
  readonly spacing?: Partial<SpacingScale>;
  readonly borders?: Partial<Record<BorderStyleName, BorderSet>>;
}

export const SPACING: SpacingScale = Object.freeze({
  unit: 2,
  glyphGap: 1,
  blockGap: 1,
  // A soft cap for laid-out text. Help uses the terminal width by default.
  maxLineWidth: Number.POSITIVE_INFINITY,
  rightMargin: 1,
});

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const key of Object.keys(value)) deepFreeze((value as Record<string, unknown>)[key]);
    Object.freeze(value);
  }
  return value;
}

// These glyphs sit in fixed one-column slots (markers, rails and level glyphs).
const SINGLE_COLUMN_GLYPHS: readonly GlyphName[] = Object.freeze([
  'info',
  'ok',
  'warn',
  'error',
  'step',
  'debug',
  'rail',
  'active',
  'inactive',
  'pointer',
  'group',
]);

function buildGlyphs(overrides: NonNullable<ThemeOverrides['glyphs']>): GlyphSet {
  const base = overrides.name === 'ascii' ? ASCII_GLYPHS : UNICODE_GLYPHS;
  const glyphs: Record<GlyphName, string> = { ...base.glyphs, ...overrides.glyphs };
  for (const name of GLYPH_NAMES) {
    if (glyphs[name].length === 0) throw new TypeError(`glyph "${name}" must not be empty`);
    if (SINGLE_COLUMN_GLYPHS.includes(name) && visibleWidth(glyphs[name]) !== 1) {
      throw new TypeError(`glyph "${name}" must be exactly one column wide`);
    }
  }
  const spinner = overrides.spinner ?? base.spinner;
  if (spinner.length === 0) throw new TypeError('a spinner needs at least one frame');
  for (const frame of spinner) {
    if (visibleWidth(frame) !== 1) throw new TypeError('every spinner frame must be exactly one column wide');
  }
  return Object.freeze({
    name: overrides.name ?? base.name,
    glyphs: Object.freeze(glyphs),
    spinner: Object.freeze([...spinner]),
    spinnerInterval: overrides.spinnerInterval ?? base.spinnerInterval,
  });
}

// Merges at the token level only: roles and colors are closed tables, so a custom theme still renders every component.
export function createTheme(overrides: ThemeOverrides = {}): Theme {
  const spacing: SpacingScale = Object.freeze({ ...SPACING, ...overrides.spacing });
  if (spacing.unit <= 0) throw new RangeError('spacing.unit must be greater than 0');
  if (spacing.glyphGap < 1) throw new RangeError('spacing.glyphGap must be at least 1');
  if (!(spacing.blockGap >= 0)) throw new RangeError('spacing.blockGap must not be negative');
  if (!(spacing.maxLineWidth >= 1)) throw new RangeError('spacing.maxLineWidth must be at least 1');
  if (spacing.rightMargin < 0) throw new RangeError('spacing.rightMargin must not be negative');

  const borders = deepFreeze({ ...BORDERS, ...overrides.borders });
  for (const [style, set] of Object.entries(borders) as [BorderStyleName, BorderSet][]) {
    for (const [name, glyph] of Object.entries(set) as [string, string][]) {
      if (visibleWidth(glyph) !== 1) {
        throw new TypeError(`border "${style}.${name}" must be exactly one column wide`);
      }
    }
  }

  return Object.freeze({
    name: overrides.name ?? 'triflare',
    colors: deepFreeze({ ...PALETTE, ...overrides.colors }),
    roles: deepFreeze({ ...ROLES, ...overrides.roles }),
    glyphs: overrides.glyphs === undefined ? UNICODE_GLYPHS : buildGlyphs(overrides.glyphs),
    spacing,
    borders,
  });
}

// The "triflare" default: computed, then frozen, so defaults cannot drift from the token tables.
export const theme: Theme = createTheme();
