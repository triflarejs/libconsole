import type { Attr, ColorDepth, SemanticRole } from '../core/types.ts';
import { ATTRS } from '../core/types.ts';
import { SGR_RESET, sgr } from '../render/ansi.ts';

import { resolveColorDepth } from './color-depth.ts';
import { ANSI16_CODES } from './palette.ts';
import type { ColorName } from './palette.ts';
import type { RoleStyle } from './roles.ts';
import { theme } from './theme.ts';
import type { Theme } from './theme.ts';

export type StyleInput = SemanticRole | Attr | readonly (SemanticRole | Attr)[];

export interface StyleApi {
  // style(text, 'error', 'bold') — role/attr tokens applied left to right, deduped.
  (text: string, ...styles: StyleInput[]): string;

  readonly text: (t: string) => string;
  readonly muted: (t: string) => string;
  readonly faint: (t: string) => string;
  readonly rail: (t: string) => string;
  readonly border: (t: string) => string;
  readonly accent: (t: string) => string;
  readonly info: (t: string) => string;
  readonly ok: (t: string) => string;
  readonly warn: (t: string) => string;
  readonly error: (t: string) => string;
  readonly step: (t: string) => string;
  readonly debug: (t: string) => string;
  readonly code: (t: string) => string;
  readonly prompt: (t: string) => string;

  readonly bold: (t: string) => string;
  readonly dim: (t: string) => string;
  readonly italic: (t: string) => string;
  readonly underline: (t: string) => string;
  readonly inverse: (t: string) => string;
  readonly strikethrough: (t: string) => string;
}

export interface StyleOptions {
  // Defaults to the triflare theme.
  readonly theme?: Theme;
  // Defaults to the depth the current stdout can display.
  readonly depth?: ColorDepth;
}

const ATTR_CODES: Readonly<Record<Attr, number>> = Object.freeze({
  bold: 1,
  dim: 2,
  italic: 3,
  underline: 4,
  inverse: 7,
  strikethrough: 9,
});

const ATTR_TOKENS: ReadonlySet<string> = new Set(ATTRS);

function flatten(styles: readonly StyleInput[]): (SemanticRole | Attr)[] {
  const tokens: (SemanticRole | Attr)[] = [];
  for (const style of styles) {
    if (typeof style === 'string') tokens.push(style);
    else tokens.push(...style);
  }
  return tokens;
}

interface ResolvedStyle {
  readonly color: ColorName | undefined;
  readonly attrs: ReadonlySet<Attr>;
}

function resolveTokens(activeTheme: Theme, tokens: readonly (SemanticRole | Attr)[]): ResolvedStyle {
  const attrs = new Set<Attr>();
  let color: ColorName | undefined;

  // Left to right: a later role replaces the color, attributes accumulate and dedupe.
  for (const token of tokens) {
    if (ATTR_TOKENS.has(token)) {
      attrs.add(token as Attr);
      continue;
    }
    const roleStyle: RoleStyle | undefined = activeTheme.roles[token as SemanticRole];
    if (roleStyle === undefined) continue;
    color = roleStyle.color;
    for (const attr of roleStyle.attrs ?? []) attrs.add(attr);
  }

  return { color, attrs };
}

// Attributes first, then the color, both in canonical order: the token order is therefore stable.
function codesFor(
  activeTheme: Theme,
  depth: ColorDepth,
  color: ColorName | undefined,
  attrs: ReadonlySet<Attr>,
): number[] {
  const codes: number[] = [];
  for (const attr of ATTRS) if (attrs.has(attr)) codes.push(ATTR_CODES[attr]);
  if (color === undefined) return codes;

  const token = activeTheme.colors[color];
  if (depth === 'truecolor') codes.push(38, 2, ...token.rgb);
  else if (depth === 'ansi256') codes.push(38, 5, token.ansi256);
  else if (depth === 'ansi16') codes.push(ANSI16_CODES[token.ansi16]);
  return codes;
}

// Every styled value is open + text + reset; nesting is safe because the innermost reset wins.
function paint(activeTheme: Theme, depth: ColorDepth, text: string, tokens: readonly (SemanticRole | Attr)[]): string {
  if (depth === 'none' || text === '') return text;
  const { color, attrs } = resolveTokens(activeTheme, tokens);
  const codes = codesFor(activeTheme, depth, color, attrs);
  if (codes.length === 0) return text;
  return `${sgr(codes)}${text}${SGR_RESET}`;
}

export function createStyle(options: StyleOptions = {}): StyleApi {
  const activeTheme = options.theme ?? theme;
  const depth = options.depth ?? resolveColorDepth(process.stdout);
  const painter = (text: string, ...styles: StyleInput[]): string => paint(activeTheme, depth, text, flatten(styles));
  const roleShortcut = (role: SemanticRole) => (text: string) => paint(activeTheme, depth, text, [role]);
  const attrShortcut = (attr: Attr) => (text: string) => paint(activeTheme, depth, text, [attr]);

  return Object.assign(painter, {
    text: roleShortcut('text'),
    muted: roleShortcut('muted'),
    faint: roleShortcut('faint'),
    rail: roleShortcut('rail'),
    border: roleShortcut('border'),
    accent: roleShortcut('accent'),
    info: roleShortcut('info'),
    ok: roleShortcut('ok'),
    warn: roleShortcut('warn'),
    error: roleShortcut('error'),
    step: roleShortcut('step'),
    debug: roleShortcut('debug'),
    code: roleShortcut('code'),
    prompt: roleShortcut('prompt'),
    bold: attrShortcut('bold'),
    dim: attrShortcut('dim'),
    italic: attrShortcut('italic'),
    underline: attrShortcut('underline'),
    inverse: attrShortcut('inverse'),
    strikethrough: attrShortcut('strikethrough'),
  });
}

// The module-level instance: the default theme at the depth the importing stdout can display.
export const style: StyleApi = createStyle();
