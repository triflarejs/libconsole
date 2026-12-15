// The 14 color tokens. Every token carries all three depth renderings (spec §2.1).

// The ANSI-16 names a token can fall back to.
export type Ansi16Name =
  | 'black'
  | 'red'
  | 'green'
  | 'yellow'
  | 'blue'
  | 'magenta'
  | 'cyan'
  | 'white'
  | 'brightBlack'
  | 'brightRed'
  | 'brightGreen'
  | 'brightYellow'
  | 'brightBlue'
  | 'brightMagenta'
  | 'brightCyan'
  | 'brightWhite';

export type ColorName =
  | 'ink'
  | 'muted'
  | 'faint'
  | 'rail'
  | 'border'
  | 'accent'
  | 'info'
  | 'ok'
  | 'warn'
  | 'error'
  | 'step'
  | 'debug'
  | 'code'
  | 'prompt';

export interface ColorToken {
  readonly hex: string;
  readonly rgb: readonly [number, number, number];
  readonly ansi256: number;
  readonly ansi16: Ansi16Name;
}

// ANSI-16 foreground codes: 30–37 for the base palette, 90–97 for the bright half.
export const ANSI16_CODES: Readonly<Record<Ansi16Name, number>> = Object.freeze({
  black: 30,
  red: 31,
  green: 32,
  yellow: 33,
  blue: 34,
  magenta: 35,
  cyan: 36,
  white: 37,
  brightBlack: 90,
  brightRed: 91,
  brightGreen: 92,
  brightYellow: 93,
  brightBlue: 94,
  brightMagenta: 95,
  brightCyan: 96,
  brightWhite: 97,
});

export function hexToRgb(hex: string): [number, number, number] {
  const match = /^#([0-9a-fA-F]{6})$/.exec(hex);
  const digits = match?.[1];
  if (digits === undefined) throw new TypeError(`not a #RRGGBB color: ${JSON.stringify(hex)}`);
  const value = Number.parseInt(digits, 16);
  return [(value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff];
}

function token(hex: string, ansi256: number, ansi16: Ansi16Name): ColorToken {
  return Object.freeze({ hex, rgb: Object.freeze(hexToRgb(hex)), ansi256, ansi16 });
}

// Standard xterm cube levels; the grayscale ramp is 232–255.
const ANSI_CUBE: readonly number[] = Object.freeze([0, 95, 135, 175, 215, 255]);

const ANSI16_RGB: Readonly<Record<Ansi16Name, readonly [number, number, number]>> = Object.freeze({
  black: [0, 0, 0],
  red: [205, 0, 0],
  green: [0, 205, 0],
  yellow: [205, 205, 0],
  blue: [0, 0, 238],
  magenta: [205, 0, 205],
  cyan: [0, 205, 205],
  white: [229, 229, 229],
  brightBlack: [127, 127, 127],
  brightRed: [255, 0, 0],
  brightGreen: [0, 255, 0],
  brightYellow: [255, 255, 0],
  brightBlue: [92, 92, 255],
  brightMagenta: [255, 0, 255],
  brightCyan: [0, 255, 255],
  brightWhite: [255, 255, 255],
});

function nearestCubeIndex(value: number): number {
  let best = 0;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const [index, level] of ANSI_CUBE.entries()) {
    const distance = Math.abs(value - level);
    if (distance < bestDistance) {
      best = index;
      bestDistance = distance;
    }
  }
  return best;
}

function rgbToAnsi256(rgb: readonly [number, number, number]): number {
  const [r, g, b] = rgb;
  if (r === g && g === b) {
    if (r < 8) return 16;
    if (r > 248) return 231;
    return Math.round(((r - 8) / 247) * 24) + 232;
  }
  return 16 + 36 * nearestCubeIndex(r) + 6 * nearestCubeIndex(g) + nearestCubeIndex(b);
}

function nearestAnsi16(rgb: readonly [number, number, number]): Ansi16Name {
  let best: Ansi16Name = 'white';
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const [name, value] of Object.entries(ANSI16_RGB) as [Ansi16Name, readonly [number, number, number]][]) {
    const distance = (rgb[0] - value[0]) ** 2 + (rgb[1] - value[1]) ** 2 + (rgb[2] - value[2]) ** 2;
    if (distance < bestDistance) {
      best = name;
      bestDistance = distance;
    }
  }
  return best;
}

/**
 * Builds a complete color token from a `#RRGGBB` string, including the ANSI-256 and
 * ANSI-16 fallbacks, so brand colors render at every depth.
 */
export function createColorToken(hex: string): ColorToken {
  if (!/^#[0-9a-fA-F]{6}$/u.test(hex)) throw new TypeError(`not a #RRGGBB color: ${JSON.stringify(hex)}`);
  const rgb = hexToRgb(hex);
  return token(hex, rgbToAnsi256(rgb), nearestAnsi16(rgb));
}

// Names describe meaning, never hue, so a theme swap cannot change what a component means.
export const PALETTE: Readonly<Record<ColorName, ColorToken>> = Object.freeze({
  ink: token('#E7EAF0', 254, 'white'),
  muted: token('#8B94A6', 245, 'brightBlack'),
  faint: token('#5A6373', 240, 'brightBlack'),
  rail: token('#3F4756', 238, 'brightBlack'),
  border: token('#333B48', 237, 'brightBlack'),
  accent: token('#A78BFA', 141, 'brightMagenta'),
  info: token('#60A5FA', 75, 'brightBlue'),
  ok: token('#34D399', 79, 'brightGreen'),
  warn: token('#FBBF24', 214, 'brightYellow'),
  error: token('#F87171', 203, 'brightRed'),
  step: token('#93C5FD', 111, 'brightBlue'),
  debug: token('#6B7280', 242, 'brightBlack'),
  code: token('#E5E7EB', 253, 'white'),
  prompt: token('#C4B5FD', 183, 'brightMagenta'),
});
