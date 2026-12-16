// Two complete glyph sets, selected once per process and never mixed (spec §2.3).

export type GlyphName =
  | 'info'
  | 'ok'
  | 'warn'
  | 'error'
  | 'step'
  | 'debug'
  | 'rail'
  | 'active'
  | 'inactive'
  | 'pointer'
  | 'checkOn'
  | 'checkOff'
  | 'ellipsis'
  | 'group'
  | 'hint';

export const GLYPH_NAMES: readonly GlyphName[] = Object.freeze([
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
  'checkOn',
  'checkOff',
  'ellipsis',
  'group',
  'hint',
]);

export interface GlyphSet {
  readonly name: 'unicode' | 'ascii';
  readonly glyphs: Readonly<Record<GlyphName, string>>;
  // Frames for the active line; every frame must have visibleWidth 1.
  readonly spinner: readonly string[];
  readonly spinnerInterval: number;
}

export const UNICODE_SPINNER: readonly string[] = Object.freeze(['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏']);

// Half the tick rate of the braille frames: four coarse frames need longer to read as motion.
export const ASCII_SPINNER: readonly string[] = Object.freeze(['|', '/', '-', '\\']);

export const UNICODE_GLYPHS: GlyphSet = Object.freeze({
  name: 'unicode',
  glyphs: Object.freeze({
    info: '•',
    ok: '✓',
    warn: '▲',
    error: '✕',
    step: '→',
    debug: '·',
    rail: '│',
    active: '◆',
    inactive: '◇',
    pointer: '›',
    checkOn: '◉',
    checkOff: '○',
    ellipsis: '…',
    group: '▾',
    hint: '↳',
  }),
  spinner: UNICODE_SPINNER,
  spinnerInterval: 80,
});

// Every ASCII fallback is a complete replacement: no glyph is ever mixed with a unicode one.
export const ASCII_GLYPHS: GlyphSet = Object.freeze({
  name: 'ascii',
  glyphs: Object.freeze({
    info: '*',
    ok: '+',
    warn: '!',
    error: 'x',
    step: '>',
    debug: '.',
    rail: '|',
    active: '>',
    inactive: 'o',
    pointer: '>',
    checkOn: '[x]',
    checkOff: '[ ]',
    ellipsis: '...',
    group: 'v',
    hint: '->',
  }),
  spinner: ASCII_SPINNER,
  spinnerInterval: 160,
});

export type BorderStyleName = 'round' | 'single' | 'double' | 'ascii' | 'none';

export interface BorderSet {
  readonly tl: string;
  readonly tr: string;
  readonly bl: string;
  readonly br: string;
  readonly h: string;
  readonly v: string;
  readonly teeL: string;
  readonly teeR: string;
  readonly cross: string;
}

function border(
  tl: string,
  tr: string,
  bl: string,
  br: string,
  h: string,
  v: string,
  teeL: string,
  teeR: string,
  cross: string,
): BorderSet {
  return Object.freeze({ tl, tr, bl, br, h, v, teeL, teeR, cross });
}

export const BORDERS: Readonly<Record<BorderStyleName, BorderSet>> = Object.freeze({
  round: border('╭', '╮', '╰', '╯', '─', '│', '├', '┤', '┼'),
  single: border('┌', '┐', '└', '┘', '─', '│', '├', '┤', '┼'),
  double: border('╔', '╗', '╚', '╝', '═', '║', '╠', '╣', '╬'),
  ascii: border('+', '+', '+', '+', '-', '|', '+', '+', '+'),
  none: border(' ', ' ', ' ', ' ', ' ', ' ', ' ', ' ', ' '),
});

export type GlyphMode = 'auto' | 'unicode' | 'ascii';

export interface GlyphContext {
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly isTTY?: boolean;
  readonly platform?: string;
}

const UNICODE_TERMINALS: readonly string[] = Object.freeze(['vscode', 'iTerm', 'WezTerm', 'ghostty']);

export function resolveGlyphs(mode: GlyphMode = 'auto', context: GlyphContext = {}): GlyphSet {
  if (mode === 'unicode') return UNICODE_GLYPHS;
  if (mode === 'ascii') return ASCII_GLYPHS;

  const env = context.env ?? process.env;
  const isTTY = context.isTTY ?? process.stdout.isTTY === true;
  const platform = context.platform ?? process.platform;

  const forced = env.LIBCONSOLE_GLYPHS?.trim().toLowerCase();
  if (forced === 'unicode') return UNICODE_GLYPHS;
  if (forced === 'ascii') return ASCII_GLYPHS;

  if (env.TERM === 'dumb') return ASCII_GLYPHS;
  if (!isTTY) return ASCII_GLYPHS;

  // A Windows console without Windows Terminal, VS Code or a modern terminal host rarely has the font.
  if (platform === 'win32' && env.WT_SESSION === undefined) {
    const program = env.TERM_PROGRAM;
    if (program === undefined || !UNICODE_TERMINALS.includes(program)) return ASCII_GLYPHS;
  }

  const locale = env.LC_ALL ?? env.LC_CTYPE ?? env.LANG;
  if (locale === undefined || !/utf-?8/i.test(locale)) return ASCII_GLYPHS;

  return UNICODE_GLYPHS;
}
