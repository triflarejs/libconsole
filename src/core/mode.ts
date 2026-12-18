import type { LogLevel, OutputMode } from './types.ts';
import { OUTPUT_MODES } from './types.ts';

/**
 * A mode is a data-driven policy, not an `if` ladder (spec §4.7).
 *
 * Components ask the policy; they never branch on the mode name themselves.
 */
export interface ModePolicy {
  readonly name: OutputMode;
  // Rail / wizard decoration is honored.
  readonly chrome: boolean;
  readonly timestamps: 'never' | 'always' | 'opt-in';
  // Spinners, cursor moves, repaints.
  readonly animate: boolean;
  readonly prompts: 'allow' | 'tty-only' | 'throw';
  // Levels that survive; everything else is dropped before rendering.
  readonly keep: readonly LogLevel[];
  readonly json: boolean;
  // The loader's rolling window is live; otherwise it degrades to one line per entry.
  readonly liveWindow: boolean;
  // One line per event with a timestamp and level column.
  readonly server: boolean;
  // Only warnings, errors and failing summaries survive.
  readonly quiet: boolean;
  // An empty line separates wizard blocks.
  readonly blockGap: boolean;
}

const ALL_LEVELS: readonly LogLevel[] = ['debug', 'info', 'ok', 'warn', 'error', 'step'];

export const MODE_POLICIES: Readonly<Record<OutputMode, ModePolicy>> = {
  compact: {
    name: 'compact',
    chrome: true,
    timestamps: 'opt-in',
    animate: true,
    prompts: 'tty-only',
    keep: ALL_LEVELS,
    json: false,
    liveWindow: true,
    server: false,
    quiet: false,
    blockGap: false,
  },
  guided: {
    name: 'guided',
    chrome: true,
    timestamps: 'opt-in',
    animate: true,
    prompts: 'tty-only',
    keep: ALL_LEVELS,
    json: false,
    liveWindow: true,
    server: false,
    quiet: false,
    blockGap: true,
  },
  json: {
    name: 'json',
    chrome: false,
    timestamps: 'always',
    animate: false,
    prompts: 'throw',
    keep: ALL_LEVELS,
    json: true,
    liveWindow: false,
    server: false,
    quiet: false,
    blockGap: false,
  },
  quiet: {
    name: 'quiet',
    // Quiet means warnings and errors only: no wizard rails or bookends.
    chrome: false,
    timestamps: 'opt-in',
    animate: false,
    prompts: 'tty-only',
    keep: ['warn', 'error'],
    json: false,
    liveWindow: false,
    server: false,
    quiet: true,
    blockGap: false,
  },
  server: {
    name: 'server',
    chrome: false,
    timestamps: 'always',
    animate: false,
    prompts: 'throw',
    keep: ALL_LEVELS,
    json: false,
    liveWindow: false,
    server: true,
    quiet: false,
    blockGap: false,
  },
};

export function isOutputMode(value: string): value is OutputMode {
  return (OUTPUT_MODES as readonly string[]).includes(value);
}

export function getModePolicy(mode: OutputMode): ModePolicy {
  return MODE_POLICIES[mode];
}

// True when the mode prints this level at all (before depth and TTY filtering).
export function modeKeepsLevel(mode: OutputMode, level: LogLevel): boolean {
  return MODE_POLICIES[mode].keep.includes(level);
}

export interface ResolveModeInput {
  // Explicit caller choice, highest precedence.
  readonly mode?: OutputMode;
  // Environment to read; defaults to `process.env`.
  readonly env?: Readonly<Record<string, string | undefined>>;
}

/**
 * Mode resolution, highest precedence first (spec §3.1):
 *
 * 1. `input.mode`
 * 2. `LIBCONSOLE_MODE` — invalid values are ignored, never fatal
 * 3. CLI flags (`--json`, `--quiet`), applied by `cli.run()` after this function
 * 4. `LIBCONSOLE_SERVER === '1'` → `server`
 * 5. otherwise → `compact`
 *
 * `compact` is the floor of the ladder, so a piped stdout and an interactive one
 * start from the same mode.
 */
export function resolveMode(input: ResolveModeInput = {}): OutputMode {
  if (input.mode !== undefined) return input.mode;

  const env = input.env ?? process.env;
  const fromEnv = env['LIBCONSOLE_MODE'];
  if (fromEnv !== undefined && isOutputMode(fromEnv)) return fromEnv;

  if (env['LIBCONSOLE_SERVER'] === '1') return 'server';

  return 'compact';
}
