import type { ColorDepth } from '../core/types.ts';

// The minimum a stream must expose for the ladder; `process.stdout` satisfies it.
export interface ColorStream {
  readonly isTTY?: boolean;
  hasColors?(count?: number): boolean;
}

export interface ColorDepthOptions {
  // Explicit caller choice: `false`/`--no-color`, `true`/`--color`, or an exact depth.
  readonly color?: boolean | ColorDepth;
  readonly env?: Readonly<Record<string, string | undefined>>;
}

const COLOR_DEPTHS: readonly string[] = Object.freeze(['none', 'ansi16', 'ansi256', 'truecolor']);

function isColorDepth(value: string): value is ColorDepth {
  return COLOR_DEPTHS.includes(value);
}

function supports(stream: ColorStream, count: number): boolean {
  return typeof stream.hasColors === 'function' && stream.hasColors(count) === true;
}

// Rules 11–14: trust `hasColors`, which already accounts for COLORTERM, TERM suffixes and Windows builds.
function probeDepth(stream: ColorStream): ColorDepth {
  if (supports(stream, 2 ** 24)) return 'truecolor';
  if (supports(stream, 256)) return 'ansi256';
  if (supports(stream, 16)) return 'ansi16';
  return 'none';
}

// Rules 4–7, reused by LIBCONSOLE_COLOR; an unrecognized value falls through the ladder.
function forcedDepth(value: string | undefined): ColorDepth | undefined {
  if (value === undefined) return undefined;
  switch (value.trim().toLowerCase()) {
    case '0':
    case 'false':
      return 'none';
    case '':
    case '1':
    case 'true':
      return 'ansi16';
    case '2':
      return 'ansi256';
    case '3':
      return 'truecolor';
    default:
      return undefined;
  }
}

export function resolveColorDepth(stream: ColorStream = process.stdout, options: ColorDepthOptions = {}): ColorDepth {
  const env = options.env ?? process.env;
  const requested = options.color;

  if (requested === false) return 'none';
  if (requested === true) return probeDepth(stream);
  if (requested !== undefined && isColorDepth(requested)) return requested;

  // An explicit numeric level is the more specific instruction, so it outranks NO_COLOR.
  const forced = forcedDepth(env.FORCE_COLOR) ?? forcedDepth(env.LIBCONSOLE_COLOR);
  if (forced !== undefined) return forced;

  // no-color.org semantics: presence disables color, so `NO_COLOR=` still counts.
  if (env.NO_COLOR !== undefined) return 'none';
  if (env.TERM === 'dumb') return 'none';
  if (stream.isTTY !== true) return 'none';

  return probeDepth(stream);
}
