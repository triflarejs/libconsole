// Output modes. A mode is a filter over the same semantic line, never a fork.
export type OutputMode = 'compact' | 'guided' | 'json' | 'quiet' | 'server';

export type LogLevel = 'debug' | 'info' | 'ok' | 'warn' | 'error' | 'step';

export type ColorDepth = 'none' | 'ansi16' | 'ansi256' | 'truecolor';

export type Severity = 'error' | 'warning' | 'info';

export type ExitCode = 0 | 1 | 2 | 130;

// Text attributes. Roles own color; attributes are orthogonal.
export type Attr = 'bold' | 'dim' | 'italic' | 'underline' | 'inverse' | 'strikethrough';

// The only sanctioned way to color text. See spec §2.2.
export type SemanticRole =
  | 'text'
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

// Every mode in declaration order; used by mode resolution and validation.
export const OUTPUT_MODES: readonly OutputMode[] = ['compact', 'guided', 'json', 'quiet', 'server'];

// Every log level in declaration order (also the server-mode level column order).
export const LOG_LEVELS: readonly LogLevel[] = ['debug', 'info', 'ok', 'warn', 'error', 'step'];

// Every semantic role in declaration order; the theme table must cover all of them.
export const SEMANTIC_ROLES: readonly SemanticRole[] = [
  'text',
  'muted',
  'faint',
  'rail',
  'border',
  'accent',
  'info',
  'ok',
  'warn',
  'error',
  'step',
  'debug',
  'code',
  'prompt',
];

// Every text attribute in canonical emission order (attributes always precede the color code).
export const ATTRS: readonly Attr[] = ['bold', 'dim', 'italic', 'underline', 'inverse', 'strikethrough'];

/**
 * A stream error, typed structurally so the published declarations never require `@types/node`.
 */
export interface StreamError extends Error {
  readonly code?: string;
}

/**
 * The smallest surface the renderer needs from a stream.
 *
 * Structural on purpose: tests pass plain fakes, and `process.stdout` satisfies it.
 */
export interface WritableLike {
  write(chunk: string, callback?: (error?: Error | null) => void): unknown;
  readonly isTTY?: boolean;
  readonly columns?: number;
  on?(event: 'error', listener: (err: StreamError) => void): unknown;
}
