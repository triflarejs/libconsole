import type { ColorName, ColorToken } from './theme/palette.ts';
import { createColorToken } from './theme/palette.ts';
import { createTheme } from './theme/theme.ts';
import type { Theme, ThemeOverrides } from './theme/theme.ts';

// Brand colors are either a ready token or a `#RRGGBB` string compiled into one.
export type BrandColor = string | ColorToken;

export interface BrandColors {
  readonly primary?: BrandColor;
  readonly secondary?: BrandColor;
  readonly success?: BrandColor;
  readonly warning?: BrandColor;
  readonly danger?: BrandColor;
}

/**
 * The product identity LibConsole renders: one place for the display name, the binary,
 * the help header and the coarse brand palette.
 *
 * Branding is a thin layer over the semantic theme: it seeds a few tokens and leaves
 * every surface to the existing roles. Use `createBrandTheme` overrides (or a full
 * `theme`) when a brand needs finer control.
 */
export interface Branding {
  readonly name: string;
  // Command name; default: the lowercased name with spaces replaced by dashes.
  readonly binary?: string;
  // Help header; default: the display name.
  readonly packageName?: string;
  readonly version?: string;
  readonly tagline?: string;
  readonly colors?: BrandColors;
}

export interface ResolvedBranding {
  readonly name: string;
  readonly binary: string;
  readonly packageName: string;
  readonly version?: string;
  readonly tagline?: string;
}

const ROLES_BY_BRAND: Readonly<Record<keyof BrandColors, readonly ColorName[]>> = Object.freeze({
  primary: ['accent', 'prompt'],
  secondary: ['info', 'step'],
  success: ['ok'],
  warning: ['warn'],
  danger: ['error'],
});

function required(value: string, path: string): string {
  const trimmed = value.trim();
  if (trimmed === '') throw new TypeError(`${path} must not be empty`);
  return trimmed;
}

// Fills the defaults once, so the CLI and the theme cannot disagree about the identity.
export function resolveBranding(branding: Branding): ResolvedBranding {
  const name = required(branding.name, 'branding.name');
  const binary = required(branding.binary ?? name.toLowerCase().replace(/\s+/gu, '-'), 'branding.binary');
  const packageName = required(branding.packageName ?? name, 'branding.packageName');

  return {
    name,
    binary,
    packageName,
    ...(branding.version === undefined ? {} : { version: branding.version }),
    ...(branding.tagline === undefined ? {} : { tagline: branding.tagline }),
  };
}

function toColor(value: BrandColor, path: string): ColorToken {
  if (typeof value !== 'string') return value;
  try {
    return createColorToken(value);
  } catch {
    throw new TypeError(`${path} must be a #RRGGBB color`);
  }
}

/**
 * Compiles branding into a complete theme.
 *
 * Precedence: the default theme, then brand colors, then explicit `overrides`.
 * Neutrals (ink, muted, rail, border, code, debug) stay from the base theme; only the
 * five brand inputs are mapped.
 */
export function createBrandTheme(branding: Branding, overrides: ThemeOverrides = {}): Theme {
  const resolved = resolveBranding(branding);
  const colors: Partial<Record<ColorName, ColorToken>> = {};

  for (const key of Object.keys(ROLES_BY_BRAND) as (keyof BrandColors)[]) {
    const value = branding.colors?.[key];
    if (value === undefined) continue;
    const color = toColor(value, `branding.colors.${key}`);
    for (const role of ROLES_BY_BRAND[key]) colors[role] = color;
  }

  return createTheme({
    ...overrides,
    name: overrides.name ?? resolved.name,
    colors: { ...colors, ...overrides.colors },
  });
}
